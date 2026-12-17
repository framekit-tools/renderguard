import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { AUDIO_FIX_CONFIG, METADATA_STRIP_ARGS, PROFILES, detectEncoder } from './profiles.mjs';

/**
 * Repairs loudness (-14 LUFS), codecs (h264+aac 48kHz stereo), metadata,
 * and optional profile resolution/scaling on a video file.
 *
 * @param {string} inputPath
 * @param {string} outputPath
 * @param {{ profile?: string, preferSoftware?: boolean }} [opts]
 * @returns {{ ok: boolean, outputPath: string, encoder: string }}
 */
export function fixVideo(inputPath, outputPath, opts = {}) {
  const absIn = path.resolve(inputPath);
  const absOut = path.resolve(outputPath);

  if (!fs.existsSync(absIn) || !fs.statSync(absIn).isFile()) {
    throw new Error(`Input video not found: ${path.basename(absIn)}`);
  }

  const profileKey = opts.profile && PROFILES[opts.profile] ? opts.profile : 'shorts';
  const rules = PROFILES[profileKey];
  fs.mkdirSync(path.dirname(absOut), { recursive: true });

  const encoderInfo = detectEncoder({ preferSoftware: Boolean(opts.preferSoftware) });
  const vfParts = [];
  if (rules.width && rules.height) {
    vfParts.push(
      `scale=${rules.width}:${rules.height}:force_original_aspect_ratio=decrease`,
      `pad=${rules.width}:${rules.height}:(ow-iw)/2:(oh-ih)/2:color=black`,
      'setsar=1'
    );
  }
  vfParts.push(`fps=${Math.max(30, rules.minFps)}`);

  const runEncode = (encArgs) =>
    spawnSync(
      'ffmpeg',
      [
        '-y', '-v', 'error',
        '-i', absIn,
        '-vf', vfParts.join(','),
        '-af', AUDIO_FIX_CONFIG.loudnormFilter,
        ...encArgs,
        '-c:a', 'aac',
        '-b:a', AUDIO_FIX_CONFIG.bitrate,
        '-ar', String(AUDIO_FIX_CONFIG.sampleRate),
        '-ac', String(AUDIO_FIX_CONFIG.channels),
        ...METADATA_STRIP_ARGS,
        absOut,
      ],
      { encoding: 'utf8', timeout: 120000 }
    );

  let usedEncoder = encoderInfo.encoder;
  let res = runEncode(encoderInfo.args);
  if (res.status !== 0 && encoderInfo.hardware) {
    usedEncoder = 'libx264';
    res = runEncode(encoderInfo.fallbackArgs);
  }

  if (res.status !== 0) {
    throw new Error(`RenderGuard fix failed: ${(res.stderr || '').trim() || 'unknown ffmpeg error'}`);
  }

  return {
    ok: true,
    outputPath: absOut,
    encoder: usedEncoder,
  };
}
