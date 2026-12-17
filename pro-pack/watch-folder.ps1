param(
  [string]$WatchDir = ".\renders",
  [string]$Profile = "shorts",
  [string]$ReportDir = ".\qa-reports",
  [int]$PollSeconds = 10
)

$seen = @{}
New-Item -ItemType Directory -Force -Path $ReportDir | Out-Null
Write-Host "[RenderGuard Watch] Monitoring $WatchDir (profile=$Profile)..."

while ($true) {
  if (Test-Path -LiteralPath $WatchDir) {
    $files = Get-ChildItem -LiteralPath $WatchDir -File -Include *.mp4,*.mov,*.mkv,*.webm
    foreach ($f in $files) {
      $key = "$($f.FullName)|$($f.LastWriteTimeUtc.Ticks)|$($f.Length)"
      if (-not $seen.ContainsKey($key)) {
        $seen[$key] = $true
        $outHtml = Join-Path $ReportDir "$($f.BaseName)-qa.html"
        Write-Host "[RenderGuard Watch] Checking $($f.Name)..."
        node .\src\cli.mjs check $f.FullName --profile $Profile --out $outHtml
        if ($LASTEXITCODE -eq 0) {
          Write-Host "[PASS] $($f.Name) -> $outHtml" -ForegroundColor Green
        } else {
          Write-Host "[FAIL] $($f.Name) -> see $outHtml" -ForegroundColor Red
        }
      }
    }
  }
  Start-Sleep -Seconds $PollSeconds
}
