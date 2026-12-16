import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { GLYPHS } from './cloud.js';

// Caractères de la grille : chacun agrandi pour bien remplir sa case (un « + » ou un « * » sont petits d'origine)
function makeLetterAtlas() {
  const S = 64, canvas = document.createElement('canvas');
  canvas.width = S * GLYPHS.length; canvas.height = S;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#fff'; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  const font = (px) => `bold ${px}px ui-monospace, Menlo, Consolas, "Roboto Mono", monospace`;
  [...GLYPHS].forEach((c, i) => {
    ctx.font = font(S);
    const m = ctx.measureText(c);
    const w = m.actualBoundingBoxLeft + m.actualBoundingBoxRight, h = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
    const k = Math.min(0.84 * S / Math.max(w, 1), 0.84 * S / Math.max(h, 1), 2.2);
    ctx.font = font(S * k);
    const n = ctx.measureText(c);
    const x = S * (i + 0.5) - (n.actualBoundingBoxRight - n.actualBoundingBoxLeft) / 2;
    const y = S / 2 + (n.actualBoundingBoxAscent - n.actualBoundingBoxDescent) / 2;
    ctx.fillText(c, x, y);
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false;
  return tex;
}

// Versions CARACTÈRES et EMOJIS : le bouquet dessiné sur une grille alignée, comme un dessin ASCII.
// 1) Les points du bouquet sont dessinés à part, à la résolution de la grille (un pixel = une case) :
//    chaque case garde la couleur et le caractère de la partie la plus proche (lys *, feuilles /, tiges |…).
// 2) Chaque case de l'écran est remplie avec ce caractère (ou son emoji), par-dessus le ciel.
// Le ciel, la lune, les étoiles restent dessinés normalement.
export class GlyphGridPass extends Pass {
  constructor({ world, camera, pointsMaterial, hide = [], pixelRatio }) {
    super();
    this.world = world; this.camera = camera; this.points = pointsMaterial; this.hide = hide;
    this.pixelRatio = pixelRatio;
    this.cellCss = 9;     // taille d'une case en pixels d'écran (réglée par version dans src/looks.js)
    this.scale = 1;       // échelle d'écran (plus petite sur téléphone : même rendu que sur PC)
    this.emoji = false;
    this.code = new THREE.WebGLRenderTarget(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true });
    const u = pointsMaterial.uniforms;
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null }, tCode: { value: this.code.texture },
        tLetters: { value: makeLetterAtlas() }, tEmoji: { value: u.tEmoji.value },
        uCount: { value: GLYPHS.length }, uEmoji: { value: 0 },
        uCell: { value: 18 }, uRes: { value: new THREE.Vector2(1, 1) }, uGrid: { value: new THREE.Vector2(1, 1) },
      },
      vertexShader: /* glsl */`
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */`
        uniform sampler2D tDiffuse, tCode, tLetters, tEmoji;
        uniform float uCount, uEmoji, uCell;
        uniform vec2 uRes, uGrid;
        varying vec2 vUv;
        void main() {
          vec3 bg = texture2D(tDiffuse, vUv).rgb;
          vec2 frag = vUv * uRes;
          vec2 cell = floor(frag / uCell);
          vec4 code = texture2D(tCode, (cell + 0.5) / uGrid);
          float idx = floor(code.a * 16.0 + 0.5) - 1.0;
          if (idx < 0.0) { gl_FragColor = vec4(bg, 1.0); return; }   // case vide : le ciel
          vec2 local = fract(frag / uCell);
          vec2 at = vec2((idx + local.x) / uCount, local.y);
          float shade = max(code.r, max(code.g, code.b));            // profondeur : plus sombre au fond
          vec3 back = bg * 0.12;                                      // le bouquet cache le ciel derrière lui
          if (uEmoji > 0.5) {
            vec4 t = texture2D(tEmoji, at);
            gl_FragColor = vec4(mix(back, t.rgb * shade, t.a), 1.0);
          } else {
            float g = smoothstep(0.2, 0.55, texture2D(tLetters, at).r);
            gl_FragColor = vec4(mix(back, code.rgb, g), 1.0);
          }
        }`,
    }));
  }

  get cellPx() { return this.cellCss * this.pixelRatio * this.scale; }

  configure({ cell, emoji }) {
    this.cellCss = cell; this.emoji = emoji;
    this.quad.material.uniforms.uEmoji.value = emoji ? 1 : 0;
    if (this._w) this.setSize(this._w, this._h);
  }
  setScale(k) { this.scale = k; if (this._w) this.setSize(this._w, this._h); }

  setSize(width, height) {
    this._w = width; this._h = height;
    const cols = Math.ceil(width / this.cellPx), rows = Math.ceil(height / this.cellPx);
    this.code.setSize(cols, rows);
    const u = this.quad.material.uniforms;
    u.uCell.value = this.cellPx; u.uRes.value.set(width, height); u.uGrid.value.set(cols, rows);
  }

  render(renderer, writeBuffer, readBuffer) {
    // 1) la grille : qui occupe chaque case
    const pu = this.points.uniforms;
    pu.uCode.value = 1; pu.uCellPx.value = this.cellPx;
    const was = this.hide.map((o) => o && o.visible);
    this.hide.forEach((o) => { if (o) o.visible = false; });
    const clear = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha();
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(this.code);
    renderer.clear();
    renderer.render(this.world, this.camera);
    renderer.setClearColor(clear, alpha);
    this.hide.forEach((o, i) => { if (o) o.visible = was[i]; });
    pu.uCode.value = 0;
    // 2) les caractères par-dessus le ciel
    this.quad.material.uniforms.tDiffuse.value = readBuffer.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    if (this.clear) renderer.clear();
    this.quad.render(renderer);
  }

  dispose() { this.code.dispose(); this.quad.material.dispose(); this.quad.dispose(); }
}
