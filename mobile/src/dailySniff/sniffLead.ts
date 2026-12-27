// How many times Today has loaded with today's paper unread (Steve, Dec 2026:
// "I like Today's trivia is here! But maybe only the first or second time
// Today loads up, after that it should be whatever is pressing"). The paper's
// "Read it" leads under the yard for the first SNIFF_LEAD_LOADS loads of a
// day; after that it waits behind anything pressing. Kept on the phone.
import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const SNIFF_LEAD_LOADS = 2;
const KEY = 'hound.sniff.todayLoads';

function localDay(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function bump(): Promise<number> {
  const day = localDay();
  let n = 0;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const v = raw ? (JSON.parse(raw) as { day?: string; n?: number }) : null;
    if (v && v.day === day && typeof v.n === 'number') n = v.n;
  } catch {}
  n += 1;
  AsyncStorage.setItem(KEY, JSON.stringify({ day, n })).catch(() => {});
  return n;
}

// True while the paper should lead: counts a load as Today mounts and each
// time Hound comes back to the front, only while the paper is unread. Until
// the count is read it leads, so the first load never flickers.
export function useSniffLeads(unread: boolean): boolean {
  const [loads, setLoads] = useState(0);
  const unreadRef = useRef(unread);
  unreadRef.current = unread;
  const counted = useRef(false);
  useEffect(() => {
    if (unread && !counted.current) {
      counted.current = true;
      bump().then(setLoads);
    }
  }, [unread]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active' && unreadRef.current) bump().then(setLoads);
    });
    return () => sub.remove();
  }, []);
  return loads <= SNIFF_LEAD_LOADS;
}
