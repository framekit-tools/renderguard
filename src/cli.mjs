#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PROFILES } from './profiles.mjs';
import { inspectBatch } from './inspector.mjs';
import { fixVideo } from './fixer.mjs';
import { generateHtmlReport } from './report.mjs';

function printHelp() {
  console.log(`RenderGuard CLI — Local Video QA & Auto-Fixer

Usage:
  renderguard check <file-or-dir> [--profile shorts|youtube|square|any] [--out <report.html>] [--json <report.json>] [--sheets]
  renderguard fix <file> --out <fixed.mp4> [--profile shorts|youtube|square|any] [--software]
  renderguard profiles
`);
}

function parseArgs(argv) {
  const positional = [];
  const flags = {
    profile: 'shorts',
    out: null,
    json: null,
    sheets: false,
    software: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--profile' && argv[i + 1]) {
      flags.profile = argv[++i];
    } else if (a === '--out' && argv[i + 1]) {
      flags.out = argv[++i];
    } else if (a === '--json' && argv[i + 1]) {
      flags.json = argv[++i];
    } else if (a === '--sheets') {
      flags.sheets = true;
    } else if (a === '--software') {
      flags.software = true;
    } else if (a === '-h' || a === '--help') {
      flags.help = true;
    } else if (a.startsWith('--')) {
      throw new Error(`Unknown flag: ${a}`);
    } else {
      positional.push(a);
    }
  }
  return { positional, flags };
}

function cmdProfiles() {
  for (const [key, p] of Object.entries(PROFILES)) {
    const dim = p.width ? `${p.width}x${p.height}` : 'any';
    console.log(`${key.padEnd(10)} ${dim.padEnd(12)} ${p.name}`);
  }
  return 0;
}

function cmdCheck(target, flags) {
  if (!target) {
    console.error('Usage: renderguard check <file-or-dir> [--profile shorts|youtube|square|any]');
    return 1;
  }
  if (!PROFILES[flags.profile]) {
    console.error(`Unknown profile "${flags.profile}". Valid: ${Object.keys(PROFILES).join(', ')}`);
    return 1;
  }

  const absTarget = path.resolve(target);
  const sheetsDir = flags.sheets ? path.join(path.dirname(absTarget), 'qa-sheets') : null;
  const report = inspectBatch(absTarget, { profile: flags.profile, sheetsDir });

  if (report.total === 0) {
    console.error(`[renderguard] No video files found at: ${target}`);
    return 1;
  }

  for (const v of report.videos) {
    const tag = v.passed ? 'PASS' : 'FAIL';
    const m = v.metrics;
    const summary = m
      ? `${m.width}x${m.height}@${m.fps}fps ${m.durationSec}s black=${m.maxBlackSec}s silence=${m.maxSilenceSec}s vol=${m.meanVolumeDb ?? 'n/a'}dB`
      : 'unreadable';
    console.log(`[${tag}] ${v.file} — ${summary}`);
    for (const f of v.failures || []) {
      console.error(`       -> ${f}`);
    }
  }

  if (flags.out) {
    const htmlPath = path.resolve(flags.out);
    fs.mkdirSync(path.dirname(htmlPath), { recursive: true });
    fs.writeFileSync(htmlPath, generateHtmlReport(report), 'utf8');
    console.log(`[renderguard] HTML report: ${htmlPath}`);
  }

  if (flags.json) {
    const jsonPath = path.resolve(flags.json);
    fs.mkdirSync(path.dirname(jsonPath), { recursive: true });
    fs.writeFileSync(jsonPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    console.log(`[renderguard] JSON report: ${jsonPath}`);
  }

  return report.passed ? 0 : 1;
}

function cmdFix(inputFile, flags) {
  if (!inputFile || !flags.out) {
    console.error('Usage: renderguard fix <file> --out <fixed.mp4> [--profile shorts|youtube|square|any]');
    return 1;
  }
  const res = fixVideo(inputFile, flags.out, {
    profile: flags.profile,
    preferSoftware: flags.software,
  });
  console.log(`[renderguard] Fixed (${res.encoder}) -> ${res.outputPath}`);
  return 0;
}

export function runCli(argv = process.argv.slice(2)) {
  const [command, ...rest] = argv;
  if (!command || command === '-h' || command === '--help') {
    printHelp();
    return 0;
  }
  const { positional, flags } = parseArgs(rest);
  if (flags.help) {
    printHelp();
    return 0;
  }

  switch (command) {
    case 'profiles':
      return cmdProfiles();
    case 'check':
      return cmdCheck(positional[0], flags);
    case 'fix':
      return cmdFix(positional[0], flags);
    default:
      console.error(`Unknown command: ${command}`);
      printHelp();
      return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exitCode = runCli();
  } catch (err) {
    console.error(`[renderguard] Error: ${err.message}`);
    process.exitCode = 1;
  }
}
