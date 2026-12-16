import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

// Les versions ASCII « filtre » : l'image calculée normalement est transformée en caractères.
//  ASCII 1 et 2 : grille, chaque case devient un caractère selon sa lumière (1 fine avec halo, 2 nette sans halo)
//  ASCII 3 : grille avec contours - / | \
// (ASCII 4 : les lettres sont posées directement sur les fleurs, voir src/cloud.js et main.js)

// ---------- ASCII 1 et 2 : grille ----------
export const GRID_VERSIONS = {
  ascii1: { chars: ' .:-=+*#%@', cell: 6, gain: 1.6, floor: 0.06, peakMix: 0.6, dim: 0.35, sharp: false, bloom: true },
  ascii2: { chars: ' .:-=+*#%@', cell: 9, gain: 1.7, floor: 0.1, peakMix: 1.0, dim: 0.55, sharp: true, bloom: false },
};

function makeGridAtlas(chars) {
  const S = 64;
  const canvas = document.createElement('canvas');
  canvas.width = S * chars.length; canvas.height = S;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#fff';
  ctx.font = `bold ${S * 0.9}px ui-monospace, Menlo, Consolas, "Roboto Mono", monospace`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  [...chars].forEach((c, i) => ctx.fillText(c, S * (i + 0.5), S * 0.54));
  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false;
  return tex;
}

function createGridPass(pixelRatio, v) {
  const pass = new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      tAtlas: { value: makeGridAtlas(v.chars) },
      uCount: { value: v.chars.length },
      uCell: { value: v.cell * pixelRatio },
      uRes: { value: new THREE.Vector2(1, 1) },
      uGain: { value: v.gain }, uFloor: { value: v.floor }, uPeakMix: { value: v.peakMix },
      uDim: { value: v.dim }, uSharp: { value: v.sharp ? 1 : 0 },
    },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      uniform sampler2D tDiffuse, tAtlas;
      uniform float uCount, uCell, uGain, uFloor, uPeakMix, uDim, uSharp;
      uniform vec2 uRes;
      varying vec2 vUv;
      #define W(c) max(c.r, max(c.g, c.b))
      void main() {
        vec2 frag = vUv * uRes;
        vec2 cell = floor(frag / uCell);
        vec2 px = 1.0 / uRes;
        vec2 c0 = (cell + 0.5) * uCell * px;
        vec2 q = uCell * 0.25 * px;
        vec3 s0 = texture2D(tDiffuse, c0).rgb;
        vec3 s1 = texture2D(tDiffuse, c0 + vec2( q.x,  q.y)).rgb;
        vec3 s2 = texture2D(tDiffuse, c0 + vec2(-q.x,  q.y)).rgb;
        vec3 s3 = texture2D(tDiffuse, c0 + vec2( q.x, -q.y)).rgb;
        vec3 s4 = texture2D(tDiffuse, c0 + vec2(-q.x, -q.y)).rgb;
        vec3 avg = (s0 + s1 + s2 + s3 + s4) / 5.0;
        float peak = max(max(max(W(s0), W(s1)), max(W(s2), W(s3))), W(s4));
        float lum = mix(W(avg), peak, uPeakMix);
        float l = pow(clamp((lum - uFloor) * uGain, 0.0, 1.0), 0.4545);
        float idx = floor(l * (uCount - 0.001));
        vec2 local = fract(frag / uCell);
        float g = texture2D(tAtlas, vec2((idx + local.x) / uCount, local.y)).r;
        if (uSharp > 0.5) g = smoothstep(0.25, 0.6, g);
        vec3 hue = avg / max(max(avg.r, max(avg.g, avg.b)), 1e-4);
        gl_FragColor = vec4(hue * mix(uDim, 1.0, l) * g, 1.0);
      }`,
  });
  pass.setSize = (w, h) => pass.uniforms.uRes.value.set(w, h);
  // k : échelle d'écran (1 sur un écran de PC ; plus petit sur téléphone, où le bouquet est plus petit)
  pass.setScale = (k) => { pass.uniforms.uCell.value = v.cell * pixelRatio * k; };
  return pass;
}

// ---------- ASCII 3 : contours ----------
// Version ASCII, à la manière d'un vrai dessin en caractères :
//  - les CONTOURS (bord d'un lys contre les feuilles, d'une feuille contre le ciel...) sont tracés
//    avec - / | \ selon leur direction, en couleur vive ;
//  - l'INTÉRIEUR des formes est rempli de caractères plus ou moins denses selon la lumière, plus sombres.
// Deux étapes sur la carte graphique : 1) une image réduite à une case = un pixel ; 2) le dessin des caractères.
export const ASCII = { // réglages de ASCII 3
  fill: ' .:-=+*#',   // remplissage, du plus sombre au plus clair (le premier est un espace = rien)
  cell: 8,            // taille d'une case, en pixels d'écran (plus petit = plus fin)
  gain: 1.6,          // plus grand = remplissage plus dense
  floor: 0.08,        // en dessous de cette lumière : case vide (le fond reste noir)
  edge: 0.55,         // sensibilité des contours (plus petit = plus de contours)
  fillDim: 0.55,      // luminosité du remplissage par rapport aux contours
  colors: true,       // true : garde les couleurs ; false : blanc doux
};
const EDGES = '|/-\\'; // contours : vertical, diagonale montante, horizontal, diagonale descendante

function makeAtlas(chars) {
  const S = 64;
  const canvas = document.createElement('canvas');
  canvas.width = S * chars.length; canvas.height = S;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#fff';
  ctx.font = `bold ${S * 0.95}px ui-monospace, Menlo, Consolas, "Roboto Mono", monospace`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  [...chars].forEach((c, i) => ctx.fillText(c, S * (i + 0.5), S * 0.55));
  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false;
  return tex;
}

const VERT = /* glsl */`
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

class AsciiPass extends Pass {
  constructor(pixelRatio) {
    super();
    this.baseCell = ASCII.cell * pixelRatio;
    this.cellPx = this.baseCell;
    this.cells = new THREE.WebGLRenderTarget(1, 1, {
      minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, type: THREE.HalfFloatType, depthBuffer: false,
    });

    // 1) image réduite : chaque pixel = la moyenne de sa case (rgb) et son point le plus brillant (a)
    this.down = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, uCell: { value: this.cellPx }, uRes: { value: new THREE.Vector2(1, 1) } },
      vertexShader: VERT,
      fragmentShader: /* glsl */`
        uniform sampler2D tDiffuse; uniform float uCell; uniform vec2 uRes;
        void main() {
          vec2 base = floor(gl_FragCoord.xy) * uCell;
          vec3 sum = vec3(0.0); float peak = 0.0;
          for (int i = 0; i < 4; i++) for (int j = 0; j < 4; j++) {
            vec2 p = base + (vec2(float(i), float(j)) + 0.5) * uCell / 4.0;
            vec3 c = texture2D(tDiffuse, p / uRes).rgb;
            sum += c; peak = max(peak, max(c.r, max(c.g, c.b)));
          }
          gl_FragColor = vec4(sum / 16.0, peak);
        }`,
    }));

    // 2) caractères
    this.main = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: {
        tCells: { value: this.cells.texture },
        tAtlas: { value: makeAtlas(ASCII.fill + EDGES) },
        uFillCount: { value: ASCII.fill.length },
        uCount: { value: ASCII.fill.length + EDGES.length },
        uCell: { value: this.cellPx },
        uRes: { value: new THREE.Vector2(1, 1) },
        uGrid: { value: new THREE.Vector2(1, 1) },
        uGain: { value: ASCII.gain }, uFloor: { value: ASCII.floor }, uEdge: { value: ASCII.edge },
        uFillDim: { value: ASCII.fillDim }, uColors: { value: ASCII.colors ? 1 : 0 },
      },
      vertexShader: VERT,
      fragmentShader: /* glsl */`
        uniform sampler2D tCells, tAtlas;
        uniform float uFillCount, uCount, uCell, uGain, uFloor, uEdge, uFillDim, uColors;
        uniform vec2 uRes, uGrid;
        varying vec2 vUv;
        vec4 at(vec2 cell) { return texture2D(tCells, (cell + 0.5) / uGrid); }
        // valeur qui distingue bien les éléments : le rouge des lys ressort sur le vert des feuilles
        float key(vec4 c) { return sqrt(max(c.a, 0.0)) * 0.5 + sqrt(max(c.r, 0.0)) * 0.5; }
        void main() {
          vec2 frag = vUv * uRes;
          vec2 cell = floor(frag / uCell);
          vec4 c = at(cell);
          float tl = key(at(cell + vec2(-1.0, 1.0))), t = key(at(cell + vec2(0.0, 1.0))), tr = key(at(cell + vec2(1.0, 1.0)));
          float l = key(at(cell + vec2(-1.0, 0.0))), r = key(at(cell + vec2(1.0, 0.0)));
          float bl = key(at(cell + vec2(-1.0, -1.0))), b = key(at(cell + vec2(0.0, -1.0))), br = key(at(cell + vec2(1.0, -1.0)));
          float gx = (tr + 2.0 * r + br) - (tl + 2.0 * l + bl);
          float gy = (tl + 2.0 * t + tr) - (bl + 2.0 * b + br);
          float mag = length(vec2(gx, gy));

          float light = pow(clamp((c.a - uFloor) * uGain, 0.0, 1.0), 0.4545);
          float idx; float bright;
          if (mag > uEdge && c.a > uFloor * 0.5) {
            // contour : caractère selon la direction du bord (perpendiculaire à la pente)
            float th = mod(atan(gy, gx) + 3.14159265, 3.14159265); // 0..pi
            float k = floor(mod(th / 0.78539816 + 0.5, 4.0));      // 0 : |   1 : \\   2 : -   3 : /
            idx = uFillCount + (k < 0.5 ? 0.0 : k < 1.5 ? 3.0 : k < 2.5 ? 2.0 : 1.0);
            bright = 1.0;
          } else {
            idx = floor(light * (uFillCount - 0.001));
            bright = uFillDim * mix(0.5, 1.0, light);
          }
          vec2 local = fract(frag / uCell);
          float g = texture2D(tAtlas, vec2((idx + local.x) / uCount, local.y)).r;
          g = smoothstep(0.25, 0.6, g);
          vec3 hue = c.rgb / max(max(c.r, max(c.g, c.b)), 1e-4);
          vec3 col = mix(vec3(0.94, 0.93, 0.96), hue, uColors) * bright;
          gl_FragColor = vec4(col * g, 1.0);
        }`,
    }));
  }

  setScale(k) {
    this.cellPx = this.baseCell * k;
    this.down.material.uniforms.uCell.value = this.cellPx;
    this.main.material.uniforms.uCell.value = this.cellPx;
    if (this._w) this.setSize(this._w, this._h);
  }

  setSize(width, height) {
    this._w = width; this._h = height;
    const cols = Math.ceil(width / this.cellPx), rows = Math.ceil(height / this.cellPx);
    this.cells.setSize(cols, rows);
    this.down.material.uniforms.uRes.value.set(width, height);
    this.main.material.uniforms.uRes.value.set(width, height);
    this.main.material.uniforms.uGrid.value.set(cols, rows);
  }
  setRes(width, height) { this.setSize(width, height); }

  render(renderer, writeBuffer, readBuffer) {
    this.down.material.uniforms.tDiffuse.value = readBuffer.texture;
    renderer.setRenderTarget(this.cells);
    this.down.render(renderer);
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    if (this.clear) renderer.clear();
    this.main.render(renderer);
  }

  dispose() {
    this.cells.dispose();
    this.down.material.dispose(); this.main.material.dispose();
    this.down.dispose(); this.main.dispose();
  }
}

// Toutes les passes ASCII « filtre », à ajouter au rendu ; une seule est active à la fois
export function createAsciiPasses(pixelRatio) {
  const passes = {
    ascii1: createGridPass(pixelRatio, GRID_VERSIONS.ascii1),
    ascii2: createGridPass(pixelRatio, GRID_VERSIONS.ascii2),
    ascii3: new AsciiPass(pixelRatio),
  };
  for (const p of Object.values(passes)) p.enabled = false;
  return passes;
}
// halo lumineux gardé ou non selon la version

