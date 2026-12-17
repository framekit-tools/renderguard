import path from 'node:path';
import { spawnSync } from 'node:child_process';

export const PROFILES = {
  shorts: {
    name: 'Shorts / TikTok / Reels (9:16)',
    width: 1080,
    height: 1920,
    minFps: 24,
    videoCodec: 'h264',
    audioCodec: 'aac',
    minDurationSec: 5,
    maxDurationSec: 65,
    maxBlackSec: 0.5,
    blackPixelThreshold: 0.1,
    maxSilenceSec: 2.5,
    silenceNoiseDb: -45,
    minMeanVolumeDb: -35,
    maxPeakVolumeDb: 0,
  },
  youtube: {
    name: 'YouTube Long-Form (16:9)',
    width: 1920,
    height: 1080,
    minFps: 24,
    videoCodec: 'h264',
    audioCodec: 'aac',
    minDurationSec: 15,
    maxDurationSec: 7200,
    maxBlackSec: 1.0,
    blackPixelThreshold: 0.1,
    maxSilenceSec: 3.0,
    silenceNoiseDb: -45,
    minMeanVolumeDb: -32,
    maxPeakVolumeDb: 0,
  },
  square: {
    name: 'Square Feed (1:1)',
    width: 1080,
    height: 1080,
    minFps: 24,
    videoCodec: 'h264',
    audioCodec: 'aac',
    minDurationSec: 5,
    maxDurationSec: 180,
    maxBlackSec: 0.5,
    blackPixelThreshold: 0.1,
    maxSilenceSec: 2.5,
    silenceNoiseDb: -45,
    minMeanVolumeDb: -35,
    maxPeakVolumeDb: 0,
  },
  any: {
    name: 'Universal Audio/Video QA',
    width: null,
    height: null,
    minFps: 20,
    videoCodec: 'h264',
    audioCodec: 'aac',
    minDurationSec: 1,
    maxDurationSec: 14400,
    maxBlackSec: 1.0,
    blackPixelThreshold: 0.1,
    maxSilenceSec: 3.0,
    silenceNoiseDb: -45,
    minMeanVolumeDb: -35,
    maxPeakVolumeDb: 0,
  },
};

export const AUDIO_FIX_CONFIG = {
  sampleRate: 48000,
  channels: 2,
  bitrate: '128k',
  loudnormFilter: 'loudnorm=I=-14:TP=-1:LRA=11',
};

export const METADATA_STRIP_ARGS = [
  '-movflags', '+faststart',
  '-map_metadata', '-1',
  '-fflags', '+bitexact',
  '-metadata', 'encoder=',
  '-metadata:s:v', 'encoder=',
  '-metadata:s:a', 'encoder=',
];

/**
 * Resolves a relative path strictly inside baseDir.
 * Blocks .. traversal, null/control chars, drive letters, UNC paths, and root escapes.
 *
 * @param {string} baseDir
 * @param {string} relPath
 * @returns {string}
 */
export function safeResolve(baseDir, relPath) {
  if (typeof relPath !== 'string' || relPath.trim() === '') {
    throw new Error('Invalid path: must be a non-empty string');
  }
  if (/[\x00-\x1f]/.test(relPath)) {
    throw new Error('Invalid path: contains control characters');
  }
  if (/^[a-zA-Z]:/.test(relPath) || relPath.startsWith('\\\\') || relPath.startsWith('//') || path.isAbsolute(relPath)) {
    throw new Error(`Security violation: absolute/drive/UNC path blocked (${relPath})`);
  }

  const normalizedRel = relPath.replace(/\\/g, '/');
  const segments = normalizedRel.split('/');
  if (segments.some((s) => s === '..')) {
    throw new Error(`Security violation: parent traversal blocked (${relPath})`);
  }

  const absBase = path.resolve(baseDir);
  const resolved = path.resolve(absBase, relPath);
  const relFromBase = path.relative(absBase, resolved);

  if (!relFromBase || relFromBase.startsWith('..') || path.isAbsolute(relFromBase)) {
    throw new Error(`Security violation: path escapes sandbox (${relPath})`);
  }

  return resolved;
}

let cachedQsv = null;

/**
 * Probes Intel QSV availability and returns encoder + fallback args.
 * @param {{ preferSoftware?: boolean }} [opts]
 */
export function detectEncoder(opts = {}) {
  const softwareArgs = ['-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p'];
  const qsvArgs = ['-c:v', 'h264_qsv', '-preset', 'medium', '-global_quality', '18', '-pix_fmt', 'nv12'];

  if (opts.preferSoftware) {
    return { encoder: 'libx264', hardware: false, args: softwareArgs, fallbackArgs: softwareArgs };
  }

  if (cachedQsv === null) {
    const res = spawnSync(
      'ffmpeg',
      [
        '-y', '-v', 'error',
        '-f', 'lavfi', '-i', 'color=c=black:s=640x360:r=30:d=0.1',
        '-c:v', 'h264_qsv', '-preset', 'medium', '-global_quality', '18', '-pix_fmt', 'nv12',
        '-f', 'null', '-',
      ],
      { encoding: 'utf8', timeout: 10000 }
    );
    cachedQsv = res.status === 0;
  }

  if (cachedQsv) {
    return { encoder: 'h264_qsv', hardware: true, args: qsvArgs, fallbackArgs: softwareArgs };
  }
  return { encoder: 'libx264', hardware: false, args: softwareArgs, fallbackArgs: softwareArgs };
}
