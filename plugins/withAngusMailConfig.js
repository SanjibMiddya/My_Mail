const fs = require('fs');
const path = require('path');
const { withAppBuildGradle, withAndroidManifest, withDangerousMod } = require('expo/config-plugins');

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
    const hasSendSingle = mainActivity['intent-filter'].some((f) =>
      Array.isArray(f.action) && f.action.some((a) => a.$ && a.$['android:name'] === 'android.intent.action.SEND')
    );
    if (!hasSendSingle) {
      mainActivity['intent-filter'].push({
        action: [{ $: { 'android:name': 'android.intent.action.SEND' } }],
        category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
        data: [{ $: { 'android:mimeType': '*/*' } }],
      });
    }
    const hasSendMultiple = mainActivity['intent-filter'].some((f) =>
      Array.isArray(f.action) && f.action.some((a) => a.$ && a.$['android:name'] === 'android.intent.action.SEND_MULTIPLE')
    );
    if (!hasSendMultiple) {
      mainActivity['intent-filter'].push({
        action: [{ $: { 'android:name': 'android.intent.action.SEND_MULTIPLE' } }],
        category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
        data: [{ $: { 'android:mimeType': '*/*' } }],
      });
    }
    return cfg;
  });
}


function withAppIconDrawables(config) {
  return withDangerousMod(config, [
    'android',
    async (cfg) => {
      const projectRoot = cfg.modRequest.projectRoot;
      const platformRoot = cfg.modRequest.platformProjectRoot;
      const resRoot = path.join(platformRoot, 'app', 'src', 'main', 'res');
      const drawableDir = path.join(resRoot, 'drawable-nodpi');
      const mipmapFallbackDir = path.join(resRoot, 'mipmap-xxxhdpi');
      const mipmapAdaptiveDir = path.join(resRoot, 'mipmap-anydpi-v26');
      const valuesDir = path.join(resRoot, 'values');

      for (const dir of [drawableDir, mipmapFallbackDir, mipmapAdaptiveDir, valuesDir]) {
        fs.mkdirSync(dir, { recursive: true });
      }

      // Copy monochrome layer for Android 13-16 themed icons
      const monoSrc = path.join(projectRoot, 'assets', 'android-icon-monochrome.png');
      const hasMono = fs.existsSync(monoSrc);
      if (hasMono) {
        fs.copyFileSync(monoSrc, path.join(drawableDir, 'ic_mymail_monochrome.png'));
      }

      // Background colors matching each icon's outer bleed edge
      const iconSpecs = [
        { id: 'ic_mymail_m1', bg: '#171921' },
        { id: 'ic_mymail_m2', bg: '#ECF1FD' },
        { id: 'ic_mymail_m3', bg: '#FFFFFF' },
        { id: 'ic_mymail_m4', bg: '#394159' },
      ];

      const colorXmlLines = [
        '<?xml version="1.0" encoding="utf-8"?>',
        '<resources>',
        ...iconSpecs.map((s) => `  <color name="${s.id}_bg">${s.bg}</color>`),
        '</resources>',
        '',
      ];
      fs.writeFileSync(path.join(valuesDir, 'mymail_icon_colors.xml'), colorXmlLines.join('\n'), 'utf8');

      for (const spec of iconSpecs) {
        const pngName = `${spec.id}.png`;
        const src = path.join(projectRoot, 'assets', 'app-icons', pngName);
        if (fs.existsSync(src)) {
          fs.copyFileSync(src, path.join(drawableDir, pngName));
          fs.copyFileSync(src, path.join(mipmapFallbackDir, pngName));
        }
        const monoLine = hasMono
          ? '  <monochrome android:drawable="@drawable/ic_mymail_monochrome" />\n'
          : '';
        const adaptiveXml =
          '<?xml version="1.0" encoding="utf-8"?>\n' +
          '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n' +
          `  <background android:drawable="@color/${spec.id}_bg" />\n` +
          `  <foreground android:drawable="@drawable/${spec.id}" />\n` +
          monoLine +
          '</adaptive-icon>\n';
        fs.writeFileSync(path.join(mipmapAdaptiveDir, `${spec.id}.xml`), adaptiveXml, 'utf8');
      }
      return cfg;
    },
  ]);
}

function withAppIconAliases(config) {
  return withAndroidManifest(config, (cfg) => {
    const app = cfg.modResults.manifest?.application?.[0];
    if (!app || !Array.isArray(app.activity)) return cfg;
    const mainActivity = app.activity.find(
      (a) => a.$ && (a.$['android:name'] === '.MainActivity' || a.$['android:name']?.endsWith('.MainActivity'))
    );
    if (!mainActivity) return cfg;

    // Enforce encrypted HTTPS/TLS traffic on Android (no cleartext HTTP)
    if (process.env.APP_ENV !== 'development' && process.env.EAS_BUILD_PROFILE !== 'development') {
      app.$ = app.$ || {};
      app.$['android:usesCleartextTraffic'] = 'false';
    }

    // Move MAIN/LAUNCHER to .MainActivityM1..M4 aliases while keeping .MainActivity exported for Share/mailto/deep links
    mainActivity.$['android:exported'] = 'true';
    if (Array.isArray(mainActivity['intent-filter'])) {
      mainActivity['intent-filter'] = mainActivity['intent-filter'].filter((f) => {
        const isMain = Array.isArray(f.action) && f.action.some((a) => a.$?.['android:name'] === 'android.intent.action.MAIN');
        const isLauncher = Array.isArray(f.category) && f.category.some((c) => c.$?.['android:name'] === 'android.intent.category.LAUNCHER');
        return !(isMain && isLauncher);
      });
    }

    app['activity-alias'] = app['activity-alias'] || [];
    const aliases = [
      { name: '.MainActivityM1', icon: '@mipmap/ic_mymail_m1', enabled: 'false' },
      { name: '.MainActivityM2', icon: '@mipmap/ic_mymail_m2', enabled: 'true' },
      { name: '.MainActivityM3', icon: '@mipmap/ic_mymail_m3', enabled: 'false' },
      { name: '.MainActivityM4', icon: '@mipmap/ic_mymail_m4', enabled: 'false' },
    ];
    for (const al of aliases) {
      const exists = app['activity-alias'].some((x) => x.$ && x.$['android:name'] === al.name);
      if (!exists) {
        app['activity-alias'].push({
          $: {
            'android:name': al.name,
            'android:targetActivity': '.MainActivity',
            'android:enabled': al.enabled,
            'android:exported': 'true',
            'android:icon': al.icon,
            'android:roundIcon': al.icon,
            'android:label': '@string/app_name',
          },
          'intent-filter': [
            {
              action: [{ $: { 'android:name': 'android.intent.action.MAIN' } }],
              category: [{ $: { 'android:name': 'android.intent.category.LAUNCHER' } }],
            },
          ],
        });
      }
    }
    return cfg;
  });
}

module.exports = function withAngusMailConfig(config) {
  config = withAngusPackaging(config);
  config = withMailtoIntentFilter(config);
  config = withAppIconDrawables(config);
  config = withAppIconAliases(config);
  return config;
};
