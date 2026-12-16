import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

export const TRANSITION = { duree: 0.4, largeur: 0.05 };

export class TransitionPass extends Pass {
  constructor() {
    super();
    this.enabled = false;
    this.snapshot = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    this.mode = 'idle';
    this.t = 0;
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { tNew: { value: null }, tOld: { value: this.snapshot.texture }, uP: { value: -1 }, uW: { value: TRANSITION.largeur } },
      vertexShader: `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform sampler2D tNew, tOld;
        uniform float uP, uW;
        varying vec2 vUv;
        void main() {
          vec3 n = texture2D(tNew, vUv).rgb;
          if (uP < 0.0) { gl_FragColor = vec4(n, 1.0); return; }
          float line = 1.0 - uP * (1.0 + uW);
          vec3 o = texture2D(tOld, vUv).rgb;
          vec3 c = vUv.y > line ? n : o;
          float d = abs(vUv.y - line) / uW;
          float glow = exp(-d * d * 4.0) * (1.0 - uP * 0.5);
          gl_FragColor = vec4(c + vec3(1.0, 0.75, 0.85) * glow * 0.9, 1.0);
        }`,
    }));
  }

  capture() { this.mode = 'capture'; this.enabled = true; }
  start() { this.mode = 'run'; this.t = 0; this.enabled = true; }
  update(dt) {
    if (this.mode !== 'run') return;
    this.t += dt / TRANSITION.duree;
    if (this.t >= 1) { this.mode = 'idle'; this.enabled = false; }
  }

  setSize(width, height) { this.snapshot.setSize(width, height); }

  render(renderer, writeBuffer, readBuffer) {
    const u = this.quad.material.uniforms;
    u.tNew.value = readBuffer.texture;
    if (this.mode === 'capture') {
      u.uP.value = -1;
      u.tOld.value = null;
      renderer.setRenderTarget(this.snapshot);
      this.quad.render(renderer);
      u.tOld.value = this.snapshot.texture;
    } else {
      u.uP.value = Math.min(1, this.t);
    }
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }

  dispose() { this.snapshot.dispose(); this.quad.material.dispose(); this.quad.dispose(); }
}
