const { withAppBuildGradle, withAndroidManifest } = require('expo/config-plugins');

const PACKAGING_MARKER = '// [MY_MAIL_ANGUS_PACKAGING]';
const PACKAGING_BLOCK = `
    ${PACKAGING_MARKER}
    packaging {
        resources {
            excludes += [
                'META-INF/LICENSE.md',
                'META-INF/NOTICE.md',
                'META-INF/LICENSE-notice.md',
                'META-INF/DEPENDENCIES',
                'META-INF/AL2.0',
                'META-INF/LGPL2.1'
            ]
            pickFirsts += [
                'META-INF/mailcap',
                'META-INF/mailcap.default',
                'META-INF/javamail.providers',
                'META-INF/javamail.default.providers',
                'META-INF/javamail.address.map',
                'META-INF/javamail.default.address.map'
            ]
        }
    }
`;

function withAngusPackaging(config) {
  return withAppBuildGradle(config, (cfg) => {
    if (cfg.modResults.language !== 'groovy') {
      return cfg;
    }
    const src = cfg.modResults.contents;
    if (src.includes(PACKAGING_MARKER)) {
      return cfg;
    }
    const anchor = 'android {';
    const idx = src.indexOf(anchor);
    if (idx !== -1) {
      const insertAt = idx + anchor.length;
      cfg.modResults.contents =
        src.slice(0, insertAt) + PACKAGING_BLOCK + src.slice(insertAt);
    }
    return cfg;
  });
}

function withMailtoIntentFilter(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults;
    const app = manifest.manifest?.application?.[0];
    if (!app || !Array.isArray(app.activity)) {
      return cfg;
    }
    const mainActivity = app.activity.find(
      (a) => a.$ && (a.$['android:name'] === '.MainActivity' || a.$['android:name']?.endsWith('.MainActivity'))
    );
    if (!mainActivity) {
      return cfg;
    }
    mainActivity['intent-filter'] = mainActivity['intent-filter'] || [];
    const alreadyExists = mainActivity['intent-filter'].some((f) =>
      Array.isArray(f.data) && f.data.some((d) => d.$ && d.$['android:scheme'] === 'mailto')
    );
    if (!alreadyExists) {
      mainActivity['intent-filter'].push({
        action: [
          { $: { 'android:name': 'android.intent.action.SENDTO' } },
          { $: { 'android:name': 'android.intent.action.VIEW' } },
        ],
        category: [
          { $: { 'android:name': 'android.intent.category.DEFAULT' } },
          { $: { 'android:name': 'android.intent.category.BROWSABLE' } },
        ],
        data: [{ $: { 'android:scheme': 'mailto' } }],
      });
    }
    return cfg;
  });
}

module.exports = function withAngusMailConfig(config) {
  config = withAngusPackaging(config);
  config = withMailtoIntentFilter(config);
  return config;
};
