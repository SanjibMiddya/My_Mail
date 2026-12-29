const baseConfig = require('./app.json');

module.exports = () => {
  const isDev =
    process.env.APP_ENV === 'development' ||
    process.env.APP_VARIANT === 'development' ||
    process.env.EAS_BUILD_PROFILE === 'development';
  const expo = baseConfig.expo || {};
  const android = expo.android || {};

  const rawPlugins = Array.isArray(expo.plugins) ? expo.plugins : [];
  const filteredPlugins = isDev
    ? rawPlugins
    : rawPlugins.filter((p) => p !== 'expo-dev-client' && !(Array.isArray(p) && p[0] === 'expo-dev-client'));

  return {
    ...expo,
    name: isDev ? 'My Mail Dev' : expo.name || 'My Mail',
    scheme: isDev ? 'mymail-dev' : expo.scheme || 'mymail',
    plugins: filteredPlugins,
    android: {
      ...android,
      package: isDev ? 'com.mail.my.dev' : android.package || 'com.mail.my',
    },
  };
};
