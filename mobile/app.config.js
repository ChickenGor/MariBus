const app = require('./app.json');

// Keep the Android Maps SDK key out of source control. It is embedded in the
// native binary, so restrict it in Google Cloud by package name and SHA-1.
module.exports = () => {
  // Public project identity, shared by builds and update publishing. Never use
  // a placeholder URL: an unlinked local prototype keeps updates disabled.
  const projectId = (process.env.EXPO_PROJECT_ID || app.expo.extra?.eas?.projectId || '').trim();
  if (projectId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(projectId)) {
    throw new Error('EXPO_PROJECT_ID must be the UUID from your Expo project settings.');
  }
  const profile = process.env.EAS_BUILD_PROFILE;
  if (!projectId && ['preview', 'production'].includes(profile)) {
    throw new Error('Link MariBus to Expo with EXPO_PROJECT_ID before building preview/production.');
  }
  return {
    ...app.expo,
    runtimeVersion: { policy: 'fingerprint' },
    extra: { ...app.expo.extra, ...(projectId ? { eas: { ...app.expo.extra?.eas, projectId } } : {}) },
    updates: {
      enabled: Boolean(projectId),
      ...(projectId ? { url: `https://u.expo.dev/${projectId}` } : {}),
      // Native updater fetches in the background; no JS reload during a journey.
      checkAutomatically: 'ON_LOAD',
      fallbackToCacheTimeout: 0,
      useEmbeddedUpdate: true,
      disableAntiBrickingMeasures: false,
    },
    plugins: app.expo.plugins.map((plugin) => {
      if (!Array.isArray(plugin) || plugin[0] !== 'react-native-maps') return plugin;
      return [plugin[0], {
        ...plugin[1],
        androidGoogleMapsApiKey: process.env.GOOGLE_MAPS_ANDROID_API_KEY,
        iosGoogleMapsApiKey: process.env.GOOGLE_MAPS_IOS_API_KEY,
      }];
    }).concat('@react-native-community/datetimepicker'),
  };
};
