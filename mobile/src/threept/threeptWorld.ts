import * as THREE from 'three';
import type { HoundLook } from '../fetchTrail/trailLooks';
import { drawGlyph, drawSign, SMOOTH_PX, type Pixels } from '../components/lanes/ledBoard';
import { animateHound, disposeTree, ledTexture } from '../three/hound3d';
import { HorseWorld, type HorseView3D } from '../horse3d/horseWorld';
import { RIM, SCOREBOARD, ballAt, fovFor, type V3 } from '../horse3d/geom';
import { DEEP, DEEP_STAND, RACKS, SLOW, jogAt, jogMs, rackSpot, shooterCam, shotPath, type Leg3, type ThreePtView } from './geom';

export type { ThreePtView };

// The 3-Point Contest in 3D: plain three.js, loaded only behind HAS_3D
// through ThreePt3D.tsx's React Three Fiber canvas. H-O-R-S-E's gym
// (horse3d/horseWorld.ts: the maple floor and its lines, the painted lane,
// the basket with its glass, rim and net, the stand full of fans, the
// scoreboard over the baseline, the textures), built without the street
// outside, with HOUND and 3-POINT on the far wall. On top of it: the arc
// tinted so it reads from behind the shooter, five ball carts round it (five
// balls each, the last gold; all gold on the money rack), the score and the
// clock in dots on the scoreboard, and the sponsor's placements: their name
// painted big in the middle of the half court, two banners hanging from the
// rafters either side of the scoreboard, the money balls in their colour
// with a gold stripe, and the deep spot's mat and stand. The shooter is the
// golf games' pick (your hound, or a man or a woman in golfer3d.ts's jump
// shot) as in H-O-R-S-E. The screen decides every ball; the world flies each
// one from its own time along geom.ts's path, several at once, and the
// camera stays behind the shooter, swinging round the court toward the rim
// on a money or a deep ball (slowed, SLOW).

const std = (c: string, r = 0.85) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
const v3 = (p: V3) => new THREE.Vector3(p.x, p.y, p.z);
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => {
  const k = clamp01(x);
  return k * k * (3 - 2 * k);
};
// 0..1 for fan i: who jumps on a small cheer.
const hash = (i: number) => ((i * 2654435761) % 1000) / 1000;

type BallKind = 'plain' | 'money' | 'smoney' | 'deep';

// ── Pixels: the scoreboard's two colours and the banners' stacked letters ──

// A's columns left of `split` (in texels), B's from there on: two colours on
// one sign (the score in gold, the clock in orange or red).
function splitCols(a: Pixels, b: Pixels, split: number): Pixels {
  const data = new Uint8Array(a.data);
  for (let y = 0; y < a.h; y++) {
    const row = y * a.w * 4;
    data.set(b.data.subarray(row + split * 4, row + a.w * 4), row + split * 4);
  }
  return { ...a, data };
}

// Columns x0..x0+w (texels) of a sign.
function crop(p: Pixels, x0: number, w: number): Pixels {
  const data = new Uint8Array(w * p.h * 4);
  for (let y = 0; y < p.h; y++) data.set(p.data.subarray((y * p.w + x0) * 4, (y * p.w + x0 + w) * 4), y * w * 4);
  return { ...p, w, data };
}

// Letters stacked top to bottom on a cloth of colour bg (a banner hanging
// from the rafters), in the smooth font.
function stacked(text: string, bg: string, fg: string): Pixels {
  const k = SMOOTH_PX;
  const chars = [...text.slice(0, 14)];
  const W = 9 * k;
  const H = (9 * chars.length + 3) * k;
  const data = new Uint8Array(W * H * 4);
  const hex = bg.replace('#', '');
  const rgb = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  for (let i = 0; i < W * H; i++) data.set([rgb[0], rgb[1], rgb[2], 255], i * 4);
  chars.forEach((ch, i) => {
    if (ch === ' ') return;
    const g = drawGlyph(ch, bg, fg, true);
    // The glyph's rows from the top, into the cloth's rows from the top.
    for (let gy = 0; gy < g.h; gy++) {
      const top = (1.5 + 9 * i) * k + gy;
      const dst = (H - 1 - top) * W + k;
      const src = (g.h - 1 - gy) * g.w;
      data.set(g.data.subarray(src * 4, (src + g.w) * 4), dst * 4);
    }
  });
  return { w: W, h: H, data, smooth: true, k };
}

interface Flying {
  g: THREE.Group;
  shadow: THREE.Mesh;
}

export class ThreePtWorld extends HorseWorld {
  // Shared shapes and materials for every ball.
  private ballGeo = new THREE.SphereGeometry(0.4, 18, 12);
  private seamGeo = new THREE.TorusGeometry(0.402, 0.018, 6, 24);
  private bandGeo = new THREE.TorusGeometry(0.405, 0.075, 6, 28);
  private mats = {
    orange: std('#e8742a', 0.65),
    seam: std('#1d1410', 0.6),
    gold: new THREE.MeshStandardMaterial({ color: '#f2c14e', roughness: 0.35, metalness: 0.2, emissive: '#3a2a00' }),
    moneySeam: std('#6b4ad6', 0.5),
    sponsor: new THREE.MeshStandardMaterial({ color: '#2f80d1', roughness: 0.45 }),
    goldBand: new THREE.MeshStandardMaterial({ color: '#f2c14e', roughness: 0.3, metalness: 0.35, emissive: '#3a2a00' }),
    white: std('#f4f4f4', 0.5),
  };
  private shadowGeo = new THREE.CircleGeometry(0.45, 14);
  private shadowMat = new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.25, depthWrite: false });
  private carts: { g: THREE.Group; balls: THREE.Group[] }[] = [];
  private hand: THREE.Group;
  private pool: Flying[] = [];
  private flyingOf = new Map<number, number>();
  private paths = new Map<number, { legs: Leg3[]; landAt: number; total: number; slow: boolean }>();
  private landedIds = new Set<number>();
  private cheerT = 0;
  private cheerFrac = 0;
  private scoreKey = '';
  private scorePlanes: THREE.Mesh[] = [];
  private sponsorKey = '';
  private sponsorGroup = new THREE.Group();
  private banners: THREE.Group[] = [];
  private deepGroup = new THREE.Group();
  private deepBall: THREE.Group;
  private snapped = false;

  constructor(look: HoundLook) {
    super(look, {
      street: false,
      banners: [
        ['HOUND', '#6b4ad6'],
        ['3-POINT', '#c8102e'],
      ],
    });
    // H-O-R-S-E's own pieces stay out of this game.
    for (const o of [this.ball, this.shadow, this.spotRing, this.ghost, this.trail, this.flash, this.chair]) o.visible = false;
    for (const m of this.farRings.values()) m.visible = false;
    // And the window's shaft of light (the street's, H-O-R-S-E's way in).
    this.root.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (m && !Array.isArray(m) && m.blending === THREE.AdditiveBlending) o.visible = false;
    });
    // The scoreboard's ends, so the corners can read it too.
    const capM = std('#14182a', 0.6);
    for (const sx of [-1, 1]) {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.8, 7, 6), capM);
      cap.position.set(sx * 9.4, SCOREBOARD.y, SCOREBOARD.z - 1.5);
      this.root.add(cap);
    }

    this.buildArc();
    this.buildWallSigns();
    for (let r = 0; r < 5; r++) this.carts.push(this.buildCart(r));
    this.hand = this.makeBall();
    this.root.add(this.hand);
    for (let i = 0; i < 8; i++) {
      const g = this.makeBall();
      g.visible = false;
      const shadow = new THREE.Mesh(this.shadowGeo, this.shadowMat);
      shadow.rotation.x = -Math.PI / 2;
      shadow.visible = false;
      this.root.add(g, shadow);
      this.pool.push({ g, shadow });
    }
    this.deepBall = this.makeBall();
    this.buildDeep();
    this.root.add(this.sponsorGroup, this.deepGroup);
    this.setScore(0, 60);
  }

  // ── The court ──

  // The three-point zone tinted, and the line drawn a little bolder, so the
  // arc reads from behind the shooter.
  private buildArc() {
    const R = 23.75;
    const corner = Math.asin(22 / R);
    const cz = RIM.z + R * Math.cos(corner);
    const s = new THREE.Shape();
    // Shape y is -z once it's laid on the floor.
    s.moveTo(-22, 0);
    s.lineTo(-22, -cz);
    const n = 48;
    for (let i = 0; i <= n; i++) {
      const a = -corner + (2 * corner * i) / n;
      s.lineTo(RIM.x + Math.sin(a) * R, -(RIM.z + Math.cos(a) * R));
    }
    s.lineTo(22, 0);
    s.closePath();
    const tint = new THREE.Mesh(new THREE.ShapeGeometry(s), new THREE.MeshStandardMaterial({ color: '#5a2c10', roughness: 0.6, transparent: true, opacity: 0.42, depthWrite: false }));
    tint.rotation.x = -Math.PI / 2;
    tint.position.y = 0.008;
    tint.receiveShadow = true;
    this.root.add(tint);
    const line = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    this.arc(RIM.x, RIM.z, R, -corner, corner, line, 0.32, 0.034);
    this.flat(0.32, cz, line, -22, 0.034, cz / 2);
    this.flat(0.32, cz, line, 22, 0.034, cz / 2);
  }

  // HOUND and 3-POINT CONTEST on the side walls, in the picture from the
  // corners (the far wall's banners are H-O-R-S-E's place).
  private buildWallSigns() {
    const sign = (text: string, color: string, x: number, face: number) => {
      const px = drawSign(text, color, '#ffffff', true);
      const w = 26;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, (w * px.h) / px.w), new THREE.MeshBasicMaterial({ map: ledTexture(px) }));
      m.position.set(x, 20, 26);
      m.rotation.y = face;
      this.root.add(m);
    };
    sign('3-POINT CONTEST', '#c8102e', 45.4, -Math.PI / 2);
    sign('HOUND', '#6b4ad6', -45.4, Math.PI / 2);
  }

  // A ball: the leather, three seams and a band (shown on the sponsor's).
  private makeBall(): THREE.Group {
    const g = new THREE.Group();
    const body = new THREE.Mesh(this.ballGeo, this.mats.orange);
    body.castShadow = true;
    g.add(body);
    for (const [rx, ry] of [
      [0, 0],
      [Math.PI / 2, 0],
      [0, Math.PI / 2],
    ]) {
      const s = new THREE.Mesh(this.seamGeo, this.mats.seam);
      s.rotation.set(rx, ry, 0);
      g.add(s);
    }
    const band = new THREE.Mesh(this.bandGeo, this.mats.goldBand);
    band.visible = false;
    g.add(band);
    g.userData.kind = 'plain';
    return g;
  }

  private setKind(g: THREE.Group, kind: BallKind) {
    if (g.userData.kind === kind) return;
    g.userData.kind = kind;
    const [body, s1, s2, s3, band] = g.children as THREE.Mesh[];
    const M = this.mats;
    body.material = kind === 'plain' ? M.orange : kind === 'money' ? M.gold : M.sponsor;
    const seam = kind === 'plain' ? M.seam : kind === 'money' ? M.moneySeam : kind === 'smoney' ? M.goldBand : M.white;
    s1.material = seam;
    s2.material = seam;
    s3.material = seam;
    band.visible = kind === 'smoney' || kind === 'deep';
    band.material = kind === 'deep' ? M.white : M.goldBand;
  }

  // Which way a rack's cart runs: along the arc from the spot, toward the
  // top on the sides (to the right at the top, clear of the deep spot).
  private cartFrame(rack: number) {
    const s = rackSpot(rack);
    const n = Math.hypot(RIM.x - s.x, RIM.z - s.z);
    const f = { x: (RIM.x - s.x) / n, z: (RIM.z - s.z) / n };
    const side = s.x < 0.5 ? { x: -f.z, z: f.x } : { x: f.z, z: -f.x };
    return { s, f, side };
  }

  // A ball cart: a steel frame on casters, a trough on top with five balls,
  // the first nearest the shooter.
  private buildCart(rack: number) {
    const { s, f, side } = this.cartFrame(rack);
    const g = new THREE.Group();
    const steel = new THREE.MeshStandardMaterial({ color: '#9aa3bd', roughness: 0.35, metalness: 0.5 });
    const dark = std('#2a2f40', 0.6);
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      b.position.set(x, y, z);
      b.castShadow = true;
      g.add(b);
      return b;
    };
    // The trough: two rails and a floor, slightly tilted toward the shooter.
    for (const z of [-0.5, 0.5]) box(4.8, 0.22, 0.1, 0, 3.15, z, steel);
    box(4.8, 0.08, 0.9, 0, 2.98, 0, dark);
    for (const x of [-2.4, 2.4]) box(0.1, 0.3, 1.1, x, 3.12, 0, steel);
    // A lower shelf, the legs and casters.
    box(4.6, 0.08, 1, 0, 1.0, 0, dark);
    const legGeo = new THREE.CylinderGeometry(0.06, 0.06, 2.9, 6);
    const wheelGeo = new THREE.CylinderGeometry(0.17, 0.17, 0.1, 10);
    wheelGeo.rotateX(Math.PI / 2);
    for (const x of [-2.25, 2.25])
      for (const z of [-0.45, 0.45]) {
        const leg = new THREE.Mesh(legGeo, steel);
        leg.position.set(x, 1.6, z);
        const wh = new THREE.Mesh(wheelGeo, dark);
        wh.position.set(x, 0.17, z);
        g.add(leg, wh);
      }
    const balls: THREE.Group[] = [];
    for (let i = 0; i < 5; i++) {
      const b = this.makeBall();
      b.position.set(-1.8 + i * 0.9, 3.42, 0);
      b.rotation.set(i * 0.7, i * 1.3, 0);
      g.add(b);
      balls.push(b);
    }
    // Beside the spot along the arc, a touch out from the line.
    g.position.set(s.x + side.x * 4.2 - f.x * 0.6, 0, s.z + side.z * 4.2 - f.z * 0.6);
    g.rotation.y = Math.atan2(-side.z, side.x);
    this.root.add(g);
    return { g, balls };
  }

  // The deep spot's stand (its mat is the sponsor's, set with the sponsor).
  private buildDeep() {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 3.2, 8), this.mats.sponsor);
    pole.position.set(DEEP_STAND.x, 1.7, DEEP_STAND.z);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.0, 0.18, 20), this.mats.sponsor);
    base.position.set(DEEP_STAND.x, 0.09, DEEP_STAND.z);
    const cup = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.05, 6, 20), new THREE.MeshStandardMaterial({ color: '#d8dce6', roughness: 0.25, metalness: 0.7 }));
    cup.rotation.x = Math.PI / 2;
    cup.position.set(DEEP_STAND.x, 3.3, DEEP_STAND.z);
    for (const m of [pole, base, cup]) m.castShadow = true;
    this.deepBall.position.set(DEEP_STAND.x, 3.62, DEEP_STAND.z);
    this.setKind(this.deepBall, 'deep');
    this.deepGroup.add(pole, base, cup, this.deepBall);
    this.deepGroup.visible = false;
  }

  // ── The sponsor: the court, the rafters, the money balls, the deep spot ──

  private setSponsor(sp: ThreePtView['sponsor']) {
    const key = sp ? JSON.stringify(sp) : '';
    if (key === this.sponsorKey) return;
    this.sponsorKey = key;
    for (const c of [...this.sponsorGroup.children]) {
      this.sponsorGroup.remove(c);
      disposeTree(c);
    }
    for (const c of this.deepGroup.children.filter((o) => o.userData.mat)) {
      this.deepGroup.remove(c);
      disposeTree(c);
    }
    this.banners = [];
    if (!sp) return;
    const color = /^#[0-9a-f]{6}$/i.test(sp.color) ? sp.color : '#2f80d1';
    this.mats.sponsor.color.set(color);
    const text = (sp.sign || sp.name || '').trim().toUpperCase().slice(0, 24) || 'SPONSOR';
    // Their name painted big in the middle of the half court, between the
    // free-throw line and the arc: from behind the shooter at the top of the
    // key it reads the right way up. Drawn long, like words painted on a
    // road, so it isn't squashed flat seen from 15 ft up and 20 ft back.
    if (sp.court) {
      const px = drawSign(text, color, '#ffffff', true);
      const dots = px.w / (px.k ?? 1);
      const W = Math.min(22, (5.8 * dots) / 11);
      const H = Math.min(9, ((W * 11) / dots) * 1.55);
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(W, H),
        new THREE.MeshStandardMaterial({ map: ledTexture(px), roughness: 0.5, transparent: true, opacity: 0.9, depthWrite: false }),
      );
      m.rotation.x = -Math.PI / 2;
      m.position.set(0, 0.014, 23.9);
      m.receiveShadow = true;
      this.sponsorGroup.add(m);
    }
    // Two banners from the rafters either side of the scoreboard, their
    // letters stacked, turned a little toward the court.
    if (sp.rafters) {
      const px = stacked(text.replace(/\s+/g, ' ').slice(0, 14), color, '#ffffff');
      const n = px.h / px.w;
      const H = Math.min(26, 4.4 * n);
      const W = H / n;
      for (const sx of [-1, 1]) {
        const pivot = new THREE.Group();
        pivot.position.set(sx * 15.5, 43.3, -2);
        pivot.rotation.y = Math.atan2(-sx * 15.5, 30);
        const cloth = new THREE.Mesh(
          new THREE.PlaneGeometry(W, H),
          new THREE.MeshStandardMaterial({ map: ledTexture(px), roughness: 0.9, side: THREE.DoubleSide }),
        );
        cloth.position.y = -H / 2 - 0.2;
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, W + 0.8, 8), std('#d8dce6', 0.4));
        rod.rotation.z = Math.PI / 2;
        const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, W + 0.4, 8), std('#d8dce6', 0.4));
        foot.rotation.z = Math.PI / 2;
        foot.position.y = -H - 0.3;
        pivot.add(cloth, rod, foot);
        this.sponsorGroup.add(pivot);
        this.banners.push(pivot);
      }
    }
    // The deep spot: a mat in their colour with their name.
    const mat = new THREE.Group();
    mat.userData.mat = true;
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 4.2), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.7 }));
    const inner = new THREE.Mesh(new THREE.PlaneGeometry(6, 3.8), new THREE.MeshStandardMaterial({ color, roughness: 0.7 }));
    inner.position.z = 0.01;
    const px = drawSign(text, color, '#ffffff', true);
    const dots = px.w / (px.k ?? 1);
    const tw = Math.min(5.6, (3 * dots) / 11);
    const words = new THREE.Mesh(new THREE.PlaneGeometry(tw, (tw * 11) / dots), new THREE.MeshStandardMaterial({ map: ledTexture(px), roughness: 0.7 }));
    words.position.set(0, 0.5, 0.02);
    mat.add(pad, inner, words);
    mat.rotation.x = -Math.PI / 2;
    mat.position.set(DEEP.x, 0.016, DEEP.z - 0.6);
    for (const o of mat.children) o.receiveShadow = true;
    this.deepGroup.add(mat);
  }

  // ── The scoreboard: the score and the clock in dots ──

  private setScore(score: number, secs: number) {
    const s = Math.max(0, Math.ceil(secs));
    const clock = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    const key = `${score}|${clock}|${s <= 10}`;
    if (key === this.scoreKey) return;
    this.scoreKey = key;
    for (const p of this.scorePlanes) {
      this.root.remove(p);
      disposeTree(p);
    }
    this.scorePlanes = [];
    const bg = '#05070d';
    const txt = `${String(Math.min(99, score)).padStart(2, ' ')}   ${clock}`;
    const gold = drawSign(txt, bg, '#f2c14e');
    const clk = drawSign(txt, bg, s <= 10 ? '#ff4040' : '#ff9a3c');
    const tw = txt.length * 6 - 1;
    const x0 = Math.floor((gold.w - tw) / 2) - 1;
    const nums = crop(splitCols(gold, clk, x0 + 14), x0, tw + 2);
    const label = drawSign('SCORE    CLOCK', bg, '#8f96b4');
    const add = (px: Pixels, w: number, y: number, x = SCOREBOARD.x, z = SCOREBOARD.z + 0.03, ry = 0) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, (w * px.h) / px.w), new THREE.MeshBasicMaterial({ map: ledTexture(px) }));
      m.position.set(x, y, z);
      m.rotation.y = ry;
      this.scorePlanes.push(m);
      this.root.add(m);
    };
    add(nums, 16, SCOREBOARD.y - 0.9);
    add(label, 15, SCOREBOARD.y + 2.3);
    // The ends of the board, for the corners.
    for (const sx of [-1, 1]) add(nums, 5.6, SCOREBOARD.y, sx * 9.83, SCOREBOARD.z - 1.5, (sx * Math.PI) / 2);
  }

  // ── A frame ──

  private pathOf(s: ThreePtView['shots'][number]) {
    let p = this.paths.get(s.id);
    if (!p) {
      const { legs, landAt } = shotPath(s.rack, s.how, s.id);
      p = { legs, landAt, total: legs.reduce((a, l) => a + l.ms, 0), slow: s.money || s.deep };
      this.paths.set(s.id, p);
    }
    return p;
  }

  private fansCheer() {
    this.fanBase.forEach((f, i) => {
      const up = this.cheerT > 0 && hash(i) < this.cheerFrac;
      const y = f.y + (up ? Math.abs(Math.sin(this.t * 11 + f.k)) * 1.3 : Math.abs(Math.sin(this.t * 1.5 + f.k)) * 0.1);
      this.dummy.position.set(f.x, y, f.z);
      this.dummy.scale.set(1, 1.4, 1);
      this.dummy.updateMatrix();
      this.fans.setMatrixAt(i, this.dummy.matrix);
    });
    this.fans.instanceMatrix.needsUpdate = true;
  }

  step(dt: number, camera: THREE.PerspectiveCamera, view: ThreePtView | HorseView3D, w: number, h: number) {
    if (!('rack' in view)) return super.step(dt, camera, view, w, h);
    const v = view;
    this.t += dt;
    const now = Date.now();
    this.setSponsor(v.sponsor);
    this.setScore(v.score, v.secs);
    const sp = v.sponsor;
    const moneyKind: BallKind = sp?.money ? 'smoney' : 'money';

    // Where the shooter is: at the rack, or jogging to the next one.
    const jog = v.moving;
    const jk = jog ? clamp01((now - jog.at) / jogMs(jog.from, jog.to)) : 1;
    const jogging = !!jog && jk < 1;
    const feet = jog ? jogAt(jog.from, jog.to, jk) : rackSpot(v.rack);
    const standRack = jog ? (jk < 1 ? -1 : jog.to) : v.rack;

    // The carts: what's left, the money balls gold (or theirs).
    const left = v.left ?? [];
    for (let r = 0; r < 5; r++) {
      const row = left[r] ?? [true, true, true, true, true];
      const first = row.findIndex((x) => x);
      this.carts[r].balls.forEach((b, i) => {
        this.setKind(b, r === v.moneyRack || i === 4 ? moneyKind : 'plain');
        b.visible = !!row[i] && !(v.ready && standRack === r && i === first);
      });
    }
    // The deep spot, with a sponsor's deep placement on a round that has it.
    const deepOn = !!sp?.deep && v.deepBall;
    this.deepGroup.visible = deepOn;
    this.deepBall.visible = deepOn && !v.shots.some((s) => s.rack === 5) && !(v.ready && standRack === 5);

    // The banners sway a little.
    this.banners.forEach((b, i) => {
      b.rotation.x = Math.sin(this.t * 0.7 + i * 1.7) * 0.035;
      b.rotation.z = Math.sin(this.t * 0.5 + i) * 0.02;
    });

    // The shooter's last ball: the jump shot.
    let last: ThreePtView['shots'][number] | null = null;
    for (const s of v.shots) if (s.at <= now && (!last || s.at > last.at)) last = s;
    const ft = last ? now - last.at : 1e9;
    const jumping = !jogging && ft < 560;
    const hop = jumping ? Math.sin(Math.PI * Math.min(1, ft / 560)) : 0;
    let face = Math.atan2(RIM.x - feet.x, RIM.z - feet.z);
    if (jogging && jog) {
      const ahead = jogAt(jog.from, jog.to, Math.min(1, jk + 0.05));
      const run = Math.atan2(ahead.x - feet.x, ahead.z - feet.z);
      // Turn back to the rim over the last of the jog.
      const e = smooth((jk - 0.75) / 0.25);
      let d = face - run;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      face = run + d * e;
    }
    const bob = jogging ? Math.abs(Math.sin(this.t * 12)) * 0.35 : 0;
    if (this.person) {
      const phase = jumping ? Math.min(1, 0.55 + (ft / 320) * 0.45) : v.ready && !jogging ? 0.35 : null;
      this.person.g.position.set(feet.x, hop * 1.2 + bob, feet.z);
      this.person.g.rotation.set(jogging ? 0.12 : 0, face, 0, 'YXZ');
      this.person.pose(phase, this.t, false);
    }
    this.hound.g.position.set(feet.x, hop * 0.9 + bob * 0.5, feet.z);
    this.hound.g.rotation.y = face;
    animateHound(this.hound, this.t * (jogging ? 1 : 0.6), jogging ? 1 : 0);

    // The ball in hand.
    this.hand.visible = v.ready && !jogging;
    if (this.hand.visible) {
      this.setKind(this.hand, v.holdDeep ? (sp ? 'deep' : 'money') : v.holdMoney ? moneyKind : 'plain');
      if (this.person) {
        this.person.hands().getWorldPosition(this.tmp);
        this.hand.position.copy(this.tmp).add(new THREE.Vector3(0, 0.35, 0));
      } else {
        this.hound.head.getWorldPosition(this.tmp);
        this.hand.position.copy(this.tmp).add(new THREE.Vector3(0, 1.2, 0));
      }
    }

    // The balls in the air: each from its own time, several at once.
    const live = new Set<number>();
    let cine: { s: ThreePtView['shots'][number]; t: number; p: ReturnType<ThreePtWorld['pathOf']> } | null = null;
    for (const s of v.shots) {
      const p = this.pathOf(s);
      const k = p.slow ? SLOW : 1;
      const t = now - s.at;
      if (t < 0) continue;
      // The make or the miss at the rim: the net, the fans.
      if (!this.landedIds.has(s.id) && t >= p.landAt * k) {
        this.landedIds.add(s.id);
        const fresh = t < p.landAt * k + 500;
        if (fresh && (s.how === 'swish' || s.how === 'roll')) {
          this.swish = 1;
          this.cheerT = s.money || s.deep ? 2.4 : 1.3;
          this.cheerFrac = s.money || s.deep ? 1 : 0.45;
        }
      }
      if (p.slow && t <= (p.landAt + 500) * k) {
        if (!cine || s.at > cine.s.at) cine = { s, t, p };
      }
      if (t > p.total * k + 600) continue;
      live.add(s.id);
      let idx = this.flyingOf.get(s.id);
      if (idx == null) {
        const used = new Set(this.flyingOf.values());
        idx = this.pool.findIndex((_, i) => !used.has(i));
        if (idx < 0) continue;
        this.flyingOf.set(s.id, idx);
      }
      const f = this.pool[idx];
      const pos = ballAt(p.legs, t / k);
      f.g.visible = true;
      f.g.position.set(pos.x, pos.y, pos.z);
      f.g.rotation.x -= dt * (p.slow ? 6 : 10);
      this.setKind(f.g, s.deep ? (sp ? 'deep' : 'money') : s.money ? moneyKind : 'plain');
      f.shadow.visible = true;
      f.shadow.position.set(pos.x, 0.04, pos.z);
      f.shadow.scale.setScalar(Math.max(0.35, 1 - pos.y * 0.05));
    }
    for (const [id, i] of [...this.flyingOf]) {
      if (!live.has(id)) {
        this.flyingOf.delete(id);
        this.pool[i].g.visible = false;
        this.pool[i].shadow.visible = false;
      }
    }
    // A new round starts clean.
    if (v.shots.length === 0) {
      this.landedIds.clear();
      this.paths.clear();
    } else if (this.paths.size > 40) {
      const ids = new Set(v.shots.map((s) => s.id));
      for (const id of [...this.paths.keys()]) if (!ids.has(id)) this.paths.delete(id);
    }

    // The net shakes on a make; the fans jump (all of them on a money ball).
    this.swish = Math.max(0, this.swish - dt * 1.4);
    const pos = this.net.geometry.attributes.position as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    for (let i = 0; i < arr.length; i += 3) {
      const depth = RIM.y - this.netBase[i + 1];
      arr[i + 1] = this.netBase[i + 1] - depth * 0.25 * this.swish * Math.abs(Math.sin(this.t * 18));
    }
    pos.needsUpdate = true;
    this.cheerT = Math.max(0, this.cheerT - dt);
    this.fansCheer();

    // The camera: behind the shooter over the right shoulder, facing the rim,
    // easing along with a jog; on a money or deep ball it swings round the
    // court toward the rim as the ball arcs, in slow motion.
    const sc = shooterCam(feet);
    let cp: V3 = sc.pos;
    let cl: V3 = sc.look;
    if (cine) {
      const { s, t, p } = cine;
      const spot = rackSpot(s.rack);
      const base = shooterCam(spot);
      const k0 = clamp01(t / ((p.landAt + 250) * SLOW));
      const k = smooth(k0);
      const a0 = Math.atan2(base.pos.x - RIM.x, base.pos.z - RIM.z);
      const r0 = Math.hypot(base.pos.x - RIM.x, base.pos.z - RIM.z);
      const a = a0 + (spot.x >= 0 ? -1 : 1) * 1.05 * k;
      const rr = r0 + (11 - r0) * k;
      cp = { x: RIM.x + Math.sin(a) * rr, y: base.pos.y + (13 - base.pos.y) * k, z: RIM.z + Math.cos(a) * rr };
      const bp = ballAt(p.legs, Math.min(t / SLOW, p.landAt + 200));
      const m = 0.35 + 0.4 * k;
      cl = { x: bp.x + (RIM.x - bp.x) * m, y: bp.y + (RIM.y - 0.5 - bp.y) * m, z: bp.z + (RIM.z - bp.z) * m };
    }
    const first = !this.snapped;
    this.snapped = true;
    const ke = first ? 1 : 1 - Math.exp(-dt * (cine ? 9 : 4));
    this.camPos.lerp(v3(cp), ke);
    this.camLook.lerp(v3(cl), ke);
    const aspect = w > 0 && h > 0 ? w / h : 1;
    const fov = fovFor(aspect);
    if (Math.abs(camera.fov - fov) > 0.1 || Math.abs(camera.aspect - aspect) > 0.001) {
      camera.fov = fov;
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    }
    camera.position.copy(this.camPos);
    camera.lookAt(this.camLook);
  }

  dispose() {
    disposeTree(this.root);
    this.ballGeo.dispose();
    this.seamGeo.dispose();
    this.bandGeo.dispose();
    this.shadowGeo.dispose();
  }
}

// So the racks' spots are in one place for anyone drawing over the court.
export { RACKS, DEEP };
