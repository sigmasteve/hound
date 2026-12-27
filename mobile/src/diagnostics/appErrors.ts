import { Platform } from 'react-native';
import { supabase } from '../lib/supabase';
import { currentApp } from '../admin/appVersions';
import { currentArea } from '../usage/timeInApp';

// App errors (0479; Steve, Dec 2026, before the Jan 1 launch: "Let's build the
// app crashes work"). Every JavaScript error that would otherwise only reach
// the console is kept on the phone: a screen that failed to draw (ErrorBoundary,
// 'render'), any other uncaught error ('js'), and one that closes the app
// ('fatal'). Each is written to a file straight away (synchronously, so a fatal
// one lands before the app goes down) and sent with the next open
// (`flushAppErrors`, from reportLaunch) to `note_app_errors`. Admin → Overview →
// Status → App errors shows them. Native crashes never reach JavaScript; those
// still come from the phone's crash files.

export type AppErrorKind = 'render' | 'js' | 'fatal';

interface Entry {
  kind: AppErrorKind;
  message: string;
  stack: string | null;
  screen: string | null;
  app_version: string | null;
  ota_update_id: string | null;
  platform: string;
  os_version: string;
  at: string;
}

const NAME = 'hound-app-errors.json';
const KEEP = 25;
let queue: Entry[] | null = null;
let last: { key: string; at: number } | null = null;

function file(): import('expo-file-system').File | null {
  if (Platform.OS === 'web') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { File, Paths } = require('expo-file-system') as typeof import('expo-file-system');
    return new File(Paths.document, NAME);
  } catch {
    return null;
  }
}

function webStore(): Storage | null {
  try {
    return Platform.OS === 'web' && typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function load(): Entry[] {
  if (queue) return queue;
  let text: string | null = null;
  try {
    const f = file();
    if (f) text = f.exists ? f.textSync() : null;
    else text = webStore()?.getItem(NAME) ?? null;
  } catch {
    text = null;
  }
  try {
    const parsed = text ? JSON.parse(text) : [];
    queue = Array.isArray(parsed) ? (parsed as Entry[]) : [];
  } catch {
    queue = [];
  }
  return queue;
}

function save(list: Entry[]) {
  queue = list;
  try {
    const f = file();
    if (f) {
      if (list.length === 0) {
        if (f.exists) f.delete();
      } else f.write(JSON.stringify(list));
    } else {
      const s = webStore();
      if (list.length === 0) s?.removeItem(NAME);
      else s?.setItem(NAME, JSON.stringify(list));
    }
  } catch {
    // Diagnostics only: never let the error log throw.
  }
}

// Keeps one error. Never throws.
export function recordAppError(kind: AppErrorKind, e: unknown, extraStack?: string | null): void {
  try {
    const err = e instanceof Error ? e : new Error(typeof e === 'string' ? e : safeString(e));
    const message = `${err.name && err.name !== 'Error' ? `${err.name}: ` : ''}${err.message || 'Unknown error'}`.slice(0, 500);
    // The same error thrown again and again in a loop (a render retry) is kept once.
    const key = `${kind}:${message}`;
    const now = Date.now();
    if (last && last.key === key && now - last.at < 2000) return;
    last = { key, at: now };
    const stack = [err.stack ?? '', extraStack ? `Component stack:${extraStack}` : '']
      .filter(Boolean)
      .join('\n')
      .split('\n')
      .slice(0, 40)
      .join('\n')
      .slice(0, 4000);
    let app: ReturnType<typeof currentApp> | null = null;
    try {
      app = currentApp();
    } catch {
      app = null;
    }
    const entry: Entry = {
      kind,
      message,
      stack: stack || null,
      screen: safeArea(),
      app_version: app?.appVersion ?? null,
      ota_update_id: app?.otaUpdateId ?? null,
      platform: app?.platform ?? Platform.OS,
      os_version: app?.osVersion ?? String(Platform.Version ?? ''),
      at: new Date(now).toISOString(),
    };
    save([...load(), entry].slice(-KEEP));
  } catch {
    // Never let the error log throw.
  }
}

function safeString(v: unknown): string {
  try {
    return typeof v === 'object' ? JSON.stringify(v).slice(0, 300) : String(v);
  } catch {
    return 'Unknown error';
  }
}

function safeArea(): string | null {
  try {
    return currentArea();
  } catch {
    return null;
  }
}

let installed = false;
// Catches every uncaught JavaScript error, fatal or not, then hands it on to
// whatever handled it before (React Native's own, or installCrashCatcher's).
export function installAppErrorLog(): void {
  if (installed) return;
  installed = true;
  if (Platform.OS === 'web') {
    try {
      window.addEventListener('error', (ev) => recordAppError('js', ev.error ?? ev.message));
    } catch {
      // No window.
    }
    return;
  }
  const EU = (globalThis as unknown as {
    ErrorUtils?: {
      getGlobalHandler: () => (e: unknown, fatal?: boolean) => void;
      setGlobalHandler: (h: (e: unknown, fatal?: boolean) => void) => void;
    };
  }).ErrorUtils;
  if (!EU) return;
  const prev = EU.getGlobalHandler();
  EU.setGlobalHandler((e, fatal) => {
    recordAppError(fatal ? 'fatal' : 'js', e);
    prev(e, fatal);
  });
}

let flushing = false;
// Sends what's kept, signed in. Called on every open (reportLaunch).
export async function flushAppErrors(): Promise<void> {
  if (!supabase || flushing) return;
  const list = load();
  if (list.length === 0) return;
  flushing = true;
  try {
    const batch = list.slice(0, 20);
    const { error } = await supabase.rpc('note_app_errors', { p_errors: batch });
    if (error) return; // Offline, or a server without 0479: kept for next time.
    // Anything recorded while sending stays.
    save(load().filter((x) => !batch.includes(x)));
  } catch {
    // Kept for next time.
  } finally {
    flushing = false;
  }
}
