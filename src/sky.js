import * as THREE from 'three';
import { MOON } from './moon.js';

// ============================================================
//  Réglages : étoiles filantes et cœurs qui tombent de la lune
// ============================================================
export const SKY = {
  filante: {
    attente: [10, 40],   // secondes entre deux étoiles filantes (au hasard entre ces deux valeurs)
    duree: [0.9, 1.4],   // durée de passage (secondes)
    longueur: 4,         // longueur de la traînée
    trajet: 13,          // distance parcourue
  },
  coeur: {
    emojis: [
      '💗', '❤️', '💕', '💖', '💘', '💝', '💞', '💓', '💜', '❣️', '❤️‍🔥', // cœurs
      '✨', '⭐', '🌟', '💫',                                                   // étoiles
      '🍓',                                                                     // fraise
    ],
    duree: 7,            // secondes pour traverser le ciel en tombant
    chute: 13,           // distance parcourue vers le bas
    balancement: 0.9,    // amplitude du balancement de gauche à droite
    taille: 1.1,         // taille du cœur (la lune fait 1,6 de diamètre)
  },
};

const rand = (a, b) => a + Math.random() * (b - a);

// Étoile filante : une traînée fine qui s'éclaircit vers la tête, toujours dans la partie visible du ciel.
function createShootingStar(scene, camera, pixelRatio) {
  const N = 48;
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const line = new THREE.Line(g, new THREE.LineBasicMaterial({
    vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  line.frustumCulled = false;
  line.visible = false;
  scene.add(line);
  // les mêmes sommets dessinés aussi en petits points : la traînée est plus épaisse et visible sur téléphone
  const dots = new THREE.Points(g, new THREE.PointsMaterial({
    size: 2.6 * pixelRatio, sizeAttenuation: false, vertexColors: true,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  dots.frustumCulled = false;
  line.add(dots);

  const F = SKY.filante;
  const s = { on: false, t: 0, dur: 1, next: rand(...F.attente) * 0.5, start: new THREE.Vector3(), dir: new THREE.Vector3() };
  const tmp = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3();
  const tint = new THREE.Color('#dfe8ff');

  function spawn() {
    // départ : en haut de l'écran, du côté d'où elle part (elle traverse vers l'autre côté), loin derrière le bouquet
    const toRight = Math.random() < 0.5;
    const x = rand(0.25, 0.85) * (toRight ? -1 : 1);
    tmp.set(x, rand(0.4, 0.9), 0.5).unproject(camera).sub(camera.position).normalize();
    s.start.copy(camera.position).addScaledVector(tmp, 30);
    // direction : en travers de l'écran, en descendant un peu
    right.setFromMatrixColumn(camera.matrixWorld, 0);
    up.setFromMatrixColumn(camera.matrixWorld, 1);
    s.dir.copy(right).multiplyScalar(toRight ? 1 : -1).addScaledVector(up, -rand(0.3, 0.6)).normalize();
    s.dur = rand(...F.duree);
    s.t = 0;
    s.on = true;
    line.visible = true;
  }

  update.spawn = spawn; // pour les essais
  return update;
  function update(dt) {
    if (!s.on) {
      s.next -= dt;
      if (s.next <= 0) spawn();
      return;
    }
    s.t += dt;
    const p = s.t / s.dur;
    if (p >= 1) { s.on = false; line.visible = false; s.next = rand(...F.attente); return; }
    const fade = Math.sin(Math.PI * p);                       // apparaît puis s'éteint
    const head = tmp.copy(s.start).addScaledVector(s.dir, F.trajet * p);
    const len = F.longueur * Math.min(1, p * 3);             // la traînée s'allonge au départ
    for (let i = 0; i < N; i++) {
      const f = i / (N - 1);                                   // 0 = tête, 1 = bout de la traînée
      pos[i * 3] = head.x - s.dir.x * len * f;
      pos[i * 3 + 1] = head.y - s.dir.y * len * f;
      pos[i * 3 + 2] = head.z - s.dir.z * len * f;
      const b = fade * Math.pow(1 - f, 2.2) * 1.4;
      col[i * 3] = tint.r * b; col[i * 3 + 1] = tint.g * b; col[i * 3 + 2] = tint.b * b;
    }
    g.attributes.position.needsUpdate = true;
    g.attributes.color.needsUpdate = true;
  }
}

// Cœurs : quand elle touche la lune, un cœur (au hasard) tombe en flottant à travers le ciel.
function createMoonHearts(scene, camera, moon, dom) {
  const C = SKY.coeur;
  const textures = new Map();
  const texture = (emoji) => {
    if (textures.has(emoji)) return textures.get(emoji);
    const S = 128, canvas = document.createElement('canvas');
    canvas.width = canvas.height = S;
    const ctx = canvas.getContext('2d');
    ctx.font = `${S * 0.8}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(emoji, S / 2, S * 0.54);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    textures.set(emoji, tex);
    return tex;
  };

  const hearts = [];
  const center = new THREE.Vector3(), tmp = new THREE.Vector3(), right = new THREE.Vector3();

  function moonCenter(out) { return moon.localToWorld(out.copy(MOON.position)); }

  function drop() {
    const emoji = C.emojis[Math.floor(Math.random() * C.emojis.length)];
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: texture(emoji), transparent: true, depthWrite: false, opacity: 0,
    }));
    moonCenter(center);
    // un peu devant la lune (côté caméra) pour passer par-dessus
    sprite.position.copy(center).addScaledVector(tmp.copy(camera.position).sub(center).normalize(), 1.2);
    sprite.scale.setScalar(C.taille);
    sprite.frustumCulled = false;
    scene.add(sprite);
    right.setFromMatrixColumn(camera.matrixWorld, 0);
    hearts.push({ sprite, t: 0, from: sprite.position.clone(), side: right.clone(), phase: Math.random() * Math.PI * 2, spin: rand(-0.4, 0.4) });
  }

  // le point (x, y) de l'écran est-il sur la lune ? (un peu de marge pour le doigt)
  function onMoon(x, y) {
    moonCenter(center);
    const ndc = tmp.copy(center).project(camera);
    if (ndc.z > 1) return false; // la lune est derrière la caméra
    const rect = dom.getBoundingClientRect();
    const sx = rect.left + (ndc.x + 1) / 2 * rect.width, sy = rect.top + (1 - ndc.y) / 2 * rect.height;
    const dist = center.distanceTo(camera.position);
    const rPx = MOON.radius / (dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) * rect.height / 2;
    return Math.hypot(x - sx, y - sy) <= rPx * 1.4 + 14;
  }

  // un toucher (pas un glissement) sur la lune
  let down = null;
  dom.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
  dom.addEventListener('pointerup', (e) => {
    if (!down) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    const quick = performance.now() - down.t < 600;
    down = null;
    if (moved > 12 || !quick) return;
    if (onMoon(e.clientX, e.clientY)) drop();
  });

  // à la souris : curseur « main » quand elle survole la lune (vérifié à chaque image, car la lune bouge avec la caméra)
  let mouse = null;
  dom.addEventListener('pointermove', (e) => { mouse = e.pointerType === 'mouse' ? { x: e.clientX, y: e.clientY } : null; });
  dom.addEventListener('pointerleave', () => { mouse = null; dom.style.cursor = ''; });
  function updateCursor() {
    const hover = mouse && !down && onMoon(mouse.x, mouse.y);
    const want = hover ? 'pointer' : '';
    if (dom.style.cursor !== want) dom.style.cursor = want;
  }

  update.drop = drop; // pour les essais
  return update;
  function update(dt) {
    updateCursor();
    for (let i = hearts.length - 1; i >= 0; i--) {
      const h = hearts[i];
      h.t += dt;
      const p = h.t / C.duree;
      if (p >= 1) {
        scene.remove(h.sprite); h.sprite.material.dispose(); hearts.splice(i, 1);
        continue;
      }
      // chute qui démarre doucement, balancement comme une feuille
      const fall = C.chute * (p * p * 0.35 + p * 0.65);
      const sway = C.balancement * Math.sin(h.phase + h.t * 1.6);
      h.sprite.position.copy(h.from).addScaledVector(h.side, sway);
      h.sprite.position.y -= fall;
      h.sprite.material.rotation = 0.25 * Math.sin(h.phase + h.t * 1.6) + h.spin * h.t * 0.2;
      h.sprite.material.opacity = Math.min(1, h.t / 0.3) * Math.min(1, (1 - p) / 0.25);
    }
  }
}

export function createSkyExtras({ scene, camera, moon, dom, pixelRatio = 1 }) {
  const stars = createShootingStar(scene, camera, pixelRatio);
  const hearts = createMoonHearts(scene, camera, moon, dom);
  return { update(dt) { stars(dt); hearts(dt); }, star: stars.spawn, heart: hearts.drop };
}
