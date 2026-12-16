import * as THREE from 'three';
import { LILY_COLORS } from './lily.js';

export const PETALS = {
  attente: [25, 50],
  premier: [12, 25],
  duree: 11,
  chute: 3.6,
  longueur: 0.4,
  largeur: 0.11,
};

const VERT = `
  attribute vec3 aColor;
  uniform float uSize;
  uniform float uPixelRatio;
  varying vec3 vColor;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = 1.15 * uSize * uPixelRatio / -mv.z;
    vColor = aColor;
  }
`;
const FRAG = `
  uniform float uOpacity;
  varying vec3 vColor;
  void main() {
    if (length(gl_PointCoord - 0.5) > 0.5) discard;
    gl_FragColor = vec4(vColor, uOpacity);
  }
`;

function petalGeometry() {
  const pos = [], col = [];
  const c = new THREE.Color();
  const L = PETALS.longueur, W = PETALS.largeur;
  for (let i = 0; i < 420; i++) {
    const u = Math.random();
    const half = W * Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.08)), 0.75);
    const edge = Math.random() < 0.25;
    const v = edge ? (Math.random() < 0.5 ? -1 : 1) : Math.random() * 2 - 1;
    const x = v * half;
    const y = u * L;
    const z = 0.05 * Math.sin(Math.PI * u) - 0.6 * x * x / W;
    pos.push(x, y - L * 0.45, z);
    c.copy(LILY_COLORS.heart).lerp(LILY_COLORS.red, Math.min(1, u * 2.2)).lerp(LILY_COLORS.pink, Math.max(0, u - 0.7) * 1.6);
    col.push(c.r, c.g, c.b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aColor', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

const rand = (a, b) => a + Math.random() * (b - a);

export function createPetals({ lilies, sizeUniform, pixelRatio, camera, world }) {
  const group = new THREE.Group();
  const material = new THREE.ShaderMaterial({
    uniforms: { uSize: sizeUniform, uPixelRatio: { value: pixelRatio }, uOpacity: { value: 0 } },
    vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
  });
  const petal = new THREE.Points(petalGeometry(), material);
  petal.frustumCulled = false;
  petal.visible = false;
  group.add(petal);

  const s = { on: false, t: 0, wait: rand(...PETALS.premier), from: new THREE.Vector3(), drift: new THREE.Vector3(), spin: new THREE.Vector3(), phase: 0 };

  function drop() {
    const eye = world.worldToLocal(camera.position.clone()).setY(0).normalize();
    const front = lilies.filter((l) => l.dir.x * eye.x + l.dir.z * eye.z > 0.2);
    const pool = front.length ? front : lilies;
    const lily = pool[Math.floor(Math.random() * pool.length)];
    s.from.copy(lily.pos).addScaledVector(lily.dir, 0.3);
    s.drift.set(lily.dir.x, 0, lily.dir.z).normalize().multiplyScalar(rand(0.35, 0.7));
    s.spin.set(rand(0.4, 1.0), rand(0.6, 1.4), rand(0.3, 0.9)).multiplyScalar(Math.random() < 0.5 ? -1 : 1);
    s.phase = Math.random() * Math.PI * 2;
    s.t = 0; s.on = true; petal.visible = true;
  }

  function update(dt, ready) {
    if (!s.on) {
      if (!ready) return;
      s.wait -= dt;
      if (s.wait <= 0) drop();
      return;
    }
    s.t += dt;
    const p = s.t / PETALS.duree;
    if (p >= 1) { s.on = false; petal.visible = false; s.wait = rand(...PETALS.attente); return; }
    const fall = PETALS.chute * (0.25 * p * p + 0.75 * p);
    const sway = 0.28 * Math.sin(s.phase + s.t * 1.3);
    petal.position.copy(s.from).addScaledVector(s.drift, p);
    petal.position.x += sway * Math.cos(s.phase);
    petal.position.z += sway * Math.sin(s.phase);
    petal.position.y -= fall;
    petal.rotation.set(s.spin.x * s.t + 0.6 * Math.sin(s.t * 1.3 + s.phase), s.spin.y * s.t, s.spin.z * s.t);
    material.uniforms.uOpacity.value = Math.min(1, s.t / 0.6) * Math.min(1, (1 - p) / 0.2);
  }

  update.drop = drop;
  return { group, update };
}
