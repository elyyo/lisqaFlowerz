import * as THREE from 'three';

// Accumule des points et des lignes, puis les envoie à la carte graphique en un seul bloc.
// Chaque point appartient à une « pièce » (un pétale, une foliole…). À la construction,
// chaque point est relié par une ligne fine à ses plus proches voisins de la même pièce :
// c'est ce qui donne la toile de lignes.

// Animation commune aux points et aux lignes :
// - éclosion : chaque sommet part de `aFrom` et rejoint sa place à partir de l'instant `aBirth`
// - brise : léger balancement, nul au nœud du ruban, plus ample vers le haut du bouquet
const ANIM = /* glsl */`
  attribute vec3 aFrom;
  attribute float aBirth;
  attribute float aShow;
  uniform float uTime;
  uniform float uGrow;
  uniform float uWind;
  // e : avancement vers la place finale ; renvoie aussi la visibilité (le sommet peut
  // apparaître avant de bouger, ex. un bouton de lys fermé qui s'ouvre plus tard)
  vec3 animate(out float e, out float vis) {
    float k = clamp((uTime - aBirth) / uGrow, 0.0, 1.0);
    e = 1.0 - pow(1.0 - k, 3.0);
    vis = uTime < aShow ? 0.0 : max(e, clamp((uTime - aShow) / 0.8, 0.0, 1.0));
    vec3 p = mix(aFrom, position, e);
    float w = smoothstep(-0.7, 1.5, position.y);
    w *= w;
    p.x += uWind * w * (0.7 * sin(uTime * 0.85 + position.y * 1.6 + position.z) + 0.3 * sin(uTime * 1.9 + position.x * 3.0));
    p.z += uWind * 0.6 * w * sin(uTime * 0.67 + position.x * 1.4);
    return p;
  }
`;

// Version ASCII 4 : chaque point peut être dessiné comme un caractère (une partie seulement,
// pour que les lettres restent lisibles). Caractères disponibles, dans l'ordre de l'image `tGlyphs` :
export const GLYPHS = '*+x#%@/\\|~=.o';
// Version Caractères : les lettres changent sans arrêt, en piochant aussi dans ces caractères
const SCRAMBLE = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789$&?!<>{}[]';
const ATLAS = GLYPHS + SCRAMBLE;
// Version Emojis : les points du ruban ne sont pas dessinés (un seul grand 🎀 les remplace)
const RIBBON_GLYPHS = [GLYPHS.indexOf('~'), GLYPHS.indexOf('=')];

// Façon de dessiner (uLook, choisi par le sélecteur, réglages dans src/looks.js) :
// 0 points ronds · 1 lettres (ASCII 4) · 2 emojis · 3 néon (lignes seules) · 4 constellation
const VERT = /* glsl */`
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aGlyph;
  attribute float aKeep;
  uniform float uPixelRatio;
  uniform float uSize;
  uniform float uLook;
  uniform float uKeep;
  uniform float uGlyphPx;
  uniform float uAtlasCount;
  varying vec3 vColor;
  varying float vGlyph;
  varying float vTwinkle;
  varying float vBig;
  ${ANIM}
  void main() {
    float e, vis;
    vec4 mv = modelViewMatrix * vec4(animate(e, vis), 1.0);
    gl_Position = projectionMatrix * mv;
    float grow = 0.3 + 0.7 * vis;
    bool hidden = vis <= 0.0 || aKeep > uKeep; // versions où seule une partie des points est dessinée
    vTwinkle = 1.0; vBig = 0.0;
    if (uLook > 3.5) {
      // constellation : petites étoiles qui scintillent, quelques-unes plus grosses avec des branches
      vBig = step(aKeep, uKeep * 0.07);
      gl_PointSize = hidden ? 0.0 : uGlyphPx * (1.0 + 2.5 * vBig) * uPixelRatio * grow;
      float speed = 0.8 + 2.2 * fract(aKeep * 977.0);
      vTwinkle = 0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * speed + aKeep * 6283.0));
    } else if (uLook > 2.5) {
      gl_PointSize = 0.0; // néon : pas de points, seulement les lignes
    } else if (uLook > 0.5) {
      // lettres ou emojis : taille fixe à l'écran, seulement une partie des points
      bool ribbon = uLook > 1.5 && (abs(aGlyph - ${RIBBON_GLYPHS[0]}.0) < 0.5 || abs(aGlyph - ${RIBBON_GLYPHS[1]}.0) < 0.5);
      gl_PointSize = (hidden || ribbon) ? 0.0 : uGlyphPx * uPixelRatio * grow;
    } else {
      gl_PointSize = vis <= 0.0 ? 0.0 : aSize * uSize * uPixelRatio / -mv.z * grow;
    }
    vColor = aColor;
    vGlyph = aGlyph;
    if (uLook > 0.5 && uLook < 1.5) {
      // Caractères : chaque lettre change à son propre rythme (entre ~1,5 et 7,5 fois par seconde)
      float speed = 1.5 + 6.0 * fract(aKeep * 531.0);
      float step = floor(uTime * speed + aKeep * 977.0);
      vGlyph = floor(fract(sin(step * 12.9898 + aKeep * 7833.0) * 43758.5453) * uAtlasCount);
    }
    // point caché : certaines cartes graphiques dessinent quand même 1 pixel, on l'envoie hors de l'écran
    if (gl_PointSize <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }
`;

const LINE_VERT = /* glsl */`
  attribute vec3 color;
  varying vec3 vColor;
  varying float vE;
  flat varying float vSeed;
  ${ANIM}
  void main() {
    float e, vis;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(animate(e, vis), 1.0);
    vColor = color;
    vE = vis;
    // un nombre au hasard par petite zone du bouquet : chaque « tube » de néon grésille à son rythme
    vSeed = fract(sin(dot(floor(position * 6.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  }
`;

const LINE_FRAG = /* glsl */`
  uniform float uOpacity;
  uniform float uLook;
  uniform float uTime;
  varying vec3 vColor;
  varying float vE;
  flat varying float vSeed;
  void main() {
    if (vE <= 0.0) discard;
    if (uLook > 2.5 && uLook < 3.5) {
      // néon : couleur pure et vive, avec de petites coupures de temps en temps
      vec3 hue = vColor / max(max(vColor.r, max(vColor.g, vColor.b)), 1e-4);
      hue = pow(clamp(hue, 0.0, 1.0), vec3(1.8)); // borné : une valeur négative ferait tout virer au noir avec le halo
      float tick = floor(uTime * 14.0);
      float cut = step(0.985, fract(sin(tick * 12.9898 + vSeed * 78.233) * 43758.5453));
      float hum = 0.9 + 0.1 * sin(uTime * 50.0 + vSeed * 40.0);
      gl_FragColor = vec4(hue * hum * (1.0 - 0.75 * cut), uOpacity * vE);
      return;
    }
    gl_FragColor = vec4(vColor, uOpacity * vE);
  }
`;

const FRAG = /* glsl */`
  uniform float uOpacity;
  uniform float uLook;
  uniform float uGlyphCount;
  uniform float uAtlasCount;
  uniform sampler2D tGlyphs;
  uniform sampler2D tEmoji;
  varying vec3 vColor;
  varying float vGlyph;
  varying float vTwinkle;
  varying float vBig;
  void main() {
    if (uLook > 3.5) {
      // constellation : étoile douce, avec quatre branches pour les plus grosses
      vec2 q = gl_PointCoord - 0.5;
      float d = length(q) * 2.0;
      float core = exp(-d * d * 9.0);
      float rays = vBig * (exp(-abs(q.x) * 60.0) + exp(-abs(q.y) * 60.0)) * max(0.0, 1.0 - d);
      float a = (core + 0.7 * rays) * vTwinkle;
      if (a < 0.01) discard;
      vec3 hue = vColor / max(max(vColor.r, max(vColor.g, vColor.b)), 1e-4);
      gl_FragColor = vec4(mix(vec3(1.0), hue, 0.5) * a, 1.0); // ajouté à l'image (mélange additif)
      return;
    }
    if (uLook > 1.5) {
      // emojis : l'image en couleur, sans teinte
      vec2 pc = gl_PointCoord;
      vec4 t = texture2D(tEmoji, vec2((vGlyph + pc.x) / uGlyphCount, 1.0 - pc.y));
      if (t.a < 0.35) discard;
      gl_FragColor = vec4(t.rgb, 1.0);
      return;
    }
    if (uLook > 0.5) {
      vec2 pc = gl_PointCoord;
      float g = texture2D(tGlyphs, vec2((vGlyph + pc.x) / uAtlasCount, 1.0 - pc.y)).r;
      g = smoothstep(0.3, 0.6, g);
      if (g < 0.05) discard; // seul le dessin de la lettre est visible
      vec3 hue = vColor / max(max(vColor.r, max(vColor.g, vColor.b)), 1e-4);
      gl_FragColor = vec4(hue * 0.92 * g, 1.0);
      return;
    }
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard; // point rond, bord net
    gl_FragColor = vec4(vColor * uOpacity, 1.0);
  }
`;

function makeGlyphAtlas() {
  const S = 64;
  const canvas = document.createElement('canvas');
  canvas.width = S * ATLAS.length; canvas.height = S;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#fff';
  ctx.font = `bold ${S * 0.95}px ui-monospace, Menlo, Consolas, "Roboto Mono", monospace`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  [...ATLAS].forEach((c, i) => ctx.fillText(c, S * (i + 0.5), S * 0.55));
  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false;
  return tex;
}

// Version Emojis : l'emoji qui remplace chaque caractère de GLYPHS (même ordre).
// lys * + · têtes de cannabis # % @ · feuilles / \\ · tiges | · ruban ~ = · autres . x o
export const EMOJIS = {
  '*': '🌺', '+': '🌹', 'x': '✨',
  '#': '🌿', '%': '🍀', '@': '🌿',
  '/': '🍃', '\\': '🌿', '|': '🌱',
  '~': '🎀', '=': '🎀', '.': '✨', 'o': '💫',
};

function makeEmojiAtlas() {
  const S = 96;
  const canvas = document.createElement('canvas');
  canvas.width = S * GLYPHS.length; canvas.height = S;
  const ctx = canvas.getContext('2d');
  ctx.font = `${S * 0.78}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  [...GLYPHS].forEach((c, i) => ctx.fillText(EMOJIS[c] || '✨', S * (i + 0.5), S * 0.54));
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false;
  return tex;
}

export class Cloud {
  constructor() {
    this.pos = []; this.col = []; this.size = []; this.grp = []; this.glyph = []; this.keep = [];
    this.lpos = []; this.lcol = [];
    this.from = []; this.birth = []; this.show = []; this.lfrom = []; this.lbirth = []; this.lshow = [];
    // Éclosion en cours de dessin : { from (monde), t0, t1, span, pull, show?, fromFn? }
    // null = présent dès le début. `show` : instant où le sommet apparaît (par défaut à sa naissance) ;
    // `fromFn(v)` : position de départ sur mesure (ex. le bouton fermé)
    this.anim = null;
    // caractères des points ajoutés ensuite (version ASCII 4), ex. '*+' pour les lys ; null = '.'
    this.glyphs = null;
    this.matrix = null;
    this.gid = 0;
    this._v = new THREE.Vector3();
  }

  // Commence une nouvelle pièce : les points d'avant et d'après ne seront pas reliés entre eux
  group() { this.gid++; return this; }

  _t(p) {
    this._v.copy(p);
    if (this.matrix) this._v.applyMatrix4(this.matrix);
    return this._v;
  }

  // Point de départ et instant d'apparition d'un sommet, selon l'éclosion en cours
  _birth(v, fromOut, birthOut, showOut) {
    const a = this.anim;
    if (!a) { fromOut.push(v.x, v.y, v.z); birthOut.push(0); showOut.push(0); return; }
    const f = Math.min(1, v.distanceTo(a.from) / a.span);
    const b = a.t0 + (a.t1 - a.t0) * f;
    birthOut.push(b);
    showOut.push(a.show ?? b);
    if (a.fromFn) { const q = a.fromFn(v); fromOut.push(q.x, q.y, q.z); return; }
    fromOut.push(
      v.x + (a.from.x - v.x) * a.pull,
      v.y + (a.from.y - v.y) * a.pull,
      v.z + (a.from.z - v.z) * a.pull,
    );
  }

  point(p, c, s = 1) {
    const v = this._t(p);
    this._birth(v, this.from, this.birth, this.show);
    this.pos.push(v.x, v.y, v.z);
    this.col.push(c.r, c.g, c.b);
    this.size.push(s);
    this.grp.push(this.gid);
    const set = this.glyphs || '.';
    this.glyph.push(Math.max(0, GLYPHS.indexOf(set[Math.floor(Math.random() * set.length)])));
    this.keep.push(Math.random());
  }

  // colorFn(t) reçoit t de 0 à 1 le long de la ligne
  polyline(pts, colorFn) {
    let prev = null, pc = null;
    pts.forEach((p, i) => {
      const v = this._t(p).clone();
      const c = colorFn(i / (pts.length - 1));
      if (prev) {
        this.lpos.push(prev.x, prev.y, prev.z, v.x, v.y, v.z);
        this.lcol.push(pc.r, pc.g, pc.b, c.r, c.g, c.b);
        this._birth(prev, this.lfrom, this.lbirth, this.lshow);
        this._birth(v, this.lfrom, this.lbirth, this.lshow);
      }
      prev = v; pc = c;
    });
  }

  get count() { return this.pos.length / 3; }

  // Relie chaque point à ses k plus proches voisins de la même pièce (distance max `maxDist`)
  _mesh(k, maxDist) {
    const n = this.count, P = this.pos, G = this.grp, C = this.col;
    const inv = 1 / maxDist, max2 = maxDist * maxDist;
    const grid = new Map();
    const key = (x, y, z) => `${x},${y},${z}`;
    const cx = new Int32Array(n), cy = new Int32Array(n), cz = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      cx[i] = Math.floor(P[i * 3] * inv); cy[i] = Math.floor(P[i * 3 + 1] * inv); cz[i] = Math.floor(P[i * 3 + 2] * inv);
      const kk = key(cx[i], cy[i], cz[i]);
      let cell = grid.get(kk);
      if (!cell) grid.set(kk, (cell = []));
      cell.push(i);
    }
    const seen = new Set();
    const pos = [], col = [], from = [], birth = [], show = [];
    const F = this.from, B = this.birth, S = this.show;
    const bestJ = new Int32Array(k), bestD = new Float64Array(k);
    for (let i = 0; i < n; i++) {
      bestJ.fill(-1); bestD.fill(Infinity);
      const xi = P[i * 3], yi = P[i * 3 + 1], zi = P[i * 3 + 2], gi = G[i];
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
        const cell = grid.get(key(cx[i] + dx, cy[i] + dy, cz[i] + dz));
        if (!cell) continue;
        for (const j of cell) {
          if (j === i || G[j] !== gi) continue;
          const ex = P[j * 3] - xi, ey = P[j * 3 + 1] - yi, ez = P[j * 3 + 2] - zi;
          const d2 = ex * ex + ey * ey + ez * ez;
          if (d2 > max2 || d2 >= bestD[k - 1]) continue;
          let m = k - 1;
          while (m > 0 && bestD[m - 1] > d2) { bestD[m] = bestD[m - 1]; bestJ[m] = bestJ[m - 1]; m--; }
          bestD[m] = d2; bestJ[m] = j;
        }
      }
      for (let m = 0; m < k; m++) {
        const j = bestJ[m];
        if (j < 0) break;
        const a = Math.min(i, j), b = Math.max(i, j), id = a * n + b;
        if (seen.has(id)) continue;
        seen.add(id);
        pos.push(P[a * 3], P[a * 3 + 1], P[a * 3 + 2], P[b * 3], P[b * 3 + 1], P[b * 3 + 2]);
        col.push(C[a * 3], C[a * 3 + 1], C[a * 3 + 2], C[b * 3], C[b * 3 + 1], C[b * 3 + 2]);
        from.push(F[a * 3], F[a * 3 + 1], F[a * 3 + 2], F[b * 3], F[b * 3 + 1], F[b * 3 + 2]);
        birth.push(B[a], B[b]);
        show.push(S[a], S[b]);
      }
    }
    return { pos, col, from, birth, show };
  }

  build(pixelRatio, { pointOpacity = 0.85, lineOpacity = 0.35, meshOpacity = 0.5, meshK = 3, meshMax = 0.09 } = {}) {
    const group = new THREE.Group();
    // uniformes partagés par les points et les lignes : temps, durée de pousse, force de la brise
    const anim = { uTime: { value: 0 }, uGrow: { value: 1.3 }, uWind: { value: 0.022 }, uLook: { value: 0 } };

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('aColor', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aSize', new THREE.Float32BufferAttribute(this.size, 1));
    g.setAttribute('aFrom', new THREE.Float32BufferAttribute(this.from, 3));
    g.setAttribute('aBirth', new THREE.Float32BufferAttribute(this.birth, 1));
    g.setAttribute('aShow', new THREE.Float32BufferAttribute(this.show, 1));
    g.setAttribute('aGlyph', new THREE.Float32BufferAttribute(this.glyph, 1));
    g.setAttribute('aKeep', new THREE.Float32BufferAttribute(this.keep, 1));
    const pointsMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uPixelRatio: { value: pixelRatio },
        uSize: { value: 9 },
        uOpacity: { value: pointOpacity },
        uKeep: { value: 0.03 },            // part des points dessinés (lettres, emojis, étoiles)
        uGlyphPx: { value: 12 },           // leur taille, en pixels d'écran
        uGlyphCount: { value: GLYPHS.length },
        uAtlasCount: { value: ATLAS.length },
        tGlyphs: { value: makeGlyphAtlas() },
        tEmoji: { value: makeEmojiAtlas() },
        ...anim,
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      // points opaques : ceux de devant cachent ceux de derrière (rendu choisi : pas de blanc saturé)
      transparent: false,
      depthWrite: true,
    });
    const pts = new THREE.Points(g, pointsMaterial);
    pts.frustumCulled = false;
    group.add(pts);
    let last = 0;
    for (const t of this.birth) if (t > last) last = t;
    this.duration = last + anim.uGrow.value; // fin de l'éclosion, en secondes

    const makeLines = (pos, col, from, birth, show, opacity) => {
      const lg = new THREE.BufferGeometry();
      lg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      lg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      lg.setAttribute('aFrom', new THREE.Float32BufferAttribute(from, 3));
      lg.setAttribute('aBirth', new THREE.Float32BufferAttribute(birth, 1));
      lg.setAttribute('aShow', new THREE.Float32BufferAttribute(show, 1));
      const m = new THREE.ShaderMaterial({
        uniforms: { uOpacity: { value: opacity }, ...anim },
        vertexShader: LINE_VERT,
        fragmentShader: LINE_FRAG,
        // mélange normal : les lignes qui se croisent ne virent pas au blanc
        transparent: true, depthWrite: false,
      });
      const ls = new THREE.LineSegments(lg, m);
      ls.frustumCulled = false; // les sommets bougent dans le shader
      return ls;
    };
    // contours et nervures dessinés à la main
    const outline = makeLines(this.lpos, this.lcol, this.lfrom, this.lbirth, this.lshow, lineOpacity);
    group.add(outline);
    // toile : chaque point relié à ses voisins
    const mesh = this._mesh(meshK, meshMax);
    const web = makeLines(mesh.pos, mesh.col, mesh.from, mesh.birth, mesh.show, meshOpacity);
    group.add(web);
    this.meshSegments = mesh.pos.length / 6;

    return { group, pointsMaterial, lineMaterial: outline.material, webMaterial: web.material, anim };
  }
}
