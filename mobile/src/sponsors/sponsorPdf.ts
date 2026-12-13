import { Platform, Share } from 'react-native';
import type { PrizeGlobalRow } from './sponsorPrizes';
import * as Sharing from 'expo-sharing';
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage, type RGB } from 'pdf-lib';
import { kindName } from '../discover/discoverCatalog';
import type { ChallengeKind } from '../data/sampleData';
import {
  STATUS_WORD,
  dateWords,
  placementName,
  rangeWords,
  rateWords,
  surfaceName,
  timeWords,
  type PlacementCount,
  type SponsorFullReport,
} from './sponsorReport';
import { DEAL_STATUS_WORD, money, valueLines, type SponsorValue } from './sponsorMoney';

// A sponsor's report as a PDF to send them (0370; Steve, Dec 2026: "make a
// shareable PDF"): their colour across the top with their logo and name,
// the totals, the day by day, then each game and each Global with its
// placements. Made on the phone with pdf-lib (plain JavaScript, so it ships
// by update), saved to the cache and handed to the share sheet. Counts only.

const W = 612; // US Letter, points
const H = 792;
const M = 44; // margin
const INK = rgb(0.11, 0.12, 0.15);
const SOFT = rgb(0.42, 0.44, 0.5);
const LINE = rgb(0.88, 0.89, 0.92);
const TILE = rgb(0.96, 0.96, 0.975);

function hexRgb(hex: string): RGB {
  const h = (hex || '#1f9e8f').replace('#', '');
  const v = (i: number) => parseInt(h.slice(i, i + 2), 16) / 255 || 0;
  return rgb(v(0), v(2), v(4));
}

// The standard fonts know Windows-1252 only: keep its letters, swap the
// rest.
const KEEP = '‘’“”•–—…×·€™';
function safe(s: string): string {
  return s
    .replace(/→/g, '->')
    .replace(/[✓✔]/g, '')
    .split('')
    .filter((c) => c.charCodeAt(0) < 256 || KEEP.includes(c))
    .join('')
    .trim();
}

const num = (x: number) => x.toLocaleString('en-US');

interface Ctx {
  doc: PDFDocument;
  page: PDFPage;
  y: number;
  font: PDFFont;
  bold: PDFFont;
  color: RGB;
  pages: PDFPage[];
}

function newPage(c: Ctx) {
  c.page = c.doc.addPage([W, H]);
  c.pages.push(c.page);
  c.y = H - M;
}

// Room for h more points on this page, or a new one.
function room(c: Ctx, h: number) {
  if (c.y - h < M + 30) newPage(c);
}

function text(c: Ctx, s: string, x: number, y: number, size: number, opts: { bold?: boolean; color?: RGB; maxW?: number } = {}) {
  const f = opts.bold ? c.bold : c.font;
  let t = safe(s);
  if (opts.maxW) while (t.length > 1 && f.widthOfTextAtSize(t, size) > opts.maxW) t = `${t.slice(0, -2)}…`;
  c.page.drawText(t, { x, y, size, font: f, color: opts.color ?? INK });
}

function wrap(f: PDFFont, s: string, size: number, maxW: number): string[] {
  const words = safe(s).split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (f.widthOfTextAtSize(next, size) > maxW && cur) {
      lines.push(cur);
      cur = w;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines;
}

function para(c: Ctx, s: string, size = 10, color = SOFT) {
  for (const l of wrap(c.font, s, size, W - 2 * M)) {
    room(c, size + 4);
    text(c, l, M, c.y - size, size, { color });
    c.y -= size + 4;
  }
}

function heading(c: Ctx, s: string, sub?: string) {
  // With room for its tiles too, so a game's name never ends a page alone.
  room(c, 130);
  c.y -= 14;
  text(c, s, M, c.y - 14, 14, { bold: true, maxW: W - 2 * M });
  c.y -= 20;
  if (sub) {
    text(c, sub, M, c.y - 10, 10, { color: SOFT, maxW: W - 2 * M });
    c.y -= 15;
  }
}

// A game's or Global's whole block (its heading, tiles, placements and
// lines) on one page when it fits there, never split part-way.
function blockNeed(placementRows: number, lines: number): number {
  // heading 49, tiles 58, the table's head 16, its rows, a gap, the lines.
  return 49 + 58 + 16 + Math.max(1, placementRows) * 16 + 4 + lines * 14 + 10;
}
function keepTogether(c: Ctx, placementRows: number, lines: number, extra = 0) {
  const need = blockNeed(placementRows, lines) + extra;
  if (need < H - 2 * M - 40) room(c, need);
}

// What a game's own lines under its table will be.
function gameExtras(g: SponsorFullReport['games'][number]): string[] {
  return (
    g.surface === 'range'
      ? [
          g.target ? `Their target, the ${g.target}: hit ${num(g.targetHits)} times.` : '',
          g.goldenBalls ? `Golden balls in their colour: ${num(g.goldenBalls)}.` : '',
          g.bonusBalls ? `Bonus balls for visiting their page: ${num(g.bonusBalls)}, to ${num(g.visitors)} people.` : '',
          g.prizeNote ? `Prize: ${g.prizeNote}` : '',
        ]
      : [
          g.continues ? `Visit & keep going: ${num(g.continues)} runs went on after a visit to their page.` : '',
          g.treats ? `Treats for a look at their page: ${num(g.treats)} to ${num(g.lookers)} people.` : '',
        ]
  ).filter(Boolean);
}
const globalLines = (g: SponsorFullReport['globals'][number], prizes?: Map<string, PrizeGlobalRow>) =>
  (g.hole ? 1 : 0) + (g.prizeNote ? 1 : 0) + (prizes?.has(g.id) ? 1 : 0);

// A Global's prizes from the sponsor (0391), in one line: counts only.
export function prizeLine(p: PrizeGlobalRow): string {
  return p.given
    ? `Their prizes (${p.titles}): ${num(p.won)} won, ${num(p.seen)} saw their code, ${num(p.copied)} copied it, ${num(p.visited)} opened their page.`
    : `Their prizes (${p.titles}): given out when it ends.`;
}

function section(c: Ctx, s: string) {
  // With room for what follows it (a heading and its tiles, or a chart).
  room(c, 170);
  c.y -= 24;
  c.page.drawRectangle({ x: M, y: c.y - 2, width: 4, height: 16, color: c.color });
  text(c, s.toUpperCase(), M + 10, c.y + 2, 11, { bold: true });
  c.y -= 10;
  c.page.drawLine({ start: { x: M, y: c.y }, end: { x: W - M, y: c.y }, thickness: 0.6, color: LINE });
  c.y -= 4;
}

// A row of number tiles.
function tiles(c: Ctx, items: [string, string][]) {
  const gap = 8;
  const tw = (W - 2 * M - gap * (items.length - 1)) / items.length;
  room(c, 58);
  items.forEach(([big, label], i) => {
    const x = M + i * (tw + gap);
    c.page.drawRectangle({ x, y: c.y - 50, width: tw, height: 50, color: TILE });
    text(c, big, x + 8, c.y - 24, 16, { bold: true, maxW: tw - 16 });
    text(c, label, x + 8, c.y - 40, 8.5, { color: SOFT, maxW: tw - 16 });
  });
  c.y -= 58;
}

// The day by day: a bar a day for times seen, a dot for each day's taps.
function chart(c: Ctx, days: SponsorFullReport['days']) {
  if (days.length === 0) return;
  const h = 110;
  room(c, h + 30);
  const top = c.y - 6;
  const base = top - h;
  const x0 = M + 30;
  const w = W - M - x0;
  const maxV = Math.max(1, ...days.map((d) => d.views));
  const maxT = Math.max(1, ...days.map((d) => d.taps));
  c.page.drawLine({ start: { x: x0, y: base }, end: { x: x0 + w, y: base }, thickness: 0.6, color: LINE });
  c.page.drawLine({ start: { x: x0, y: top }, end: { x: x0 + w, y: top }, thickness: 0.4, color: LINE });
  text(c, num(maxV), M, top - 4, 7.5, { color: SOFT });
  text(c, '0', M, base - 3, 7.5, { color: SOFT });
  const bw = w / days.length;
  days.forEach((d, i) => {
    const bh = (d.views / maxV) * h;
    if (bh > 0) c.page.drawRectangle({ x: x0 + i * bw + bw * 0.12, y: base, width: Math.max(0.6, bw * 0.76), height: bh, color: c.color });
    if (d.taps > 0) c.page.drawCircle({ x: x0 + i * bw + bw / 2, y: base + (d.taps / maxT) * h, size: Math.min(3, Math.max(1.5, bw / 4)), color: INK });
  });
  const label = (i: number) => {
    const d = days[i];
    const s = new Date(`${d.day}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const tw = c.font.widthOfTextAtSize(s, 7.5);
    const x = Math.min(x0 + w - tw, Math.max(x0, x0 + i * bw + bw / 2 - tw / 2));
    text(c, s, x, base - 12, 7.5, { color: SOFT });
  };
  label(0);
  if (days.length > 2) label(Math.floor((days.length - 1) / 2));
  if (days.length > 1) label(days.length - 1);
  c.y = base - 18;
  // The key.
  c.page.drawRectangle({ x: x0, y: c.y - 6, width: 8, height: 8, color: c.color });
  text(c, 'Times seen', x0 + 12, c.y - 5, 8, { color: SOFT });
  c.page.drawCircle({ x: x0 + 78, y: c.y - 2, size: 2.5, color: INK });
  text(c, `Link taps (scaled to their own top, ${num(maxT)})`, x0 + 84, c.y - 5, 8, { color: SOFT });
  c.y -= 16;
}

// Placements: a row each, with a bar for times seen.
function placements(c: Ctx, rows: [string, PlacementCount][], withTime: boolean) {
  if (rows.length === 0) {
    para(c, 'Not seen yet in these dates.');
    return;
  }
  const max = Math.max(1, ...rows.map(([, p]) => p.views));
  const cols = withTime ? [M + 296, M + 352, M + 404, M + 482] : [M + 300, M + 380, M + 460];
  room(c, 20);
  const headY = c.y - 10;
  text(c, 'Where they showed', M, headY, 8, { bold: true, color: SOFT });
  const heads = withTime ? ['Seen', 'People', 'On screen', 'Taps'] : ['Seen', 'People', 'Taps'];
  heads.forEach((hd, i) => text(c, hd, cols[i], headY, 8, { bold: true, color: SOFT }));
  c.y -= 16;
  for (const [key, p] of rows.sort((a, b) => b[1].views - a[1].views)) {
    room(c, 22);
    const y = c.y - 10;
    text(c, placementName(key), M, y, 9, { maxW: 150 });
    c.page.drawRectangle({ x: M + 160, y: y - 1, width: 120, height: 7, color: TILE });
    c.page.drawRectangle({ x: M + 160, y: y - 1, width: Math.max(1, (p.views / max) * 120), height: 7, color: c.color });
    const vals = withTime ? [num(p.views), num(p.people), timeWords(p.seconds ?? 0), num(p.taps)] : [num(p.views), num(p.people), num(p.taps)];
    vals.forEach((v, i) => text(c, v, cols[i], y, 9, { maxW: 66 }));
    c.y -= 16;
  }
  c.y -= 4;
}

async function loadLogo(doc: PDFDocument, url: string | null): Promise<PDFImage | null> {
  if (!url) return null;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const b = new Uint8Array(await res.arrayBuffer());
    if (b[0] === 0xff && b[1] === 0xd8) return await doc.embedJpg(b);
    if (b[0] === 0x89 && b[1] === 0x50) return await doc.embedPng(b);
    return null; // WebP and the like: the name stands alone.
  } catch {
    return null;
  }
}

// What they paid and what each thing brought (0371), when Share PDF is asked
// to include it: the totals, the cost a person reached, a 1,000 views and a
// link tap, and a row per priced thing over its whole run.
function valueSection(c: Ctx, v: SponsorValue) {
  const cur = v.currency;
  const lines = valueLines(v.booked, v.people, v.views, v.taps, cur);
  section(c, 'What it cost, and what it brought');
  tiles(c, [
    [money(v.booked, cur), 'invested'],
    [lines.perPerson, 'a person reached'],
    [lines.perThousand, 'a 1,000 views'],
    [lines.perTap, 'a link tap'],
  ]);
  const rows = v.items.filter((i) => i.amount != null);
  const cols = [M + 230, M + 300, M + 360, M + 420, M + 470];
  room(c, 20);
  const hy = c.y - 10;
  text(c, 'What it was for', M, hy, 8, { bold: true, color: SOFT });
  ['Price', 'People', 'Seen', 'Taps', 'A person'].forEach((h, i) => text(c, h, cols[i], hy, 8, { bold: true, color: SOFT }));
  c.y -= 16;
  for (const i of rows) {
    room(c, 18);
    const y = c.y - 10;
    const name = i.kind === 'game' ? surfaceName(i.name as never) : i.kind === 'other' ? i.label ?? 'Other' : i.name;
    text(c, `${i.kind === 'global' ? 'Global · ' : ''}${name}${i.status ? ` (${DEAL_STATUS_WORD[i.status]})` : ''}`, M, y, 9, { maxW: 220 });
    const vl = valueLines(i.amount ?? 0, i.people, i.views, i.taps, cur);
    const vals = [money(i.amount ?? 0, cur), i.kind === 'other' ? '' : num(i.people), i.kind === 'other' ? '' : num(i.views), i.kind === 'other' ? '' : num(i.taps), i.kind === 'other' ? '' : vl.perPerson];
    vals.forEach((t, k) => text(c, t, cols[k], y, 9, { maxW: 64 }));
    c.y -= 15;
  }
  para(c, 'Each price is set against everything that game or Global brought over its whole run, whatever dates the rest of this report covers.', 8.5);
}

export async function buildSponsorPdf(r: SponsorFullReport, value: SponsorValue | null = null, prizeRows: PrizeGlobalRow[] | null = null): Promise<Uint8Array> {
  const prizes = new Map((prizeRows ?? []).map((p) => [p.id, p]));
  const doc = await PDFDocument.create();
  doc.setTitle(safe(`${r.sponsor.name} sponsor report`));
  doc.setAuthor('Hound');
  doc.setCreator('Hound');
  const c: Ctx = {
    doc,
    page: null as unknown as PDFPage,
    y: 0,
    font: await doc.embedFont(StandardFonts.Helvetica),
    bold: await doc.embedFont(StandardFonts.HelveticaBold),
    color: hexRgb(r.sponsor.color),
    pages: [],
  };
  newPage(c);

  // Their colour across the top, their logo and name.
  const band = 96;
  c.page.drawRectangle({ x: 0, y: H - band, width: W, height: band, color: c.color });
  const logo = await loadLogo(doc, r.sponsor.logo);
  let tx = M;
  if (logo) {
    c.page.drawRectangle({ x: M, y: H - band + 18, width: 60, height: 60, color: rgb(1, 1, 1) });
    const s = Math.min(54 / logo.width, 54 / logo.height);
    c.page.drawImage(logo, { x: M + 30 - (logo.width * s) / 2, y: H - band + 48 - (logo.height * s) / 2, width: logo.width * s, height: logo.height * s });
    tx = M + 74;
  }
  text(c, r.sponsor.name, tx, H - 50, 24, { bold: true, color: rgb(1, 1, 1), maxW: W - tx - M });
  text(c, `Sponsor report · ${rangeWords(r.from, r.to)}`, tx, H - 72, 11, { color: rgb(1, 1, 1), maxW: W - tx - M });
  c.y = H - band - 16;
  text(c, `Prepared by Hound · houndchallenge.net · ${dateWords(r.generatedAt)}`, M, c.y - 9, 9, { color: SOFT });
  c.y -= 22;

  // The totals.
  section(c, 'At a glance');
  tiles(c, [
    [num(r.totals.people), 'people reached'],
    [num(r.totals.views), 'times seen'],
    [num(r.totals.taps), 'link taps'],
    [rateWords(r.totals.taps, r.totals.views), 'tap rate'],
  ]);
  const where = [
    r.totals.games ? `${r.totals.games} ${r.totals.games === 1 ? 'game' : 'games'}` : '',
    r.totals.globals ? `${r.totals.globals} Global ${r.totals.globals === 1 ? 'challenge' : 'challenges'}` : '',
  ].filter(Boolean);
  para(
    c,
    `On ${where.join(' and ') || 'Hound'}${r.totals.seconds > 0 ? `, on screen for ${timeWords(r.totals.seconds)} in all (time is counted on the games)` : ''}. People reached counts each person once, however often they saw ${r.sponsor.name}.`,
  );

  if (value && value.booked > 0) valueSection(c, value);

  section(c, 'Day by day');
  chart(c, r.days);

  // A section's title stays with its first block.
  if (r.games.length) {
    keepTogether(c, Object.keys(r.games[0].byPlacement).length, gameExtras(r.games[0]).length, 40);
    section(c, 'On the games');
  }
  for (const g of r.games) {
    const extras = gameExtras(g);
    keepTogether(c, Object.keys(g.byPlacement).length, extras.length);
    heading(c, surfaceName(g.surface), `${STATUS_WORD[g.status] ?? g.status} · ${rangeWords(g.startsAt, g.endsAt)}`);
    tiles(c, [
      [num(g.people), 'people reached'],
      [num(g.views), 'times seen'],
      [timeWords(g.seconds), 'on screen'],
      [`${num(g.taps)} (${rateWords(g.taps, g.views)})`, 'link taps (rate)'],
    ]);
    placements(c, Object.entries(g.byPlacement), true);
    for (const e of extras) para(c, e, 10, INK);
  }

  if (r.globals.length) {
    keepTogether(c, Object.keys(r.globals[0].byPlacement).length, globalLines(r.globals[0], prizes), 40);
    section(c, 'Global challenges');
  }
  for (const g of r.globals) {
    keepTogether(c, Object.keys(g.byPlacement).length, globalLines(g, prizes));
    heading(
      c,
      g.name,
      `${kindName(g.kind as ChallengeKind)} · ${STATUS_WORD[g.status] ?? g.status} · ${rangeWords(g.startsAt, g.endsAt)}`,
    );
    tiles(c, [
      [num(g.players), 'players'],
      [num(g.people), 'people reached'],
      [num(g.views), 'times seen'],
      [`${num(g.taps)} (${rateWords(g.taps, g.views)})`, 'link taps (rate)'],
    ]);
    placements(c, Object.entries(g.byPlacement), false);
    if (g.hole) para(c, `Their hole, the ${g.hole.hole}: played ${num(g.hole.played)} times, ${num(g.hole.birdies)} birdies, ${num(g.hole.bones)} Bones paid.`, 10, INK);
    if (g.prizeNote) para(c, `Prize: ${g.prizeNote}`, 10, INK);
    const pz = prizes.get(g.id);
    if (pz) para(c, prizeLine(pz), 10, INK);
  }

  if (!r.games.length && !r.globals.length) para(c, 'Nothing of theirs ran in these dates.');

  // The fine print and page numbers.
  c.y -= 8;
  para(
    c,
    'Counts only: Hound never shares who played or anything about them. Views count each time a placement was on someone’s screen (once a screen per person per day on a Global); test accounts are left out.',
    8.5,
  );
  c.pages.forEach((p, i) => {
    const s = safe(`${r.sponsor.name} · Hound sponsor report · page ${i + 1} of ${c.pages.length}`);
    p.drawText(s, { x: M, y: 24, size: 8, font: c.font, color: SOFT });
  });
  return await doc.save();
}

// Builds it and opens the share sheet (Mail, Messages, Save to Files...).
export async function shareSponsorPdf(r: SponsorFullReport, value: SponsorValue | null = null, prizes: PrizeGlobalRow[] | null = null): Promise<void> {
  const bytes = await buildSponsorPdf(r, value, prizes);
  const name = `${safe(r.sponsor.name).replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'Sponsor'}-Hound-report-${r.to.slice(0, 10)}.pdf`;
  if (Platform.OS === 'web') {
    const blob = new Blob([bytes as BlobPart], { type: 'application/pdf' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    return;
  }
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { File, Paths } = require('expo-file-system') as typeof import('expo-file-system');
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  file.write(bytes);
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: `${r.sponsor.name} report` });
  } else {
    await Share.share({ url: file.uri, title: name });
  }
}
