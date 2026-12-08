param([string]$BaseUrl='https://mari-bus.vercel.app')
$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '..')
& postman request GET ($BaseUrl.TrimEnd('/')+'/api/routes/PH?agency=rapid-rail-kl&trip_id=SPL_MonFri_0') --timeout 25000 --no-report-events --script-post-request '@tests/selected-route.postman.cjs' --output dist/selected-route-http.json
if($LASTEXITCODE -ne 0){throw 'Selected route HTTP contract check failed.'}
