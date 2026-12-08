param([string]$BaseUrl='http://127.0.0.1:5078')
$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '..')
# Fetches the static page only. It does not execute Google SDK calls.
& postman request GET ($BaseUrl.TrimEnd('/')+'/static/google-place-picker.html') --timeout 20000 --no-report-events --script-post-request '@tests/google-picker-page.postman.cjs' --output dist/google-picker-page-http.json
if($LASTEXITCODE -ne 0){throw 'Google picker page check failed.'}
