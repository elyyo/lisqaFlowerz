// ============================================================
//  RÉGLAGES — modifie ici ton message (une ligne par élément)
// ============================================================
const CONFIG = {
  // Chaque ligne entre apostrophes est une ligne du message.
  // Pour mettre une apostrophe dans le texte, écris \' (ex. 'je t\'aime').
  message: [
    'Tu es si forte,',
    "je t\'aime <3",
  ],
  // Messages affichés à chaque appui sur REJOUER, dans l'ordre (puis on recommence au premier).
  // Même écriture que « message » : chaque message est une liste de lignes entre [ ].
  // Liste vide = REJOUER retape le message de base.
  rejouer: [
    // ['Deuxième message,', 'sur deux lignes'],
    // ['Troisième message'],
  ],
  vitesse: 55,        // millisecondes par lettre (plus petit = plus rapide)
  pauseLigne: 450,    // pause en fin de ligne, en millisecondes
  attente: 0.4,       // secondes d'attente après l'ouverture du dernier lys
  signature: 'Made by Elyo with 💗 from 11/12 to 16/12', // petite signature en haut à gauche
};
// ============================================================

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Cloud } from './src/cloud.js';
import { createLily } from './src/lily.js';
import { createLeaf, createBud } from './src/cannabis.js';
import { createBouquet } from './src/bouquet.js';
import { createStars } from './src/stars.js';
import { createMoon } from './src/moon.js';
import { createPlayer } from './src/player.js';
import { createSkyExtras } from './src/sky.js';
import { createAsciiPasses } from './src/ascii.js';
import { LOOKS, DEFAULT_LOOK, createHoloPass } from './src/looks.js';
import { GlyphGridPass } from './src/glyphgrid.js';

// Aperçus intermédiaires : ?vue=lys, ?vue=cannabis (par défaut : le bouquet)
const VUE = new URLSearchParams(location.search).get('vue') || 'bouquet';

const DPR = Math.min(window.devicePixelRatio || 1, 2);
// Pour les essais : ?t=5 démarre l'éclosion à 5 s (?t=99 montre le bouquet déjà ouvert)
const T_SKIP = parseFloat(new URLSearchParams(location.search).get('t')) || 0;

const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(DPR);
renderer.setSize(innerWidth, innerHeight);
// Couleur du fond du ciel. Le rendu la convertit une fois de trop : on lui donne la valeur « linéaire »
// pour qu'à l'écran on obtienne vraiment cette couleur.
const SKY = '#020308';
renderer.setClearColor(new THREE.Color(SKY).convertSRGBToLinear(), 1);
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.05, 100);
const target = new THREE.Vector3(0, VUE === 'bouquet' ? -0.35 : -0.1, 0);

const cloud = new Cloud();
// Tout le bouquet est dans `world` : c'est lui que le gyroscope incline légèrement
const world = new THREE.Group();
scene.add(world);
const mat = (pos, euler, s = 1) => new THREE.Matrix4().compose(
  new THREE.Vector3(...pos),
  new THREE.Quaternion().setFromEuler(new THREE.Euler(...euler)),
  new THREE.Vector3(s, s, s),
);
const label = document.getElementById('label');
let moon = null;
let bowInfo = null;

if (VUE === 'bouquet') {
  // Étape 3b : le bouquet complet sur ciel étoilé
  const made = createBouquet(cloud);
  const occluders = made.occluders;
  bowInfo = made.bow;
  world.add(occluders);
  scene.add(createStars(DPR));
  moon = createMoon(DPR);
  scene.add(moon);
  label.textContent = '';
} else if (VUE === 'lys') {
  // Étape 1 : un seul lys
  createLily(cloud, { seed: 7, matrix: mat([0, 0.35, 0], [0.95, 0, 0.08]), stemEnd: new THREE.Vector3(0.05, -2.6, -0.5) });
  label.textContent = 'étape 1 · un lys · glisse pour tourner (temporaire)';
} else {
  // Étape 2 : une feuille et une tête de cannabis
  createLeaf(cloud, { seed: 3, matrix: mat([-0.55, -0.35, 0], [-0.35, 0.2, 0.12], 1.25) });
  createBud(cloud, { seed: 5, matrix: mat([1.05, -0.55, 0.1], [0.1, 0, -0.08], 1.3) });
  label.textContent = 'étape 2 · feuille et tête de cannabis · glisse pour tourner (temporaire)';
}
const t0 = performance.now();
const { group, pointsMaterial, lineMaterial, webMaterial, anim } = cloud.build(DPR);
world.add(group);
console.log('points :', cloud.count, '· lignes de la toile :', cloud.meshSegments, '·', Math.round(performance.now() - t0), 'ms');

// --- Rotation au doigt : elle peut faire tourner le bouquet sur son téléphone ---
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(target);
controls.enableDamping = true;
controls.enablePan = false;
controls.minDistance = 2;
controls.maxDistance = 14;

// --- Halo subtil ---
const composer = new EffectComposer(renderer);
composer.setPixelRatio(DPR);
composer.setSize(innerWidth, innerHeight);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.45, 0.4, 0.1);
composer.addPass(bloom);
// Filtres sur toute l'image : versions ASCII 1 à 3 (réglages dans src/ascii.js) et Hologramme (src/looks.js)
const asciiPasses = createAsciiPasses(DPR);
const holoPass = createHoloPass(DPR);
// Caractères et Emojis : le bouquet en grille alignée de caractères / d'emojis (src/glyphgrid.js)
const gridPass = new GlyphGridPass({ world, camera, pointsMaterial, pixelRatio: DPR });
gridPass.enabled = false;
const imagePasses = { ...asciiPasses, holo: holoPass, grid: gridPass };
for (const p of Object.values(imagePasses)) composer.addPass(p);
composer.addPass(new OutputPass());
window.__dbg = { asciiPasses, holoPass, bloom, composer, renderer, scene, camera, controls, anim, world, cloud };

// Échelle d'écran : 1 sur un écran de PC. Sur téléphone, le bouquet est plus petit à l'écran : les cases ASCII,
// les lettres, les emojis et les étoiles sont alors réduits d'autant, pour garder exactement le même rendu que sur PC.
// Sur ordinateur, l'échelle reste toujours à 1 : le rendu PC ne change jamais.
const SCREEN_REF = 200; // pixels par unité de scène d'un écran de PC
const TOUCH_SCREEN = matchMedia('(pointer: coarse)').matches; // téléphone ou tablette
let screenScale = 1;
let glyphBasePx = 12; // taille de base des lettres / emojis / étoiles de la version affichée (src/looks.js)
// Cadrage : on recule la caméra sur un écran en portrait pour que la fleur tienne en largeur
function fit() {
  const aspect = innerWidth / innerHeight;
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  const dist = VUE === 'bouquet'
    ? Math.max(6.4, 4.1 / aspect)             // le bouquet entier tient à l'écran, même en portrait
    : 4.6 * Math.max(1, 0.62 / aspect);
  const start = VUE === 'lys' ? [1.6, 0.5, 4.3] : [0, 0.3, 4.6];
  const rel = camera.position.lengthSq() === 0 ? new THREE.Vector3(...start) : camera.position.clone().sub(target);
  // écran large : on vise plus bas pour remonter le bouquet et laisser la place au message
  if (VUE === 'bouquet') target.y = aspect > 1 ? -0.34 : -0.18;
  // écran large : la Lune s'écarte vers la droite pour ne pas passer derrière les fleurs
  if (moon) moon.position.set(aspect > 1 ? 5 : 0, aspect > 1 ? -2.0 : 0, 0);
  controls.target.copy(target);
  camera.position.copy(rel.setLength(dist).add(target));
  pointsMaterial.uniforms.uSize.value = (VUE === 'bouquet' ? 6.5 : 9) * dist / 4.6;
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

// --- Gyroscope : en inclinant le téléphone, le bouquet bouge un peu devant les étoiles ---
const GYRO = { yaw: 0.22, pitch: 0.14 }; // amplitude maximale (radians)
const tilt = { x: 0, y: 0, tx: 0, ty: 0, base: null };
function onOrientation(e) {
  if (e.beta == null || e.gamma == null) return;
  if (autoPaused) { tilt.base = null; return; } // pause : le bouquet ne suit plus l'inclinaison du téléphone
  if (!tilt.base) tilt.base = { beta: e.beta, gamma: e.gamma };
  // la position de départ devient le « neutre », et elle se recale doucement si elle change de prise
  tilt.base.beta += (e.beta - tilt.base.beta) * 0.005;
  tilt.base.gamma += (e.gamma - tilt.base.gamma) * 0.005;
  const clamp = (v) => Math.max(-1, Math.min(1, v));
  tilt.ty = clamp((e.gamma - tilt.base.gamma) / 30) * GYRO.yaw;
  tilt.tx = clamp((e.beta - tilt.base.beta) / 30) * GYRO.pitch;
}
const DOE = window.DeviceOrientationEvent;
const introEl = document.getElementById('intro');
const hasIntro = !introEl.hidden; // écran d'ouverture affiché (pas pendant les essais)
// iPhone : il faut une autorisation, demandée au premier toucher (sur l'écran d'ouverture s'il y en a un)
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
// --- Message tapé lettre par lettre, après l'éclosion ---
const msgEl = document.getElementById('message');
let msgText = '';
let msgTimes = [];     // instant (en secondes après le début du message) de chaque lettre
function setMessage(lines) {
  msgText = VUE === 'bouquet' ? lines.join('\n') : '';
  msgTimes = [];
  let t = 0;
  for (const ch of msgText) {
    msgTimes.push(t);
    t += (ch === '\n' ? CONFIG.pauseLigne : CONFIG.vitesse) / 1000;
  }
}
setMessage(CONFIG.message);
let replayCount = 0;   // nombre d'appuis sur REJOUER : choisit le message suivant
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
  msgEl.classList.toggle('typing', n < msgTimes.length); // le curseur clignote une fois le texte fini
}
const sigEl = document.getElementById('signature');
sigEl.textContent = VUE === 'bouquet' ? CONFIG.signature : '';

// --- Versions : boutons ‹ › en bas à droite, avec le nom et des petits points. Réglages dans src/looks.js. ---
const STYLES = Object.keys(LOOKS);
const NAMES = {
  dots: 'DOTS', ascii1: 'ASCII 1', ascii2: 'ASCII 2', ascii3: 'ASCII 3',
  ascii4: 'CARACTÈRES', neon: 'NÉON', constellation: 'CONSTELLATION', holo: 'HOLOGRAMME',
};
const styleEl = document.getElementById('style');
const styleName = styleEl.querySelector('.name');
const styleDots = styleEl.querySelector('.dots');
styleDots.innerHTML = STYLES.map(() => '<i></i>').join('');
let currentStyle = null;
function applyGlyphSize() { pointsMaterial.uniforms.uGlyphPx.value = glyphBasePx * screenScale; }
function setStyle(mode) {
  if (!LOOKS[mode]) mode = 'dots';
  if (mode === currentStyle) return;
  currentStyle = mode;
  const L = { ...DEFAULT_LOOK, ...LOOKS[mode] };
  for (const [k, p] of Object.entries(imagePasses)) p.enabled = k === L.pass;
  if (L.pass === 'grid') gridPass.configure({ cell: L.cell, emoji: !!L.emoji });
  anim.uLook.value = L.look;
  const u = pointsMaterial.uniforms;
  u.uKeep.value = L.keep;
  glyphBasePx = L.px;
  applyGlyphSize();
  pointsMaterial.visible = L.points;
  // constellation : les étoiles s'ajoutent à la lumière au lieu de se cacher les unes les autres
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
  styleName.textContent = `[ ${NAMES[mode]} ]`;
  [...styleDots.children].forEach((d, i) => d.classList.toggle('on', STYLES[i] === mode));
}

// --- La caméra tourne autour du bouquet ; à intervalle fixe, la version suivante (ordre de src/looks.js) ---
// Le minuteur ne dépend pas de la position de la caméra : elle peut tourner la vue au doigt librement.
const ROTATION = {
  tour: 20,          // secondes pour un tour complet (en moyenne)
  changement: 8,     // secondes entre deux versions
  vitesse: 0.5,      // la vitesse varie de ±50 % (accélère puis ralentit, deux fois par tour)
  hauteur: 0.2,      // la caméra monte et descend de ±0,2 radian (~11°) : un peu au-dessus, un peu en dessous
  ondulation: 13,    // secondes pour une montée + descente
  distance: 0.08,    // la caméra se rapproche / s'éloigne de ±8 %
  respiration: 17,   // secondes pour un rapprochement + éloignement
  demarrage: 4,      // secondes pour atteindre la pleine vitesse au début
  reprise: 1.5,      // secondes pour reprendre après qu'elle a touché l'écran
};
// ?style=neon (essais) : on reste sur cette version, sans changement automatique
const URL_STYLE = new URLSearchParams(location.search).get('style');
let nextSwitch = null; // instant du prochain changement de version
function updateRotation(time) {
  if (URL_STYLE) return;
  if (nextSwitch === null) nextSwitch = time + ROTATION.changement;
  if (time < nextSwitch) return;
  // version suivante dans l'ordre de src/looks.js, puis on recommence au début
  setStyle(STYLES[(STYLES.indexOf(currentStyle) + 1) % STYLES.length]);
  nextSwitch += ROTATION.changement;
  if (nextSwitch <= time) nextSwitch = time + ROTATION.changement; // après une pause (onglet en arrière-plan)
}
function stepStyle(d) {
  const i = STYLES.indexOf(currentStyle);
  setStyle(STYLES[(i + d + STYLES.length) % STYLES.length]);
  nextSwitch = null; // la version choisie reste ROTATION.changement secondes
}
styleEl.querySelector('.prev').addEventListener('click', () => stepStyle(-1));
// Bouton pause : arrête les changements de version automatiques et la caméra qui tourne toute seule
// (elle peut toujours tourner au doigt et changer de version avec ‹ ›). Un nouvel appui relance tout en douceur.
let autoPaused = false;
const autoBtn = styleEl.querySelector('.auto');
const ICON_PAUSE = '<svg viewBox="0 0 24 24"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>';
const ICON_PLAY = '<svg viewBox="0 0 24 24"><path d="M7 4v16l13-8z"/></svg>';
autoBtn.addEventListener('click', () => {
  autoPaused = !autoPaused;
  autoBtn.innerHTML = autoPaused ? ICON_PLAY : ICON_PAUSE;
  autoBtn.setAttribute('aria-pressed', String(autoPaused));
  autoBtn.setAttribute('aria-label', autoPaused ? 'Relancer la caméra et les changements de version' : 'Mettre en pause la caméra et les changements de version');
  if (!autoPaused) { nextSwitch = null; orbit.k = 0; orbit.ramp = ROTATION.reprise; } // reprise : version pendant 8 s, caméra en douceur
});
styleEl.querySelector('.next').addEventListener('click', () => stepStyle(1));

// Toutes les versions sont préparées une fois au chargement, pour qu'aucune ne saccade en apparaissant
for (const mode of STYLES) { setStyle(mode); composer.render(); }
currentStyle = null;
setStyle(URL_STYLE || 'dots');

// --- Musique : dossiers musique/1, musique/2, ... (voir musique/type.txt) ---
const playerReady = VUE === 'bouquet'
  ? createPlayer(document.getElementById('player'), { autostart: !hasIntro })
  : null;
if (VUE !== 'bouquet') document.getElementById('player').remove();


const clock = new THREE.Clock();
let started = false;
let skip = T_SKIP;
let waiting = hasIntro; // l'éclosion attend le toucher sur l'écran d'ouverture

// --- Écran toujours allumé tant que la page est ouverte (le téléphone ne se met pas en veille) ---
// Demandé au premier toucher ; le téléphone le relâche quand on change d'appli, on le redemande au retour.
let wakeLock = null;
async function keepAwake() {
  if (!('wakeLock' in navigator) || wakeLock || document.visibilityState !== 'visible') return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    wakeLock.addEventListener('release', () => { wakeLock = null; });
  } catch { /* refusé (économie d'énergie…) : pas grave */ }
}
addEventListener('pointerdown', keepAwake, { once: true });
document.addEventListener('visibilitychange', keepAwake);
window.__dbg.wake = () => wakeLock;

// --- Écran d'ouverture : au toucher, la musique part, puis fondu (0,5 s) et l'éclosion commence ---
if (hasIntro) {
  introEl.addEventListener('click', () => {
    introEl.classList.add('out');
    playerReady.then((p) => p && p.start()); // la musique, tout de suite (le navigateur l'autorise pendant le toucher)
    const fade = new Promise((r) => setTimeout(r, 500));
    // iPhone : la fenêtre d'autorisation du gyroscope s'affiche ici ; l'éclosion attend la réponse
    Promise.all([fade, gyroNeedsAsk ? askGyro() : null]).then(() => {
      waiting = false;
      introEl.remove();
    });
  }, { once: true });
}

// --- Les boutons (lecteur, versions, Rejouer) apparaissent quand l'éclosion est finie ---
const uiEls = document.querySelectorAll('.ui.ui-hidden');
let uiShown = uiEls.length === 0;
function updateUi(time) {
  if (uiShown || time < cloud.duration) return;
  uiShown = true;
  uiEls.forEach((u) => u.classList.remove('ui-hidden'));
}

// --- Bouton Rejouer : le bouquet se referme et tout recommence (éclosion puis message) ---
const replayBtn = document.getElementById('replay');
if (VUE === 'bouquet') {
  replayBtn.addEventListener('click', () => {
    skip = 0;
    clock.start();          // le temps de l'animation repart de zéro
    msgEl.replaceChildren(); // le message s'efface, il sera retapé après l'éclosion
    msgEl.classList.remove('typing');
    msgShown = -1;
    const others = CONFIG.rejouer.filter((m) => m && m.length);
    setMessage(others.length ? others[replayCount++ % others.length] : CONFIG.message);
    setStyle('dots');        // on repart de DOTS, et le minuteur des versions aussi
    orbit.k = 0; orbit.ramp = ROTATION.demarrage; // la caméra redémarre en douceur
    nextSwitch = null;
  });
} else replayBtn.remove();
// Rotation automatique de la caméra : elle tourne autour du bouquet en accélérant et ralentissant,
// et monte / descend doucement. Ces petits mouvements s'ajoutent à la position actuelle : si elle a
// tourné la vue au doigt, la caméra continue depuis là. Pause pendant qu'elle touche l'écran.
let dragging = false;
controls.addEventListener('start', () => { dragging = true; });
controls.addEventListener('end', () => { dragging = false; });
const orbit = { t: 0, k: 0, ramp: ROTATION.demarrage, sph: new THREE.Spherical(), off: new THREE.Vector3() };
function autoCamera(dt) {
  if (dragging) { orbit.k = 0; orbit.ramp = ROTATION.reprise; return; }
  // mise en route progressive : 0 → pleine vitesse, avec un départ et une arrivée en douceur
  orbit.k = Math.min(1, orbit.k + dt / orbit.ramp);
  const ease = orbit.k * orbit.k * (3 - 2 * orbit.k);
  const step = dt * ease;
  orbit.t += step;
  const R = ROTATION, TAU = Math.PI * 2;
  const turn = (TAU / R.tour) * (1 + R.vitesse * Math.sin(TAU * orbit.t / (R.tour / 2)));
  const w = TAU / R.ondulation;
  const rise = R.hauteur * w * Math.cos(w * orbit.t);        // variation de hauteur
  const wb = TAU / R.respiration;
  const breathe = R.distance * wb * Math.cos(wb * orbit.t);  // variation de distance (en proportion)
  orbit.off.copy(camera.position).sub(controls.target);
  orbit.sph.setFromVector3(orbit.off);
  orbit.sph.theta += turn * step;
  orbit.sph.phi = Math.min(Math.PI - 0.15, Math.max(0.15, orbit.sph.phi - rise * step));
  orbit.sph.radius = Math.min(controls.maxDistance, Math.max(controls.minDistance, orbit.sph.radius * Math.exp(breathe * step)));
  orbit.off.setFromSpherical(orbit.sph);
  camera.position.copy(controls.target).add(orbit.off);
  camera.lookAt(controls.target);
}
// étoiles filantes et cœurs de la lune (réglages dans src/sky.js)
const skyExtras = moon ? createSkyExtras({ scene, camera, moon, dom: renderer.domElement, pixelRatio: DPR }) : null;
window.__dbg.skyExtras = skyExtras;
let lastFrame = performance.now();
renderer.setAnimationLoop(() => {
  const now = performance.now();
  const dt = Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;
  if (!started && !waiting) { clock.start(); started = true; } // l'éclosion commence (première image ou après le toucher)
  anim.uTime.value = started ? skip + clock.getElapsedTime() : 0;
  holoPass.uniforms.uTime.value = anim.uTime.value;
  updateMessage(anim.uTime.value);
  if (started && VUE === 'bouquet' && !autoPaused) updateRotation(anim.uTime.value);
  updateUi(anim.uTime.value);
  pointsMaterial.uniforms.uRefDepth.value = camera.position.distanceTo(controls.target);
  if (started && VUE === 'bouquet' && !autoPaused) autoCamera(dt);
  if (started && skyExtras) skyExtras.update(dt);
  tilt.x += (tilt.tx - tilt.x) * 0.06;
  tilt.y += (tilt.ty - tilt.y) * 0.06;
  world.rotation.set(tilt.x, tilt.y, 0);
  controls.update(dt);
  composer.render();
});
