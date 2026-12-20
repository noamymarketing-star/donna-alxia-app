const {withAppBuildGradle, withStringsXml, AndroidConfig} = require('expo/config-plugins');

module.exports = function androidConfig(config) {
  withStringsXml(config, c => {
    c.modResults = AndroidConfig.Strings.setStringItem(
      [{ $: { name: 'app_name' }, _: 'דונה אלקסיה' }], c.modResults);
    return c;
  });
  // Release archives are signed by the account owner's local upload key.
  // Never give a production bundle the generated development certificate.
  return withAppBuildGradle(config, c => {
    const content = c.modResults.contents;
    const release = /(\brelease\s*\{[^{}]*?)signingConfig signingConfigs\.debug/;
    if (!release.test(content)) throw Error('Review the new Expo signing template');
    c.modResults.contents = content.replace(release, '$1signingConfig null');
    return c;
  });
};
