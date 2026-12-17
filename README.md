# RenderGuard

Local-first video pipeline QA CLI. Catch black frames, dead audio, loudness drift, wrong aspect ratios, and broken codecs **before** you upload.

- **$0/mo, zero cloud uploads:** runs 100% locally on Node.js + FFmpeg.
- **Zero npm dependencies:** fast install, zero supply-chain bloat.
- **CI-ready exit codes:** `0` = all pass, `1` = defects found.

## Quick Start

```bash
# Check a single video or folder (Shorts / TikTok / Reels 9:16)
node src/cli.mjs check ./videos --profile shorts --out ./qa-report.html

# Check 16:9 YouTube long-form
node src/cli.mjs check ./episode.mp4 --profile youtube

# Auto-fix loudness (-14 LUFS), codecs (H.264 + AAC 48kHz), and resolution
node src/cli.mjs fix ./broken.mp4 --profile shorts --out ./fixed.mp4
```

## Built-in Profiles

| Profile | Resolution | Min FPS | Codecs | Duration | Black / Silence Limits |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `shorts` | `1080x1920` | `24` | `h264 + aac` | `5s – 65s` | `<= 0.5s` / `<= 2.5s` |
| `youtube` | `1920x1080` | `24` | `h264 + aac` | `15s – 2h` | `<= 1.0s` / `<= 3.0s` |
| `square` | `1080x1080` | `24` | `h264 + aac` | `5s – 3m` | `<= 0.5s` / `<= 2.5s` |
| `any` | Any | `20` | `h264 + aac` | `1s – 4h` | `<= 1.0s` / `<= 3.0s` |

## RenderGuard Pro Pack ($19)
Includes ready-to-drop GitHub Actions workflow, Windows auto-watch folder daemon, and batch repair presets (`pro-pack/`).

- **Get RenderGuard Pro ($19):** [Get on itch.io](https://framekit.itch.io/renderguard-pro)
- **Free Companion Tool:** [SafeZoneCheck 9:16 Browser Tester](https://framekit-tools.github.io/safezone-check/) · [SafeZoneCheck Pro ($12)](https://framekit.itch.io/safezone-check-pro)
- **All FrameKit Tools:** https://framekit.itch.io/
