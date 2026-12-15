import * as THREE from 'three';
import { mulberry32 } from './rng.js';

// Ciel étoilé riche + légère voie lactée en diagonale.
// Les étoiles sont loin (sphère de rayon ~35) et gardent une taille fixe à l'écran.

const VERT = /* glsl */`
  attribute vec3 aColor;
  attribute float aSize;
  uniform float uPixelRatio;
  varying vec3 vColor;
  varying float vSoft;
  void main() {
    vSoft = aSize > 4.0 ? 0.0 : 0.25; // les gros points de poussière sont flous
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uPixelRatio;
    vColor = aColor;
  }
`;

const FRAG = /* glsl */`
  varying vec3 vColor;
  varying float vSoft;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    // étoiles : bord net ; poussière : halo très doux qui se fond dans les autres
    float a = vSoft > 0.0 ? 1.0 - smoothstep(0.25, 0.5, d) : exp(-d * d * 18.0) * step(d, 0.5);
    if (a < 0.01) discard;
    gl_FragColor = vec4(vColor, a);
  }
`;

export function createStars(pixelRatio, { stars = 6000, milky = 16000, seed = 99 } = {}) {
  const rand = mulberry32(seed);
  const pos = [], col = [], size = [];
  const tints = [new THREE.Color('#ffffff'), new THREE.Color('#cfd8ff'), new THREE.Color('#ffe6d0')];
  const c = new THREE.Color();
  const dir = new THREE.Vector3();

  const randomDir = (out) => {
    const z = rand() * 2 - 1, a = rand() * Math.PI * 2, s = Math.sqrt(1 - z * z);
    return out.set(Math.cos(a) * s, Math.sin(a) * s, z);
  };
  const gauss = () => (rand() + rand() + rand() - 1.5) / 1.5;

  // Étoiles réparties partout
  for (let i = 0; i < stars; i++) {
    randomDir(dir).multiplyScalar(32 + rand() * 6);
    pos.push(dir.x, dir.y, dir.z);
    const b = 0.35 + 0.65 * Math.pow(rand(), 2.5); // beaucoup de faibles, quelques brillantes
    c.copy(tints[Math.floor(rand() * 3)]).multiplyScalar(b);
    col.push(c.r, c.g, c.b);
    size.push(1.0 + 2.2 * Math.pow(rand(), 4));
  }

  // Voie lactée : bande autour d'un grand cercle qui traverse la vue en diagonale
  const n = new THREE.Vector3(0.8, 0.6, 0).normalize();
  const u = new THREE.Vector3(0, 0, -1);
  const v = new THREE.Vector3().crossVectors(n, u).normalize();
  // couleurs de la galaxie, qui changent le long de la bande : violet, rose, bleu, turquoise
  const palette = ['#8a5cff', '#ff5fae', '#5a8cff', '#46d6d0', '#b46bff', '#ff7ac8'].map((h) => new THREE.Color(h));
  const hueAt = (a, out) => {
    const x = (a / (Math.PI * 2)) * palette.length * 1.5;   // plusieurs nuages de couleur le long de la bande
    const i = Math.floor(x), f = x - i;
    const s = f * f * (3 - 2 * f);
    return out.copy(palette[i % palette.length]).lerp(palette[(i + 1) % palette.length], s);
  };
  const place = (a, spread) => dir.copy(u).multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a))
    .addScaledVector(n, gauss() * spread).normalize().multiplyScalar(34 + rand() * 4);
  for (let i = 0; i < milky; i++) {
    const a = rand() * Math.PI * 2;
    place(a, 0.16);
    pos.push(dir.x, dir.y, dir.z);
    hueAt(a, c).lerp(tints[0], rand() * 0.3).multiplyScalar(0.3 + 0.55 * rand());
    col.push(c.r, c.g, c.b);
    size.push(0.9 + 0.9 * rand());
  }
  // poussière colorée : gros points très doux qui donnent la lueur des nuages de la galaxie
  for (let i = 0; i < milky * 0.7; i++) {
    const a = rand() * Math.PI * 2;
    place(a, 0.1);
    pos.push(dir.x, dir.y, dir.z);
    hueAt(a, c).multiplyScalar(0.025 + 0.035 * rand());
    col.push(c.r, c.g, c.b);
    size.push(12 + 18 * rand());
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aColor', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aSize', new THREE.Float32BufferAttribute(size, 1));
  const material = new THREE.ShaderMaterial({
    uniforms: { uPixelRatio: { value: pixelRatio } },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  return new THREE.Points(g, material);
}
