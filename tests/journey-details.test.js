const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { chromium } = require('@playwright/test');
const html = fs.readFileSync('index.html','utf8');
const source = (name,next) => html.slice(html.indexOf(`        function ${name}(`),html.indexOf(`        function ${next}(`));
const ctx = { Intl,Date, google:{ maps:{ TravelMode:{ WALKING:'WALKING',TRANSIT:'TRANSIT' } } },
    escapeHtml:s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),
    formatJourneyDuration:minutes=>`${Math.ceil(minutes)} min`, iconSvg:()=>'<svg></svg>',
    googleTransitVehicleMode:()=>({icon:'bus',label:'bus'}), googleTransitLineColor:()=>'#ffff00',
    safeRouteColor:()=> '#ffff00', renderJourneyStopList:()=>'', stopBoundaryIndex:()=>-1,
    document:{ getElementById:()=>({value:'rapid-bus-kl'}) },
};
vm.createContext(ctx);
// Extract individual small functions without depending on their position among unrelated functions.
const seconds = html.match(/        function gtfsClientSeconds\(value\) \{[\s\S]*?\n        \}/)[0];
vm.runInContext(seconds + source('googleTransitVehicleMode','googleDirectionsLocation') + source('formatScheduleTime','isPavilionShuttle') + source('googleTransitSummarySteps','compactTransitStepSequence') + source('localJourneyWalkMinutes','mountRouteSelectionAction') + source('localJourneyWaitSeconds','formatScheduleTime') + source('journeyBadgeHtml','showGoogleTransitJourneyDetails'),ctx);
assert.match(ctx.journeyBadgeHtml('SmartSJ02','#ffff00'), /color:#000000/);
assert.match(ctx.journeyBadgeHtml('<bad>','invalid;style'), /background:#475569/);
assert.ok(!ctx.journeyBadgeHtml('<bad>','#ffff00').includes('<bad>'), 'provider names are escaped');
const walk = value=>({travel_mode:'WALKING',duration:{value}});
const ride = (departure,arrival)=>({travel_mode:'TRANSIT',duration:{value:720,text:'12 min'},transit:{
    line:{short_name:'SmartSJ02',vehicle:{type:'BUS'}},departure_stop:{name:'LRT Pusat Bandar Puchong'},arrival_stop:{name:'Sunway Pyramid'},
    departure_time:{value:new Date(departure),text:'12:30 am'},arrival_time:{value:new Date(arrival),text:'12:42 am'},headsign:'LRT SS18',num_stops:5,
}});
const route = {legs:[{duration:{text:'56 min'},departure_time:{value:new Date('2026-12-07T15:46:00Z')},steps:[walk(960),ride('2026-12-07T16:30:00Z','2026-12-07T16:42:00Z')]}]};
assert.equal(ctx.journeyWaitingSeconds(route,1),1680,'28-minute scheduled wait across midnight');
const transfer = {legs:[{steps:[ride('2026-12-07T15:30:00Z','2026-12-07T16:00:00Z'),walk(300),ride('2026-12-07T16:12:00Z','2026-12-07T16:30:00Z')]}]};
assert.equal(ctx.journeyWaitingSeconds(transfer,2),420,'transfer wait subtracts connecting walk');
assert.equal(ctx.journeyWaitingSeconds({legs:[{steps:[walk(60),ride('2026-12-07T16:30:00Z','2026-12-07T16:42:00Z')]}]},1),null,'unknown start does not fabricate wait');
assert.equal(ctx.journeyWaitHtml(null),'');
assert.equal(ctx.journeyWaitHtml(-60),'');
assert.equal(ctx.localJourneyWaitSeconds({legs:[{arrival_time:'24:00:00'},{departure_time:'24:12:00'}],transferWalk:{legs:[{duration:{value:300}}]}},1),420);
assert.equal(ctx.localJourneyWaitSeconds({},0),null);
const timeline = ctx.googleJourneyFlowHtml(route,3);
assert.match(timeline,/Wait about 28 min/);
assert.match(timeline,/Board Bus/);
assert.match(timeline,/Get off at Sunway Pyramid/);
assert.match(timeline,/Towards LRT SS18/);
assert.ok(!timeline.includes('>GO<'));
const railStep = ride('2026-12-07T16:30:00Z','2026-12-07T16:42:00Z');
railStep.transit.line = {short_name:'SPL',vehicle:{type:'METRO_RAIL'}};
assert.match(ctx.googleJourneyFlowHtml({legs:[{steps:[railStep]}]},0),/Board MRT\/LRT/);
const walkingOnly = ctx.googleJourneyFlowHtml({legs:[{steps:[walk(180)],duration:{text:'3 min'}}]},0);
assert.ok(!walkingOnly.includes('Board '));
assert.ok(!walkingOnly.includes('Wait about'));
const local = ctx.localJourneyFlowHtml({route_short_name:'SmartSJ02',departure_time:'24:30:00',arrival_time:'24:42:00',wait_minutes:28,from_stop:{distance_m:780},to_stop:{distance_m:0},total_minutes:50},[]);
assert.match(local,/SmartSJ02/);
assert.match(local,/Wait about 28 min/);
assert.ok(!local.includes('undefined'));
const styles = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m=>m[1]).join('\n');
(async()=>{
    const browser=await chromium.launch({headless:true});
    try {
        for(const width of [320,360,430]) for(const dark of [false,true]) {
            const page=await browser.newPage({viewport:{width,height:800}});
            await page.setContent(`<style>${styles}</style><body class="${dark?'dark-mode':''}"><div id="bottom-sheet" class="detail-mode sheet-half journey-itinerary" style="display:flex;height:60dvh"><section id="transit-panel" class="open"><div id="panel-content">${timeline.repeat(3)}</div></section></div></body>`);
            await page.addScriptTag({content:source('mountJourneyNavigationAction','googleJourneyFlowHtml')});
            await page.evaluate(()=>{
                window.started=[];window.startGuidedJourney=index=>started.push([index,window.__mariBusGoogleTransitResponse.id]);
                mountJourneyNavigationAction({id:'selected'},3);
                window.__mariBusGoogleTransitResponse={id:'stale'};
            });
            const bounds=await page.evaluate(()=>{
                const button=document.querySelector('.journey-navigation-action button').getBoundingClientRect();
                const content=document.querySelector('#panel-content');
                return {bottom:button.bottom,right:button.right,height:button.height,scrolls:content.scrollHeight>content.clientHeight};
            });
            assert.ok(bounds.bottom<=800 && bounds.right<=width && bounds.height>=52 && bounds.scrolls,'start stays visible above scrolling itinerary');
            await page.locator('.journey-navigation-action button').click();
            assert.deepEqual(await page.evaluate(()=>started),[[3,'selected']],'starts exactly the displayed itinerary');
            await page.close();
        }
        console.log('Journey details timing, contrast, selected start and theme layouts passed');
    }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
