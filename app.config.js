module.exports = ({ config }) => {
  const isDev = process.env.APP_ENV === 'development';
  return {
    ...config,
    name: isDev ? 'My Mail Dev' : config.name,
    scheme: isDev ? 'mymail-dev' : config.scheme,
    android: {
      ...config.android,
      package: isDev ? 'com.mail.my.dev' : config.android.package,
    },
  };
};
