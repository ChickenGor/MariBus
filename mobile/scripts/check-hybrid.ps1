param([string]$BaseUrl='https://mari-bus.vercel.app')
$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$payload=@{origin=@{lat=3.03344;lng=101.61619};destination=@{lat=3.073588;lng=101.605895};travel_mode='TRANSIT';transit_time=(Get-Date).ToUniversalTime().AddMinutes(20).ToString('o');transit_time_mode='depart_at'}|ConvertTo-Json -Compress
$payload|Set-Content -Encoding utf8 dist/hybrid-request.json
$env:MARIBUS_HYBRID_BASE=$BaseUrl.TrimEnd('/')
@'
import os,subprocess
from pathlib import Path
body=Path('dist/hybrid-request.json').read_text(encoding='utf-8-sig').strip()
raise SystemExit(subprocess.call(['postman','request','POST',os.environ['MARIBUS_HYBRID_BASE']+'/api/directions','--header','Content-Type:application/json','--body',body,'--timeout','20000','--no-report-events','--script-post-request','@tests/hybrid.postman.cjs','--output','dist/hybrid-http.json','--silent']))
'@ | python
if($LASTEXITCODE -ne 0){throw 'Hybrid HTTP check failed.'}
