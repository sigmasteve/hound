// Hound's watch-face complications: steps, water, and today's goals. They
// read what the watch app last saved (targets/watch/Snapshot.swift), and
// read steps from Health themselves so the steps one stays current.
//
// From 1.4.1 they also send the watch's steps to Hound (StepSender.swift),
// so HoundConfig.swift is written here from the build's environment as the
// watch app's is (a Hound Staging build talks to staging).
const fs = require('fs');
const path = require('path');

/** @type {import('@bacons/apple-targets/app.plugin').ConfigFunction} */
module.exports = (config) => {
  // Not in git (.gitignore): written on every build, production unless the
  // build's environment says otherwise, so a build never leaves it changed
  // and blocks a git pull (Steve, Dec 2026).
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://auth.houndchallenge.net';
  const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_Mzw-0rWnaOPJQ5AlTHwRVQ_F2VhnmBQ';
  const file = path.join(__dirname, 'HoundConfig.swift');
  const text = `// Written by expo-target.config.js from the build's environment.\nenum HoundConfig {\n  static let apiURL = "${url}"\n  static let apiKey = "${key}"\n}\n`;
  if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== text) fs.writeFileSync(file, text);
  return {
    type: 'watch-widget',
    name: 'HoundComplications',
    displayName: 'Hound',
    bundleIdentifier: '.watchkitapp.complications',
    deploymentTarget: '10.0',
    colors: { $accent: '#9184d9' },
    frameworks: ['SwiftUI', 'WidgetKit', 'HealthKit'],
    entitlements: {
      'com.apple.developer.healthkit': true,
      'com.apple.developer.healthkit.access': [],
      'com.apple.security.application-groups': [`group.${config.ios.bundleIdentifier}.watch`],
    },
  };
};
