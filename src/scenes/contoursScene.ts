import * as THREE from 'three';
import type { SceneModule, SceneRenderContext } from '../types';
import { FULLSCREEN_VERT, NOISE_GLSL } from './shaderUtils';

const CONTOURS_FRAG = /* glsl */ `
  precision highp float;

  varying vec2 vUv;

  uniform float uTime;
  uniform vec2 uResolution;
  uniform float uDensity;
  uniform float uScale;
  uniform float uColorDrift;
  uniform vec3 uBg;
  uniform vec3 uPrimary;
  uniform vec3 uSecondary;
  uniform vec3 uAccent;
  uniform vec4 uAudio;

  ${NOISE_GLSL}

  float terrainHeight(vec2 p, float t) {
    float n1 = snoise(vec3(p * 0.85, t * 0.12));
    float n2 = snoise(vec3(p * 1.75 + vec2(3.1, -1.9), t * 0.16 + 10.0)) * 0.45;
    float n3 = snoise(vec3(p * 3.4 - vec2(2.4, 5.1), t * 0.22 + 25.0)) * 0.18;
    return n1 + n2 + n3;
  }

  void main() {
    vec2 uv = (gl_FragCoord.xy - 0.5 * uResolution) / min(uResolution.x, uResolution.y);
    float t = uTime * 0.35;
    float zoom = mix(2.4, 0.75, (uScale - 0.4) / 1.6);

    vec2 drift = vec2(t * 0.08, sin(t * 0.15) * 0.12);
    vec2 p = uv * zoom + drift;

    float h = terrainHeight(p, t);
    float elevation = h * 0.5 + 0.5;

    // Band count driven by density
    float bands = mix(7.0, 24.0, uDensity);
    float scaled = elevation * bands;

    // Screen-space derivative anti-aliased contour lines
    float fw = max(fwidth(scaled), 0.0005);
    float lineDist = abs(fract(scaled - 0.5) - 0.5) / fw;
    float minorLine = 1.0 - smoothstep(0.65, 1.85, lineDist);

    // Every 4th contour is a bolder index line
    float majorScaled = scaled * 0.25;
    float majorFw = max(fwidth(majorScaled), 0.0005);
    float majorDist = abs(fract(majorScaled - 0.5) - 0.5) / majorFw;
    float majorLine = 1.0 - smoothstep(0.9, 2.3, majorDist);

    // Soft glow halo around index contours
    float majorGlow = exp(-majorDist * 0.22) * 0.32;

    float driftAngle = uColorDrift * (sin(t * 0.35 + elevation * 3.0) * 0.9 + t * 0.12);
    vec3 cPrimary = max(hueShift(uPrimary, driftAngle), 0.0);
    vec3 cSecondary = max(hueShift(uSecondary, -driftAngle * 0.6), 0.0);
    vec3 cAccent = max(hueShift(uAccent, driftAngle * 0.4), 0.0);

    // Subtle elevation fill tint
    vec3 topoFill = mix(uBg, mix(cSecondary, cPrimary, smoothstep(0.15, 0.85, elevation)) * 0.18, smoothstep(0.1, 0.95, elevation));
    vec3 lineCol = mix(cSecondary, cPrimary, smoothstep(0.2, 0.85, elevation));

    vec3 col = topoFill;
    col += lineCol * minorLine * (0.48 + uAudio.x * 0.2);
    col += mix(cPrimary, cAccent, 0.65) * majorLine * 0.85;
    col += cAccent * majorGlow;

    // Soft radial vignette
    float vig = smoothstep(1.38, 0.22, length(uv));
    col = mix(uBg * 0.9, col, 0.3 + 0.7 * vig);

    gl_FragColor = vec4(col, 1.0);
  }
`;

export class ContoursScene implements SceneModule {
  readonly id = 'contours' as const;
  readonly name = 'Contours';
  readonly subtitle = 'Topographic elevation lines';

  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private material!: THREE.ShaderMaterial;
  private mesh!: THREE.Mesh;

  init(): void {
    const geometry = new THREE.PlaneGeometry(2, 2);
    this.material = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: CONTOURS_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uResolution: { value: new THREE.Vector2(1, 1) },
        uDensity: { value: 0.65 },
        uScale: { value: 1.0 },
        uColorDrift: { value: 0.35 },
        uBg: { value: new THREE.Color('#04070e') },
        uPrimary: { value: new THREE.Color('#22d3ee') },
        uSecondary: { value: new THREE.Color('#6366f1') },
        uAccent: { value: new THREE.Color('#34d399') },
        uAudio: { value: new THREE.Vector4(0, 0, 0, 0) },
      },
      depthTest: false,
      depthWrite: false,
    });
    this.mesh = new THREE.Mesh(geometry, this.material);
    this.scene.add(this.mesh);
  }

  resize(width: number, height: number, dpr: number): void {
    this.material.uniforms.uResolution.value.set(width * dpr, height * dpr);
  }

  render(
    renderer: THREE.WebGLRenderer,
    target: THREE.WebGLRenderTarget | null,
    ctx: SceneRenderContext,
  ): void {
    const u = this.material.uniforms;
    u.uTime.value = ctx.time;
    u.uResolution.value.set(ctx.width * ctx.dpr, ctx.height * ctx.dpr);
    u.uDensity.value = ctx.params.density;
    u.uScale.value = ctx.params.scale;
    u.uColorDrift.value = ctx.params.colorDrift;
    u.uBg.value.copy(ctx.colors.bg);
    u.uPrimary.value.copy(ctx.colors.primary);
    u.uSecondary.value.copy(ctx.colors.secondary);
    u.uAccent.value.copy(ctx.colors.accent);
    u.uAudio.value.set(ctx.audio.energy, ctx.audio.bass, ctx.audio.mid, ctx.audio.treble);

    renderer.setRenderTarget(target);
    renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
