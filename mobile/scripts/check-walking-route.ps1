param([string]$BaseUrl='http://127.0.0.1:5076')
$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '..')
# Puchong bridge endpoints: a real pedestrian-provider response was checked here.
# On a live backend this consumes provider quota; local fixtures are also supported.
& postman request GET ($BaseUrl.TrimEnd('/')+'/api/walking-route?from_lat=3.032461&from_lon=101.616789&to_lat=3.034209&to_lon=101.61559') --timeout 25000 --no-report-events --script-post-request '@tests/walking-route.postman.cjs' --output dist/walking-route-http.json
if($LASTEXITCODE -ne 0){throw 'Walking HTTP contract check failed.'}
