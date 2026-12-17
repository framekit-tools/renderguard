import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { PROFILES, safeResolve } from '../src/profiles.mjs';
import { inspectVideo } from '../src/inspector.mjs';
import { fixVideo } from '../src/fixer.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');
const CLI_PATH = path.join(PROJECT_ROOT, 'src', 'cli.mjs');

function makeVideo(outPath, { width = 1080, height = 1920, duration = 6, color = '0x1E293B', audioDb = -16, silent = false }) {
  const audioInput = silent
    ? ['-f', 'lavfi', '-i', `anullsrc=r=48000:cl=stereo:d=${duration}`]
    : ['-f', 'lavfi', '-i', `sine=frequency=440:sample_rate=48000:duration=${duration}`];

  const afArgs = silent ? [] : ['-af', `volume=${audioDb}dB,aformat=channel_layouts=stereo`];

  execFileSync(
    'ffmpeg',
    [
      '-y', '-v', 'error',
      '-f', 'lavfi', '-i', `color=c=${color}:s=${width}x${height}:r=30:d=${duration}`,
      ...audioInput,
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
      ...afArgs,
      '-c:a', 'aac', '-b:a', '128k',
      '-shortest',
      outPath,
    ],
    { encoding: 'utf8', timeout: 60000 }
  );
}

describe('RenderGuard QA & Fixer Suite', () => {
  it('safeResolve allows safe subpaths and blocks traversal, drive, UNC, and control chars', () => {
    const base = path.join(os.tmpdir(), 'rg-sandbox');
    assert.equal(safeResolve(base, 'videos/clip.mp4'), path.resolve(base, 'videos', 'clip.mp4'));
    for (const bad of ['../secret.mp4', '..\\..\\win.ini', 'C:\\Windows\\system.ini', '\\\\server\\share\\a.mp4', 'bad\x00.mp4']) {
      assert.throws(() => safeResolve(base, bad), /Security violation|Invalid path/);
    }
    assert.ok(PROFILES.shorts.width === 1080 && PROFILES.youtube.width === 1920);
  });

  it('valid 1080x1920 video PASSES inspectVideo() and CLI check writes HTML + JSON reports (exit 0)', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rg-pass-'));
    try {
      const goodMp4 = path.join(tmpDir, 'good.mp4');
      const htmlReport = path.join(tmpDir, 'report.html');
      const jsonReport = path.join(tmpDir, 'report.json');
      makeVideo(goodMp4, { width: 1080, height: 1920, duration: 6, color: '0x2563EB', audioDb: 0 });

      const res = inspectVideo(goodMp4, { profile: 'shorts' });
      assert.equal(res.passed, true, `Expected PASS, got: ${res.failures.join('; ')}`);

      const cli = spawnSync(
        process.execPath,
        [CLI_PATH, 'check', goodMp4, '--profile', 'shorts', '--out', htmlReport, '--json', jsonReport],
        { cwd: PROJECT_ROOT, encoding: 'utf8', timeout: 60000 }
      );
      assert.equal(cli.status, 0, cli.stderr);
      assert.ok(fs.existsSync(htmlReport) && fs.readFileSync(htmlReport, 'utf8').includes('ALL CHECKS PASSED'));
      const parsed = JSON.parse(fs.readFileSync(jsonReport, 'utf8'));
      assert.equal(parsed.passed, true);
      assert.equal(parsed.passCount, 1);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('broken pure-black + silent video FAILS inspectVideo() and CLI check exits 1', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rg-fail-'));
    try {
      const badMp4 = path.join(tmpDir, 'broken.mp4');
      makeVideo(badMp4, { width: 1080, height: 1920, duration: 6, color: 'black', silent: true });

      const res = inspectVideo(badMp4, { profile: 'shorts' });
      assert.equal(res.passed, false);
      assert.equal(res.checks.blackFrames.ok, false);
      assert.equal(res.checks.silence.ok, false);
      assert.equal(res.checks.volume.ok, false);

      const cli = spawnSync(
        process.execPath,
        [CLI_PATH, 'check', badMp4, '--profile', 'shorts'],
        { cwd: PROJECT_ROOT, encoding: 'utf8', timeout: 60000 }
      );
      assert.equal(cli.status, 1);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('fixVideo() repairs quiet -48dB video so it PASSES inspectVideo()', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rg-fix-'));
    try {
      const quietMp4 = path.join(tmpDir, 'quiet.mp4');
      const fixedMp4 = path.join(tmpDir, 'fixed.mp4');
      makeVideo(quietMp4, { width: 1080, height: 1920, duration: 6, color: '0x10B981', audioDb: -48 });

      const before = inspectVideo(quietMp4, { profile: 'shorts' });
      assert.equal(before.passed, false);
      assert.equal(before.checks.volume.ok, false);

      const fixRes = fixVideo(quietMp4, fixedMp4, { profile: 'shorts', preferSoftware: true });
      assert.equal(fixRes.ok, true);

      const after = inspectVideo(fixedMp4, { profile: 'shorts' });
      assert.equal(after.passed, true, `Expected PASS after fix, got: ${after.failures.join('; ')}`);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('privacy & hygiene audit: zero leaked user paths, org names, or secrets', () => {
    const forbidden = [
      new RegExp('C:\\\\' + 'Users\\\\', 'i'),
      new RegExp('Quezon\\s+' + 'City\\s+University', 'i'),
      new RegExp('sulit' + 'studio', 'i'),
      new RegExp('AIza' + 'Sy[0-9A-Za-z_-]{20,}'),
      new RegExp('sk-' + '[0-9A-Za-z]{20,}'),
    ];
    const scanDir = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) scanDir(full);
        else if (/\.(mjs|json|md|yml|ps1|html)$/i.test(entry.name)) {
          const txt = fs.readFileSync(full, 'utf8');
          for (const re of forbidden) {
            assert.equal(re.test(txt), false, `Forbidden pattern ${re} in ${path.relative(PROJECT_ROOT, full)}`);
          }
        }
      }
    };
    scanDir(PROJECT_ROOT);
  });
});
