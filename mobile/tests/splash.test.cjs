const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const vm = require('node:vm');
const compiled = ts.transpileModule(fs.readFileSync('components/AnimatedSplash.tsx', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;

async function mount(reduced) {
  const effects = [], timers = [], animations = [];
  let finishes = 0;
  const jsx = (type, props) => ({ type, props });
  class Value { constructor(value) { this.value = value; } setValue(value) { this.value = value; } interpolate() { return 0; } }
  const group = (kind, children) => ({ kind, children, start(callback) { this.callback = callback; animations.push(this); }, stop() { this.stopped = true; } });
  const ctx = { exports: {}, setTimeout(fn) { const timer = { fn }; timers.push(timer); return timer; }, clearTimeout(timer) { timer.cleared = true; },
    require(name) {
      if (name === 'react') return { useRef:value=>({ current:value }), useEffect:fn=>effects.push(fn) };
      if (name === 'react/jsx-runtime') return { jsx, jsxs:jsx };
      if (name === 'react-native-svg') return {};
      if (name === 'react-native') return {
        useWindowDimensions:()=>({ width:390, height:844 }), View:'View', Text:'Text', StyleSheet:{ create:s=>s },
        AccessibilityInfo:{ isReduceMotionEnabled:()=>Promise.resolve(reduced) }, Easing:{ sin:0,cubic:0,inOut:()=>0,out:()=>0 },
        Animated:{ View:'AnimatedView',Value,timing:(value,options)=>({ kind:'timing',value,options }),delay:duration=>({ kind:'delay',duration }),
          sequence:children=>group('sequence',children),parallel:children=>group('parallel',children) },
      };
      throw Error(name);
    },
  };
  vm.createContext(ctx); vm.runInContext(compiled,ctx);
  const tree = ctx.exports.AnimatedSplash({ onReady:()=>{}, onFinish:()=>finishes++ });
  const cleanup = effects[0]();
  await Promise.resolve();
  return { tree, cleanup, animations, timers, finishes:()=>finishes };
}

(async()=>{
  const normal = await mount(false);
  assert.equal(normal.animations[0].kind,'parallel','normal launch runs drift and reveal together');
  assert.equal(normal.tree.props.accessibilityViewIsModal,true,'startup isolates underlying controls');
  normal.animations[0].callback({ finished:true });
  normal.timers[0].fn();
  assert.equal(normal.finishes(),1,'animation and fallback cannot complete twice');
  normal.cleanup();
  assert.equal(normal.timers[0].cleared,true);
  const reduced = await mount(true);
  assert.equal(reduced.animations[0].kind,'sequence','reduced motion skips moving glows');
  assert.equal(reduced.animations[0].children[0].duration,350,'reduced-motion launch stays brief');
  const interrupted = await mount(false);
  interrupted.timers[0].fn();
  assert.equal(interrupted.finishes(),1,'an interrupted animation cannot leave startup blocked');
  const unmounted = await mount(false);
  unmounted.cleanup();
  unmounted.animations[0].callback({ finished:true });
  assert.equal(unmounted.finishes(),0,'late animation callbacks are ignored after unmount');
  assert.equal(unmounted.animations[0].stopped,true);
  console.log('Splash checks passed: completion, reduced motion, fallback and cleanup');
})().catch(error=>{console.error(error);process.exitCode=1;});
