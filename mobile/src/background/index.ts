import { Platform } from 'react-native';
import { HAS_HEALTH_WAKE } from '../health/nativeBuild';

// Background sync only exists on phones (see backgroundSync.ts), so the
// web preview never loads it.
export function defineBackgroundSync(): void {
  if (Platform.OS === 'web') return;
  require('./backgroundSync');
  // Apple Health waking Hound for new steps and workouts (1.4.1): taken at
  // every start, so a background launch hands its wake over.
  if (HAS_HEALTH_WAKE) {
    try {
      (require('./healthWake') as typeof import('./healthWake')).listenForHealthWakes();
    } catch {
      // Background sync carries on without it.
    }
  }
  // Pack Activities' background location (0192). Builds before 1.2.0 have no
  // location module; the task is never started there.
  try {
    require('../packFun/packFunTask');
  } catch {
    // Nothing to define.
  }
  // Recording a walk, run, hike or ride (0317), on the same location module.
  try {
    require('../record/recordTask');
  } catch {
    // Nothing to define.
  }
}

export function startBackgroundSync(): void {
  if (Platform.OS === 'web') return;
  (require('./backgroundSync') as typeof import('./backgroundSync')).registerBackgroundSync();
  if (HAS_HEALTH_WAKE) void (require('./healthWake') as typeof import('./healthWake')).configureHealthWakes();
}
