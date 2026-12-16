import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

export const LOOKS = {
  dots:          { look: 0, bloom: 0.45 },
  holo:          { look: 0, bloom: 0.6, pass: 'holo' },
  ascii3:        { look: 0, bloom: 0, pass: 'ascii3' },
  constellation: { look: 4, bloom: 0.5, keep: 0.022, px: 3.5, outline: 0.08, web: 0, additive: true },
  ascii1:        { look: 0, bloom: 0.45, pass: 'ascii1' },
  neon:          { look: 3, bloom: 0.55, radius: 0.2, points: false, outline: 0.55, web: 0 },
  ascii2:        { look: 0, bloom: 0, pass: 'ascii2' },
  ascii4:        { look: 1, bloom: 0, pass: 'grid', cell: 10, outline: 0, web: 0 },
};
export const DEFAULT_LOOK = { radius: 0.4, points: true, outline: 0.35, web: 0.5, keep: 0.03, px: 12, additive: false };

export function createHoloPass(pixelRatio) {
  const pass = new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      uTime: { value: 0 },
      uDpr: { value: pixelRatio },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: `
      uniform sampler2D tDiffuse;
      uniform float uTime;
      uniform float uDpr;
      varying vec2 vUv;
      float hash(float n) { return fract(sin(n) * 43758.5453); }
      float peak(vec3 c) { return max(c.r, max(c.g, c.b)); }
      void main() {
        vec2 uv = vUv;
        float tick = floor(uTime * 10.0);
        float band = floor(uv.y * 30.0);
        float glitch = step(0.94, hash(tick * 1.7));
        uv.x += glitch * step(0.65, hash(band * 3.1 + tick)) * (hash(band + tick * 5.3) - 0.5) * 0.06;
        float split = (0.0012 + glitch * 0.005);

        vec3 c = texture2D(tDiffuse, uv).rgb;
        float lum = peak(c);
        float red = smoothstep(0.15, 0.55, (c.r - max(c.g, c.b)) / (lum + 1e-4));
        vec3 cyan = vec3(0.25, 0.95, 1.0), pink = vec3(1.0, 0.35, 0.85);
        vec3 col = mix(cyan, pink, red) * lum * 1.3;
        col += vec3(1.0, 0.2, 0.6) * peak(texture2D(tDiffuse, uv + vec2(split, 0.0)).rgb) * 0.25;
        col += vec3(0.2, 0.6, 1.0) * peak(texture2D(tDiffuse, uv - vec2(split, 0.0)).rgb) * 0.25;

        float scan = 0.7 + 0.3 * sin(gl_FragCoord.y * 3.14159 / (1.5 * uDpr));
        float d = vUv.y - (1.0 - fract(uTime * 0.12));
        float bar = exp(-d * d * 900.0);
        float flick = 0.92 + 0.08 * hash(floor(uTime * 24.0));
        col = col * scan * flick * (1.0 + 0.8 * bar) + cyan * bar * 0.03;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  pass.enabled = false;
  return pass;
}
