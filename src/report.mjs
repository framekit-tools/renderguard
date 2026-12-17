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
  const statusColor = batchReport.passed ? '#10B981' : '#EF4444';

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
  body { margin:0; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; background:#090D16; color:#E5E7EB; padding:32px; }
  .wrap { max-width:1120px; margin:0 auto; }
  .head { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:16px; border-bottom:1px solid #1F2937; padding-bottom:20px; margin-bottom:24px; }
  h1 { margin:0; font-size:24px; letter-spacing:-0.02em; }
  .sub { color:#9CA3AF; font-size:14px; margin-top:4px; }
  .pill { padding:8px 14px; border-radius:999px; font-weight:700; font-size:13px; background:${statusColor}22; color:${statusColor}; border:1px solid ${statusColor}66; }
  .kpis { display:grid; grid-template-columns:repeat(auto-fit,minmax(180px,1fr)); gap:14px; margin-bottom:24px; }
  .card { background:#111827; border:1px solid #1F2937; border-radius:12px; padding:16px; }
  .k-label { font-size:12px; color:#9CA3AF; text-transform:uppercase; letter-spacing:0.06em; }
  .k-val { font-size:24px; font-weight:700; margin-top:6px; }
  table { width:100%; border-collapse:collapse; background:#111827; border:1px solid #1F2937; border-radius:12px; overflow:hidden; font-size:13px; }
  th, td { text-align:left; padding:12px 14px; border-bottom:1px solid #1F2937; vertical-align:top; }
  th { background:#0F172A; color:#9CA3AF; font-weight:600; text-transform:uppercase; font-size:11px; letter-spacing:0.05em; }
  .badge { display:inline-block; padding:3px 9px; border-radius:999px; font-size:11px; font-weight:700; }
  .pass { background:#10B98122; color:#34D399; border:1px solid #10B98155; }
  .fail { background:#EF444422; color:#F87171; border:1px solid #EF444455; }
  .ok-text { color:#34D399; }
  .issues { margin:0; padding-left:18px; color:#FCA5A5; }
  .hints { margin-top:8px; font-size:12px; color:#93C5FD; }
  code { background:#0B1220; padding:2px 6px; border-radius:4px; }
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
      <div class="card"><div class="k-label">Passed</div><div class="k-val" style="color:#34D399">${batchReport.passCount}</div></div>
      <div class="card"><div class="k-label">Failed</div><div class="k-val" style="color:${batchReport.failCount ? '#F87171' : '#9CA3AF'}">${batchReport.failCount}</div></div>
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
