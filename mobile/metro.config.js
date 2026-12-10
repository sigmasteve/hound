const { getDefaultConfig } = require('expo/metro-config');
const config = getDefaultConfig(__dirname);

// Hound on the web (app.houndchallenge.net): tslib's CommonJS file loses its
// helpers when Metro bundles it for a browser ("Cannot destructure property
// '__extends' of ... as it is undefined" on opening), so the web build takes
// its plain ES module instead. Phones are as before.
const resolve = config.resolver.resolveRequest;
config.resolver.resolveRequest = (ctx, name, platform) => {
  if (platform === 'web' && name === 'tslib') return { type: 'sourceFile', filePath: require.resolve('tslib/tslib.es6.js') };
  return (resolve ?? ctx.resolveRequest)(ctx, name, platform);
};
module.exports = config;
