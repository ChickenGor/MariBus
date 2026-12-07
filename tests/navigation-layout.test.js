// Isolated navigation layout; no server, provider requests, or production browser suite.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('@playwright/test');
const html = fs.readFileSync('index.html', 'utf8');
const styles = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(match => match[1]).join('\n');
(async () => {
    const browser = await chromium.launch({ headless:true });
    try {
        for (const width of [320, 360, 430]) for (const dark of [false, true]) {
            const page = await browser.newPage({ viewport:{ width, height:800 } });
            await page.setContent(`<style>${styles}</style><body class="${dark ? 'dark-mode' : ''}">
                <div id="map-view-toggle"><div id="guided-camera-controls"><button class="guided-camera-button active">N</button></div></div>
                <div id="bottom-sheet" class="detail-mode guided-mode guided-ride-compact" style="display:block">
                <div class="guided-nav-card"><div class="guided-nav-route">
                <div class="guided-nav-route-steps"><span class="guided-progress-step complete">Walk 15 min</span><span class="guided-progress-step current">SPL</span><span class="guided-progress-step future">Walk 6 min</span></div>
                <div class="guided-nav-time"><strong>26 min</strong><small>Est. 9:14 pm</small></div>
                <div class="guided-alert-float"><button class="guided-alert-fab">B</button><div class="guided-alert-menu">Alert options</div></div><button class="guided-nav-close">‹</button></div>
                <div class="guided-nav-current"><strong>Get ready to get off at Pusat Bandar Puchong</strong></div>
                <div class="guided-nav-actions"><button class="guided-nav-stage-action">I've got off</button><button class="guided-nav-end">End</button></div></div></div></body>`);
            const layout = await page.evaluate(() => {
                const rect = selector => document.querySelector(selector).getBoundingClientRect().toJSON();
                return { card:rect('.guided-nav-card'), close:rect('.guided-nav-close'), menu:rect('.guided-alert-menu'),
                    action:rect('.guided-nav-stage-action'), end:rect('.guided-nav-end'),
                    camera:rect('.guided-camera-button'), cameraBackground:getComputedStyle(document.querySelector('#map-view-toggle')).backgroundColor };
            });
            assert.ok(layout.close.right <= width && layout.menu.right <= width, `header fits ${width}px, dark=${dark}`);
            assert.equal(layout.action.top, layout.end.top, 'actions remain on one row');
            assert.ok(layout.action.height >= 44 && layout.close.height >= 44 && layout.camera.height >= 48, 'touch targets');
            assert.ok(layout.action.bottom <= 800, 'actions remain inside viewport');
            await page.close();
        }
        console.log('Navigation layouts passed at 320/360/430px in both themes');
    } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
