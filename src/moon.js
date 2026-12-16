import * as THREE from 'three';
import { mulberry32 } from './rng.js';

export const MOON = {
  phase: 'pleine',
  position: new THREE.Vector3(3.6, 6.2, -26),
  radius: 0.8,
  color: new THREE.Color('#f4eedb'),
  points: 10000,
  brightness: 0.17,
};

const VERT = `
  attribute vec3 aColor;
  attribute float aSize;
  uniform float uPixelRatio;
  varying vec3 vColor;
  void main() {
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uPixelRatio;
    vColor = aColor;
  }
`;
const FRAG = `
  varying vec3 vColor;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    gl_FragColor = vec4(vColor, 1.0 - smoothstep(0.3, 0.5, d));
  }
`;

export function createMoon(pixelRatio, { seed = 31 } = {}) {
  const rand = mulberry32(seed);
  const { position: C, radius: R } = MOON;
  const facing = C.clone().negate().normalize();
  const side = new THREE.Vector3().crossVectors(facing, new THREE.Vector3(0, 1, 0)).normalize().negate();
  const sun = MOON.phase === 'pleine' ? facing.clone() : side.clone().multiplyScalar(0.95).addScaledVector(facing, -0.3).normalize();

  const maria = Array.from({ length: 4 }, () => {
    const d = new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize();
    d.addScaledVector(facing, 1.2).normalize();
    return { d, r: 0.18 + rand() * 0.22 };
  });

  const pos = [], col = [], size = [];
  const n = new THREE.Vector3(), c = new THREE.Color();
  for (let i = 0, placed = 0; placed < MOON.points && i < MOON.points * 6; i++) {
    const z = rand() * 2 - 1, a = rand() * Math.PI * 2, s = Math.sqrt(1 - z * z);
    n.set(Math.cos(a) * s, Math.sin(a) * s, z);
    if (n.dot(facing) < 0.05) continue;
    const light = THREE.MathUtils.smoothstep(n.dot(sun), -0.08, 0.25);
    const earthshine = 0.07;
    if (light < 0.02 && rand() > 0.35) continue;
    let shade = 1;
    for (const m of maria) if (n.angleTo(m.d) < m.r) shade = Math.min(shade, 0.78 + 0.22 * (n.angleTo(m.d) / m.r));
    const b = (earthshine + (1 - earthshine) * light) * shade * (0.9 + 0.12 * rand()) * MOON.brightness;
    c.copy(MOON.color).multiplyScalar(b);
    const p = n.clone().multiplyScalar(R).add(C);
    pos.push(p.x, p.y, p.z);
    col.push(c.r, c.g, c.b);
    size.push(1.4 + 0.5 * rand());
    placed++;
  }
  const ex = side.clone(), ey = new THREE.Vector3().crossVectors(facing, ex).normalize();
  for (let k = 0; k < 360; k++) {
    const a = (k / 360) * Math.PI * 2;
    n.copy(ex).multiplyScalar(Math.cos(a)).addScaledVector(ey, Math.sin(a));
    const light = THREE.MathUtils.smoothstep(n.dot(sun), -0.08, 0.25);
    const p = n.clone().multiplyScalar(R).add(C);
    pos.push(p.x, p.y, p.z);
    c.copy(MOON.color).multiplyScalar((0.12 + 0.9 * light) * 0.8);
    col.push(c.r, c.g, c.b);
    size.push(1.4);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aColor', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aSize', new THREE.Float32BufferAttribute(size, 1));
  return new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { uPixelRatio: { value: pixelRatio } },
    vertexShader: VERT, fragmentShader: FRAG,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
}
