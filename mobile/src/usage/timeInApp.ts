import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';
import { newId } from '../offline/outbox';

// Time in Hound (0310_time_in_app.sql; Steve, Dec 2026). A visit runs from
// Hound coming to the front until it goes to the background. Its seconds
// are split by where they were spent: Main's tab (Today, Move, Fast, Games,
// Together · Friends / Clubs / Community / Pack, Hound; tabArea in
// tabs/mainTabs.ts) or the screen opened over it, by its route name
// (Fasting, ChallengeDetail...). Under 3 s is dropped and over 30 min
// capped (the parts scaled down to match), so a phone left open isn't
// hours. Visits are kept on the phone and sent in a batch the next time
// Hound comes to the front: nothing goes out mid-visit, and offline is
// fine. The server takes each visit once, by its id.

const MIN_SECS = 3;
const MAX_SECS = 1800;
const KEEP = 300;

interface Visit {
  id: string;
  at: string;
  secs: number;
  parts: Record<string, number>;
  platform: string;
}

let route: string | null = null;
let tab = 'Today';
let open: { id: string; at: number; parts: Record<string, number>; area: string; since: number } | null = null;
let flushing = false;

const areaNow = () => (route == null || route === 'Main' ? tab : route);

// Credit the time since the last change to where it was spent.
function credit(now: number) {
  if (!open) return;
  open.parts[open.area] = (open.parts[open.area] ?? 0) + Math.max(0, now - open.since) / 1000;
  open.since = now;
}

function moved() {
  if (!open) return;
  credit(Date.now());
  open.area = areaNow();
}

// Where the person is now: Main's tab, or the screen over it (App errors).
export function currentArea(): string {
  return areaNow();
}

// The screen showing now (the push ask stays off the welcome wizard).
export function currentRoute(): string | null {
  return route;
}

// The root navigator's focused screen (RootNavigator).
export function noteRoute(name: string | undefined) {
  if (!name || name === route) return;
  credit(Date.now());
  route = name;
  if (open) open.area = areaNow();
}

// Main's tab, by its area's name (MainScreen, tabArea).
export function noteTab(next: string) {
  if (next === tab) return;
  credit(Date.now());
  tab = next;
  moved();
}

function start() {
  if (open) return;
  const now = Date.now();
  open = { id: newId(), at: now, parts: {}, area: areaNow(), since: now };
}

async function end(key: string) {
  if (!open) return;
  const now = Date.now();
  credit(now);
  const v = open;
  open = null;
  let secs = (now - v.at) / 1000;
  if (secs < MIN_SECS) return;
  const scale = secs > MAX_SECS ? MAX_SECS / secs : 1;
  secs = Math.min(secs, MAX_SECS);
  const parts: Record<string, number> = {};
  for (const [k, s] of Object.entries(v.parts)) {
    const n = Math.floor(s * scale);
    if (n > 0) parts[k.slice(0, 40)] = n;
  }
  const visit: Visit = { id: v.id, at: new Date(v.at).toISOString(), secs: Math.round(secs), parts, platform: Platform.OS };
  try {
    const kept = JSON.parse((await AsyncStorage.getItem(key)) ?? '[]') as Visit[];
    await AsyncStorage.setItem(key, JSON.stringify([...kept, visit].slice(-KEEP)));
  } catch {
    // Lost, not wrong.
  }
}

async function flush(key: string) {
  if (!supabase || flushing) return;
  flushing = true;
  try {
    const kept = JSON.parse((await AsyncStorage.getItem(key)) ?? '[]') as Visit[];
    if (kept.length === 0) return;
    const batch = kept.slice(0, 200);
    const { error } = await supabase.rpc('record_app_visits', { p_visits: batch });
    if (error) return; // Kept for next time (offline, or before 0310 has run).
    const sent = new Set(batch.map((v) => v.id));
    const now = JSON.parse((await AsyncStorage.getItem(key)) ?? '[]') as Visit[];
    await AsyncStorage.setItem(key, JSON.stringify(now.filter((v) => !sent.has(v.id))));
  } catch {
    // Next time.
  } finally {
    flushing = false;
  }
}

// RootNavigator's, while someone is signed in. Visits are kept per person,
// so a phone shared between two accounts doesn't mix them up.
export function useTimeInApp(userId: string | null | undefined) {
  useEffect(() => {
    if (!userId) return;
    const key = `hound:app-visits:${userId}`;
    if (AppState.currentState === 'active') start();
    void flush(key);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        start();
        void flush(key);
      } else {
        void end(key);
      }
    });
    return () => {
      sub.remove();
      void end(key);
    };
  }, [userId]);
}
