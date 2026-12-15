import * as THREE from 'three';
import { mulberry32 } from './rng.js';

// Un lys : 6 tépales (3 externes plus étroits, 3 internes plus larges) qui partent
// en trompette puis se recourbent, 6 étamines, 1 pistil, et une tige.

export const LILY_COLORS = {
  heart: new THREE.Color('#7d0a1f'), // cœur des pétales
  red:   new THREE.Color('#d6173a'),
  pink:  new THREE.Color('#ffb4c8'), // bords et pointes
  stem:  new THREE.Color('#3c8c50'),
};

const Y = new THREE.Vector3(0, 1, 0);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };

function petalColor(u, v, out) {
  const t = clamp(0.75 * Math.pow(u, 1.8) + 0.45 * Math.pow(Math.abs(v), 3));
  if (t < 0.4) out.copy(LILY_COLORS.heart).lerp(LILY_COLORS.red, t / 0.4);
  else out.copy(LILY_COLORS.red).lerp(LILY_COLORS.pink, (t - 0.4) / 0.6);
  return out;
}

// Largeur du tépale le long de sa longueur (0 = base, 1 = pointe) : lancéolé, pointu
const widthProfile = (u) => Math.pow(Math.sin(Math.PI * Math.pow(u, 0.7)), 0.85);

function makeTepal(o) {
  // Nervure centrale : courbe dans le plan (rayon, hauteur) dont l'angle augmente → recourbure
  const N = 80, spine = [];
  let r = o.r0, y = o.y0;
  const ds = o.length / N;
  for (let i = 0; i <= N; i++) {
    const th = o.theta0 + (o.theta1 - o.theta0) * Math.pow(i / N, o.bend);
    spine.push({ r, y, th });
    r += Math.sin(th) * ds;
    y += Math.cos(th) * ds;
  }
  const R = new THREE.Vector3(Math.cos(o.az), 0, Math.sin(o.az));
  const L = new THREE.Vector3(-Math.sin(o.az), 0, Math.cos(o.az));
  const T = new THREE.Vector3(), Nrm = new THREE.Vector3();

  // u : le long du tépale, v : en travers (-1 bord gauche, 1 bord droit)
  function at(u, v, out = new THREE.Vector3()) {
    const f = u * N, i = Math.min(N - 1, Math.floor(f)), k = f - i;
    const s0 = spine[i], s1 = spine[i + 1];
    const rr = s0.r + (s1.r - s0.r) * k;
    const yy = s0.y + (s1.y - s0.y) * k;
    const th = s0.th + (s1.th - s0.th) * k;
    T.copy(R).multiplyScalar(Math.sin(th)).addScaledVector(Y, Math.cos(th));
    Nrm.crossVectors(T, L);
    const w = widthProfile(u) * o.width;
    // creusé en gouttière à la base, bords qui se retournent vers la pointe, bords ondulés
    const cup = o.cup * (1 - smooth(u * 1.4)) - o.curl * smooth((u - 0.35) / 0.65);
    const off = cup * v * v * w
      + o.wave * Math.sin(u * o.waveFreq + o.phase + v * 2) * Math.pow(Math.abs(v), 3) * w;
    return out.copy(R).multiplyScalar(rr).setY(yy).addScaledVector(L, v * w).addScaledVector(Nrm, -off);
  }
  return { at };
}

const quad = (a, b, c, t) => (1 - t) * (1 - t) * a + 2 * (1 - t) * t * b + t * t * c;

function sprinkleEllipsoid(cloud, rand, center, axis, halfLen, radius, n, color, size) {
  const p1 = new THREE.Vector3().crossVectors(axis, Y);
  if (p1.lengthSq() < 1e-4) p1.set(1, 0, 0);
  p1.normalize();
  const p2 = new THREE.Vector3().crossVectors(axis, p1).normalize();
  const p = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const z = rand() * 2 - 1, phi = rand() * Math.PI * 2, s = Math.sqrt(1 - z * z);
    p.copy(center)
      .addScaledVector(axis, z * halfLen)
      .addScaledVector(p1, s * Math.cos(phi) * radius)
      .addScaledVector(p2, s * Math.sin(phi) * radius);
    cloud.point(p, color, size * (0.8 + rand() * 0.4));
  }
}

/**
 * Ajoute un lys dans `cloud`.
 * matrix : position/orientation de la fleur (axe local Y = direction d'ouverture)
 * stemEnd : point (monde) où la tige se termine en bas
 */
export function createLily(cloud, { seed = 1, matrix = new THREE.Matrix4(), stemEnd = new THREE.Vector3(0, -2.5, 0), density = 1, stemBend = 0.7, drawStem = true, sizeMul = 1, lineBoost = 1, colorMul = 1, bloom = null } = {}) {
  const rand = mulberry32(seed);
  const jitter = (s) => (rand() - 0.5) * s;
  const c = new THREE.Color();
  const p = new THREE.Vector3();

  cloud.matrix = matrix;

  // Éclosion : chaque pièce s'ouvre depuis le cœur de la fleur, pétale après pétale
  const heart = new THREE.Vector3().applyMatrix4(matrix);
  const span = 1.1 * matrix.getMaxScaleOnAxis();
  // Bouton fermé : chaque point est replié vers l'axe de la fleur, en fuseau
  const inv = matrix.clone().invert();
  const budOf = (v) => {
    const q = v.clone().applyMatrix4(inv);
    const r = q.length();
    const squeeze = 0.17 * Math.max(0.15, 1 - 0.75 * (r / 1.15) ** 2);
    return new THREE.Vector3(q.x * squeeze, 0.05 + r * 0.92, q.z * squeeze).applyMatrix4(matrix);
  };
  const open = (a, b) => {
    if (!bloom) return;
    const d = bloom.t1 - bloom.t0;
    cloud.anim = bloom.bud
      ? { from: heart, t0: bloom.t0 + a * d, t1: bloom.t0 + b * d, span, show: bloom.show ?? 0, fromFn: budOf }
      : { from: heart, t0: bloom.t0 + a * d, t1: bloom.t0 + b * d, span, pull: 1 };
  };

  // --- Tépales ---
  for (let i = 0; i < 6; i++) {
    const inner = i % 2 === 1;
    const t = makeTepal({
      az: i * Math.PI / 3 + jitter(0.12),
      length: (inner ? 1.06 : 1.1) * (1 + jitter(0.06)),
      width: inner ? 0.29 : 0.22,
      r0: 0.03, y0: 0.02,
      theta0: (inner ? 0.26 : 0.34) + jitter(0.06),
      theta1: (inner ? 2.35 : 2.55) + jitter(0.2),
      bend: 2.0,
      cup: inner ? 0.45 : 0.35,
      curl: inner ? 0.35 : 0.42,
      wave: inner ? 0.09 : 0.05,
      waveFreq: 16 + rand() * 8,
      phase: rand() * Math.PI * 2,
    });

    open(i * 0.11, i * 0.11 + 0.38);
    cloud.group();
    const count = Math.round((inner ? 1500 : 1250) * density);
    for (let n = 0; n < count; n++) {
      let u; do { u = rand(); } while (rand() > widthProfile(u));
      const v = rand() < 0.72 ? rand() * 2 - 1 : (rand() < 0.5 ? -1 : 1) * (0.88 + 0.12 * rand());
      t.at(u, v, p);
      p.x += jitter(0.006); p.y += jitter(0.006); p.z += jitter(0.006);
      cloud.point(p, petalColor(u, v, c).multiplyScalar(colorMul), (0.7 + rand() * 0.6) * sizeMul);
    }

    // lignes fines : contours, nervure centrale, deux nervures latérales
    for (const v of [-1, -0.45, 0, 0.45, 1]) {
      const uEnd = Math.abs(v) === 1 ? 1 : 0.9;
      const pts = [];
      for (let k = 0; k <= 60; k++) pts.push(t.at((k / 60) * uEnd, v));
      cloud.polyline(pts, (s) => petalColor(s * uEnd, v, new THREE.Color()).multiplyScalar(lineBoost));
    }
  }

  // --- Étamines ---
  open(0.6, 1);
  const filCol = LILY_COLORS.red.clone().lerp(LILY_COLORS.pink, 0.25);
  const antherCol = new THREE.Color('#a3122f');
  for (let i = 0; i < 6; i++) {
    const az = i * Math.PI / 3 + Math.PI / 6 + jitter(0.2);
    const R = new THREE.Vector3(Math.cos(az), 0, Math.sin(az));
    const L = new THREE.Vector3(-Math.sin(az), 0, Math.cos(az));
    const P0 = [0.02, 0.06], P1 = [0.06 + jitter(0.04), 0.55], P2 = [0.26 + jitter(0.06), 0.92 + jitter(0.08)];
    const fil = (t, out) => out.copy(R).multiplyScalar(quad(P0[0], P1[0], P2[0], t)).setY(quad(P0[1], P1[1], P2[1], t));

    cloud.group();
    for (let n = 0; n < 70 * density; n++) {
      fil(rand(), p);
      p.x += jitter(0.005); p.z += jitter(0.005);
      cloud.point(p, filCol, 0.6 + rand() * 0.4);
    }
    const pts = [];
    for (let k = 0; k <= 30; k++) pts.push(fil(k / 30, new THREE.Vector3()));
    cloud.polyline(pts, () => filCol);

    const tip = fil(1, new THREE.Vector3());
    const axis = L.clone().applyAxisAngle(R, jitter(0.6)).normalize();
    sprinkleEllipsoid(cloud, rand, tip, axis, 0.075, 0.02, Math.round(170 * density), antherCol, 1.1);
  }

  // --- Pistil ---
  {
    const az = rand() * Math.PI * 2;
    const R = new THREE.Vector3(Math.cos(az), 0, Math.sin(az));
    const P0 = [0, 0.06], P1 = [0.03, 0.6], P2 = [0.1, 1.08];
    const sty = (t, out) => out.copy(R).multiplyScalar(quad(P0[0], P1[0], P2[0], t)).setY(quad(P0[1], P1[1], P2[1], t));
    const col = LILY_COLORS.red.clone().lerp(LILY_COLORS.pink, 0.45);
    cloud.group();
    for (let n = 0; n < 110 * density; n++) {
      sty(rand(), p);
      p.x += jitter(0.006); p.z += jitter(0.006);
      cloud.point(p, col, 0.6 + rand() * 0.4);
    }
    const pts = [];
    for (let k = 0; k <= 30; k++) pts.push(sty(k / 30, new THREE.Vector3()));
    cloud.polyline(pts, () => col);
    const tip = sty(1, new THREE.Vector3());
    for (let l = 0; l < 3; l++) {
      const a = l * Math.PI * 2 / 3;
      const lobe = tip.clone().add(new THREE.Vector3(Math.cos(a) * 0.022, 0.012, Math.sin(a) * 0.022));
      sprinkleEllipsoid(cloud, rand, lobe, Y, 0.02, 0.02, Math.round(40 * density), col, 1);
    }
  }

  // --- Réceptacle ---
  open(0, 0.1);
  cloud.group();
  for (let n = 0; n < 120 * density; n++) {
    const a = rand() * Math.PI * 2, h = rand();
    const rr = 0.05 - 0.025 * h;
    p.set(Math.cos(a) * rr, 0.02 - h * 0.1, Math.sin(a) * rr);
    cloud.point(p, LILY_COLORS.stem, 0.7);
  }

  cloud.matrix = null;
  if (bloom) cloud.anim = null;

  // --- Tige (en coordonnées monde) ---
  const base = new THREE.Vector3(0, -0.08, 0).applyMatrix4(matrix);
  const axisW = Y.clone().transformDirection(matrix);
  if (!drawStem) return { base, axis: axisW };
  cloud.group();
  const mid = base.clone().addScaledVector(axisW, -stemBend);
  const curve = new THREE.QuadraticBezierCurve3(base, mid, stemEnd);
  for (let n = 0; n < 450 * density; n++) {
    curve.getPoint(rand(), p);
    p.x += jitter(0.025); p.y += jitter(0.025); p.z += jitter(0.025);
    cloud.point(p, LILY_COLORS.stem, 0.6 + rand() * 0.4);
  }
  cloud.polyline(curve.getPoints(60), () => LILY_COLORS.stem);
  return { base, axis: axisW };
}
