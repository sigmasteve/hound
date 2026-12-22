import { useCallback, useEffect, useRef, useState } from 'react';
import { buzz } from '../celebrate/feedback';
import {
  applyInputs,
  canAddInput,
  LENGTH,
  MS_PER_YARD,
  pitchSide,
  rulesFor,
  startRun,
  stepTo,
  type BkAction,
  type BkField,
  type BkInput,
  type BkKit,
  type BkResult,
  type BkRules,
  type BkRunState,
} from '../challenges/breakawayRun';

// A Breakaway run's clock and moves, shared by the 2D field (BkField2D) and
// the 3D one (Breakaway3D): Go starts it, 1 yard every MS_PER_YARD, the
// live engine (breakawayRun.ts, the server's rules) plays it yard by yard,
// and at the end onDone gets the moves to send and the phone's own result
// (the server's answer is the truth). The views read `view()` every frame.

export type BkPhase = 'ready' | 'run' | 'over';

export interface BkView {
  phase: BkPhase;
  // How far the runner has run, in yards (fractional), and its lane on
  // screen, eased toward the engine's.
  pos: number;
  shownLane: number;
  s: BkRunState;
  // This yard's moves applied (what's showing before the yard is played).
  pending: { lane: number; spinUntil: number; spinsLeft: number; hurdleUntil: number; hurdlesLeft: number; pitchesLeft: number; juice: number };
  rules: BkRules;
  // Rules v2: the side your trailer runs on (where a pitch goes; 0 none),
  // and the latest pitch (when, from and to which lane) for its toss.
  trailer: -1 | 0 | 1;
  pitch: { at: number; from: number; to: number } | null;
  spinning: boolean;
  hurdling: number; // 0..1 through the hurdle, -1 when not
  // The latest thing beaten (blocker, spin, hurdle, stiff-arm), its word, for a moment.
  word: { text: string; key: number } | null;
  // Each tackler's beaten time (ms, by index), for its fall.
  beatenAt: Record<number, number>;
  // Each bottle's taken time (ms, by index), for its pop.
  takenAt: Record<number, number>;
  now: number;
  end: BkResult | null;
  endAt: number;
  juiceLeft: number;
}

const FRAME_MS = 32;
const WORD_MS = 900;
const WORDS = { block: 'BLOCKED!', spin: 'SPIN!', hurdle: 'HURDLE!', stiff: 'STIFF-ARM!', bottle: '+ JUICE' } as const;

export function useBkRun(field: BkField, kit: BkKit, runKey: string, onDone: (inputs: BkInput[], local: BkResult) => void, disabled = false, v: 1 | 2 = 1) {
  const rules = rulesFor(v);
  const [phase, setPhase] = useState<BkPhase>('ready');
  const [, setFrame] = useState(0);
  const run = useRef<BkRunState>(startRun(field, kit, rules));
  const pitch = useRef<{ at: number; from: number; to: number } | null>(null);
  const inputs = useRef<BkInput[]>([]);
  const t0 = useRef(0);
  const endAt = useRef(0);
  const shownLane = useRef(run.current.lane);
  const lastFrame = useRef(0);
  const beatenAt = useRef<Record<number, number>>({});
  const takenAt = useRef<Record<number, number>>({});
  const word = useRef<{ text: string; key: number } | null>(null);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const setup = useRef({ field, kit, rules });
  setup.current = { field, kit, rules };

  // A new run (another field, kit or run number) starts over.
  const firstKey = useRef(runKey);
  useEffect(() => {
    if (firstKey.current === runKey) return;
    firstKey.current = runKey;
    run.current = startRun(setup.current.field, setup.current.kit, setup.current.rules);
    inputs.current = [];
    pitch.current = null;
    beatenAt.current = {};
    takenAt.current = {};
    word.current = null;
    shownLane.current = run.current.lane;
    setPhase('ready');
  }, [runKey]);

  const tick = useCallback(() => {
    const now = Date.now();
    const s = run.current;
    if (!s.end) {
      const reached = Math.floor((now - t0.current) / MS_PER_YARD);
      const n = stepTo(s, reached, inputs.current);
      if (n !== s) {
        n.tacklers.forEach((t, i) => {
          if (t.broken && !s.tacklers[i].broken) {
            beatenAt.current[i] = now;
            word.current = { text: WORDS[t.broken], key: now };
          }
        });
        n.bottles.forEach((b, i) => {
          if (b.takenAt != null && s.bottles[i].takenAt == null) {
            takenAt.current[i] = now;
            if (!word.current || now - word.current.key > 300) word.current = { text: `+${n.kit.bottleYards} JUICE`, key: now };
          }
        });
        if (n.broken.length > s.broken.length || n.got > s.got) buzz('light');
        run.current = n;
        if (n.end) {
          endAt.current = now;
          buzz(n.end.end === 'td' ? 'success' : 'warning');
          setPhase('over');
          doneRef.current([...inputs.current], n.end);
        }
      }
    }
    const want = applyInputs(run.current, run.current.y, inputs.current).lane;
    const dt = Math.min(100, now - (lastFrame.current || now));
    lastFrame.current = now;
    shownLane.current += (want - shownLane.current) * Math.min(1, dt / 70);
    if (Math.abs(want - shownLane.current) < 0.01) shownLane.current = want;
    setFrame((f) => f + 1);
  }, []);

  useEffect(() => {
    if (phase === 'ready') return;
    let raf = 0;
    let last = 0;
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      if (phase === 'over' && Date.now() - endAt.current > 2600) return;
      if (t - last < FRAME_MS) return;
      last = t;
      tick();
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [phase, tick]);

  const go = useCallback(() => {
    if (disabled || phase !== 'ready') return;
    t0.current = Date.now();
    lastFrame.current = 0;
    buzz('light');
    setPhase('run');
  }, [disabled, phase]);

  const act = useCallback(
    (a: BkAction) => {
      if (disabled || phase !== 'run' || run.current.end) return;
      const y = Math.floor((Date.now() - t0.current) / MS_PER_YARD);
      const yard = Math.max(y, run.current.y);
      if (!canAddInput(inputs.current, yard)) return;
      const before = a === 'P' ? applyInputs(run.current, yard, inputs.current) : null;
      inputs.current.push({ y: yard, a });
      if (a === 'P' && before) {
        const after = applyInputs(run.current, yard, inputs.current);
        if (after.pitchesLeft < before.pitchesLeft) {
          const now = Date.now();
          pitch.current = { at: now, from: before.lane, to: after.lane };
          // The ball goes to the trailer: the runner on screen is him now.
          shownLane.current = after.lane;
          word.current = { text: 'LATERAL!', key: now };
        }
      }
      buzz('light');
      setFrame((f) => f + 1);
    },
    [disabled, phase],
  );

  const view = useCallback((): BkView => {
    const s = run.current;
    const now = Date.now();
    let pos = 0;
    if (phase !== 'ready') {
      if (s.end) {
        // A touchdown carries on into the end zone a little.
        const extra = s.end.end === 'td' ? Math.min(4, (now - endAt.current) / (MS_PER_YARD * 1.6)) : 0;
        pos = s.end.yards + extra;
      } else pos = Math.max(0, Math.min((now - t0.current) / MS_PER_YARD, Math.min(s.juice, LENGTH)));
    }
    const pending = applyInputs(s, s.y, inputs.current);
    const spinUntil = s.end ? s.spinUntil : pending.spinUntil;
    const hurdleUntil = s.end ? s.hurdleUntil : pending.hurdleUntil;
    const spinning = phase !== 'ready' && spinUntil >= 0 && pos >= spinUntil - 2 && pos < spinUntil + 0.6;
    const hurdling = phase !== 'ready' && hurdleUntil >= 0 && pos >= hurdleUntil - 1 && pos < hurdleUntil + 0.6 ? (pos - (hurdleUntil - 1)) / 1.6 : -1;
    const w = word.current && now - word.current.key < WORD_MS ? word.current : null;
    const trailer = s.end || pending.pitchesLeft <= 0 ? 0 : pitchSide(s.rules, pending.lane, s.tacklers, s.y);
    return {
      phase,
      pos,
      shownLane: shownLane.current,
      s,
      pending,
      rules: s.rules,
      trailer,
      pitch: pitch.current,
      spinning,
      hurdling,
      word: w,
      beatenAt: beatenAt.current,
      takenAt: takenAt.current,
      now,
      end: s.end,
      endAt: endAt.current,
      juiceLeft: Math.max(0, (s.end ? s.juice : pending.juice) - Math.min(pos, s.juice)),
    };
  }, [phase]);

  return { phase, go, act, view };
}
