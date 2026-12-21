// Hands the AdMob library the app ids kept in src/ads.json, the one place that holds AdMob ids.
const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('expo/config-plugins');
const ads = require('../src/ads.json');
const googleMobileAds = require('react-native-google-mobile-ads/app.plugin.js');

// The ads library brings WorkManager, which creates these classes by name when the app opens. R8
// removes their constructors, because the rules they ship with keep only the class itself, and
// then the app closes on launch.
const rules = `
# Donna: classes that WorkManager and Room create by name
-keep class * extends androidx.room.RoomDatabase { <init>(); }
-keep class * extends androidx.work.InputMerger { <init>(); }
-keep class * extends androidx.work.ListenableWorker {
    <init>(android.content.Context, androidx.work.WorkerParameters);
}
`;
const withRules = config => withDangerousMod(config, ['android', c => {
  const file = path.join(c.modRequest.platformProjectRoot, 'app', 'proguard-rules.pro');
  const now = fs.readFileSync(file, 'utf8');
  if (!now.includes('# Donna: classes that WorkManager')) fs.writeFileSync(file, now + rules);
  return c;
}]);

module.exports = config => withRules((googleMobileAds.default ?? googleMobileAds)(config, {
  androidAppId: ads.android.app,
  iosAppId: ads.ios.app,
  // Nothing is measured before the app itself starts the ads, after the consent check.
  delayAppMeasurementInit: true,
  skAdNetworkItems: ads.skAdNetworks,
}));
