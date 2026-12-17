import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { PROFILES } from './profiles.mjs';

const VIDEO_EXTS = new Set(['.mp4', '.mov', '.mkv', '.webm', '.m4v']);

function parseFrameRate(rateStr) {
  const parts = String(rateStr || '0/1').split('/');
  const num = Number(parts[0]);
  const den = Number(parts[1] || 1);
  if (!Number.isFinite(num) || !Number.isFinite(den) || den <= 0) return 0;
  return num / den;
}

function probeMedia(filePath) {
  const raw = execFileSync(
    'ffprobe',
    ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', filePath],
    { encoding: 'utf8', timeout: 20000 }
  );
  return JSON.parse(raw);
}

function analyzeBlackFrames(filePath, durationSec, blackPixelThreshold) {
  const res = spawnSync(
    'ffmpeg',
    [
      '-v', 'info',
      '-i', filePath,
      '-vf', `blackdetect=d=0.1:pix_th=${blackPixelThreshold}`,
      '-f', 'null', '-',
    ],
    { encoding: 'utf8', timeout: 60000 }
  );
  const stderr = res.stderr || '';
  const durations = [];
  let pendingStart = null;

  for (const line of stderr.split(/\r?\n/)) {
    const startMatch = line.match(/black_start:\s*([0-9.]+)/i);
    const durMatch = line.match(/black_duration:\s*([0-9.]+)/i);
    if (durMatch) {
      const val = Number.parseFloat(durMatch[1]);
      if (Number.isFinite(val)) durations.push(val);
      pendingStart = null;
    } else if (startMatch) {
      const s = Number.parseFloat(startMatch[1]);
      if (Number.isFinite(s)) pendingStart = s;
    }
  }

  if (pendingStart !== null && durationSec > pendingStart) {
    durations.push(durationSec - pendingStart);
  }

  const maxBlackSec = durations.length ? Math.max(...durations) : 0;
  const totalBlackSec = durations.reduce((acc, v) => acc + v, 0);
  return {
    maxBlackSec: Number(maxBlackSec.toFixed(3)),
    totalBlackSec: Number(totalBlackSec.toFixed(3)),
    segmentCount: durations.length,
  };
}

function analyzeSilence(filePath, durationSec, silenceNoiseDb) {
  const res = spawnSync(
    'ffmpeg',
    [
      '-v', 'info',
      '-i', filePath,
      '-af', `silencedetect=noise=${silenceNoiseDb}dB:d=0.3`,
      '-f', 'null', '-',
    ],
    { encoding: 'utf8', timeout: 60000 }
  );
  const stderr = res.stderr || '';
  const durations = [];
  let pendingStart = null;

  for (const line of stderr.split(/\r?\n/)) {
    const startMatch = line.match(/silence_start:\s*([0-9.]+)/i);
    const durMatch = line.match(/silence_duration:\s*([0-9.]+)/i);
    if (durMatch) {
      const val = Number.parseFloat(durMatch[1]);
      if (Number.isFinite(val)) durations.push(val);
      pendingStart = null;
    } else if (startMatch) {
      const s = Number.parseFloat(startMatch[1]);
      if (Number.isFinite(s)) pendingStart = s;
    }
  }

  if (pendingStart !== null && durationSec > pendingStart) {
    durations.push(durationSec - pendingStart);
  }

  const maxSilenceSec = durations.length ? Math.max(...durations) : 0;
  const totalSilenceSec = durations.reduce((acc, v) => acc + v, 0);
  return {
    maxSilenceSec: Number(maxSilenceSec.toFixed(3)),
    totalSilenceSec: Number(totalSilenceSec.toFixed(3)),
    segmentCount: durations.length,
  };
}

function analyzeVolume(filePath) {
  const res = spawnSync(
    'ffmpeg',
    ['-v', 'info', '-i', filePath, '-af', 'volumedetect', '-f', 'null', '-'],
    { encoding: 'utf8', timeout: 60000 }
  );
  const stderr = res.stderr || '';
  const meanMatch = stderr.match(/mean_volume:\s*(-?[0-9.]+)\s*dB/i);
  const maxMatch = stderr.match(/max_volume:\s*(-?[0-9.]+)\s*dB/i);
  return {
    meanVolumeDb: meanMatch ? Number.parseFloat(meanMatch[1]) : null,
    maxVolumeDb: maxMatch ? Number.parseFloat(maxMatch[1]) : null,
  };
}

function generateContactSheet(filePath, durationSec, contactSheetPath) {
  fs.mkdirSync(path.dirname(contactSheetPath), { recursive: true });
  const span = Math.max(3, durationSec);
  execFileSync(
    'ffmpeg',
    [
      '-y', '-v', 'error',
      '-i', filePath,
      '-vf', `fps=6/${span.toFixed(2)},scale=320:-1,tile=3x2`,
      '-frames:v', '1',
      contactSheetPath,
    ],
    { encoding: 'utf8', timeout: 30000 }
  );
}

/**
 * Inspects a single video file against the selected QA profile.
 *
 * @param {string} filePath
 * @param {{ profile?: string, contactSheetPath?: string | null }} [opts]
 */
export function inspectVideo(filePath, opts = {}) {
  const profileKey = opts.profile && PROFILES[opts.profile] ? opts.profile : 'shorts';
  const rules = PROFILES[profileKey];
  const fileName = path.basename(filePath);

  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    return {
      file: fileName,
      profile: profileKey,
      passed: false,
      failures: ['File does not exist'],
      fixHints: ['Verify output path before running RenderGuard'],
      checks: { fileExists: { ok: false, detail: 'Missing file' } },
      metrics: null,
      contactSheet: null,
    };
  }

  let probe;
  try {
    probe = probeMedia(filePath);
  } catch (err) {
    return {
      file: fileName,
      profile: profileKey,
      passed: false,
      failures: [`ffprobe failed: ${err.message}`],
      fixHints: ['Re-encode file with valid container and streams'],
      checks: { fileExists: { ok: true, detail: 'Found' }, probe: { ok: false, detail: err.message } },
      metrics: null,
      contactSheet: null,
    };
  }

  const streams = Array.isArray(probe.streams) ? probe.streams : [];
  const vStream = streams.find((s) => s.codec_type === 'video');
  const aStream = streams.find((s) => s.codec_type === 'audio');
  const durationSec = Number.parseFloat(probe.format?.duration || vStream?.duration || '0') || 0;
  const width = vStream ? Number(vStream.width) : 0;
  const height = vStream ? Number(vStream.height) : 0;
  const fps = vStream ? Number(parseFrameRate(vStream.avg_frame_rate || vStream.r_frame_rate).toFixed(2)) : 0;
  const videoCodec = vStream?.codec_name || 'none';
  const audioCodec = aStream?.codec_name || 'none';

  const black = analyzeBlackFrames(filePath, durationSec, rules.blackPixelThreshold);
  const silence = aStream
    ? analyzeSilence(filePath, durationSec, rules.silenceNoiseDb)
    : { maxSilenceSec: durationSec, totalSilenceSec: durationSec, segmentCount: 1 };
  const volume = aStream
    ? analyzeVolume(filePath)
    : { meanVolumeDb: null, maxVolumeDb: null };

  const resOk = rules.width === null || (width === rules.width && height === rules.height);
  const fpsOk = fps >= rules.minFps;
  const codecsOk = videoCodec === rules.videoCodec && audioCodec === rules.audioCodec;
  const durOk = durationSec >= rules.minDurationSec && durationSec <= rules.maxDurationSec;
  const blackOk = black.maxBlackSec <= rules.maxBlackSec;
  const silenceOk = Boolean(aStream) && silence.maxSilenceSec <= rules.maxSilenceSec;
  const volOk =
    Boolean(aStream) &&
    volume.meanVolumeDb !== null &&
    volume.maxVolumeDb !== null &&
    volume.meanVolumeDb > rules.minMeanVolumeDb &&
    volume.maxVolumeDb <= rules.maxPeakVolumeDb;

  const checks = {
    resolution: {
      ok: resOk,
      detail: rules.width ? `${width}x${height} (expected ${rules.width}x${rules.height})` : `${width}x${height}`,
    },
    fps: { ok: fpsOk, detail: `${fps} fps (min ${rules.minFps})` },
    codecs: { ok: codecsOk, detail: `${videoCodec}+${audioCodec} (expected ${rules.videoCodec}+${rules.audioCodec})` },
    duration: { ok: durOk, detail: `${durationSec.toFixed(2)}s (${rules.minDurationSec}-${rules.maxDurationSec}s)` },
    blackFrames: { ok: blackOk, detail: `max ${black.maxBlackSec}s (limit ${rules.maxBlackSec}s)` },
    silence: { ok: silenceOk, detail: `max ${silence.maxSilenceSec}s (limit ${rules.maxSilenceSec}s)` },
    volume: {
      ok: volOk,
      detail: volume.meanVolumeDb !== null
        ? `mean ${volume.meanVolumeDb} dB, peak ${volume.maxVolumeDb} dB`
        : 'No audio stream',
    },
  };

  const failures = [];
  const fixHints = [];
  if (!resOk) {
    failures.push(`Resolution mismatch: ${checks.resolution.detail}`);
    fixHints.push(`renderguard fix "${fileName}" --profile ${profileKey} --out "fixed-${fileName}"`);
  }
  if (!fpsOk) failures.push(`FPS too low: ${checks.fps.detail}`);
  if (!codecsOk) {
    failures.push(`Codec mismatch: ${checks.codecs.detail}`);
    fixHints.push(`renderguard fix "${fileName}" --profile ${profileKey} --out "fixed-${fileName}"`);
  }
  if (!durOk) failures.push(`Duration out of range: ${checks.duration.detail}`);
  if (!blackOk) failures.push(`Black frames detected: ${checks.blackFrames.detail}`);
  if (!silenceOk) failures.push(`Dead air / silence detected: ${checks.silence.detail}`);
  if (!volOk) {
    failures.push(`Audio loudness out of range: ${checks.volume.detail}`);
    fixHints.push(`renderguard fix "${fileName}" --profile ${profileKey} --out "fixed-${fileName}"`);
  }

  let contactSheet = null;
  if (opts.contactSheetPath) {
    try {
      generateContactSheet(filePath, durationSec, opts.contactSheetPath);
      contactSheet = path.basename(opts.contactSheetPath);
    } catch {
      contactSheet = null;
    }
  }

  return {
    file: fileName,
    profile: profileKey,
    passed: failures.length === 0,
    failures,
    fixHints: [...new Set(fixHints)],
    checks,
    metrics: {
      width,
      height,
      fps,
      videoCodec,
      audioCodec,
      durationSec: Number(durationSec.toFixed(2)),
      maxBlackSec: black.maxBlackSec,
      maxSilenceSec: silence.maxSilenceSec,
      meanVolumeDb: volume.meanVolumeDb,
      maxVolumeDb: volume.maxVolumeDb,
    },
    contactSheet,
  };
}

/**
 * Inspects a single video file or all videos inside a directory.
 *
 * @param {string} targetPath
 * @param {{ profile?: string, sheetsDir?: string | null }} [opts]
 */
export function inspectBatch(targetPath, opts = {}) {
  const absTarget = path.resolve(targetPath);
  const profileKey = opts.profile && PROFILES[opts.profile] ? opts.profile : 'shorts';

  let files = [];
  if (fs.existsSync(absTarget) && fs.statSync(absTarget).isFile()) {
    files = [absTarget];
  } else if (fs.existsSync(absTarget) && fs.statSync(absTarget).isDirectory()) {
    files = fs
      .readdirSync(absTarget)
      .filter((name) => VIDEO_EXTS.has(path.extname(name).toLowerCase()))
      .sort()
      .map((name) => path.join(absTarget, name));
  }

  const videos = files.map((file) => {
    const sheetPath = opts.sheetsDir
      ? path.join(opts.sheetsDir, `${path.basename(file, path.extname(file))}-sheet.png`)
      : null;
    return inspectVideo(file, { profile: profileKey, contactSheetPath: sheetPath });
  });

  const passCount = videos.filter((v) => v.passed).length;
  const failCount = videos.length - passCount;

  return {
    profile: profileKey,
    profileName: PROFILES[profileKey].name,
    generatedAt: new Date().toISOString(),
    total: videos.length,
    passCount,
    failCount,
    passed: videos.length > 0 && failCount === 0,
    videos,
  };
}
