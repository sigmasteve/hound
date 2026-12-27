import { useCallback, useState } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from '@react-navigation/native';
import { supabase } from '../lib/supabase';
import { openLegends, type LegendsOpened } from './openLegends';

// Hound Legends in Hound (0511; Steve, Dec 2026: "Today should stay uncluttered
// and only show Legends for those who have it"; a signpost in the yard, a tile
// in the Kennel's games row).
//
// Who has it is the server's: the game says hello whenever it opens signed in
// (game.players), with the kind of phone. A phone can't ask whether an app is
// installed without a new native build, so a tap is the test: when the game
// doesn't open, the signpost goes from this phone until the game says hello
// again (a later last_at).

export type LegendsPlace = 'yard' | 'kennel' | 'sheet';
type LegendsNote = 'seen' | 'tap' | LegendsOpened | 'missing' | 'story';

export interface HoundLegendsMe {
  played: boolean;
  lastAt: string | null;
  phone: 'ios' | 'ipad' | 'android' | null;
}

// How recently someone must have played for the yard's signpost.
const RECENT_DAYS = 30;
const MISSING_KEY = 'hound.legends.missing';
const SEEN_KEY = 'hound.legends.seen.';

let cached: HoundLegendsMe | null = null;

export async function getMyHoundLegends(): Promise<HoundLegendsMe | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('my_hound_game');
  if (error || !data) return null;
  const d = data as { played?: boolean; last_at?: string | null; phone?: string | null };
  const phone = d.phone === 'ios' || d.phone === 'ipad' || d.phone === 'android' ? d.phone : null;
  cached = { played: !!d.played, lastAt: d.last_at ?? null, phone };
  return cached;
}

export function noteLegends(place: LegendsPlace, what: LegendsNote): void {
  if (!supabase) return;
  supabase.rpc('note_legends', { p_place: place, p_what: what }).then(
    () => {},
    () => {},
  );
}

// Seen counts once a day a place, from this phone.
export function noteLegendsSeen(place: LegendsPlace): void {
  const day = new Date().toDateString();
  AsyncStorage.getItem(SEEN_KEY + place)
    .then((v) => {
      if (v === day) return;
      AsyncStorage.setItem(SEEN_KEY + place, day).catch(() => {});
      noteLegends(place, 'seen');
    })
    .catch(() => {});
}

// Played lately on this kind of phone (an iPad's game opens on an iPhone too:
// both are iOS to the phone's links).
export function playsHere(me: HoundLegendsMe | null, missingAt: string | null, now = Date.now()): boolean {
  if (!me?.played || !me.lastAt || !me.phone) return false;
  const kind = me.phone === 'android' ? 'android' : 'ios';
  if (Platform.OS !== kind) return false;
  const last = Date.parse(me.lastAt);
  if (!Number.isFinite(last) || now - last > RECENT_DAYS * 86400000) return false;
  if (missingAt && Date.parse(missingAt) > last) return false;
  return true;
}

// The yard and the Kennel: whether this person plays here, and the tap.
export function useHoundLegends(): {
  me: HoundLegendsMe | null;
  playsHere: boolean;
  open: (place: LegendsPlace) => Promise<LegendsOpened>;
} {
  const [me, setMe] = useState<HoundLegendsMe | null>(cached);
  const [missingAt, setMissingAt] = useState<string | null>(null);
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS === 'web') return;
      let live = true;
      AsyncStorage.getItem(MISSING_KEY)
        .then((v) => live && setMissingAt(v))
        .catch(() => {});
      getMyHoundLegends()
        .then((m) => live && m && setMe(m))
        .catch(() => {});
      return () => {
        live = false;
      };
    }, []),
  );
  const here = playsHere(me, missingAt);
  const open = useCallback(
    async (place: LegendsPlace): Promise<LegendsOpened> => {
      noteLegends(place, 'tap');
      const opened = await openLegends('open');
      noteLegends(place, opened);
      if (opened !== 'game' && here) {
        // They had it here, and it's gone: no signpost until it's back.
        noteLegends(place, 'missing');
        const at = new Date().toISOString();
        setMissingAt(at);
        AsyncStorage.setItem(MISSING_KEY, at).catch(() => {});
      }
      return opened;
    },
    [here],
  );
  return { me, playsHere: here, open };
}
