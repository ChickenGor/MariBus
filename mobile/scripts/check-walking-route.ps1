param([string]$BaseUrl='http://127.0.0.1:5076')
$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '..')
# These fixture coordinates deliberately avoid contributed paths. Configure a
# pedestrian provider before targeting a real backend; nothing is deployed here.
& postman request GET ($BaseUrl.TrimEnd('/')+'/api/walking-route?from_lat=3.2&from_lon=101.9&to_lat=3.201&to_lon=101.901') --timeout 25000 --no-report-events --script-post-request '@tests/walking-route.postman.cjs' --output dist/walking-route-http.json
if($LASTEXITCODE -ne 0){throw 'Walking HTTP contract check failed.'}
