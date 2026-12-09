import * as THREE from 'three';
import type { SceneModule, SceneRenderContext } from '../types';
import { FULLSCREEN_VERT, NOISE_GLSL } from './shaderUtils';

const AURORA_FRAG = /* glsl */ `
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

  float fbm(vec3 p, float detail) {
    float value = 0.0;
    float amp = 0.5;
    float freq = 1.0;
    for (int i = 0; i < 5; i++) {
      float weight = smoothstep(float(i) - 0.5, float(i) + 0.5, detail);
      value += amp * weight * snoise(p * freq);
      freq *= 2.02;
      amp *= 0.5;
    }
    return value;
  }

  void main() {
    vec2 uv = (gl_FragCoord.xy - 0.5 * uResolution) / min(uResolution.x, uResolution.y);
    float t = uTime * 0.14;
    float zoom = mix(1.45, 0.55, (uScale - 0.4) / 1.6);
    vec2 p = uv * zoom;

    float detail = mix(2.2, 5.0, uDensity);
    float energy = 1.0 + uAudio.x * 0.35;

    // Domain warping for silky organic aurora curtains
    vec2 q = vec2(
      fbm(vec3(p * 1.15, t * 0.8), detail),
      fbm(vec3(p * 1.15 + vec2(4.2, -2.7), t * 0.75), detail)
    );

    vec2 r = vec2(
      fbm(vec3(p * 1.35 + 1.6 * q + vec2(1.7, 9.2), t * 0.65), detail),
      fbm(vec3(p * 1.35 + 1.6 * q + vec2(8.3, 2.8), t * 0.6), detail)
    );

    float f = fbm(vec3(p * 1.2 + 1.9 * r, t * 0.5), detail);

    // Flowing ribbon curtains
    float curtain1 = exp(-abs(uv.y * 1.35 + f * 0.85 + q.x * 0.45) * mix(2.6, 1.4, uDensity));
    float curtain2 = exp(-abs(uv.y * 1.1 - r.y * 0.75 + sin(uv.x * 1.6 + t * 2.0) * 0.25) * 2.2);
    float field = clamp(0.5 + 0.5 * f, 0.0, 1.0);

    float driftAngle = uColorDrift * (sin(t * 0.9 + field * 2.4) * 1.1 + t * 0.35);
    vec3 cPrimary = max(hueShift(uPrimary, driftAngle), 0.0);
    vec3 cSecondary = max(hueShift(uSecondary, -driftAngle * 0.7), 0.0);
    vec3 cAccent = max(hueShift(uAccent, driftAngle * 0.5), 0.0);

    vec3 col = uBg;
    col = mix(col, cSecondary * 0.75, smoothstep(0.15, 0.85, field) * 0.75);
    col += cPrimary * curtain1 * (0.65 + 0.45 * clamp(q.y + 0.5, 0.0, 1.0)) * energy;
    col += cAccent * curtain2 * (0.38 + 0.35 * smoothstep(0.2, 0.9, r.x + 0.5)) * energy;

    // Subtle luminous core along intersecting folds
    float fold = pow(clamp(curtain1 * curtain2 * 1.9, 0.0, 1.0), 1.6);
    col += mix(cPrimary, cAccent, 0.5) * fold * 0.65;

    // Soft OLED-friendly vignette
    float dist = length(uv);
    float vignette = smoothstep(1.35, 0.2, dist);
    col = mix(uBg * 0.85, col, 0.28 + 0.72 * vignette);

    // Gentle filmic compression to avoid harsh clipping
    col = col / (1.0 + col * 0.28);

    gl_FragColor = vec4(col, 1.0);
  }
`;

export class AuroraScene implements SceneModule {
  readonly id = 'aurora' as const;
  readonly name = 'Aurora';
  readonly subtitle = 'Slow-shifting color fields';

  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private material!: THREE.ShaderMaterial;
  private mesh!: THREE.Mesh;

  init(): void {
    const geometry = new THREE.PlaneGeometry(2, 2);
    this.material = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: AURORA_FRAG,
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
