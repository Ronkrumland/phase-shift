import * as THREE from 'three';
import type { SceneModule, SceneRenderContext } from '../types';
import { FULLSCREEN_VERT, NOISE_GLSL } from './shaderUtils';

const BG_FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform vec3 uBg;
  uniform vec3 uPrimary;
  uniform vec3 uSecondary;

  void main() {
    vec2 centered = vUv - 0.5;
    float d = length(centered);
    vec3 glow = mix(uSecondary, uPrimary, 0.4) * exp(-d * 3.8) * 0.1;
    vec3 col = uBg + glow;
    gl_FragColor = vec4(col, 1.0);
  }
`;

const RIBBON_VERT = /* glsl */ `
  attribute float aT;
  attribute float aSide;
  attribute float aRibbon;

  uniform float uTime;
  uniform float uScale;
  uniform float uDensity;
  uniform float uAspect;
  uniform vec4 uAudio;

  varying float vSide;
  varying float vT;
  varying float vRibbon;
  varying float vDepth;

  vec3 lissajousPoint(float s, float ribbonIdx, float t) {
    // Slowly morphing harmonic frequencies for rich phase-shifted figures
    float morph = t * 0.14;
    float freqX = 3.0 + sin(morph * 0.43) * 0.5;
    float freqY = 2.0 + cos(morph * 0.37) * 0.5;
    float freqZ = 4.0 + sin(morph * 0.29 + 1.2) * 0.5;

    float phaseOffset = ribbonIdx * 0.28;
    float ampScale = (1.0 - ribbonIdx * 0.045) * (1.0 + uAudio.x * 0.18);

    float angle = s * 6.28318530718;
    float x = sin(angle * freqX + t * 0.45 + phaseOffset) * 1.35 * ampScale;
    float y = sin(angle * freqY + t * 0.34 - phaseOffset * 0.8 + 1.1) * 1.05 * ampScale;
    float z = cos(angle * freqZ + t * 0.28 + phaseOffset * 1.15) * 0.9 * ampScale;

    // Gentle 3D orbital rotation
    float rotY = t * 0.16 + ribbonIdx * 0.11;
    float rotX = sin(t * 0.11) * 0.35;
    float cy = cos(rotY), sy = sin(rotY);
    float cx = cos(rotX), sx = sin(rotX);

    vec3 p = vec3(x * cy - z * sy, y, x * sy + z * cy);
    p = vec3(p.x, p.y * cx - p.z * sx, p.y * sx + p.z * cx);

    return p * uScale * 0.72;
  }

  void main() {
    float t = uTime;
    float eps = 0.0025;

    vec3 pos = lissajousPoint(aT, aRibbon, t);
    vec3 nextPos = lissajousPoint(aT + eps, aRibbon, t);

    vec4 clipPos = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
    vec4 clipNext = projectionMatrix * modelViewMatrix * vec4(nextPos, 1.0);

    vec2 ndcPos = clipPos.xy / clipPos.w;
    vec2 ndcNext = clipNext.xy / clipNext.w;

    vec2 dir = ndcNext - ndcPos;
    dir.x *= uAspect;
    float len = max(length(dir), 0.0001);
    dir /= len;

    vec2 normal = vec2(-dir.y / uAspect, dir.x);

    // Ribbon half-width in NDC (wider phosphor halo on frontmost ribbons)
    float width = mix(0.028, 0.015, clamp(aRibbon / 9.0, 0.0, 1.0));
    clipPos.xy += normal * aSide * width * clipPos.w;

    vSide = aSide;
    vT = aT;
    vRibbon = aRibbon;
    vDepth = pos.z;

    gl_Position = clipPos;
  }
`;

const RIBBON_FRAG = /* glsl */ `
  precision highp float;

  varying float vSide;
  varying float vT;
  varying float vRibbon;
  varying float vDepth;

  uniform float uTime;
  uniform float uColorDrift;
  uniform float uActiveRibbons;
  uniform vec3 uPrimary;
  uniform vec3 uSecondary;
  uniform vec3 uAccent;

  ${NOISE_GLSL}

  void main() {
    // Smoothly hide ribbons above current density count
    float ribbonFade = 1.0 - smoothstep(uActiveRibbons - 1.0, uActiveRibbons, vRibbon);
    if (ribbonFade <= 0.001) discard;

    float d = abs(vSide);
    // Crisp oscilloscope core + soft Gaussian phosphor halo
    float core = exp(-d * d * 26.0);
    float halo = exp(-d * d * 4.5) * 0.42;
    float beam = core + halo;

    // Traveling light pulse along the waveform
    float pulse = 0.72 + 0.28 * sin(vT * 12.56637 - uTime * 1.6 + vRibbon * 0.9);

    float driftAngle = uColorDrift * (sin(uTime * 0.25 + vT * 3.14) * 0.9 + uTime * 0.14);
    vec3 cPrimary = max(hueShift(uPrimary, driftAngle), 0.0);
    vec3 cSecondary = max(hueShift(uSecondary, -driftAngle * 0.65), 0.0);
    vec3 cAccent = max(hueShift(uAccent, driftAngle * 0.45), 0.0);

    float mixFactor = 0.5 + 0.5 * sin(vT * 6.28318 + vRibbon * 0.55);
    vec3 col = mix(cSecondary, cPrimary, mixFactor);
    col = mix(col, cAccent, core * 0.65);

    float depthFade = smoothstep(-1.6, 1.2, vDepth) * 0.65 + 0.35;
    float alpha = beam * pulse * depthFade * ribbonFade * 0.68;

    gl_FragColor = vec4(col * alpha, alpha);
  }
`;

const MAX_RIBBONS = 9;
const SEGMENTS = 260;

export class LissajousScene implements SceneModule {
  readonly id = 'lissajous' as const;
  readonly name = 'Lissajous';
  readonly subtitle = 'Harmonic oscilloscope waveforms';

  private bgScene = new THREE.Scene();
  private bgCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private bgMaterial!: THREE.ShaderMaterial;
  private bgMesh!: THREE.Mesh;

  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(45, 1, 0.1, 20);
  private ribbonMaterial!: THREE.ShaderMaterial;
  private ribbonMesh!: THREE.Mesh;

  init(): void {
    this.camera.position.set(0, 0, 4.2);

    this.bgMaterial = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: BG_FRAG,
      uniforms: {
        uBg: { value: new THREE.Color('#04070e') },
        uPrimary: { value: new THREE.Color('#22d3ee') },
        uSecondary: { value: new THREE.Color('#6366f1') },
      },
      depthTest: false,
      depthWrite: false,
    });
    this.bgMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.bgMaterial);
    this.bgScene.add(this.bgMesh);

    const geometry = this.buildRibbonGeometry();
    this.ribbonMaterial = new THREE.ShaderMaterial({
      vertexShader: RIBBON_VERT,
      fragmentShader: RIBBON_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uScale: { value: 1.0 },
        uDensity: { value: 0.65 },
        uAspect: { value: 1.0 },
        uColorDrift: { value: 0.35 },
        uActiveRibbons: { value: 6.0 },
        uPrimary: { value: new THREE.Color('#22d3ee') },
        uSecondary: { value: new THREE.Color('#6366f1') },
        uAccent: { value: new THREE.Color('#34d399') },
        uAudio: { value: new THREE.Vector4(0, 0, 0, 0) },
      },
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    this.ribbonMesh = new THREE.Mesh(geometry, this.ribbonMaterial);
    this.ribbonMesh.frustumCulled = false;
    this.scene.add(this.ribbonMesh);
  }

  private buildRibbonGeometry(): THREE.BufferGeometry {
    const vertsPerRibbon = (SEGMENTS + 1) * 2;
    const totalVerts = MAX_RIBBONS * vertsPerRibbon;
    const positions = new Float32Array(totalVerts * 3);
    const aT = new Float32Array(totalVerts);
    const aSide = new Float32Array(totalVerts);
    const aRibbon = new Float32Array(totalVerts);
    const indices: number[] = [];

    let vOffset = 0;
    for (let r = 0; r < MAX_RIBBONS; r++) {
      const baseVertex = vOffset;
      for (let i = 0; i <= SEGMENTS; i++) {
        const t = i / SEGMENTS;
        for (const side of [-1, 1]) {
          aT[vOffset] = t;
          aSide[vOffset] = side;
          aRibbon[vOffset] = r;
          vOffset++;
        }
      }
      for (let i = 0; i < SEGMENTS; i++) {
        const idx = baseVertex + i * 2;
        indices.push(idx, idx + 1, idx + 2);
        indices.push(idx + 2, idx + 1, idx + 3);
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aT', new THREE.BufferAttribute(aT, 1));
    geometry.setAttribute('aSide', new THREE.BufferAttribute(aSide, 1));
    geometry.setAttribute('aRibbon', new THREE.BufferAttribute(aRibbon, 1));
    geometry.setIndex(indices);
    return geometry;
  }

  resize(width: number, height: number): void {
    const aspect = width / Math.max(height, 1);
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.ribbonMaterial.uniforms.uAspect.value = aspect;
  }

  render(
    renderer: THREE.WebGLRenderer,
    target: THREE.WebGLRenderTarget | null,
    ctx: SceneRenderContext,
  ): void {
    const bgU = this.bgMaterial.uniforms;
    bgU.uBg.value.copy(ctx.colors.bg);
    bgU.uPrimary.value.copy(ctx.colors.primary);
    bgU.uSecondary.value.copy(ctx.colors.secondary);

    const u = this.ribbonMaterial.uniforms;
    u.uTime.value = ctx.time;
    u.uScale.value = ctx.params.scale;
    u.uDensity.value = ctx.params.density;
    u.uColorDrift.value = ctx.params.colorDrift;
    u.uActiveRibbons.value = 2.0 + ctx.params.density * (MAX_RIBBONS - 2.0);
    u.uPrimary.value.copy(ctx.colors.primary);
    u.uSecondary.value.copy(ctx.colors.secondary);
    u.uAccent.value.copy(ctx.colors.accent);
    u.uAudio.value.set(ctx.audio.energy, ctx.audio.bass, ctx.audio.mid, ctx.audio.treble);

    renderer.setRenderTarget(target);
    renderer.autoClear = false;
    renderer.clear();
    renderer.render(this.bgScene, this.bgCamera);
    renderer.render(this.scene, this.camera);
    renderer.autoClear = true;
  }

  dispose(): void {
    this.bgMesh.geometry.dispose();
    this.bgMaterial.dispose();
    this.ribbonMesh.geometry.dispose();
    this.ribbonMaterial.dispose();
  }
}
