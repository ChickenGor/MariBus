const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const html = fs.readFileSync('index.html', 'utf8');
for (const [, code] of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) new vm.Script(code);
const handler = html.slice(html.indexOf('        function handleGuidedPrimaryAction()'), html.indexOf('        function advanceGuidedJourney()'));
let advances = 0, confirmations = 0, approved = false;
const context = {
    Date, google:{ maps:{ TravelMode:{ TRANSIT:'TRANSIT' } } },
    GUIDED_JOURNEY_STATE:{ GET_OFF_NOW:'exit' },
    window:{ confirm:() => { confirmations++; return approved; } },
    advanceGuidedJourney:() => advances++,
};
vm.createContext(context);
vm.runInContext(handler, context);
const ride = { travel_mode:'TRANSIT', transit:{ arrival_stop:{ name:'Alam Sutera' } } };
context.guidedJourney = { steps:[ride], stageIndex:0, boardedStageIndex:0, state:'riding' };
context.handleGuidedPrimaryAction();
assert.equal(advances, 0, 'cancel preserves the current ride');
approved = true;
context.handleGuidedPrimaryAction();
assert.equal(advances, 1, 'manual alighting requires explicit confirmation');
context.handleGuidedPrimaryAction();
assert.equal(advances, 1, 'double tap cannot skip another leg');
context.guidedJourney = { steps:[ride], stageIndex:0, boardedStageIndex:0, state:'exit' };
context.handleGuidedPrimaryAction();
assert.equal(advances, 2, 'normal alighting continues');
assert.equal(confirmations, 2, 'arrival state does not ask an extra confirmation');
context.guidedJourney = { steps:[ride], stageIndex:0, boardedStageIndex:null };
context.handleGuidedPrimaryAction();
assert.equal(advances, 3, 'boarding remains a single explicit action');
context.guidedJourney = { steps:[{ travel_mode:'WALKING' }], stageIndex:0 };
context.handleGuidedPrimaryAction();
assert.equal(advances, 4, 'walking arrival remains available');
context.guidedJourney = null;
context.handleGuidedPrimaryAction();
assert.equal(advances, 4, 'exited sessions ignore actions');
console.log('Navigation action and inline syntax checks passed');
