import * as THREE from 'three';
import { mulberry32 } from './rng.js';
import { createLily, LILY_COLORS } from './lily.js';
import { createLeaf, createBud, CANNABIS_COLORS } from './cannabis.js';

export const RIBBON_COLORS = {
  fill: new THREE.Color('#ff1a3c'),
  line: new THREE.Color('#ff7d8f'),
};

const Y = new THREE.Vector3(0, 1, 0);
const FORWARD = new THREE.Vector3(0, 0, 1);
const TIE = new THREE.Vector3(0, -0.75, 0);
const BOTTOM_Y = -1.4;
const BOW = 1.1;
const BAND_R = 0.102;
const BOW_Z = BAND_R + 0.02;

const D_LILY = 0.5, D_BUD = 0.45, D_LEAF = 0.2;
const LILY_SIZE = 1.2;
const LILY_LINES = 1.4;
const LILY_GLOW = 0.62;
const MESS = 0.1;

const DOME = {
  count: 18,
  center: new THREE.Vector3(0, 0.05, 0),
  radius: 0.64,
  stretch: 1.05,
  maxPolar: 1.4,
};
const LILY_SCALE = 0.5, BUD_SCALE = 0.5, LEAF_SCALE = 0.4;
const LEAF_SIZES = [0.6, 0.8, 1, 1, 1.25, 1.5];
const LEAVES_PER_BRANCH = [0.2, 0.9];
const COLLAR = { count: 8, radius: 0.62, y: -0.25, leaves: [0.6] };
const LEAF_RISE = 1.0;

const INTRO = 'boutons';
const GROW = INTRO === 'pousse';
const T_STEMS = GROW ? [0, 1.8] : [-9, -9];
const T_RIBBON = GROW ? [1.0, 2.2] : [-9, -9];
const T_BUDS = GROW ? [2.0, 3.6] : [-9, -9];
const T_LEAVES = GROW ? [2.4, 4.6] : [-9, -9];
const T_LILY_START = GROW ? 2.8 : 0.5, T_LILY_OPEN = 2.4, T_LILY_TOTAL = GROW ? 8 : 6.8;
const GLYPH = { lily: '*+', bud: '#%@', leaf: '/\\', stem: '|', ribbon: '~=' };

const PULL = GROW ? 1 : 0.15;

function aim(pos, dir, scale, twist = 0) {
  const q = new THREE.Quaternion().setFromUnitVectors(Y, dir.clone().normalize())
    .multiply(new THREE.Quaternion().setFromAxisAngle(Y, twist));
  return new THREE.Matrix4().compose(pos, q, new THREE.Vector3(scale, scale, scale));
}

function aimLeaf(pos, dir, scale, face = FORWARD, roll = 0) {
  const yAxis = dir.clone().normalize();
  const f = face.clone().addScaledVector(Y, 0.6).normalize().applyAxisAngle(yAxis, roll);
  f.addScaledVector(yAxis, -f.dot(yAxis));
  if (f.lengthSq() < 0.05) f.copy(face).addScaledVector(yAxis, -face.dot(yAxis));
  const zAxis = f.normalize();
  const xAxis = new THREE.Vector3().crossVectors(yAxis, zAxis);
  const m = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis);
  m.scale(new THREE.Vector3(scale, scale, scale));
  m.setPosition(pos);
  return m;
}

function fullStem(cloud, rand, pts, color) {
  const keepGlyphs = cloud.glyphs;
  cloud.glyphs = GLYPH.stem;
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  cloud.anim = { from: pts[pts.length - 1].clone(), t0: T_STEMS[0], t1: T_STEMS[1], span: curve.getLength(), pull: 0.08 * PULL };
  const n = Math.round(curve.getLength() * 70);
  const p = new THREE.Vector3();
  cloud.group();
  for (let i = 0; i < n; i++) {
    curve.getPointAt(rand(), p);
    p.x += (rand() - 0.5) * 0.012; p.z += (rand() - 0.5) * 0.012;
    cloud.point(p, color, 0.55 + rand() * 0.3);
  }
  cloud.polyline(curve.getSpacedPoints(Math.max(20, Math.round(curve.getLength() * 30))), () => color);
  cloud.glyphs = keepGlyphs;
  return curve;
}

function makeBundle(rand) {
  let i = 0;
  return () => {
    const a = i++ * 2.39996 + rand() * 0.3;
    const r = 0.025 + 0.07 * Math.sqrt(rand());
    const tie = TIE.clone().add(new THREE.Vector3(Math.cos(a) * r, (rand() - 0.5) * 0.03, Math.sin(a) * r));
    const bottom = new THREE.Vector3(Math.cos(a) * r * 2.8 + (rand() - 0.5) * 0.08, BOTTOM_Y - rand() * 0.15, Math.sin(a) * r * 2.8);
    return { tie, bottom };
  };
}

const V2 = (x, y) => new THREE.Vector2(x, y);
function bez2(p0, p1, p2, p3, n = 24) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, s = 1 - t;
    out.push(V2(
      s * s * s * p0.x + 3 * s * s * t * p1.x + 3 * s * t * t * p2.x + t * t * t * p3.x,
      s * s * s * p0.y + 3 * s * s * t * p1.y + 3 * s * t * t * p2.y + t * t * t * p3.y,
    ));
  }
  return out;
}
function inPoly(p, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
function edgeDist(p, poly) {
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[j], b = poly[i];
    const abx = b.x - a.x, aby = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby) / (abx * abx + aby * aby || 1)));
    const dx = a.x + abx * t - p.x, dy = a.y + aby * t - p.y;
    best = Math.min(best, dx * dx + dy * dy);
  }
  return Math.sqrt(best);
}
const mirror2 = (pts) => pts.map((p) => V2(-p.x, p.y));

function createRibbon(cloud, rand) {
  const C = RIBBON_COLORS;
  const p = new THREE.Vector3();

  cloud.group();
  for (let i = 0; i < 300; i++) {
    const a = rand() * Math.PI * 2, h = (rand() - 0.5) * 0.12;
    p.set(Math.cos(a) * BAND_R, h, Math.sin(a) * BAND_R).add(TIE);
    cloud.point(p, C.fill, 0.7 + rand() * 0.4);
  }
  for (const h of [-0.06, 0.06]) {
    const ring = [];
    for (let k = 0; k <= 40; k++) { const a = (k / 40) * Math.PI * 2; ring.push(new THREE.Vector3(Math.cos(a) * BAND_R, h, Math.sin(a) * BAND_R).add(TIE)); }
    cloud.polyline(ring, () => C.line);
  }

  const loopL = [
    ...bez2(V2(0, 0.04), V2(-0.18, 0.34), V2(-0.56, 0.3), V2(-0.53, 0.05)),
    ...bez2(V2(-0.53, 0.05), V2(-0.5, -0.18), V2(-0.2, -0.12), V2(0, -0.04)),
  ];
  const loopR = mirror2(loopL);
  const foldL = bez2(V2(-0.04, 0.0), V2(-0.22, 0.1), V2(-0.38, 0.09), V2(-0.46, 0.03), 16);
  const foldR = mirror2(foldL);
  const tailL = [V2(-0.04, -0.04), V2(-0.16, -0.3), V2(-0.3, -0.58), V2(-0.24, -0.52), V2(-0.18, -0.6), V2(-0.08, -0.32), V2(0.02, -0.06)];
  const tailR = [V2(0.04, -0.04), V2(0.14, -0.28), V2(0.27, -0.55), V2(0.2, -0.5), V2(0.15, -0.57), V2(0.06, -0.3), V2(-0.02, -0.06)];

  const PUFF_FRONT = 0.07, PUFF_BACK = 0.045;
  const base = (q) => BOW_Z + 0.06 * Math.max(0, 0.3 - Math.abs(q.x));
  const to3 = (q, z) => new THREE.Vector3(q.x * BOW, q.y * BOW, z).add(TIE);
  const q = V2(0, 0);
  for (const [shape, thick, want] of [[loopL, 1, 1000], [loopR, 1, 1000], [tailL, 0.2, 260], [tailR, 0.2, 260]]) {
    cloud.group();
    for (let i = 0, placed = 0; placed < want && i < 80000; i++) {
      q.set(-0.6 + rand() * 1.2, -0.65 + rand() * 1.0);
      if (!inPoly(q, shape)) continue;
      const h = Math.sqrt(Math.min(1, edgeDist(q, shape) / 0.11));
      const front = rand() < 0.62;
      const z = base(q) + (front ? PUFF_FRONT : -PUFF_BACK) * thick * h;
      const col = C.fill.clone().multiplyScalar(front ? 0.8 + 0.2 * h : 0.6);
      cloud.point(to3(q, z), col, 0.7 + rand() * 0.4);
      placed++;
    }
    cloud.polyline([...shape, shape[0]].map((v) => to3(v, base(v))), () => C.line);
  }
  for (const f of [foldL, foldR]) {
    cloud.polyline(f.map((v) => to3(v, base(v) + PUFF_FRONT * Math.sqrt(Math.min(1, edgeDist(v, v.x < 0 ? loopL : loopR) / 0.11)) + 0.004)), () => C.line);
  }

  cloud.group();
  const O = new THREE.Vector3(0, 0, BOW_Z).add(TIE);
  for (let i = 0; i < 280; i++) {
    const a = rand() * Math.PI * 2, t = rand() * 2 - 1;
    const p = new THREE.Vector3(t * 0.065 * BOW, 0.08 * BOW * Math.cos(a), 0.05 * BOW * Math.sin(a) + 0.02).add(O);
    cloud.point(p, C.fill.clone().multiplyScalar(0.7 + 0.3 * Math.max(0, Math.sin(a))), 0.7 + rand() * 0.4);
  }
}

export function createBouquet(cloud, { seed = 21 } = {}) {
  const rand = mulberry32(seed);
  const jitter = (s) => (rand() - 0.5) * s;
  const bundle = makeBundle(rand);

  const heads = [];
  const cosMax = Math.cos(DOME.maxPolar);
  for (let k = 0; k < DOME.count; k++) {
    const t = (k + 0.5) / DOME.count;
    const polar = Math.acos(1 - t * (1 - cosMax));
    const az = k * 2.39996 + 0.6;
    const kind = k % 2 === 0 ? 'lily' : 'bud';
    const r = DOME.radius * (kind === 'lily' ? 1.08 : 1) * (1 + jitter(MESS));
    const n = new THREE.Vector3(Math.sin(polar) * Math.cos(az), Math.cos(polar) * DOME.stretch, Math.sin(polar) * Math.sin(az));
    const pos = DOME.center.clone().addScaledVector(n, r)
      .add(new THREE.Vector3(jitter(MESS), jitter(MESS), jitter(MESS)));
    heads.push({ kind, pos, n: n.normalize() });
  }
  const minGap = (a, b) => (a.kind === 'lily' && b.kind === 'lily' ? 0.54 : (a.kind === 'lily' || b.kind === 'lily' ? 0.36 : 0));
  for (let it = 0; it < 60; it++) {
    for (let i = 0; i < heads.length; i++) for (let j = i + 1; j < heads.length; j++) {
      const a = heads[i], b = heads[j], m = minGap(a, b);
      const d = a.pos.distanceTo(b.pos);
      if (d >= m) continue;
      const push = b.pos.clone().sub(a.pos).normalize().multiplyScalar((m - d) * 0.5);
      a.pos.sub(push); b.pos.add(push);
    }
    for (const h of heads) {
      const off = h.pos.clone().sub(DOME.center);
      const r = off.length();
      off.y /= DOME.stretch;
      const polar = Math.min(Math.acos(Math.max(-1, Math.min(1, off.clone().normalize().y))), DOME.maxPolar);
      const az = Math.atan2(off.z, off.x);
      h.n.set(Math.sin(polar) * Math.cos(az), Math.cos(polar) * DOME.stretch, Math.sin(polar) * Math.sin(az)).normalize();
      h.pos.copy(DOME.center).addScaledVector(h.n, r);
    }
  }
  const headDir = ({ pos, n }, j) => n.clone().multiplyScalar(0.75)
    .addScaledVector(pos.clone().sub(TIE).normalize(), 0.35)
    .add(new THREE.Vector3(jitter(j), jitter(j), jitter(j))).normalize();

  const lilyHeads = heads.filter((h) => h.kind === 'lily');
  const gap = (T_LILY_TOTAL - T_LILY_START - T_LILY_OPEN) / Math.max(1, lilyHeads.length - 1);
  lilyHeads.forEach((h, i) => {
    cloud.glyphs = GLYPH.lily;
    const { base, axis } = createLily(cloud, {
      seed: 7 + i * 13,
      matrix: aim(h.pos, headDir(h, 0.35), LILY_SCALE, rand() * Math.PI * 2),
      density: D_LILY,
      sizeMul: LILY_SIZE,
      lineBoost: LILY_LINES,
      colorMul: LILY_GLOW,
      drawStem: false,
      bloom: { t0: T_LILY_START + i * gap, t1: T_LILY_START + i * gap + T_LILY_OPEN, bud: !GROW, show: -9 },
    });
    const { tie, bottom } = bundle();
    const back = base.clone().addScaledVector(axis, -0.22);
    fullStem(cloud, rand, [base, back, back.clone().lerp(tie, 0.55).add(new THREE.Vector3(jitter(0.06), 0, jitter(0.06))), tie, bottom], LILY_COLORS.stem);
  });

  const budHeads = heads.filter((h) => h.kind === 'bud');
  const built = [];
  const stemTieU = (curve, tie) => {
    let tieU = 0, best = Infinity;
    for (let s = 0; s <= 100; s++) {
      const d = curve.getPointAt(s / 100).distanceToSquared(tie);
      if (d < best) { best = d; tieU = s / 100; }
    }
    return tieU;
  };
  budHeads.forEach((h, i) => {
    const m = aim(h.pos, headDir(h, 0.5), BUD_SCALE, rand() * Math.PI * 2);
    const tb = T_BUDS[0] + (T_BUDS[1] - T_BUDS[0] - 1.2) * (i / Math.max(1, budHeads.length - 1));
    cloud.anim = { from: new THREE.Vector3(0, -0.02, 0).applyMatrix4(m), t0: tb, t1: tb + 1.2, span: 0.5, pull: 0.6 * PULL };
    cloud.glyphs = GLYPH.bud;
    createBud(cloud, { seed: 5 + i * 17, matrix: m, density: D_BUD, drawStem: false });
    const budBase = new THREE.Vector3(0, -0.02, 0).applyMatrix4(m);
    const axis = Y.clone().transformDirection(m);
    const { tie, bottom } = bundle();
    const back = budBase.clone().addScaledVector(axis, -0.25);
    const curve = fullStem(cloud, rand,
      [budBase, back, back.clone().lerp(tie, 0.5).add(new THREE.Vector3(jitter(0.08), 0, jitter(0.08))), tie, bottom],
      CANNABIS_COLORS.green);
    built.push({ m, curve, tieU: stemTieU(curve, tie), leaves: LEAVES_PER_BRANCH, tip: false });
  });

  for (let k = 0; k < COLLAR.count; k++) {
    const az = (k / COLLAR.count) * Math.PI * 2 + jitter(0.35);
    const out = new THREE.Vector3(Math.cos(az), 0, Math.sin(az));
    const end = out.clone().multiplyScalar(COLLAR.radius * (1 + jitter(0.2))).setY(COLLAR.y + jitter(0.15));
    const { tie, bottom } = bundle();
    const mid = tie.clone().lerp(end, 0.55).add(new THREE.Vector3(0, 0.12, 0));
    const curve = fullStem(cloud, rand, [end, mid, tie, bottom], CANNABIS_COLORS.green);
    built.push({ m: null, curve, tieU: stemTieU(curve, tie), leaves: COLLAR.leaves, tip: true });
  }

  const obstacles = [];
  for (const { m } of built) if (m) for (let h = 0; h <= 1; h += 0.25) obstacles.push(new THREE.Vector3(0, h * 0.85, 0).applyMatrix4(m));
  for (const h of lilyHeads) obstacles.push(h.pos.clone());
  for (const x of [-0.5, -0.25, 0, 0.25, 0.5]) obstacles.push(TIE.clone().add(new THREE.Vector3(x, 0, 0.2)));
  const clearance = (p) => { let d = Infinity; for (const o of obstacles) d = Math.min(d, o.distanceTo(p)); return d; };

  const leafSize = () => LEAF_SCALE * LEAF_SIZES[Math.floor(rand() * LEAF_SIZES.length)] * (0.9 + rand() * 0.2);

  let leafSeed = 0;
  const placeLeaf = (attach, dir, scale, petiole, tl) => {
    const face = new THREE.Vector3(attach.x, 0, attach.z);
    if (face.lengthSq() < 1e-4) face.set(0, 0, 1);
    const lm = aimLeaf(new THREE.Vector3(), dir, scale, face.normalize(), jitter(0.6));
    const end = new THREE.Vector3(0.02, -petiole, -0.08).applyMatrix4(lm);
    lm.setPosition(attach.clone().sub(end));
    cloud.anim = { from: attach.clone(), t0: tl, t1: tl + 1.2, span: (1 + petiole) * scale, pull: 0.85 * PULL };
    cloud.glyphs = GLYPH.leaf;
    createLeaf(cloud, { seed: 3 + 7 * leafSeed++, matrix: lm, density: D_LEAF, petiole });
    for (const s of [0.55, 0.85]) obstacles.push(attach.clone().addScaledVector(dir, (1 + petiole) * scale * s));
  };

  built.forEach(({ curve, tieU, leaves, tip }, i) => {
    const tl = T_LEAVES[0] + (T_LEAVES[1] - T_LEAVES[0] - 1.2) * (i / Math.max(1, built.length - 1));
    if (tip) {
      const a = curve.getPointAt(0.0), d = curve.getTangentAt(0.0).negate().add(new THREE.Vector3(0, 0.35, 0)).normalize();
      placeLeaf(a, d, leafSize(), 0.3, tl);
    }
    leaves.forEach((t) => {
      const u = ((tip ? 0.25 : 0.18) + t * (tip ? 0.45 : 0.5)) * tieU;
      const attach = curve.getPointAt(u);
      const tan = curve.getTangentAt(u);
      const up = tan.clone().negate();
      let radial = new THREE.Vector3(attach.x, 0, attach.z);
      if (radial.lengthSq() < 1e-4) radial.set(1, 0, 0);
      radial.addScaledVector(tan, -radial.dot(tan)).normalize();

      const scale = leafSize(), petiole = 0.35;
      const reach = (1 + petiole) * scale;
      let bestOut = null, bestScore = -Infinity;
      for (let a = -1.6; a <= 1.6; a += 0.2) {
        const out = radial.clone().applyAxisAngle(up, a).addScaledVector(up, LEAF_RISE).normalize();
        let score = Infinity;
        for (const s of [0.35, 0.6, 0.9]) score = Math.min(score, clearance(attach.clone().addScaledVector(out, reach * s)));
        score -= Math.abs(a) * 0.03;
        if (score > bestScore) { bestScore = score; bestOut = out; }
      }
      placeLeaf(attach, bestOut, scale, petiole, tl);
    });
  });

  cloud.anim = { from: TIE.clone(), t0: T_RIBBON[0], t1: T_RIBBON[1], span: 0.7, pull: 0.4 * PULL };
  cloud.glyphs = GLYPH.ribbon;
  createRibbon(cloud, rand);
  cloud.anim = null;
  cloud.glyphs = null;
  return { lilies: lilyHeads.map((h) => ({ pos: h.pos.clone(), dir: headDir(h, 0) })) };
}
