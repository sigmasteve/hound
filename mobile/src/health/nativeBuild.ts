import { Platform } from 'react-native';
import { APP_VERSION } from '../lib/appVersion';
import { compareVersions } from '../updates/versionGate';

// Whether this phone's build has the 1.1.0 Health permissions (issue
// #494): Health Connect's hydration and sleep reads on Android. Older
// Android builds don't declare them, so they can't be asked for there.
// iPhone asks for Health types at run time, so it always can.
export const HAS_HEALTH_1_1 =
  Platform.OS !== 'android' || APP_VERSION === 'unknown' || compareVersions(APP_VERSION, '1.1.0') >= 0;

// Whether this phone's build declares Health Connect's heart rate and
// resting heart rate (1.3.0; 1.2.0's Play release left them out): Android
// can't ask for them before that. iPhone always can.
export const HAS_HEART_RATE =
  Platform.OS !== 'android' || APP_VERSION === 'unknown' || compareVersions(APP_VERSION, '1.3.0') >= 0;

// Whether this phone's build has the 3D modules (expo-gl, for three and
// @react-three/fiber; 1.3.0, issue #494). A 3D screen loads its code only
// when this is true (a lazy require), so 1.2.0 phones, which get the same
// over-the-air updates, never touch a native module they don't have.
export const HAS_3D = APP_VERSION !== 'unknown' && compareVersions(APP_VERSION, '1.3.0') >= 0;

// Whether this phone's build has the camera pose modules (VisionCamera 5,
// react-native-worklets, Nitro, react-native-fast-tflite; 1.3.0, for
// counting reps with the camera). Same rule as HAS_3D: a lazy require.
export const HAS_POSE = HAS_3D;

// Whether this phone's build can save walks, runs, hikes and rides to
// Health (1.3.0): Health Connect's WRITE_EXERCISE, WRITE_EXERCISE_ROUTE
// and WRITE_DISTANCE on Android, and the iPhone's "Hound saves..." Health
// wording (1.2.0's said Hound doesn't write).
export const HAS_HEALTH_WRITE = HAS_3D;

// Whether this phone's build can speak (expo-speech) and play sound with the
// phone locked (the audio background mode in app.json): the next
// build, 1.4.0. A recorded run's pace pings say the pace out loud from it
// (record/pacePings.ts, a lazy require), and the race plans' coach too.
export const HAS_SPEECH = APP_VERSION !== 'unknown' && compareVersions(APP_VERSION, '1.4.0') >= 0;

// expo-screen-capture (1.4.0): screenshots and screen recordings blocked while
// a pile is on Bone Pile's screen (Steve, Dec 2026: "Can we not allow a
// screenshot of bones pile"), iPhone from iOS 13 and Android's secure flag.
// A lazy require behind this, never a top-level import.
export const HAS_SCREEN_GUARD = HAS_SPEECH;

// Health Connect's WRITE_ACTIVE_CALORIES_BURNED (1.4.0): a walk, run, hike or
// ride recorded in Hound is saved to Health Connect with its estimated active
// calories (record/calories.ts), as on iPhone. Asking for a permission the
// manifest doesn't declare fails, so 1.3.0 never asks.
export const HAS_CALORIES_WRITE = HAS_SPEECH;

// Health Connect's READ_HEALTH_DATA_IN_BACKGROUND and READ_HEALTH_DATA_HISTORY
// (Dec 2026): in app.json from the build after 1.4.0, so build it as 1.4.1 or
// later. Without the first, Health Connect refuses every read while Hound is
// in the background, so the background sync (backgroundSync.ts) never got
// Android's steps; without the second, reads stop 30 days before Hound was
// first allowed in. Asking for a permission the manifest doesn't declare
// fails, so 1.4.0 and older never ask.
export const HAS_HEALTH_BACKGROUND =
  Platform.OS === 'android' && APP_VERSION !== 'unknown' && compareVersions(APP_VERSION, '1.4.1') >= 0;

// Native Sign in with Apple (Steve, Dec 2026, held for 1.4.1:
// "Yes, I want native apple sign in as well"): expo-apple-authentication's
// sheet with Face ID, instead of a browser tab to Apple ("Hound wants to use
// supabase.co"). Only an iPhone build that carries the module; older ones
// keep the web sign-in.
export const HAS_APPLE_NATIVE =
  Platform.OS === 'ios' && APP_VERSION !== 'unknown' && compareVersions(APP_VERSION, '1.4.1') >= 0;

// Whether this iPhone build lets Apple Health wake Hound for new steps and
// workouts (1.4.1: the HealthKit plugin's `background: true`, which adds
// the healthkit.background-delivery entitlement). Without the entitlement
// HealthKit refuses to turn it on, so 1.4.0 and older never ask
// (background/healthWake.ts).
export const HAS_HEALTH_WAKE =
  Platform.OS === 'ios' && APP_VERSION !== 'unknown' && compareVersions(APP_VERSION, '1.4.1') >= 0;

// Hound's Watch app records walks, runs, hikes and rides from 1.4.1, and the
// Watch app ships with the phone's build, so only a 1.4.1 iPhone looks for
// them (record/watchRecordings.ts): older ones skip the extra Health read.
export const HAS_WATCH_RECORD = HAS_HEALTH_WAKE;
