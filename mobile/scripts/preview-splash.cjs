// Render the actual component's layout at a fixed animation phase for visual QA.
// This uses the repository's Playwright dependency, not a native device renderer.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { chromium } = createRequire(path.resolve(__dirname, '../../package.json'))('@playwright/test');
let values = 0;
let viewport = { width:390, height:844 };
class Value {
  constructor(initial) { this.value = values++ === 0 ? .5 : 1; }
  interpolate({ inputRange, outputRange }) {
    const index = Math.max(0, Math.min(inputRange.length - 2, inputRange.findIndex(value => value >= this.value) - 1));
    const t = Math.max(0, Math.min(1, (this.value - inputRange[index]) / (inputRange[index + 1] - inputRange[index])));
    return outputRange[index] + t * (outputRange[index + 1] - outputRange[index]);
  }
}
function webStyle(styles) {
  const style = Object.assign({}, ...[styles].flat(8).filter(Boolean));
  if (style.transform) style.transform = style.transform.map(item => Object.entries(item).map(([key,value]) => `${key}(${value}${key.startsWith('translate') ? 'px' : ''})`).join(' ')).join(' ');
  if (style.lineHeight) style.lineHeight = `${style.lineHeight}px`;
  return style;
}
const View = ({ style, children }) => React.createElement('div', { style:{ display:'flex', flexDirection:'column', ...webStyle(style) } }, children);
const Text = ({ style, children }) => React.createElement('span', { style:{ whiteSpace:'nowrap', ...webStyle(style) } }, children);
const compiled = ts.transpileModule(fs.readFileSync('components/AnimatedSplash.tsx', 'utf8'), { compilerOptions:{ module:ts.ModuleKind.CommonJS, jsx:ts.JsxEmit.ReactJSX } }).outputText;
const ctx = { exports:{}, require(name) {
  if (name === 'react-native') return { StyleSheet:{ create:s=>s }, Animated:{ Value, View }, View, Text, useWindowDimensions:()=>viewport };
  if (name === 'react-native-svg') return { __esModule:true, default:({ accessible,...props })=>React.createElement('svg',props), Circle:'circle', Defs:'defs', RadialGradient:'radialGradient', Stop:'stop' };
  return require(name);
} };
vm.createContext(ctx); vm.runInContext(compiled,ctx);
(async()=>{
  const browser = await chromium.launch({ headless:true });
  try {
    for (const width of [320,390,430]) {
      viewport = { width,height:844 }; values = 0;
      const markup = renderToStaticMarkup(React.createElement(ctx.exports.AnimatedSplash,{ onReady:()=>{},onFinish:()=>{} }));
      const page = await browser.newPage({ viewport, deviceScaleFactor:2 });
      await page.setContent(`<style>html,body{margin:0;width:100%;height:100%;font-family:Arial,sans-serif}</style>${markup}`);
      const brand = await page.getByText('Maribus',{ exact:true }).boundingBox();
      if (!brand || brand.x < 0 || brand.x + brand.width > width || await page.locator('button').count()) throw Error('Splash layout or no-button check failed');
      if (width === 390) { fs.mkdirSync('dist',{recursive:true}); await page.screenshot({path:'dist/splash-preview.png'}); }
      await page.close();
    }
    console.log('Splash design layout passed at 320/390/430px; preview: dist/splash-preview.png');
  } finally { await browser.close(); }
})().catch(error=>{ console.error(error);process.exitCode=1; });
