const app = require('./app.json');

// Keep the Android Maps SDK key out of source control. It is embedded in the
// native binary, so restrict it in Google Cloud by package name and SHA-1.
module.exports = () => ({
  ...app.expo,
  plugins: app.expo.plugins.map((plugin) => {
    if (!Array.isArray(plugin) || plugin[0] !== 'react-native-maps') return plugin;
    return [plugin[0], {
      ...plugin[1],
      androidGoogleMapsApiKey: process.env.GOOGLE_MAPS_ANDROID_API_KEY,
      iosGoogleMapsApiKey: process.env.GOOGLE_MAPS_IOS_API_KEY,
    }];
  }),
});
