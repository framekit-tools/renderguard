function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Generates a self-contained dark-editorial HTML QA report.
 * Zero external links, zero local user paths.
 *
 * @param {object} batchReport
 * @returns {string}
 */
export function generateHtmlReport(batchReport) {
  const statusText = batchReport.passed ? 'ALL CHECKS PASSED' : 'QA ACTION REQUIRED';
  const statusColor = batchReport.passed ? '#C6F135' : '#FF3B30';

  const rows = (batchReport.videos || [])
    .map((v) => {
      const m = v.metrics || {};
      const badge = v.passed
        ? '<span class="badge pass">PASS</span>'
        : '<span class="badge fail">FAIL</span>';
      const issues = v.failures?.length
        ? `<ul class="issues">${v.failures.map((f) => `<li>${escapeHtml(f)}</li>`).join('')}</ul>`
        : '<span class="ok-text">Ready for upload</span>';
      const hints = v.fixHints?.length
        ? `<div class="hints">${v.fixHints.map((h) => `<code>${escapeHtml(h)}</code>`).join('<br>')}</div>`
        : '';

      return `
      <tr>
        <td><strong>${escapeHtml(v.file)}</strong></td>
        <td>${badge}</td>
        <td>${m.width || 0}x${m.height || 0} @ ${m.fps || 0}fps</td>
        <td>${escapeHtml(m.videoCodec || '-')}+${escapeHtml(m.audioCodec || '-')}</td>
        <td>${m.durationSec ?? 0}s</td>
        <td>${m.maxBlackSec ?? 0}s / ${m.maxSilenceSec ?? 0}s</td>
        <td>${m.meanVolumeDb !== null && m.meanVolumeDb !== undefined ? `${m.meanVolumeDb} dB` : 'n/a'}</td>
        <td>${issues}${hints}</td>
      </tr>`;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>RenderGuard QA Report — ${escapeHtml(batchReport.profileName || batchReport.profile)}</title>
<style>
  :root { color-scheme: dark; }
  body { margin:0; font-family:'Inter',system-ui,-apple-system,sans-serif; background:#0D0D0C; color:#F2EFE9; padding:28px; }
  .wrap { max-width:1160px; margin:0 auto; }
  .head { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:16px; border-bottom:1px solid #272622; padding-bottom:18px; margin-bottom:22px; }
  h1 { margin:0; font-size:22px; letter-spacing:0.02em; }
  .sub { color:#9B968B; font-family:'IBM Plex Mono',ui-monospace,monospace; font-size:12px; margin-top:5px; }
  .pill { padding:6px 12px; border-radius:4px; font-family:'IBM Plex Mono',ui-monospace,monospace; font-weight:600; font-size:12px; letter-spacing:0.06em; background:${statusColor}18; color:${statusColor}; border:1px solid ${statusColor}55; }
  .kpis { display:grid; grid-template-columns:repeat(auto-fit,minmax(180px,1fr)); gap:12px; margin-bottom:22px; }
  .card { background:#151513; border:1px solid #272622; border-radius:4px; padding:14px 16px; }
  .k-label { font-family:'IBM Plex Mono',ui-monospace,monospace; font-size:11px; color:#9B968B; text-transform:uppercase; letter-spacing:0.08em; }
  .k-val { font-family:'IBM Plex Mono',ui-monospace,monospace; font-variant-numeric:tabular-nums; font-size:24px; font-weight:600; margin-top:6px; }
  table { width:100%; border-collapse:collapse; background:#151513; border:1px solid #272622; border-radius:4px; overflow:hidden; font-size:13px; }
  th, td { text-align:left; padding:11px 14px; border-bottom:1px solid #272622; vertical-align:top; font-variant-numeric:tabular-nums; }
  th { background:#0D0D0C; color:#9B968B; font-family:'IBM Plex Mono',ui-monospace,monospace; font-weight:600; text-transform:uppercase; font-size:11px; letter-spacing:0.06em; }
  .badge { display:inline-block; padding:2px 8px; border-radius:3px; font-family:'IBM Plex Mono',ui-monospace,monospace; font-size:11px; font-weight:600; }
  .pass { background:#C6F13518; color:#C6F135; border:1px solid #C6F13555; }
  .fail { background:#FF3B3018; color:#FF6961; border:1px solid #FF3B3055; }
  .ok-text { color:#C6F135; font-family:'IBM Plex Mono',ui-monospace,monospace; font-size:12px; }
  .issues { margin:0; padding-left:18px; color:#FFB3AE; }
  .hints { margin-top:8px; font-size:12px; color:#FF9A76; }
  code { background:#0D0D0C; border:1px solid #272622; padding:2px 6px; border-radius:3px; font-family:'IBM Plex Mono',ui-monospace,monospace; }
</style>
</head>
<body>
  <div class="wrap">
    <div class="head">
      <div>
        <h1>RenderGuard QA Report</h1>
        <div class="sub">Profile: ${escapeHtml(batchReport.profileName || batchReport.profile)} • Generated ${escapeHtml(batchReport.generatedAt)}</div>
      </div>
      <div class="pill">${statusText}</div>
    </div>

    <div class="kpis">
      <div class="card"><div class="k-label">Total Videos</div><div class="k-val">${batchReport.total}</div></div>
      <div class="card"><div class="k-label">Passed</div><div class="k-val" style="color:#C6F135">${batchReport.passCount}</div></div>
      <div class="card"><div class="k-label">Failed</div><div class="k-val" style="color:${batchReport.failCount ? '#FF3B30' : '#9B968B'}">${batchReport.failCount}</div></div>
    </div>

    <table>
      <thead>
        <tr>
          <th>File</th>
          <th>Status</th>
          <th>Video</th>
          <th>Codecs</th>
          <th>Duration</th>
          <th>Black / Silence</th>
          <th>Mean Loudness</th>
          <th>Findings &amp; Fix</th>
        </tr>
      </thead>
      <tbody>
        ${rows}
      </tbody>
    </table>
  </div>
</body>
</html>
`;
}
