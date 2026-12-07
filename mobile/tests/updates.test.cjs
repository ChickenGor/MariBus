const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const app = require('../app.json');
const source = fs.readFileSync('app.config.js', 'utf8');
function config(env = {}, base = app) {
  const context = { module: { exports: {} }, process: { env }, require: name => {
    assert.equal(name, './app.json'); return base;
  }};
  vm.runInNewContext(source, context);
  return JSON.parse(JSON.stringify(context.module.exports()));
}
const id = '12345678-1234-1234-1234-123456789abc';
const local = config();
assert.equal(local.updates.enabled, false, 'unlinked local builds do not contact a placeholder project');
assert.equal(local.updates.url, undefined);
for (const profile of ['preview', 'production']) {
  assert.throws(() => config({ EAS_BUILD_PROFILE: profile }), /Link MariBus/,
    'release builds must not silently omit OTA');
}
assert.throws(() => config({ EXPO_PROJECT_ID: 'https://example.com' }), /UUID/);
const linked = config({ EXPO_PROJECT_ID: id, EAS_BUILD_PROFILE: 'preview' });
assert.equal(linked.extra.eas.projectId, id);
assert.equal(linked.updates.url, `https://u.expo.dev/${id}`);
assert.equal(linked.updates.enabled, true);
assert.equal(linked.updates.checkAutomatically, 'ON_LOAD');
assert.equal(linked.updates.fallbackToCacheTimeout, 0, 'offline/slow updates cannot hold startup');
assert.equal(linked.updates.useEmbeddedUpdate, true, 'first offline launch has bundled code');
assert.equal(linked.updates.disableAntiBrickingMeasures, false);
assert.equal(linked.runtimeVersion.policy, 'fingerprint', 'native changes separate compatible updates');
assert.equal(config({}, { expo: { ...app.expo, extra: { eas: { projectId: id } } } }).updates.url,
  linked.updates.url, 'EAS-linked project identity also works without an environment override');
const profiles = require('../eas.json').build;
assert.notEqual(profiles.preview.channel, profiles.production.channel, 'trial updates cannot reach production');
assert.equal(profiles.development.developmentClient, true);
assert.equal(profiles.production.android.buildType, 'app-bundle');
// No application code may apply a downloaded update during an active journey.
function scan(directory) {
  for (const file of fs.readdirSync(directory, { withFileTypes: true })) {
    const path = `${directory}/${file.name}`;
    if (file.isDirectory()) scan(path);
    else if (/\.[jt]sx?$/.test(path)) assert.doesNotMatch(fs.readFileSync(path, 'utf8'), /\breloadAsync\s*\(/, path);
  }
}
for (const path of ['app', 'components', 'lib']) scan(path);
console.log('OTA safety: project linkage, release gates, offline startup, runtime compatibility, channel isolation and no forced reload passed');
