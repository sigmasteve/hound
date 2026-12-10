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
}

function canvas(w: number, h: number, bg: string): Pixels {
  const data = new Uint8Array(w * h * 4);
  const [r, g, b] = rgb(bg);
  for (let i = 0; i < w * h; i++) data.set([r, g, b, 255], i * 4);
  return { w, h, data };
}

// x, y from the top left.
function dot(p: Pixels, x: number, y: number, c: RGB) {
  if (x < 0 || y < 0 || x >= p.w || y >= p.h) return;
  p.data.set([c[0], c[1], c[2], 255], ((p.h - 1 - y) * p.w + x) * 4);
}

function rect(p: Pixels, x: number, y: number, w: number, h: number, hex: string) {
  const c = rgb(hex);
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) dot(p, i, j, c);
}

function text(p: Pixels, s: string, x: number, y: number, hex: string, maxW = Infinity) {
  const c = rgb(hex);
  let cx = x;
  for (const ch of s.toUpperCase()) {
    if (cx + 5 > x + maxW) break;
    const g = FONT[ch];
    if (g) for (let j = 0; j < 7; j++) for (let i = 0; i < 5; i++) if (g[j][i] === '1') dot(p, cx + i, y + j, c);
    cx += 6;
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
export function drawSign(label: string, bg: string, fg: string): Pixels {
  const shown = label.slice(0, 24);
  const w = Math.max(40, textWidth(shown) + 8);
  const p = canvas(w, SIGN_H, bg);
  centered(p, shown, w / 2, 2, fg, w - 4);
  return p;
}

// A flag (Hound Range's flagsticks; Steve, Dec 2026: "Flags can be a little
// larger with the number/distance on it ... make it so the contrast sticks
// out"): tight round the words so they fill it, dark on white, framed in the
// band's colour with a thicker edge by the stick.
export function drawFlag(label: string, band: string, fg = '#14181f', bg = '#ffffff'): Pixels {
  const shown = label.slice(0, 20);
  const w = textWidth(shown) + 8;
  const p = canvas(w, 11, band);
  rect(p, 3, 1, w - 4, 9, bg);
  text(p, shown, 5, 2, fg);
  return p;
}

// One letter on its own (Hound Pinball's lane lights, 0353): 5×7 dots in
// a 7×9 square.
export function drawGlyph(ch: string, bg: string, fg: string): Pixels {
  const p = canvas(7, 9, bg);
  text(p, ch, 1, 1, fg);
  return p;
}
