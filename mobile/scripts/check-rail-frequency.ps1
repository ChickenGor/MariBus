param([string]$BaseUrl = 'http://127.0.0.1:5057')
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$query = '/api/journeys/nearby?agency=rapid-rail-kl&from_lat=3.033194&from_lng=101.616057&to_lat=3.048101&to_lng=101.62095&date=2026-12-08&departure_time=12:00&limit=4'
& postman request GET ($BaseUrl.TrimEnd('/') + $query) --timeout 25000 --no-report-events --script-post-request '@tests/rail-frequency.postman.cjs' --output dist/rail-frequency-http.json
if ($LASTEXITCODE -ne 0) { throw 'Rail frequency contract check failed.' }
