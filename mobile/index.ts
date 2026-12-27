// First: three's CommonJS entry calls process.emitWarning (see the file).
import './src/polyfills/processEmitWarning';
// Hound on the web: Alert's buttons work in a browser (src/web/webAlert.ts).
import './src/web/webAlert';
import { registerRootComponent } from 'expo';

import App from './App';
import { defineBackgroundSync } from './src/background';
import { registerWidgets } from './src/widgets/registerWidgets';
import { installCrashCatcher } from './src/diagnostics/lastCrash';
import { installAppErrorLog } from './src/diagnostics/appErrors';
import { frameOnWideScreen } from './src/web/webFrame';
import { markStagingWeb } from './src/web/stagingMark';

// Hound on the web, on a computer: a phone-width frame of itself, and the
// app runs in there (src/web/webFrame.ts).
// The staging web address says so on every page (src/web/stagingMark.ts).
const framed = frameOnWideScreen();
markStagingWeb(framed);
if (!framed) startHound();

function startHound() {
  // A fatal JavaScript error is written down before the app closes, so Admin →
  // 1.3.0 checks can show it next time (Dec 2026).
  installCrashCatcher();
  // Every JavaScript error is kept and sent with the next open, for Admin →
  // Status → App errors (src/diagnostics/appErrors.ts).
  installAppErrorLog();

  // The background sync task has to be defined before the app starts, so
  // a background wake-up (with no screen open) can find it.
  defineBackgroundSync();

  // The home screen widgets (src/widgets): Android draws them through the app
  // even when it's closed, and iPhone gets their layouts from it.
  registerWidgets();

  // registerRootComponent calls AppRegistry.registerComponent('main', () => App);
  // It also ensures that whether you load the app in Expo Go or in a native build,
  // the environment is set up appropriately
  registerRootComponent(App);
}
