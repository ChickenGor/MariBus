const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { chromium } = require('@playwright/test');
const html = fs.readFileSync('index.html', 'utf8');
function source(name, next) { return html.slice(html.indexOf(`        function ${name}(`), html.indexOf(`        function ${next}(`)); }
const ctx = { Intl, Date, google:{ maps:{ TravelMode:{ TRANSIT:'TRANSIT', WALKING:'WALKING' } } },
    gtfsClientSeconds:value => { const [h,m,s=0] = String(value).split(':').map(Number); return h*3600+m*60+s; },
    formatJourneyDuration:minutes => `${Math.ceil(minutes)} min`,
};
vm.createContext(ctx);
vm.runInContext(source('formatScheduleTime','isPavilionShuttle') + source('googleTransitSummarySteps','compactTransitStepSequence') + source('localJourneyWalkMinutes','mountRouteSelectionAction'), ctx);
assert.deepEqual(Array.from(ctx.localJourneyWalkMinutes({ from_stop:{ distance_m:780 }, to_stop:{ distance_m:390 } })), [10,5]);
assert.deepEqual(Array.from(ctx.localJourneyWalkMinutes({
    legs:[{},{}], boardingWalk:{ legs:[{ duration:{ value:901 } }] },
    transferWalk:{ legs:[{ duration:{ value:61 } }] }, exitWalk:{ legs:[{ duration:{ value:1861 } }] },
})), [16,2,32]);
assert.match(ctx.localJourneyTimeLabel({timing_source:'frequency_estimate',departure_time:'12:02:00',arrival_time:'12:04:00',to_stop:{distance_m:0}}), /Estimated board ~/);
assert.match(ctx.localJourneyTimeLabel({ departure_time:'23:40:00', arrival_time:'24:05:00', exitWalk:{ legs:[{ duration:{ value:900 } }] } }), /Destination ~12:20 am \(next day\)/);
assert.match(ctx.localJourneyTimeLabel({ departure_time:'13:42:00', arrival_time:'13:57:00', exitWalk:{ legs:[{ duration:{ value:1860 } }] } }), /Destination ~2:28 pm/);
assert.match(ctx.localJourneyTimeLabel({ departure_time:'13:42:00', arrival_time:'13:57:00' }), /Alight 1:57 pm · Destination ETA unavailable/);
const ride = { travel_mode:'TRANSIT', transit:{ departure_time:{ text:'1:42 pm' }, arrival_time:{ text:'1:57 pm', value:new Date('2026-12-07T05:57:00Z') } } };
const walk = seconds => ({ travel_mode:'WALKING', duration:{ value:seconds } });
const route = { legs:[{ steps:[walk(901), ride, walk(1861)] }] };
assert.match(ctx.googleRouteTimeRange(route).text, /Destination 2:28 pm/);
assert.equal(ctx.googleDisplayedWalkingMinutes(route), 48, 'sum the same per-leg rounding shown in badges');
assert.equal(ctx.googleDisplayedWalkingMinutes({ legs:[{ steps:[walk(20),ride,walk(30)] }] }), 2, 'short walks remain included');
const missing = { legs:[{ steps:[{ ...ride, transit:{ ...ride.transit, arrival_time:{ text:'1:57 pm' } } }, walk(1860)] }] };
assert.match(ctx.googleRouteTimeRange(missing).text, /Alight 1:57 pm · Destination ETA unavailable/);
assert.equal(ctx.googleRouteTimeRange(missing).arrival, '', 'never substitute vehicle arrival for destination ETA');
ctx.journeyRankingPreference = 'less-walking';
ctx.journeyTiming = () => ({ mode:'depart_at' });
vm.runInContext(source('rankJourneyOptions','bindJourneyPriorityControls'), ctx);
const candidates = [
    { source:'google', durationMinutes:35, walkingMinutes:25, transfers:0 },
    { source:'maribus', total_minutes:45, walk_minutes:5, transfers:1 },
];
assert.equal(ctx.rankJourneyOptions(candidates)[0].source, 'maribus', 'combined ranking honours less walking');
ctx.journeyRankingPreference = 'fewer-transfers';
assert.equal(ctx.rankJourneyOptions(candidates)[0].source, 'google', 'combined ranking honours fewer transfers');
const styles = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(match=>match[1]).join('\n');
(async () => {
    const browser = await chromium.launch({ headless:true });
    try {
        for (const width of [320,360,430,1024]) for (const dark of [false,true]) {
            const page = await browser.newPage({ viewport:{ width,height:800 } });
            const card = i => `<article class="journey-card modern ${i===0?'selected':''}" role="button" tabindex="0" aria-pressed="${i===0}"><div class="journey-option-head"><div class="journey-total">1 hr 7 min</div><div class="journey-main-time">Board 1:42 pm · Destination 2:28 pm</div></div><div class="journey-steps"><span class="journey-walk">♟<span>Walk 15 min</span></span> › <span class="journey-route mode-labelled"><span>Pavilion Bukit Jalil Shuttle</span></span> › <span class="journey-walk">Walk 31 min</span></div><div class="journey-quick-meta">46 min walking · 1 transfer · Fare unavailable</div><div class="journey-actions"><button data-show-route="${i}">Details</button></div></article>`;
            await page.setContent(`<style>${styles}</style><body class="${dark?'dark-mode':''}"><div id="bottom-sheet" class="detail-mode sheet-half route-selection-mode" style="display:flex;height:60dvh"><section id="transit-panel" class="open"><div class="panel-heading">Choose a route</div><div id="panel-content">${[0,1,2,3].map(card).join('')}</div></section></div></body>`);
            await page.addScriptTag({ content:source('mountRouteSelectionAction','preferredGoogleTransitModes') });
            await page.evaluate(() => {
                window.opened = [];
                const cards = [...document.querySelectorAll('article')];
                cards.forEach(card => {
                    card.addEventListener('click', () => { cards.forEach(c=>c.classList.remove('selected')); card.classList.add('selected'); });
                    card.querySelector('button').addEventListener('click', e => { e.stopPropagation(); opened.push(e.currentTarget.dataset.showRoute); });
                });
                mountRouteSelectionAction();
            });
            await page.locator('.route-selection-action button').click();
            assert.deepEqual(await page.evaluate(()=>opened), ['0']);
            await page.locator('article').nth(1).click();
            assert.deepEqual(await page.evaluate(()=>opened), ['0'], 'card selection does not open details');
            await page.evaluate(() => {
                const selected = document.querySelector('article.selected');
                selected.querySelector('button').dataset.showRoute = 'later-departure';
                selected.parentNode.prepend(selected);
            });
            await page.locator('.route-selection-action button').click();
            assert.deepEqual(await page.evaluate(()=>opened), ['0','later-departure'], 'action reads selected identity after reorder or departure change');
            const bounds = await page.evaluate(()=>({
                footer:document.querySelector('.route-selection-action').getBoundingClientRect().toJSON(),
                card:document.querySelector('article').getBoundingClientRect().toJSON(),
                scrolling:document.querySelector('#panel-content').scrollHeight>document.querySelector('#panel-content').clientHeight,
            }));
            assert.ok(bounds.footer.bottom<=800 && bounds.footer.right<=width && bounds.footer.left>=0, 'shared action remains visible');
            assert.ok(bounds.card.right<=width, 'long names fit narrow cards');
            assert.ok(bounds.scrolling, 'choices scroll independently from action');
            await page.evaluate(() => {
                const selected = document.querySelector('article.selected');
                selected.dataset.googleWalkingOption = '';
                mountRouteSelectionAction(() => opened.push('walking'));
            });
            await page.locator('.route-selection-action button').click();
            assert.deepEqual(await page.evaluate(()=>opened), ['0','later-departure','walking'], 'walking uses the same deliberate details action');
            assert.equal(await page.locator('.route-selection-action').count(), 1, 'remount never duplicates the action');
            await page.close();
        }
        console.log('Route timing, ranking, selection identity and 320/360/430/1024px theme layouts passed');
    } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
