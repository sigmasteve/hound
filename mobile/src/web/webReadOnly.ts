import { Platform } from 'react-native';

// Hound on the web (app.houndchallenge.net) shows what the phone synced and
// never sends Health data: a browser has no Apple Health or Health Connect,
// so anything it sent would be made up. Every writer of steps, workouts,
// heart rate or challenge progress from Health returns early on it.
export const WEB = Platform.OS === 'web';
