const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
const compile=p=>ts.transpileModule(fs.readFileSync(p,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
const j={exports:{},URL,URLSearchParams};vm.runInNewContext(compile('lib/journeys.ts'),j);
const ctx={exports:{},URL,URLSearchParams,require:()=>j.exports};vm.runInNewContext(compile('lib/google-place-picker.ts'),ctx);
const {pickerUrl,pickerSelection}=ctx.exports,now=Date.now();
const url=pickerUrl({query:'Mall <script> & cafe',requestId:'r1',field:'to'},'https://example.com');
assert.equal(new URL(url).searchParams.get('q'),'Mall <script> & cafe');
const payload={type:'google-place',requestId:'r1',id:'ChIJ_fixture_mall',name:'My mall',lat:3.044,lng:101.62};
const read=(body=payload,origin=url,request='r1')=>pickerSelection(JSON.stringify(body),origin,url,request,now);
const p=read();assert.equal(p.source,'google-ui-kit');assert.equal(p.name,'My mall');assert.equal(p.expiresAt,now+30*86400000);
assert.equal(read(payload,'https://untrusted.example'),null);assert.equal(read(payload,url,'r2'),null);
assert.equal(read({...payload,lat:NaN}),null);assert.equal(read({...payload,lng:181}),null);assert.equal(read({...payload,name:''}),null);
assert.equal(read({...payload,id:'<script>'}),null);assert.equal(pickerSelection('x'.repeat(5000),url,url,'r1'),null);
assert.equal(j.exports.restorePlaces(JSON.stringify([p])).length,1);
assert.equal(j.exports.restorePlaces(JSON.stringify([{...p,expiresAt:now-1}])).length,0);
console.log('Google place bridge checks passed: trusted origin, session, bounds, payload, safe query URL and cache expiry');

assert.ok(read(payload,new URL(url).origin),'modern Android origin-only bridge accepted');assert.ok(read(payload,new URL(url).origin+'/'),'origin with trailing slash accepted');assert.equal(read(payload,new URL(url).origin+'/another-page'),null);assert.equal(read(payload,'https://example.com.attacker.test'),null);assert.equal(read(payload,new URL(url).origin+'/?different=1'),null);
