import * as THREE from 'three';
import type { SceneModule, SceneRenderContext } from '../types';
import { NOISE_GLSL } from './shaderUtils';

const PARTICLES_VERT = /* glsl */ `
  attribute float aSeed;

  uniform float uTime;
  uniform float uScale;
  uniform float uDpr;
  uniform float uColorDrift;
  uniform vec4 uAudio;

  varying float vElevation;
  varying float vFog;
  varying float vSeed;

  ${NOISE_GLSL}

  void main() {
    float t = uTime * 0.24;
    vec3 pos = position;

    // Gentle forward drift across an infinite noise field
    vec2 samplePos = pos.xz * (0.22 / max(uScale, 0.35)) + vec2(0.0, -t * 0.7);
    float n1 = snoise(vec3(samplePos, t * 0.18));
    float n2 = snoise(vec3(samplePos * 2.1 + vec2(4.2, -1.7), t * 0.26 + 5.0)) * 0.45;
    float elevation = (n1 + n2) * (1.25 + uAudio.x * 0.45);

    pos.y = elevation * 0.95;
    pos.x += sin(t * 0.6 + aSeed * 6.28318) * 0.08;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    float dist = max(-mvPosition.z, 0.5);

    // Perspective-scaled particle size, crisp on Retina
    float baseSize = mix(22.0, 40.0, smoothstep(-0.7, 1.1, elevation));
    gl_PointSize = clamp((baseSize * uDpr) / dist, 2.2, 28.0);

    vElevation = smoothstep(-1.0, 1.05, elevation);
    vFog = smoothstep(16.0, 2.0, dist);
    vSeed = aSeed;

    gl_Position = projectionMatrix * mvPosition;
  }
`;

const PARTICLES_FRAG = /* glsl */ `
  precision highp float;

  varying float vElevation;
  varying float vFog;
  varying float vSeed;

  uniform float uTime;
  uniform float uColorDrift;
  uniform vec3 uPrimary;
  uniform vec3 uSecondary;
  uniform vec3 uAccent;

  ${NOISE_GLSL}

  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float r = length(c);
    if (r > 0.5) discard;

    float soft = pow(1.0 - r * 2.0, 1.9);

    float driftAngle = uColorDrift * (sin(uTime * 0.22 + vElevation * 2.6) * 0.85 + uTime * 0.12);
    vec3 cPrimary = max(hueShift(uPrimary, driftAngle), 0.0);
    vec3 cSecondary = max(hueShift(uSecondary, -driftAngle * 0.6), 0.0);
    vec3 cAccent = max(hueShift(uAccent, driftAngle * 0.45), 0.0);

    vec3 col = mix(cSecondary, cPrimary, vElevation);
    col = mix(col, cAccent, smoothstep(0.62, 0.98, vElevation));

    float twinkle = 0.85 + 0.15 * sin(uTime * 1.4 + vSeed * 30.0);
    float alpha = soft * vFog * twinkle * (0.55 + 0.55 * vElevation);

    gl_FragColor = vec4(col * alpha * 1.35, alpha);
  }
`;

const GRID_X = 128;
const GRID_Z = 128;
const TOTAL_POINTS = GRID_X * GRID_Z;

export class ParticleTerrainScene implements SceneModule {
  readonly id = 'particles' as const;
  readonly name = 'Particle Terrain';
  readonly subtitle = 'Drifting 3D noise field';

  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(52, 1, 0.1, 40);
  private material!: THREE.ShaderMaterial;
  private points!: THREE.Points;

  init(): void {
    this.camera.position.set(0, 2.9, 7.6);
    this.camera.lookAt(0, -0.35, -1.5);

    // Shuffle indices so reducing drawRange via density thins particles uniformly
    const order = new Uint32Array(TOTAL_POINTS);
    for (let i = 0; i < TOTAL_POINTS; i++) order[i] = i;
    let seed = 1337;
    for (let i = TOTAL_POINTS - 1; i > 0; i--) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const j = seed % (i + 1);
      const tmp = order[i];
      order[i] = order[j];
      order[j] = tmp;
    }

    const positions = new Float32Array(TOTAL_POINTS * 3);
    const seeds = new Float32Array(TOTAL_POINTS);

    const spanX = 18;
    const spanZ = 16;

    for (let k = 0; k < TOTAL_POINTS; k++) {
      const idx = order[k];
      const ix = idx % GRID_X;
      const iz = Math.floor(idx / GRID_X);

      const u = ix / (GRID_X - 1) - 0.5;
      const v = iz / (GRID_Z - 1) - 0.5;

      // Slight jitter to remove rigid aliasing patterns
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const jx = ((seed & 0xffff) / 0xffff - 0.5) * (spanX / GRID_X) * 0.7;
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const jz = ((seed & 0xffff) / 0xffff - 0.5) * (spanZ / GRID_Z) * 0.7;

      positions[k * 3] = u * spanX + jx;
      positions[k * 3 + 1] = 0;
      positions[k * 3 + 2] = v * spanZ + jz - 1.2;
      seeds[k] = (seed & 0xffff) / 0xffff;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));

    this.material = new THREE.ShaderMaterial({
      vertexShader: PARTICLES_VERT,
      fragmentShader: PARTICLES_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uScale: { value: 1.0 },
        uDpr: { value: 1.0 },
        uColorDrift: { value: 0.35 },
        uPrimary: { value: new THREE.Color('#22d3ee') },
        uSecondary: { value: new THREE.Color('#6366f1') },
        uAccent: { value: new THREE.Color('#34d399') },
        uAudio: { value: new THREE.Vector4(0, 0, 0, 0) },
      },
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.points = new THREE.Points(geometry, this.material);
    this.points.frustumCulled = false;
    this.scene.add(this.points);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
  }

  render(
    renderer: THREE.WebGLRenderer,
    target: THREE.WebGLRenderTarget | null,
    ctx: SceneRenderContext,
  ): void {
    // Gentle meditative camera sway
    const sway = ctx.time * 0.12;
    this.camera.position.x = Math.sin(sway) * 0.9;
    this.camera.position.y = 2.75 + Math.cos(sway * 0.7) * 0.35;
    this.camera.lookAt(0, -0.35, -1.5);

    const activeCount = Math.floor(
      TOTAL_POINTS * (0.22 + 0.78 * ctx.params.density),
    );
    this.points.geometry.setDrawRange(0, activeCount);

    const u = this.material.uniforms;
    u.uTime.value = ctx.time;
    u.uScale.value = ctx.params.scale;
    u.uDpr.value = ctx.dpr;
    u.uColorDrift.value = ctx.params.colorDrift;
    u.uPrimary.value.copy(ctx.colors.primary);
    u.uSecondary.value.copy(ctx.colors.secondary);
    u.uAccent.value.copy(ctx.colors.accent);
    u.uAudio.value.set(ctx.audio.energy, ctx.audio.bass, ctx.audio.mid, ctx.audio.treble);

    renderer.setRenderTarget(target);
    renderer.setClearColor(ctx.colors.bg, 1);
    renderer.clear();
    renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.points.geometry.dispose();
    this.material.dispose();
  }
}
