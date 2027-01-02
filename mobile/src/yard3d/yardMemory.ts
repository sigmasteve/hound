import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Kennel } from '../kennel/kennelApi';
import type { Yard } from '../kennel/yardApi';
import type { GardenPlot3D } from './garden3d';

// The yard remembers your hound (Steve, Jan 2027, a recording of Today
// opening: a plain brown dog and a "Your hound" house showed for a moment
// before Alfie and his castle came in). The last Kennel, yard and garden the
// server sent are kept on the phone, one copy per account, so the next open
// draws them straight away and the live reads only correct what changed
// (an outfit or a house bought on another phone). Nothing live is kept: the
// Move board, turns and the rest always wait for the server.

export interface YardMemory {
  kennel: Kennel | null;
  yard: Yard | null;
  garden: (GardenPlot3D | null)[] | null;
}

const KEY = 'hound.yard.memory';
const keyFor = (userId: string) => `${KEY}.${userId}`;
const EMPTY: YardMemory = { kennel: null, yard: null, garden: null };

// The copy in memory belongs to `memUser`; another account never reads it.
let mem: YardMemory = EMPTY;
let memUser: string | null = null;
let loading: Promise<YardMemory> | null = null;
let loaded = false;

function claim(userId: string) {
  if (memUser === userId) return;
  memUser = userId;
  mem = EMPTY;
  loaded = false;
  loading = null;
}

export function loadYardMemory(userId: string): Promise<YardMemory> {
  claim(userId);
  if (loaded) return Promise.resolve(mem);
  if (!loading) {
    loading = AsyncStorage.getItem(keyFor(userId))
      .then((raw) => {
        if (memUser !== userId) return EMPTY;
        if (raw) {
          const r = JSON.parse(raw) as Partial<YardMemory>;
          // A live read that landed while the phone's copy was loading wins.
          mem = { kennel: mem.kennel ?? r.kennel ?? null, yard: mem.yard ?? r.yard ?? null, garden: mem.garden ?? r.garden ?? null };
        }
        loaded = true;
        return mem;
      })
      .catch(() => {
        if (memUser === userId) loaded = true;
        return memUser === userId ? mem : EMPTY;
      });
  }
  return loading;
}

// What's known right now, without waiting (null until the phone's copy is read).
export function yardMemoryNow(userId: string | null | undefined): YardMemory | null {
  return userId && memUser === userId && loaded ? mem : null;
}

function save(userId: string, part: Partial<YardMemory>) {
  claim(userId);
  mem = { ...mem, ...part };
  // Write only once the old copy is in, so a part not read yet isn't lost.
  loadYardMemory(userId)
    .then(() => {
      if (memUser === userId) AsyncStorage.setItem(keyFor(userId), JSON.stringify(mem)).catch(() => {});
    })
    .catch(() => {});
}

export function rememberKennel(userId: string, kennel: Kennel) {
  if (JSON.stringify(mem.kennel) === JSON.stringify(kennel) && memUser === userId) return;
  save(userId, { kennel });
}
export function rememberYard(userId: string, yard: Yard) {
  if (JSON.stringify(mem.yard) === JSON.stringify(yard) && memUser === userId) return;
  save(userId, { yard });
}
export function rememberGarden(userId: string, garden: (GardenPlot3D | null)[]) {
  if (JSON.stringify(mem.garden) === JSON.stringify(garden) && memUser === userId) return;
  save(userId, { garden });
}

// This account's copy, once the phone has read it (`loaded`), for the first
// draw of the yard.
export function useYardMemory(userId: string | null | undefined): { memory: YardMemory; loaded: boolean } {
  const now = yardMemoryNow(userId);
  const [state, setState] = useState<{ user: string | null; memory: YardMemory; loaded: boolean }>({
    user: userId ?? null,
    memory: now ?? EMPTY,
    loaded: !!now,
  });
  useEffect(() => {
    if (!userId) return;
    let live = true;
    loadYardMemory(userId).then((m) => {
      if (live) setState({ user: userId, memory: m, loaded: true });
    });
    return () => {
      live = false;
    };
  }, [userId]);
  // A copy from another account is never handed out.
  if (state.user !== (userId ?? null)) return { memory: EMPTY, loaded: false };
  return { memory: state.memory, loaded: state.loaded };
}
