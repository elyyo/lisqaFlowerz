const CONFIG = {
  message: [
    'Tu es si forte,',
    "je t\'aime <3",
  ],
  rejouer: [
  ],
  vitesse: 55,
  pauseLigne: 450,
  attente: 0.4,
  signature: 'Made by Elyo with 💗 from 11/12 to 23/12',
};

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Cloud } from './src/cloud.js';
import { createBouquet } from './src/bouquet.js';
import { createStars } from './src/stars.js';
import { createMoon } from './src/moon.js';
import { createPlayer } from './src/player.js';
import { createSkyExtras } from './src/sky.js';
import { createAsciiPasses } from './src/ascii.js';
import { LOOKS, DEFAULT_LOOK, createHoloPass } from './src/looks.js';
import { GlyphGridPass } from './src/glyphgrid.js';
import { createPetals } from './src/petals.js';
import { TransitionPass } from './src/transition.js';


const DPR = Math.min(window.devicePixelRatio || 1, 2);
const T_SKIP = parseFloat(new URLSearchParams(location.search).get('t')) || 0;

const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(DPR);
renderer.setSize(innerWidth, innerHeight);
const SKY = '#020308';
renderer.setClearColor(new THREE.Color(SKY).convertSRGBToLinear(), 1);
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.05, 100);
const target = new THREE.Vector3(0, -0.35, 0);

const cloud = new Cloud();
const world = new THREE.Group();
scene.add(world);
const bouquet = createBouquet(cloud);
scene.add(createStars(DPR));
const moon = createMoon(DPR);
scene.add(moon);
const { group, pointsMaterial, lineMaterial, webMaterial, anim } = cloud.build(DPR);
world.add(group);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(target);
controls.enableDamping = true;
controls.enablePan = false;
controls.minDistance = 2;
controls.maxDistance = 14;

const composer = new EffectComposer(renderer);
composer.setPixelRatio(DPR);
composer.setSize(innerWidth, innerHeight);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.45, 0.4, 0.1);
composer.addPass(bloom);
const asciiPasses = createAsciiPasses(DPR);
const holoPass = createHoloPass(DPR);
const petals = createPetals({ lilies: bouquet.lilies, sizeUniform: pointsMaterial.uniforms.uSize, pixelRatio: DPR, camera, world });
world.add(petals.group);
const gridPass = new GlyphGridPass({ world, camera, pointsMaterial, pixelRatio: DPR, hide: [petals.group] });
gridPass.enabled = false;
const imagePasses = { ...asciiPasses, holo: holoPass, grid: gridPass };
for (const p of Object.values(imagePasses)) composer.addPass(p);
const transition = new TransitionPass();
composer.addPass(transition);
composer.addPass(new OutputPass());
window.__dbg = { asciiPasses, holoPass, bloom, composer, renderer, scene, camera, controls, anim, world, cloud };

const SCREEN_REF = 200;
const TOUCH_SCREEN = matchMedia('(pointer: coarse)').matches;
let screenScale = 1;
let glyphBasePx = 12;
function fit() {
  const aspect = innerWidth / innerHeight;
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  const dist = Math.max(6.4, 4.1 / aspect);
  const rel = camera.position.lengthSq() === 0 ? new THREE.Vector3(0, 0.3, 4.6) : camera.position.clone().sub(target);
  target.y = aspect > 1 ? -0.34 : -0.18;
  moon.position.set(aspect > 1 ? 5 : 0, aspect > 1 ? -2.0 : 0, 0);
  controls.target.copy(target);
  camera.position.copy(rel.setLength(dist).add(target));
  pointsMaterial.uniforms.uSize.value = 6.5 * dist / 4.6;
  const pxPerUnit = innerHeight / (2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
  screenScale = TOUCH_SCREEN ? THREE.MathUtils.clamp(pxPerUnit / SCREEN_REF, 0.45, 1) : 1;
  for (const p of Object.values(asciiPasses)) p.setScale(screenScale);
  gridPass.setScale(screenScale);
  applyGlyphSize();
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(innerWidth, innerHeight);
}
fit();
addEventListener('resize', fit);

const GYRO = { yaw: 0.22, pitch: 0.14 };
const tilt = { x: 0, y: 0, tx: 0, ty: 0, base: null };
function onOrientation(e) {
  if (e.beta == null || e.gamma == null) return;
  if (autoPaused) { tilt.base = null; return; }
  if (!tilt.base) tilt.base = { beta: e.beta, gamma: e.gamma };
  tilt.base.beta += (e.beta - tilt.base.beta) * 0.005;
  tilt.base.gamma += (e.gamma - tilt.base.gamma) * 0.005;
  const clamp = (v) => Math.max(-1, Math.min(1, v));
  tilt.ty = clamp((e.gamma - tilt.base.gamma) / 30) * GYRO.yaw;
  tilt.tx = clamp((e.beta - tilt.base.beta) / 30) * GYRO.pitch;
}
const DOE = window.DeviceOrientationEvent;
const introEl = document.getElementById('intro');
const hasIntro = !introEl.hidden;
const askGyro = () => DOE.requestPermission()
  .then((r) => { if (r === 'granted') addEventListener('deviceorientation', onOrientation); })
  .catch(() => {});
const gyroNeedsAsk = DOE && typeof DOE.requestPermission === 'function';
if (gyroNeedsAsk) {
  if (!hasIntro) addEventListener('touchend', askGyro, { once: true });
} else if (DOE) {
  addEventListener('deviceorientation', onOrientation);
}

window.__dbg.tilt = tilt;
const msgEl = document.getElementById('message');
let msgText = '';
let msgTimes = [];
function setMessage(lines) {
  msgText = lines.join('\n');
  msgTimes = [];
  let t = 0;
  for (const ch of msgText) {
    msgTimes.push(t);
    t += (ch === '\n' ? CONFIG.pauseLigne : CONFIG.vitesse) / 1000;
  }
}
setMessage(CONFIG.message);
let replayCount = 0;
const msgStart = cloud.duration + CONFIG.attente;
const msgNode = document.createTextNode('');
const cursor = document.createElement('span');
cursor.className = 'cursor';
cursor.textContent = '_';
let msgShown = -1;
function updateMessage(time) {
  if (!msgText || time < msgStart) return;
  const dt = time - msgStart;
  let n = 0;
  while (n < msgTimes.length && msgTimes[n] <= dt) n++;
  if (n === msgShown) return;
  if (msgShown < 0) msgEl.append(msgNode, cursor);
  msgShown = n;
  msgNode.data = [...msgText].slice(0, n).join('');
  msgEl.classList.toggle('typing', n < msgTimes.length);
}
const sigEl = document.getElementById('signature');
sigEl.textContent = CONFIG.signature;

const STYLES = Object.keys(LOOKS);
const NAMES = {
  dots: 'DOTS', holo: 'HOLO', ascii3: 'ASCII3', constellation: 'CONST',
  ascii1: 'ASCII1', neon: 'NEON', ascii2: 'ASCII2', ascii4: 'KARA',
};
const styleEl = document.getElementById('style');
const styleName = styleEl.querySelector('.name');
const styleDots = styleEl.querySelector('.dots');
styleDots.innerHTML = STYLES.map(() => '<i></i>').join('');
function bracketed(el, text) {
  const mark = (c) => { const b = document.createElement('span'); b.className = 'bk'; b.textContent = c; return b; };
  el.replaceChildren(mark('['), text, mark(']'));
}
function alignBrackets(el) {
  const st = getComputedStyle(el), ctx = document.createElement('canvas').getContext('2d');
  const k = 10;
  ctx.font = `${st.fontWeight} ${parseFloat(st.fontSize) * k}px ${st.fontFamily}`;
  const mid = (c) => { const m = ctx.measureText(c); return (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2 / k; };
  el.style.setProperty('--bk', `${(mid('[') - mid('H')).toFixed(2)}px`);
}
const replayText = document.getElementById('replay');
bracketed(replayText, 'REPLAY BABE');
const alignAllBrackets = () => [replayText, styleName].forEach(alignBrackets);
alignAllBrackets();
addEventListener('resize', alignAllBrackets);
let currentStyle = null;
function applyGlyphSize() { pointsMaterial.uniforms.uGlyphPx.value = glyphBasePx * screenScale; }
function setStyle(mode) {
  if (!LOOKS[mode]) mode = 'dots';
  if (mode === currentStyle) return;
  currentStyle = mode;
  const L = { ...DEFAULT_LOOK, ...LOOKS[mode] };
  for (const [k, p] of Object.entries(imagePasses)) p.enabled = k === L.pass;
  if (L.pass === 'grid') gridPass.configure({ cell: L.cell });
  anim.uLook.value = L.look;
  const u = pointsMaterial.uniforms;
  u.uKeep.value = L.keep;
  glyphBasePx = L.px;
  applyGlyphSize();
  pointsMaterial.visible = L.points;
  if (pointsMaterial.transparent !== L.additive) {
    pointsMaterial.blending = L.additive ? THREE.AdditiveBlending : THREE.NormalBlending;
    pointsMaterial.transparent = L.additive;
    pointsMaterial.depthWrite = !L.additive;
    pointsMaterial.needsUpdate = true;
  }
  lineMaterial.uniforms.uOpacity.value = L.outline;
  webMaterial.uniforms.uOpacity.value = L.web;
  lineMaterial.visible = L.outline > 0;
  webMaterial.visible = L.web > 0;
  bloom.enabled = L.bloom > 0;
  bloom.strength = L.bloom;
  bloom.radius = L.radius;
  bracketed(styleName, NAMES[mode]);
  [...styleDots.children].forEach((d, i) => d.classList.toggle('on', STYLES[i] === mode));
}

const ROTATION = {
  tour: 20,
  changement: 8,
  vitesse: 0.5,
  hauteur: 0.2,
  ondulation: 13,
  distance: 0.08,
  respiration: 17,
  demarrage: 4,
  reprise: 1.5,
};
const URL_STYLE = new URLSearchParams(location.search).get('style');
let nextSwitch = null;
function updateRotation(time) {
  if (URL_STYLE) return;
  if (nextSwitch === null) nextSwitch = time + ROTATION.changement;
  if (time < nextSwitch) return;
  requestStyle(STYLES[(STYLES.indexOf(shownStyle()) + 1) % STYLES.length]);
  nextSwitch += ROTATION.changement;
  if (nextSwitch <= time) nextSwitch = time + ROTATION.changement;
}
let pendingStyle = null;
const shownStyle = () => pendingStyle || currentStyle;
function requestStyle(mode) {
  if (mode === shownStyle()) return;
  if (!started) { setStyle(mode); return; }
  pendingStyle = mode;
}
function stepStyle(d) {
  const i = STYLES.indexOf(shownStyle());
  requestStyle(STYLES[(i + d + STYLES.length) % STYLES.length]);
  nextSwitch = null;
}
styleEl.querySelector('.prev').addEventListener('click', () => stepStyle(-1));
let autoPaused = false;
const autoBtn = styleEl.querySelector('.auto');
const ICON_PAUSE = '<svg viewBox="0 0 24 24"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>';
const ICON_PLAY = '<svg viewBox="0 0 24 24"><path d="M7 4v16l13-8z"/></svg>';
autoBtn.addEventListener('click', () => {
  autoPaused = !autoPaused;
  autoBtn.innerHTML = autoPaused ? ICON_PLAY : ICON_PAUSE;
  autoBtn.setAttribute('aria-pressed', String(autoPaused));
  autoBtn.setAttribute('aria-label', autoPaused ? 'Relancer la caméra et les changements de version' : 'Mettre en pause la caméra et les changements de version');
  if (!autoPaused) { nextSwitch = null; orbit.k = 0; orbit.ramp = ROTATION.reprise; }
});
styleEl.querySelector('.next').addEventListener('click', () => stepStyle(1));

for (const mode of STYLES) { setStyle(mode); composer.render(); }
currentStyle = null;
setStyle(URL_STYLE || 'dots');

const playerReady = createPlayer(document.getElementById('player'), { autostart: !hasIntro });

const clock = new THREE.Clock();
let started = false;
let skip = T_SKIP;
let waiting = hasIntro;

let wakeLock = null;
async function keepAwake() {
  if (!('wakeLock' in navigator) || wakeLock || document.visibilityState !== 'visible') return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    wakeLock.addEventListener('release', () => { wakeLock = null; });
  } catch { }
}
addEventListener('pointerdown', keepAwake, { once: true });
document.addEventListener('visibilitychange', keepAwake);
window.__dbg.wake = () => wakeLock;

function openIntro() {
  introEl.classList.add('out');
  playerReady.then((p) => p && p.start());
  setTimeout(() => {
    waiting = false;
    introEl.remove();
  }, 500);
}
if (hasIntro) {
  const waitOpen = () => introEl.addEventListener('click', openIntro, { once: true });
  if (gyroNeedsAsk) {
    introEl.addEventListener('click', () => {
      askGyro().then(() => { window.ecrireIntro(false); waitOpen(); });
    }, { once: true });
  } else waitOpen();
}

const uiEls = document.querySelectorAll('.ui.ui-hidden');
let uiShown = uiEls.length === 0;
function updateUi(time) {
  if (uiShown || time < cloud.duration) return;
  uiShown = true;
  uiEls.forEach((u) => u.classList.remove('ui-hidden'));
}

const replayBtn = document.getElementById('replay');
replayBtn.addEventListener('click', () => {
  skip = 0;
  clock.start();
  msgEl.replaceChildren();
  msgEl.classList.remove('typing');
  msgShown = -1;
  const others = CONFIG.rejouer.filter((m) => m && m.length);
  setMessage(others.length ? others[replayCount++ % others.length] : CONFIG.message);
  requestStyle('dots');
  orbit.k = 0; orbit.ramp = ROTATION.demarrage;
  nextSwitch = null;
});
let dragging = false;
controls.addEventListener('start', () => { dragging = true; });
controls.addEventListener('end', () => { dragging = false; });
const orbit = { t: 0, k: 0, ramp: ROTATION.demarrage, sph: new THREE.Spherical(), off: new THREE.Vector3() };
function autoCamera(dt) {
  if (dragging) { orbit.k = 0; orbit.ramp = ROTATION.reprise; return; }
  orbit.k = Math.min(1, orbit.k + dt / orbit.ramp);
  const ease = orbit.k * orbit.k * (3 - 2 * orbit.k);
  const step = dt * ease;
  orbit.t += step;
  const R = ROTATION, TAU = Math.PI * 2;
  const turn = (TAU / R.tour) * (1 + R.vitesse * Math.sin(TAU * orbit.t / (R.tour / 2)));
  const w = TAU / R.ondulation;
  const rise = R.hauteur * w * Math.cos(w * orbit.t);
  const wb = TAU / R.respiration;
  const breathe = R.distance * wb * Math.cos(wb * orbit.t);
  orbit.off.copy(camera.position).sub(controls.target);
  orbit.sph.setFromVector3(orbit.off);
  orbit.sph.theta += turn * step;
  orbit.sph.phi = Math.min(Math.PI - 0.15, Math.max(0.15, orbit.sph.phi - rise * step));
  orbit.sph.radius = Math.min(controls.maxDistance, Math.max(controls.minDistance, orbit.sph.radius * Math.exp(breathe * step)));
  orbit.off.setFromSpherical(orbit.sph);
  camera.position.copy(controls.target).add(orbit.off);
  camera.lookAt(controls.target);
}
const skyExtras = createSkyExtras({ scene, camera, moon, dom: renderer.domElement, pixelRatio: DPR, world, cloud });
window.__dbg.skyExtras = skyExtras;
window.__dbg.petals = petals;
window.__dbg.bouquet = bouquet;
window.__dbg.transition = transition;
let lastFrame = performance.now();
renderer.setAnimationLoop(() => {
  const now = performance.now();
  const dt = Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;
  if (!started && !waiting) { clock.start(); started = true; }
  anim.uTime.value = started ? skip + clock.getElapsedTime() : 0;
  holoPass.uniforms.uTime.value = anim.uTime.value;
  updateMessage(anim.uTime.value);
  if (started && !autoPaused) updateRotation(anim.uTime.value);
  updateUi(anim.uTime.value);
  pointsMaterial.uniforms.uRefDepth.value = camera.position.distanceTo(controls.target);
  if (started && !autoPaused) autoCamera(dt);
  if (started && skyExtras) skyExtras.update(dt);
  petals.update(started ? dt : 0, anim.uTime.value > cloud.duration);
  tilt.x += (tilt.tx - tilt.x) * 0.06;
  tilt.y += (tilt.ty - tilt.y) * 0.06;
  world.rotation.set(tilt.x, tilt.y, 0);
  controls.update(dt);
  transition.update(dt);
  const switching = pendingStyle;
  if (switching) transition.capture();
  composer.render();
  if (switching) { pendingStyle = null; setStyle(switching); transition.start(); }
});
