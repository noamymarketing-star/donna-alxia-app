// Hands the AdMob library the app ids kept in src/ads.json, the one place that holds AdMob ids.
const ads = require('../src/ads.json');
const googleMobileAds = require('react-native-google-mobile-ads/app.plugin.js');

module.exports = config => (googleMobileAds.default ?? googleMobileAds)(config, {
  androidAppId: ads.android.app,
  iosAppId: ads.ios.app,
  // Nothing is measured before the app itself starts the ads, after the consent check.
  delayAppMeasurementInit: true,
  skAdNetworkItems: ads.skAdNetworks,
});
