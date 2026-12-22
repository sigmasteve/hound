// Translate in chats (0460; Tr1-Tr5 on the design canvas). A message from
// someone else that isn't in your language gets a small Translate under it
// (langDetect.ts guesses on the phone); a tap shows it in your language in
// place, with See original. After your second tap in a chat, a one-time card
// offers Always translate for that chat (a person's own, on the server), and
// then each such message arrives translated. The chat-translate Edge Function
// does the work and keeps each translation, so the next reader gets it free.
// Your language is the phone's, unless you pick one (the chat's ⋯ menu).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';
import { detectLang } from './langDetect';
import type { ChatMessage } from './socialApi';

const LANG_KEY = 'hound.chat.translateLang';
const tapsKey = (chat: string) => `hound.chat.translateTaps.${chat}`;
const offerKey = (chat: string) => `hound.chat.translateOffer.${chat}`;
const OFFER_AFTER = 2;

// The phone's language ("de-AT" → "de"), English if it can't tell.
export function phoneLang(): string {
  try {
    const locale = Intl.DateTimeFormat().resolvedOptions().locale ?? '';
    const base = locale.split(/[-_]/)[0]?.toLowerCase();
    if (base === 'nb' || base === 'nn') return 'no';
    return base && /^[a-z]{2,3}$/.test(base) ? base : 'en';
  } catch {
    return 'en';
  }
}

let picked: string | null | undefined;
const listeners = new Set<(l: string) => void>();

export async function readerLang(): Promise<string> {
  if (picked === undefined) {
    picked = await AsyncStorage.getItem(LANG_KEY).catch(() => null);
  }
  return picked || phoneLang();
}

// null goes back to the phone's language.
export async function setReaderLang(lang: string | null): Promise<void> {
  picked = lang;
  if (lang) await AsyncStorage.setItem(LANG_KEY, lang).catch(() => {});
  else await AsyncStorage.removeItem(LANG_KEY).catch(() => {});
  const l = lang || phoneLang();
  listeners.forEach((f) => f(l));
}

// The language you picked, or null for the phone's.
export function pickedLang(): string | null {
  return picked || null;
}

export function useReaderLang(): string {
  const [lang, setLang] = useState<string>(picked || phoneLang());
  useEffect(() => {
    let on = true;
    readerLang().then((l) => on && setLang(l));
    listeners.add(setLang);
    return () => {
      on = false;
      listeners.delete(setLang);
    };
  }, []);
  return lang;
}

export function noteTranslate(kind: 'tap' | 'original' | 'comment_tap' | 'comment_original' | 'offer_shown' | 'offer_yes' | 'offer_no' | 'limit' | 'lang_pick'): void {
  if (!supabase) return;
  Promise.resolve(supabase.rpc('note_chat_translate', { p_kind: kind })).catch(() => {});
}

export interface TranslateState {
  on: boolean;
  auto: boolean;
  left: number;
}

export async function getTranslateState(chatId: string): Promise<TranslateState | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('chat_translate_state', { p_chat: chatId });
  // A server before 0460: no Translate at all.
  if (error || !data) return null;
  return { on: data.on !== false, auto: data.auto === true, left: Number(data.left ?? 0) };
}

export async function setAutoTranslate(chatId: string, on: boolean): Promise<TranslateState | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('chat_set_auto_translate', { p_chat: chatId, p_on: on });
  if (error) throw new Error(error.message);
  return { on: data?.on !== false, auto: data?.auto === true, left: Number(data?.left ?? 0) };
}

type Result = { ok: boolean; items: { id: string; from: string | null; text: string }[]; left: number | null; short: boolean };

export async function translate(ids: string[], lang: string, kind: 'chat' | 'comment' = 'chat'): Promise<Result> {
  if (!supabase || ids.length === 0) return { ok: false, items: [], left: null, short: false };
  const { data, error } = await supabase.functions.invoke('chat-translate', { body: kind === 'comment' ? { ids, lang, kind } : { ids, lang } });
  if (error || !data) return { ok: false, items: [], left: null, short: false };
  return {
    ok: data.ok === true,
    items: Array.isArray(data.items) ? data.items : [],
    left: data.left == null ? null : Number(data.left),
    short: data.short === true,
  };
}

export type Shown = { status: 'loading' } | { status: 'done'; text: string; from: string | null; original: boolean } | { status: 'failed' };

// Whether a message is one to offer Translate on: someone else's words, in a
// language that isn't yours.
export function wantsTranslate(m: ChatMessage, lang: string): string | null {
  if (m.mine || m.deleted || (m.kind !== 'text' && m.kind !== 'nudge') || !m.body) return null;
  const from = detectLang(m.body);
  return from && from !== lang ? from : null;
}

export function useChatTranslate(chatId: string, msgs: ChatMessage[]) {
  const lang = useReaderLang();
  const [state, setState] = useState<TranslateState | null>(null);
  const [shown, setShown] = useState<Record<string, Shown>>({});
  const [offer, setOffer] = useState(false);
  const [limitHit, setLimitHit] = useState(false);
  const shownRef = useRef(shown);
  shownRef.current = shown;
  const asked = useRef(new Set<string>());

  useEffect(() => {
    let on = true;
    getTranslateState(chatId).then((s) => on && setState(s));
    return () => {
      on = false;
    };
  }, [chatId]);

  // A new language: what's shown was for the old one.
  useEffect(() => {
    setShown({});
    asked.current = new Set();
  }, [lang]);

  const run = useCallback(
    async (ids: string[]) => {
      const fresh = ids.filter((id) => !asked.current.has(id));
      if (fresh.length === 0) return;
      fresh.forEach((id) => asked.current.add(id));
      setShown((s) => {
        const n = { ...s };
        for (const id of fresh) n[id] = { status: 'loading' };
        return n;
      });
      const r = await translate(fresh, lang);
      setShown((s) => {
        const n = { ...s };
        const got = new Set<string>();
        for (const it of r.items) {
          got.add(it.id);
          // The server says it was already in your language: nothing to show.
          if (it.from === lang) delete n[it.id];
          else n[it.id] = { status: 'done', text: it.text, from: it.from, original: false };
        }
        for (const id of fresh) if (!got.has(id)) n[id] = { status: 'failed' };
        return n;
      });
      // A failed one can be tapped again.
      for (const id of fresh) if (!r.items.some((it) => it.id === id)) asked.current.delete(id);
      if (r.left != null) setState((s) => (s ? { ...s, left: r.left as number } : s));
      if (r.short) {
        setLimitHit(true);
        noteTranslate('limit');
      }
    },
    [lang],
  );

  const on = state?.on === true;
  const candidates = useMemo(() => {
    if (!on) return new Map<string, string>();
    const out = new Map<string, string>();
    for (const m of msgs) {
      const from = wantsTranslate(m, lang);
      if (from) out.set(m.id, from);
    }
    return out;
  }, [msgs, lang, on]);

  // Always translate: each new one as it arrives, a batch at a time.
  useEffect(() => {
    if (!on || !state?.auto || limitHit) return;
    const ids = [...candidates.keys()].filter((id) => !shownRef.current[id] && !asked.current.has(id)).slice(-20);
    if (ids.length) run(ids);
  }, [candidates, on, state?.auto, limitHit, run]);

  const tap = useCallback(
    async (m: ChatMessage) => {
      noteTranslate('tap');
      run([m.id]);
      if (state?.auto) return;
      const n = Number((await AsyncStorage.getItem(tapsKey(chatId)).catch(() => null)) ?? 0) + 1;
      AsyncStorage.setItem(tapsKey(chatId), String(n)).catch(() => {});
      if (n >= OFFER_AFTER && !(await AsyncStorage.getItem(offerKey(chatId)).catch(() => null))) {
        AsyncStorage.setItem(offerKey(chatId), 'shown').catch(() => {});
        setOffer(true);
        noteTranslate('offer_shown');
      }
    },
    [chatId, run, state?.auto],
  );

  const toggleOriginal = useCallback((m: ChatMessage) => {
    setShown((s) => {
      const cur = s[m.id];
      if (!cur || cur.status !== 'done') return s;
      if (!cur.original) noteTranslate('original');
      return { ...s, [m.id]: { ...cur, original: !cur.original } };
    });
  }, []);

  const setAuto = useCallback(
    async (v: boolean) => {
      try {
        const s = await setAutoTranslate(chatId, v);
        if (s) setState(s);
      } catch {
        // Stays as it was.
      }
    },
    [chatId],
  );

  const answerOffer = useCallback(
    (yes: boolean) => {
      setOffer(false);
      noteTranslate(yes ? 'offer_yes' : 'offer_no');
      if (yes) setAuto(true);
    },
    [setAuto],
  );

  return { lang, on, auto: state?.auto === true, left: state?.left ?? null, candidates, shown, tap, toggleOriginal, setAuto, offer, answerOffer, limitHit };
}
