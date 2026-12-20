$ErrorActionPreference = 'Stop'

$edgeCandidates = @(
  "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"
)
$edgePath = $edgeCandidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
if (-not $edgePath) { throw 'Microsoft Edge was not found.' }

$url = 'http://localhost:3000'
for ($attempt = 0; $attempt -lt 60; $attempt++) {
  try {
    $response = Invoke-WebRequest -Uri "$url/api/health" -UseBasicParsing -TimeoutSec 2
    if ($response.StatusCode -eq 200) { break }
  } catch { Start-Sleep -Seconds 2 }
}

Start-Process -FilePath $edgePath -ArgumentList "--app=$url"
