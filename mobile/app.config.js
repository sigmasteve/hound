// Which app this build is. app.json is the real Hound app and is used
// exactly as written unless APP_VARIANT=staging.
//
// APP_VARIANT=staging is set by the `staging` build profile in eas.json and
// by `npm run update:staging`. It makes "Hound Staging": the same app,
// pointed at the staging Supabase project (through the preview
// environment's variables), with its own bundle ID / package and URL
// scheme so it installs next to the real Hound on the same phone and
// sign-in redirects never open the wrong app.
//
// Google Sign-In on iOS is tied to the bundle ID. Until staging has its own
// iOS OAuth client (set GOOGLE_IOS_URL_SCHEME_STAGING and the preview
// environment's EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID to it), use email sign-in
// in Hound Staging.

const fs = require('fs');

const STAGING_ID = 'app.hound.mobile.staging';

// HOUND_PUBLISH_VERSION, set only by scripts/publish-update.sh while an
// update also goes out to an older version's phones (also-publish.txt):
// the version, and so the runtime version (policy appVersion), this one
// publish is stamped with. Never set it for a build.
// GOOGLE_MAPS_ANDROID_KEY (an EAS environment variable, never in the
// repo): Pack Fun's live map on Android uses Google Maps, which needs a
// key. Without one, Android draws the pack on a plain map instead
// (extra.androidMaps tells the app). iPhone uses Apple Maps: no key.
function withMapsKey(config) {
  const key = process.env.GOOGLE_MAPS_ANDROID_KEY;
  const plugins = (config.plugins ?? []).map((plugin) =>
    key && plugin === 'react-native-maps' ? ['react-native-maps', { androidGoogleMapsApiKey: key }] : plugin,
  );
  return { ...config, plugins, extra: { ...(config.extra ?? {}), androidMaps: !!key } };
}

// GOOGLE_SERVICES_JSON (an Expo organization-wide file variable, never in
// the repo; Firebase project hound-challenge): Firebase Cloud Messaging,
// which Android needs for a push token at all. On an EAS build it's the
// path of the downloaded google-services.json. Left out whenever the file
// isn't there (local runs, CI, `npx expo export` for an update) or doesn't
// list this app's package (Hound Staging's app.hound.mobile.staging until
// it's added to the Firebase project): Expo's prebuild and the Gradle
// plugin both fail outright on a missing file or a package with no client.
// It only changes the native build: the runtime version is app.json's
// version (policy appVersion), so updates to 1.3.0 and 1.4.0 are as before.
function withGoogleServices(config) {
  const file = process.env.GOOGLE_SERVICES_JSON;
  if (!file || !fs.existsSync(file)) return config;
  const pkg = config.android?.package;
  let listed = false;
  try {
    const json = JSON.parse(fs.readFileSync(file, 'utf8'));
    listed = (json.client ?? []).some((c) => c?.client_info?.android_client_info?.package_name === pkg);
  } catch {
    return config;
  }
  if (!listed) return config;
  return { ...config, android: { ...config.android, googleServicesFile: file } };
}

module.exports = (ctx) => withGoogleServices(houndConfig(ctx));

function houndConfig({ config: input }) {
  const base = withMapsKey(input);
  const config = process.env.HOUND_PUBLISH_VERSION ? { ...base, version: process.env.HOUND_PUBLISH_VERSION } : base;
  if (process.env.APP_VARIANT !== 'staging') return config;

  const googleScheme = process.env.GOOGLE_IOS_URL_SCHEME_STAGING;
  const plugins = (config.plugins ?? []).map((plugin) =>
    googleScheme && Array.isArray(plugin) && plugin[0] === '@react-native-google-signin/google-signin'
      ? [plugin[0], { ...plugin[1], iosUrlScheme: googleScheme }]
      : plugin,
  );

  return {
    ...config,
    name: 'Hound Staging',
    scheme: 'hound-staging',
    // houndchallenge.net's invite links open the real Hound only
    // (site/.well-known/apple-app-site-association and assetlinks.json).
    ios: { ...config.ios, bundleIdentifier: STAGING_ID, associatedDomains: [] },
    android: { ...config.android, package: STAGING_ID, intentFilters: [] },
    plugins,
  };
}
