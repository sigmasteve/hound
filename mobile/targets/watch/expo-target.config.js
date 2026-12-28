// Hound's Apple Watch app (1.1.0): goals, water and the streak on the
// wrist; from 1.4.1 it records walks, runs, hikes and rides (Record).
// It links to an account with a code (0189_apple_watch.sql) and talks
// to Hound's server itself, so the phone app needn't be running.
//
// HoundConfig.swift is written here from the build's environment, so a
// Hound Staging build's watch talks to staging. Production is the default
// it ships with.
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
    type: 'watch',
    name: 'HoundWatch',
    displayName: 'Hound',
    bundleIdentifier: '.watchkitapp',
    deploymentTarget: '10.0',
    icon: '../../assets/icon.png',
    colors: { $accent: '#9184d9' },
    frameworks: ['SwiftUI', 'HealthKit', 'WidgetKit', 'CoreLocation', 'AVFoundation'],
    entitlements: {
      'com.apple.developer.healthkit': true,
      'com.apple.developer.healthkit.access': [],
      'com.apple.security.application-groups': [`group.${config.ios.bundleIdentifier}.watch`],
    },
  };
};
