import { Platform } from 'react-native';

// What Hound was doing when it last closed unexpectedly (1.3.0 checks, Dec
// 2026: the 3D check closed the app on TestFlight with no report to read).
// A fatal JavaScript error is written to a file before the app goes down
// (the write is synchronous, so it lands), and a check about to try
// something risky notes the step first: if the app closes with no error
// written, the step it was on is the native side. Shown on Admin → 1.3.0
// checks. Nothing is sent anywhere.

const NAME = 'hound-last-crash.txt';
const STEP = 'hound-check-step.txt';

function file(name: string): import('expo-file-system').File | null {
  if (Platform.OS === 'web') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { File, Paths } = require('expo-file-system') as typeof import('expo-file-system');
    return new File(Paths.document, name);
  } catch {
    return null;
  }
}

function writeText(name: string, text: string | null) {
  const f = file(name);
  if (!f) return;
  try {
    if (text == null) {
      if (f.exists) f.delete();
    } else f.write(text);
  } catch {
    // Diagnostics only.
  }
}

function readText(name: string): string | null {
  const f = file(name);
  try {
    return f && f.exists ? f.textSync() : null;
  } catch {
    return null;
  }
}

let installed = false;
export function installCrashCatcher(): void {
  if (installed) return;
  installed = true;
  const EU = (globalThis as unknown as { ErrorUtils?: { getGlobalHandler: () => (e: unknown, fatal?: boolean) => void; setGlobalHandler: (h: (e: unknown, fatal?: boolean) => void) => void } }).ErrorUtils;
  if (!EU) return;
  const prev = EU.getGlobalHandler();
  EU.setGlobalHandler((e, fatal) => {
    if (fatal) {
      const err = e instanceof Error ? e : new Error(String(e));
      writeText(NAME, `${new Date().toISOString()}\n${readText(STEP) ? `During: ${readText(STEP)}\n` : ''}${err.name}: ${err.message}\n${(err.stack ?? '').split('\n').slice(0, 12).join('\n')}`);
    }
    prev(e, fatal);
  });
}

export function lastCrash(): string | null {
  return readText(NAME);
}
export function clearLastCrash(): void {
  writeText(NAME, null);
}

// A check notes what it's about to try, and clears it once it's through.
export function noteStep(step: string | null): void {
  writeText(STEP, step);
}
// What a check was doing when the app last closed (it never cleared it).
export function unfinishedStep(): string | null {
  return readText(STEP);
}
