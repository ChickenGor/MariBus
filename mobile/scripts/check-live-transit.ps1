# Read-only checks against the existing public backend. Responses stay in ignored dist/.
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
New-Item -ItemType Directory -Force dist | Out-Null
$targets = @(
    'https://mari-bus.vercel.app/api/stops?agency=rapid-rail-kl&q=Puchong&limit=8',
    'https://mari-bus.vercel.app/api/journeys/nearby?agency=rapid-rail-kl&from_lat=3.0332&from_lng=101.6161&to_lat=3.0487&to_lng=101.6204&departure_time=12:00&limit=4',
    'https://mari-bus.vercel.app/api/journeys/nearby?agency=rapid-bus-kl&from_lat=3.0332&from_lng=101.6161&to_lat=3.0487&to_lng=101.6204&departure_time=12:00&limit=4'
)
for ($i = 0; $i -lt $targets.Count; $i++) {
    & postman request GET $targets[$i] --timeout 25000 --no-report-events --script-post-request '@tests/live-transit.postman.cjs' --output "dist/live-transit-$i.json"
    if ($LASTEXITCODE -ne 0) { throw "Live transit check $i failed ($LASTEXITCODE)." }
}
