const fs=require('node:fs'),path=require('node:path'),{createRequire}=require('node:module');
const {chromium}=createRequire(path.resolve(__dirname,'../../package.json'))('@playwright/test');
if(!process.argv.includes('--live')){console.log('Use --live to verify the real Google component; this consumes Google search quota.');process.exit(0);}
(async()=>{const browser=await chromium.launch({headless:true});try{for(const theme of ['light','dark']){
 const page=await browser.newPage({viewport:{width:390,height:600},deviceScaleFactor:2});
 await page.route('**/static/google-place-picker.html*',r=>r.fulfill({contentType:'text/html',body:fs.readFileSync('../static/google-place-picker.html','utf8')}));
 await page.route('**/static/google-place-picker.js',r=>r.fulfill({contentType:'text/javascript',body:fs.readFileSync('../static/google-place-picker.js','utf8')}));
 await page.goto(`https://mari-bus.vercel.app/static/google-place-picker.html?inline=1&q=PFCC&request=style-check&theme=${theme}`);
 await page.waitForFunction(()=>document.querySelector('gmp-place-search')?.places?.length>0,null,{timeout:25000});await page.evaluate(()=>document.fonts.ready);
 const host=page.locator('gmp-place-search');const style=await host.evaluate(el=>({border:getComputedStyle(el).borderWidth,radius:getComputedStyle(el).borderRadius,attribution:el.getAttribute('attribution-position'),font:getComputedStyle(el).getPropertyValue('--gmp-mat-font-family')}));
 if(style.border!=='0px'||style.radius!=='0px'||style.attribution!=='bottom'||!style.font.includes('JetBrainsMono'))throw Error('Search remains a separate styled card: '+JSON.stringify(style));
 if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1))throw Error('Horizontal overflow');
 await page.screenshot({path:`dist/integrated-google-${theme}.png`,fullPage:true});
 await page.evaluate(()=>{
  const main=document.querySelector('main');document.body.style.background=document.documentElement.classList.contains('dark')?'#101310':'#F7F8F4';
  main.style.cssText='margin:16px;padding:14px;border:1px solid var(--search-line);border-radius:20px;background:var(--search-bg)';
  const header=document.createElement('div');header.style.cssText='display:flex;justify-content:space-between;align-items:center;margin-bottom:18px';
  const title=document.createElement('span');title.textContent='From';const done=document.createElement('button');done.textContent='Done';done.style.cssText='background:var(--search-bg);color:var(--search-ink);border-color:var(--search-line);font-family:JetBrainsMono';header.append(title,done);
  const field=document.createElement('div');field.textContent='PFCC';field.style.cssText='font:18px JetBrainsMono;padding:12px 0 16px;margin-bottom:6px;border-bottom:2px solid #739900';
  main.prepend(header,field);
 });
 await page.screenshot({path:`dist/integrated-card-${theme}.png`,fullPage:true});
console.log(theme,style);await page.close();
 }}finally{await browser.close();}})().then(()=>process.exit(0)).catch(e=>{console.error(e.message);process.exit(1)});
