import * as THREE from 'three';
import { mulberry32 } from './rng.js';

// Feuille de cannabis à 7 folioles dentelées, et tête (bud) en grappe dense.

export const CANNABIS_COLORS = {
  deep:   new THREE.Color('#1d5e34'), // base des folioles
  green:  new THREE.Color('#3f9e58'),
  light:  new THREE.Color('#7fcf86'), // bords
  violet: new THREE.Color('#9a4fd0'), // pointes
  pistil: new THREE.Color('#d9b8f0'), // filaments des têtes
};

const Z = new THREE.Vector3(0, 0, 1);
const Y = new THREE.Vector3(0, 1, 0);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };

// Profil d'une foliole : effilée aux deux bouts, plus large vers 45 %
const leafletWidth = (u) => Math.pow(Math.sin(Math.PI * Math.pow(u, 0.85)), 1.1);

// Teinte propre à chaque feuille (réglée par createLeaf) : plus ou moins violette, plus ou moins claire
const BASE_TINT = { violet: 0.9, start: 0.5, light: 0.35 };
let tint = BASE_TINT;

function leafColor(u, v, out) {
  out.copy(CANNABIS_COLORS.deep).lerp(CANNABIS_COLORS.green, smooth(u / 0.3));
  out.lerp(CANNABIS_COLORS.light, tint.light * smooth((Math.abs(v) - 0.75) / 0.25));
  out.lerp(CANNABIS_COLORS.violet, tint.violet * smooth((u - tint.start) / (1 - tint.start)));
  return out;
}

/**
 * Une foliole dans le plan local XY (pointe vers +Y quand angle = 0, normale +Z).
 */
function makeLeaflet({ angle, length, width, teeth, fold, droop, phase }) {
  const D = new THREE.Vector3(Math.sin(angle), Math.cos(angle), 0);
  const S = new THREE.Vector3(Math.cos(angle), -Math.sin(angle), 0);
  const r0 = 0.03;

  // Bord dentelé : dents en dents de scie orientées vers la pointe
  function edge(u, side) {
    const s = (u * teeth + (side > 0 ? phase : 0)) % 1;
    const depth = 0.28 * smooth(u / 0.12) * (1 - smooth((u - 0.88) / 0.12));
    return width * leafletWidth(u) * (1 - depth + depth * Math.pow(s, 1.4));
  }

  function at(u, v, out = new THREE.Vector3()) {
    const e = edge(u, Math.sign(v) || 1);
    const w = width * leafletWidth(u);
    return out.copy(D).multiplyScalar(r0 + u * length)
      .addScaledVector(S, v * e)
      .addScaledVector(Z, -fold * Math.abs(v) * w - droop * u * u * length);
  }
  return { at, teeth, phase };
}

// Forme par défaut (folioles des têtes) ; les grandes feuilles reçoivent une forme tirée au sort
const BASE_SHAPE = { count: 7, spread: 1, width: 0.13, teeth: 1, fold: 0.35, droop: 0 };

function makeLeafletSet(rand, scale, count7 = true, shape = BASE_SHAPE) {
  // folioles réparties en éventail, de la centrale (la plus longue) vers les côtés
  const n = count7 ? shape.count : 1;
  const half = (shape.count - 1) / 2;
  const out = [];
  for (let i = 0; i < n; i++) {
    const rank = Math.ceil(i / 2), side = i % 2 ? 1 : -1;      // 0, 1, 1, 2, 2, 3, 3, ...
    const f = half ? rank / half : 0;                           // 0 au centre, 1 au bord
    const ratio = 1 - 0.68 * Math.pow(f, 1.5);
    const angle = rank ? side * 1.35 * shape.spread * Math.pow(f, 0.85) : 0;
    const L = scale * ratio * (1 + (rand() - 0.5) * 0.08);
    out.push({
      ratio,
      leaflet: makeLeaflet({
        angle: angle + (rand() - 0.5) * 0.08,
        length: L,
        width: shape.width * L,
        teeth: Math.round((Math.round(14 * ratio) + 6) * shape.teeth),
        fold: shape.fold,
        droop: 0.12 + shape.droop + rand() * 0.08,
        phase: 0.3,
      }),
    });
  }
  return out;
}

// Diversité des grandes feuilles : nombre de folioles, finesse, ouverture, dents, retombée, teinte.
// Tirée d'un générateur à part pour ne rien changer à leur place ni à leur orientation.
function leafShape(seed) {
  const r = mulberry32(seed * 7919 + 17);
  const pick = (a) => a[Math.floor(r() * a.length)];
  const count = pick([5, 7, 7, 7, 9, 9]);
  return {
    count,
    spread: (count === 5 ? 0.8 : count === 9 ? 1.12 : 1) * (0.88 + r() * 0.24),
    width: pick([0.085, 0.11, 0.13, 0.13, 0.16, 0.19]) * (0.92 + r() * 0.16),
    teeth: 0.8 + r() * 0.45,
    fold: 0.2 + r() * 0.35,
    droop: (r() - 0.3) * 0.18,
    tint: { violet: 0.55 + r() * 0.45, start: 0.35 + r() * 0.3, light: 0.2 + r() * 0.35 },
  };
}

function drawLeaflet(cloud, rand, lf, count, sizeMul = 1) {
  const p = new THREE.Vector3(), c = new THREE.Color();
  const jitter = (s) => (rand() - 0.5) * s;
  cloud.group();
  for (let n = 0; n < count; n++) {
    let u; do { u = rand(); } while (rand() > leafletWidth(u));
    const v = rand() < 0.7 ? rand() * 2 - 1 : (rand() < 0.5 ? -1 : 1) * (0.9 + 0.1 * rand());
    lf.at(u, v, p);
    p.x += jitter(0.004); p.y += jitter(0.004); p.z += jitter(0.004);
    cloud.point(p, leafColor(u, v, c), (0.65 + rand() * 0.5) * sizeMul);
  }
  // contours dentelés
  for (const side of [-1, 1]) {
    const pts = [];
    for (let k = 0; k <= 200; k++) pts.push(lf.at(k / 200, side));
    cloud.polyline(pts, (s) => leafColor(s, side, new THREE.Color()));
  }
  // nervure centrale
  const mid = [];
  for (let k = 0; k <= 40; k++) mid.push(lf.at((k / 40) * 0.97, 0));
  cloud.polyline(mid, (s) => leafColor(s * 0.97, 0, new THREE.Color()));
  // nervures secondaires : de la nervure centrale vers la pointe de chaque dent
  for (const side of [-1, 1]) {
    const off = side > 0 ? lf.phase : 0;
    for (let k = 1; k < lf.teeth + 1; k++) {
      const ut = (k - off - 0.02) / lf.teeth;
      if (ut < 0.1 || ut > 0.9) continue;
      const pts = [];
      for (let j = 0; j <= 4; j++) {
        const f = j / 4;
        pts.push(lf.at(ut - 0.07 * (1 - f), side * 0.96 * f));
      }
      cloud.polyline(pts, () => leafColor(ut, 0.5, new THREE.Color()).multiplyScalar(0.7));
    }
  }
}

/**
 * Ajoute une feuille à 7 folioles. Origine = attache du pétiole, folioles vers +Y local.
 */
export function createLeaf(cloud, { seed = 1, matrix = new THREE.Matrix4(), size = 1, density = 1, petiole = 0.6 } = {}) {
  const rand = mulberry32(seed);
  const jitter = (s) => (rand() - 0.5) * s;
  cloud.matrix = matrix;

  const shape = leafShape(seed);
  tint = shape.tint;
  const pts = 900 * (7 / shape.count);                 // autant de points au total, quel que soit le nombre de folioles
  for (const { ratio, leaflet } of makeLeafletSet(rand, size, true, shape)) {
    drawLeaflet(cloud, rand, leaflet, Math.round(pts * ratio * density));
  }

  // pétiole
  if (petiole > 0) {
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.03, -petiole * 0.5, -0.03),
      new THREE.Vector3(0.02, -petiole, -0.08),
    );
    const p = new THREE.Vector3();
    cloud.group();
    for (let n = 0; n < 120 * density; n++) {
      curve.getPoint(rand(), p);
      p.x += jitter(0.012); p.z += jitter(0.012);
      cloud.point(p, CANNABIS_COLORS.green, 0.6 + rand() * 0.3);
    }
    cloud.polyline(curve.getPoints(20), () => CANNABIS_COLORS.green);
  }
  cloud.matrix = null;
}

/**
 * Ajoute une tête (bud) : grappe dense de calices, fins pistils, petites feuilles.
 * Origine = base, axe +Y local.
 */
export function createBud(cloud, { seed = 1, matrix = new THREE.Matrix4(), height = 0.9, radius = 0.22, density = 1, drawStem = true } = {}) {
  tint = BASE_TINT;
  const rand = mulberry32(seed);
  const jitter = (s) => (rand() - 0.5) * s;
  const p = new THREE.Vector3(), c = new THREE.Color();
  cloud.matrix = matrix;
  cloud.group();

  const profile = (h) => radius * Math.pow(Math.sin(Math.PI * (0.12 + 0.88 * h)), 0.6) * (1 - 0.45 * h);
  const calyces = [];
  const nCalyx = Math.round(170 * density);

  // calices : petites gouttes de points tournées vers l'extérieur et le haut
  for (let i = 0; i < nCalyx; i++) {
    const h = Math.pow(rand(), 0.85);
    const phi = rand() * Math.PI * 2;
    const R = profile(h) * (0.5 + 0.5 * Math.sqrt(rand()));
    const center = new THREE.Vector3(Math.cos(phi) * R, h * height, Math.sin(phi) * R);
    const dir = new THREE.Vector3(Math.cos(phi) * 0.6, 0.8, Math.sin(phi) * 0.6).normalize();
    calyces.push({ center, dir });
    const tint = smooth((h - 0.45) / 0.55) * (0.5 + 0.4 * rand());
    const col = CANNABIS_COLORS.green.clone().lerp(CANNABIS_COLORS.light, 0.2 * rand()).lerp(CANNABIS_COLORS.violet, tint);
    const p1 = new THREE.Vector3().crossVectors(dir, Y).normalize();
    const p2 = new THREE.Vector3().crossVectors(dir, p1).normalize();
    for (let n = 0; n < 30 * Math.min(1, density * 1.4); n++) {
      const z = rand() * 2 - 1, a = rand() * Math.PI * 2;
      const taper = 1 - 0.55 * (z * 0.5 + 0.5); // goutte : plus fine vers le bout
      const s = Math.sqrt(1 - z * z) * 0.034 * taper;
      p.copy(center).addScaledVector(dir, z * 0.045)
        .addScaledVector(p1, Math.cos(a) * s).addScaledVector(p2, Math.sin(a) * s);
      cloud.point(p, col, 0.6 + rand() * 0.4);
    }
  }

  // cœur de la tête : volume plein de points, pour qu'elle ne soit pas creuse
  for (let i = 0; i < 900 * density; i++) {
    const h = Math.pow(rand(), 0.9);
    const phi = rand() * Math.PI * 2;
    const R = profile(h) * 0.85 * Math.sqrt(rand());
    p.set(Math.cos(phi) * R, h * height, Math.sin(phi) * R);
    c.copy(CANNABIS_COLORS.deep).lerp(CANNABIS_COLORS.green, rand() * 0.6);
    cloud.point(p, c, 0.5 + rand() * 0.3);
  }

  // pistils : fins filaments courbes qui dépassent de la grappe
  for (let i = 0; i < 28 * density; i++) {
    const { center, dir } = calyces[Math.floor(rand() * calyces.length)];
    const curl = new THREE.Vector3(jitter(1), jitter(0.6), jitter(1)).normalize();
    const len = 0.04 + rand() * 0.05;
    const pts = [];
    cloud.group();
    for (let j = 0; j <= 6; j++) {
      const f = j / 6;
      const q = center.clone().addScaledVector(dir, 0.035 + f * len).addScaledVector(curl, f * f * len * 0.6);
      pts.push(q);
      cloud.point(q, CANNABIS_COLORS.pistil, 0.4 + rand() * 0.2);
    }
    cloud.polyline(pts, () => CANNABIS_COLORS.pistil.clone().multiplyScalar(0.6));
  }

  // axe central de la tête : les petites feuilles y sont rattachées
  const core = [];
  for (let j = 0; j <= 12; j++) core.push(new THREE.Vector3(0, (j / 12) * height * 0.92, 0));
  cloud.polyline(core, () => CANNABIS_COLORS.green);

  // petites feuilles qui sortent de la grappe, ancrées dans le cœur de la tête
  for (let i = 0; i < 6; i++) {
    const h = 0.1 + rand() * 0.55;
    const phi = rand() * Math.PI * 2;
    const R = profile(h) * 0.45;
    const anchor = new THREE.Vector3(Math.cos(phi) * R, h * height, Math.sin(phi) * R);
    cloud.polyline([new THREE.Vector3(0, h * height - 0.03, 0), anchor], () => CANNABIS_COLORS.green);
    const m = new THREE.Matrix4().compose(
      anchor,
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -phi + Math.PI / 2, 0, 'YXZ'))
        .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -0.9 - rand() * 0.4))),
      new THREE.Vector3(1, 1, 1),
    );
    const saved = cloud.matrix;
    cloud.matrix = saved.clone().multiply(m);
    const [{ leaflet }] = makeLeafletSet(rand, 0.2 + rand() * 0.08, false);
    drawLeaflet(cloud, rand, leaflet, Math.round(160 * density), 0.85);
    cloud.matrix = saved;
  }

  if (!drawStem) { cloud.matrix = null; return; }
  // petite tige sous la tête
  cloud.group();
  const pts = [];
  for (let j = 0; j <= 10; j++) {
    const q = new THREE.Vector3(jitter(0.01), -0.35 * j / 10, jitter(0.01));
    pts.push(q);
    for (let n = 0; n < 8; n++) cloud.point(q.clone().add(new THREE.Vector3(jitter(0.02), jitter(0.03), jitter(0.02))), CANNABIS_COLORS.green, 0.6);
  }
  cloud.polyline(pts, () => CANNABIS_COLORS.green);

  cloud.matrix = null;
}
