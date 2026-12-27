// The frames board and the sign on the wall over the pins, in the 3D lane
// (Lane3D.tsx). A phone's 3D scene can't draw text, so they're drawn here
// as LED dots, a 5×7 font painted into a pixel buffer that becomes a
// texture, like an alley's scoreboard. Pure: no three.js in this file.

const FONT: Record<string, string[]> = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '00010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '10001', '11001', '10101', '10011', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '10101', '01010'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  '3': ['11111', '00010', '00100', '00010', '00001', '10001', '01110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '/': ['00001', '00001', '00010', '00100', '01000', '10000', '10000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  ':': ['00000', '01100', '01100', '00000', '01100', '01100', '00000'],
  "'": ['00100', '00100', '01000', '00000', '00000', '00000', '00000'],
  '!': ['00100', '00100', '00100', '00100', '00100', '00000', '00100'],
  '+': ['00000', '00100', '00100', '11111', '00100', '00100', '00000'],
  '&': ['01100', '10010', '10100', '01000', '10101', '10010', '01101'],
  '_': ['00000', '00000', '00000', '00000', '00000', '00000', '11111'],
};

// 5 dots wide and a dot between letters.
export const textWidth = (text: string) => Math.max(0, text.length * 6 - 1);

type RGB = [number, number, number];
const rgb = (hex: string): RGB => {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
};

export interface Pixels {
  w: number;
  h: number;
  // RGBA, the first row the bottom (as a texture reads it).
  data: Uint8Array;
  // Drawn in the smooth font (smoothly filtered, not as sharp dots).
  smooth?: boolean;
  // Texels per dot: 1 for LED dots, SMOOTH_PX for the smooth font. Sizes
  // and positions are in dots either way, so a sign keeps its shape.
  k?: number;
}

// Texels per dot in the smooth font.
export const SMOOTH_PX = 6;

// bg 'none': clear, so only the letters show (a label on a board's frame).
function canvas(w: number, h: number, bg: string, smooth = false): Pixels {
  const k = smooth ? SMOOTH_PX : 1;
  const W = w * k;
  const H = h * k;
  const data = new Uint8Array(W * H * 4);
  if (bg !== 'none') {
    const [r, g, b] = rgb(bg);
    for (let i = 0; i < W * H; i++) data.set([r, g, b, 255], i * 4);
  }
  return { w: W, h: H, data, smooth, k };
}

// x, y from the top left, in texels.
function dot(p: Pixels, x: number, y: number, c: RGB) {
  if (x < 0 || y < 0 || x >= p.w || y >= p.h) return;
  p.data.set([c[0], c[1], c[2], 255], ((p.h - 1 - y) * p.w + x) * 4);
}

// A share a of colour c over what's there.
function blend(p: Pixels, x: number, y: number, c: RGB, a: number) {
  if (x < 0 || y < 0 || x >= p.w || y >= p.h || a <= 0) return;
  const i = ((p.h - 1 - y) * p.w + x) * 4;
  const d = p.data;
  if (d[i + 3] < 255) {
    // A clear canvas: the letter's colour, as opaque as it covers.
    d.set(c, i);
    d[i + 3] = Math.max(d[i + 3], Math.round(255 * Math.min(1, a)));
    return;
  }
  for (let j = 0; j < 3; j++) d[i + j] = Math.round(d[i + j] + (c[j] - d[i + j]) * Math.min(1, a));
}

// In dots.
function rect(p: Pixels, x: number, y: number, w: number, h: number, hex: string) {
  const c = rgb(hex);
  const k = p.k ?? 1;
  for (let j = y * k; j < (y + h) * k; j++) for (let i = x * k; i < (x + w) * k; i++) dot(p, i, j, c);
}

function text(p: Pixels, s: string, x: number, y: number, hex: string, maxW = Infinity) {
  const c = rgb(hex);
  let cx = x;
  for (const ch of s.toUpperCase()) {
    if (cx + 5 > x + maxW) break;
    if (p.smooth) smoothGlyph(p, ch, cx, y, c);
    else {
      const g = FONT[ch];
      if (g) for (let j = 0; j < 7; j++) for (let i = 0; i < 5; i++) if (g[j][i] === '1') dot(p, cx + i, y + j, c);
    }
    cx += 6;
  }
}

// ── The smooth font (Steve, Dec 2026: "Is there a way to make the numbers
// not look so block-y") ──
// The same 5×7 cell as the dots, so every layout is unchanged, but each
// letter is drawn as rounded strokes with soft edges, SMOOTH_PX texels a
// dot. Each glyph is a path in a 4 wide, 7 tall box, y down: M x y (move),
// L x y (line), Q cx cy x y (curve), A cx cy rx ry from to (an arc, in
// degrees, 0 is right and 90 down; it carries on the stroke), D x y (a dot).
const SMOOTH: Record<string, string> = {
  A: 'M 0 7 L 2 0 L 4 7 M 0.75 4.6 L 3.25 4.6',
  B: 'M 0 3.4 L 2.4 3.4 Q 4 3.4 4 5.2 Q 4 7 2.4 7 L 0 7 L 0 0 L 2.2 0 Q 3.7 0 3.7 1.7 Q 3.7 3.4 2.2 3.4',
  C: 'A 2.1 3.5 2.1 3.5 315 45',
  D: 'M 0 0 L 0 7 L 1.6 7 Q 4 7 4 3.5 Q 4 0 1.6 0 L 0 0',
  E: 'M 4 0 L 0 0 L 0 7 L 4 7 M 0 3.5 L 3 3.5',
  F: 'M 4 0 L 0 0 L 0 7 M 0 3.5 L 3 3.5',
  G: 'A 2.1 3.5 2.1 3.5 315 30 L 3.95 3.9 L 2.4 3.9',
  H: 'M 0 0 L 0 7 M 4 0 L 4 7 M 0 3.5 L 4 3.5',
  I: 'M 2 0 L 2 7 M 0.8 0 L 3.2 0 M 0.8 7 L 3.2 7',
  J: 'M 3.6 0 L 3.6 5.1 Q 3.6 7 1.8 7 Q 0 7 0 5.3',
  K: 'M 0 0 L 0 7 M 4 0 L 0 4.4 M 1.4 2.9 L 4 7',
  L: 'M 0 0 L 0 7 L 3.8 7',
  M: 'M 0 7 L 0 0 L 2 4 L 4 0 L 4 7',
  N: 'M 0 7 L 0 0 L 4 7 L 4 0',
  O: 'A 2 3.5 2 3.5 0 360',
  P: 'M 0 7 L 0 0 L 2.3 0 Q 4 0 4 1.9 Q 4 3.8 2.3 3.8 L 0 3.8',
  Q: 'A 2 3.5 2 3.5 0 360 M 2.5 5.2 L 4.1 7.1',
  R: 'M 0 7 L 0 0 L 2.3 0 Q 4 0 4 1.9 Q 4 3.8 2.3 3.8 L 0 3.8 M 2.1 3.8 L 4 7',
  S: 'M 3.8 0.9 Q 3.2 0 2 0 Q 0.1 0 0.1 1.8 Q 0.1 3.2 2 3.5 Q 3.9 3.8 3.9 5.2 Q 3.9 7 2 7 Q 0.7 7 0 6',
  T: 'M 0 0 L 4 0 M 2 0 L 2 7',
  U: 'M 0 0 L 0 5 Q 0 7 2 7 Q 4 7 4 5 L 4 0',
  V: 'M 0 0 L 2 7 L 4 0',
  W: 'M 0 0 L 0.9 7 L 2 2.6 L 3.1 7 L 4 0',
  X: 'M 0 0 L 4 7 M 4 0 L 0 7',
  Y: 'M 0 0 L 2 3.6 L 4 0 M 2 3.6 L 2 7',
  Z: 'M 0 0 L 4 0 L 0 7 L 4 7',
  '0': 'A 2 3.5 2 3.5 0 360',
  '1': 'M 0.9 1.3 L 2.3 0 L 2.3 7',
  '2': 'A 2 2 2 2 200 380 L 0 7 L 4 7',
  '3': 'A 2 1.75 1.85 1.75 205 450 A 2 5.25 1.95 1.75 270 515',
  '4': 'M 3 7 L 3 0 L 0 4.9 L 4 4.9',
  '5': 'M 3.8 0 L 0.5 0 L 0.3 3.4 A 2 4.85 2 2.15 220 500',
  '6': 'A 2 5 2 2 0 360 M 3.5 0.3 Q 0 0.9 0 5',
  '7': 'M 0 0 L 4 0 L 1.3 7',
  '8': 'A 2 1.7 1.75 1.7 0 360 M 2 3.4 A 2 5.15 2 1.85 270 630',
  '9': 'A 2 2 2 2 0 360 M 4 2 Q 4 6.1 0.5 6.7',
  '-': 'M 0.8 3.6 L 3.2 3.6',
  '/': 'M 3.6 0 L 0.4 7',
  '.': 'D 2 6.8',
  ':': 'D 2 2 D 2 6',
  "'": 'M 2 0 L 2 1.8',
  '!': 'M 2 0 L 2 4.6 D 2 6.8',
  '+': 'M 2 1.6 L 2 5.6 M 0 3.6 L 4 3.6',
  '&': 'M 4 7 L 1 2.4 Q 0.4 1.4 1 0.6 Q 2 -0.2 3 0.6 Q 3.6 1.4 2.8 2.4 L 0.6 4.4 Q -0.2 5.6 0.6 6.5 Q 1.8 7.4 3 6.3 L 4 4.8',
  _: 'M 0 7 L 4 7',
};

// A glyph's strokes, each a list of points (x, y) in its box; made once.
const strokesMade = new Map<string, number[][]>();
function strokesOf(ch: string): number[][] {
  const had = strokesMade.get(ch);
  if (had) return had;
  const out: number[][] = [];
  const tok = (SMOOTH[ch] ?? '').split(' ').filter(Boolean);
  let cur: number[] | null = null;
  let i = 0;
  const num = () => parseFloat(tok[i++]);
  const last = () => (cur && cur.length ? [cur[cur.length - 2], cur[cur.length - 1]] : [0, 0]);
  while (i < tok.length) {
    const op = tok[i++];
    if (op === 'M' || op === 'D') {
      cur = [num(), num()];
      out.push(cur);
      if (op === 'D') cur = null;
    } else if (op === 'L' && cur) cur.push(num(), num());
    else if (op === 'Q' && cur) {
      const [x0, y0] = last();
      const cx = num();
      const cy = num();
      const x1 = num();
      const y1 = num();
      for (let k = 1; k <= 8; k++) {
        const t = k / 8;
        const u = 1 - t;
        cur.push(u * u * x0 + 2 * u * t * cx + t * t * x1, u * u * y0 + 2 * u * t * cy + t * t * y1);
      }
    } else if (op === 'A') {
      const cx = num();
      const cy = num();
      const rx = num();
      const ry = num();
      const a0 = num();
      const a1 = num();
      if (!cur) {
        cur = [];
        out.push(cur);
      }
      const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) / 10));
      for (let k = 0; k <= n; k++) {
        const a = ((a0 + ((a1 - a0) * k) / n) * Math.PI) / 180;
        cur.push(cx + rx * Math.cos(a), cy + ry * Math.sin(a));
      }
    }
  }
  strokesMade.set(ch, out);
  return out;
}

// One letter in the smooth font in the 5×7 cell at dot (x, y): the box
// spans the cell's middle 4 dots across and 6 down (the strokes' width
// fills it out), each texel shaded by how far it is from the nearest stroke.
function smoothGlyph(p: Pixels, ch: string, x: number, y: number, c: RGB) {
  const k = p.k ?? SMOOTH_PX;
  const strokes = strokesOf(ch).map((st) => st.map((v, i) => (i % 2 ? (y + 0.5 + (v * 6) / 7) * k : (x + 0.5 + v) * k)));
  if (!strokes.length) return;
  const r = 0.58 * k;
  const x0 = Math.floor((x - 0.3) * k);
  const x1 = Math.ceil((x + 5.3) * k);
  const y0 = Math.floor((y - 0.3) * k);
  const y1 = Math.ceil((y + 7.3) * k);
  for (let py = y0; py < y1; py++)
    for (let px = x0; px < x1; px++) {
      const qx = px + 0.5;
      const qy = py + 0.5;
      let d2 = Infinity;
      for (const st of strokes) {
        if (st.length === 2) d2 = Math.min(d2, (qx - st[0]) ** 2 + (qy - st[1]) ** 2);
        for (let i = 2; i + 1 < st.length; i += 2) {
          const ax = st[i - 2];
          const ay = st[i - 1];
          const dx = st[i] - ax;
          const dy = st[i + 1] - ay;
          const l2 = dx * dx + dy * dy;
          const t = l2 > 0 ? Math.max(0, Math.min(1, ((qx - ax) * dx + (qy - ay) * dy) / l2)) : 0;
          d2 = Math.min(d2, (qx - ax - dx * t) ** 2 + (qy - ay - dy * t) ** 2);
        }
      }
      blend(p, px, py, c, r + 0.5 - Math.sqrt(d2));
    }
}

const centered = (p: Pixels, s: string, cx: number, y: number, hex: string, maxW: number) => {
  const shown = s.slice(0, Math.floor((maxW + 1) / 6));
  text(p, shown, Math.round(cx - textWidth(shown) / 2), y, hex);
};

export interface BoardFrame {
  f: number;
  marks: string[];
  cum: number | null;
}

export const BOARD_W = 320;
export const BOARD_H = 32;

// The frames board: who's leading and their total on the left, then their
// ten frames, the marks over the running score, as LaneArt's board has it.
export function drawBoard(label: string, name: string, frames: BoardFrame[]): Pixels {
  const p = canvas(BOARD_W, BOARD_H, '#0b0a14');
  rect(p, 0, 0, BOARD_W, 1, '#4b3cb3');
  rect(p, 0, BOARD_H - 1, BOARD_W, 1, '#4b3cb3');
  rect(p, 0, 0, 1, BOARD_H, '#4b3cb3');
  rect(p, BOARD_W - 1, 0, 1, BOARD_H, '#4b3cb3');
  text(p, label, 5, 6, '#b9b0ef', 104);
  text(p, name, 5, 19, '#ffd24a', 104);
  const byF = new Map(frames.map((f) => [f.f, f]));
  const x0 = 114;
  const cw = (BOARD_W - x0 - 3) / 10;
  for (let f = 1; f <= 10; f++) {
    const x = Math.round(x0 + (f - 1) * cw);
    rect(p, x, 3, Math.round(cw) - 2, BOARD_H - 6, '#1d1b33');
    const fr = byF.get(f);
    if (!fr) continue;
    const mid = x + (Math.round(cw) - 2) / 2;
    centered(p, fr.marks.join(''), mid, 6, '#ffffff', Math.round(cw) - 2);
    if (fr.cum != null) centered(p, String(fr.cum), mid, 19, '#ffd24a', Math.round(cw) - 2);
  }
  return p;
}

// Fewer dots across than the board, so its letters come out bigger.
export const SIGN_H = 11;

// The sign under it: HOUND, the sponsor's name, or STRIKE. As wide as its
// words (a fixed 72 dots cut a sponsor's longer name, "W CONSULTIN"), 40
// dots at least, 24 letters at most.
// smooth: in the smooth font, for a painted sign or a banner rather than
// an LED board.
export function drawSign(label: string, bg: string, fg: string, smooth = false): Pixels {
  const shown = label.slice(0, 24);
  const w = Math.max(40, textWidth(shown) + 8);
  const p = canvas(w, SIGN_H, bg, smooth);
  centered(p, shown, w / 2, 2, fg, w - 4);
  return p;
}

// A flag (Hound Range's flagsticks; Steve, Dec 2026: "Flags can be a little
// larger with the number/distance on it ... make it so the contrast sticks
// out"): tight round the words so they fill it, dark on white, framed in the
// band's colour with a thicker edge by the stick. A flag is cloth, so it's in
// the smooth font.
export function drawFlag(label: string, band: string, fg = '#14181f', bg = '#ffffff'): Pixels {
  const shown = label.slice(0, 20);
  const w = textWidth(shown) + 8;
  const p = canvas(w, 11, band, true);
  rect(p, 3, 1, w - 4, 9, bg);
  text(p, shown, 5, 2, fg);
  return p;
}

// One letter on its own (Hound Pinball's lane lights, 0353): 5×7 dots in
// a 7×9 square.
// smooth: in the smooth font (bg 'none' for the letter alone, like the
// files and ranks on Hound Chess's 3D board).
export function drawGlyph(ch: string, bg: string, fg: string, smooth = false): Pixels {
  const p = canvas(7, 9, bg, smooth);
  text(p, ch, 1, 1, fg);
  return p;
}

// The yard's Move board (Today, 0441): your place big and a line under it
// ("2ND" over "341 TO 1ST"; rank/boardPlace.ts). A fixed 252 × 78 dots, the
// shape of the board's face (6.8 × 2.1), so the letters aren't stretched
// whatever they say, and fine enough for a clear space between the two lines
// (Steve, Dec 2026: "add some padding between place and 'steps to 1st'").
// Each line is drawn as big as fits: the place up to five texels a dot, the
// line under it up to three.
export const SCORE_W = 252;
export const SCORE_H = 78;
// Text at the largest whole scale up to most that fits the width, centred
// across and in the band from y that is most * 7 high.
function scaled(p: Pixels, s: string, y: number, hex: string, most: number): number {
  const w = textWidth(s);
  const k = Array.from({ length: most }, (_, i) => most - i).find((n) => w * n <= SCORE_W - 12) ?? 1;
  const c = rgb(hex);
  let cx = Math.round((SCORE_W - w * k) / 2);
  const cy = y + Math.round(((most - k) * 7) / 2);
  for (const ch of s) {
    const g = FONT[ch];
    if (g)
      for (let j = 0; j < 7; j++)
        for (let i = 0; i < 5; i++)
          if (g[j][i] === '1') for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) dot(p, cx + i * k + a, cy + j * k + b, c);
    cx += 6 * k;
  }
  return k;
}
// The Move board's face: the place big, and the gap under it with a clear
// space between (the place's band 4-39, a 10-dot gap, the line 49-70).
export function drawScore(big: string, small: string, bg: string, fg: string, fg2: string): Pixels {
  const p = canvas(SCORE_W, SCORE_H, bg);
  const top = big.toUpperCase().slice(0, 20);
  const under = small.toUpperCase().slice(0, 20);
  if (!under) {
    scaled(p, top, Math.round((SCORE_H - 42) / 2), fg, 6);
    return p;
  }
  scaled(p, top, 4, fg, 5);
  scaled(p, under, 49, fg2, 3);
  return p;
}
