import * as THREE from 'three';
import { getPalette } from '../palettes';
import { createScenes, SCENE_ORDER } from '../scenes';
import { FULLSCREEN_VERT } from '../scenes/shaderUtils';
import type {
  AppState,
  AudioModulation,
  InterpolatedColors,
  SceneId,
  SceneModule,
  SceneRenderContext,
} from '../types';

const CROSSFADE_FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D uTexA;
  uniform sampler2D uTexB;
  uniform float uMix;

  void main() {
    vec4 a = texture2D(uTexA, vUv);
    vec4 b = texture2D(uTexB, vUv);
    gl_FragColor = mix(a, b, uMix);
  }
`;

const CROSSFADE_DURATION_SEC = 1.4;
const AUTO_CYCLE_INTERVAL_SEC = 45;

export class VisualizerEngine {
  private renderer: THREE.WebGLRenderer;
  private scenes: Map<SceneId, SceneModule>;
  private activeSceneId: SceneId;
  private previousSceneId: SceneId | null = null;

  private rtA: THREE.WebGLRenderTarget;
  private rtB: THREE.WebGLRenderTarget;
  private compositeScene = new THREE.Scene();
  private compositeCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private compositeMaterial: THREE.ShaderMaterial;
  private compositeMesh: THREE.Mesh;

  private state: AppState;
  private onSceneAutoCycle?: (nextScene: SceneId) => void;

  private currentColors: InterpolatedColors;
  private targetColors: InterpolatedColors;

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private simTime = 0;
  private transitionProgress = 1;
  private autoCycleTimer = 0;
  private width = 1;
  private height = 1;
  private dpr = 1;

  // Reserved audio modulation payload (zeros in v1)
  private audioModulation: AudioModulation = {
    energy: 0,
    bass: 0,
    mid: 0,
    treble: 0,
  };

  constructor(
    canvas: HTMLCanvasElement,
    initialState: AppState,
    onSceneAutoCycle?: (nextScene: SceneId) => void,
  ) {
    this.state = structuredClone(initialState);
    this.activeSceneId = initialState.scene;
    this.onSceneAutoCycle = onSceneAutoCycle;

    // Request WebGL2 explicitly with graceful fallback
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: true,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
    });

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      context: gl ?? undefined,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setClearColor('#04070e', 1);

    const rtOptions: THREE.RenderTargetOptions = {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      depthBuffer: false,
      stencilBuffer: false,
    };
    this.rtA = new THREE.WebGLRenderTarget(1, 1, rtOptions);
    this.rtB = new THREE.WebGLRenderTarget(1, 1, rtOptions);

    this.compositeMaterial = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: CROSSFADE_FRAG,
      uniforms: {
        uTexA: { value: this.rtA.texture },
        uTexB: { value: this.rtB.texture },
        uMix: { value: 1.0 },
      },
      depthTest: false,
      depthWrite: false,
    });
    this.compositeMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      this.compositeMaterial,
    );
    this.compositeScene.add(this.compositeMesh);

    const palette = getPalette(initialState.palette);
    this.currentColors = {
      bg: new THREE.Color(palette.bg),
      primary: new THREE.Color(palette.primary),
      secondary: new THREE.Color(palette.secondary),
      accent: new THREE.Color(palette.accent),
    };
    this.targetColors = {
      bg: new THREE.Color(palette.bg),
      primary: new THREE.Color(palette.primary),
      secondary: new THREE.Color(palette.secondary),
      accent: new THREE.Color(palette.accent),
    };

    this.scenes = createScenes();
    for (const scene of this.scenes.values()) {
      scene.init(this.renderer);
    }

    this.resize();
    window.addEventListener('resize', this.handleResize);
  }

  getSceneList(): SceneModule[] {
    return SCENE_ORDER.map((id) => this.scenes.get(id)!);
  }

  updateState(next: AppState): void {
    const prevScene = this.state.scene;
    const prevPalette = this.state.palette;

    this.state = structuredClone(next);

    if (next.scene !== prevScene) {
      this.previousSceneId = this.activeSceneId;
      this.activeSceneId = next.scene;
      this.transitionProgress = 0;
      this.autoCycleTimer = 0;
    }

    if (next.palette !== prevPalette) {
      const palette = getPalette(next.palette);
      this.targetColors.bg.set(palette.bg);
      this.targetColors.primary.set(palette.primary);
      this.targetColors.secondary.set(palette.secondary);
      this.targetColors.accent.set(palette.accent);
    }
  }

  setAudioModulation(audio: AudioModulation): void {
    this.audioModulation = audio;
  }

  start(): void {
    if (this.rafId !== null) return;
    this.lastTimestamp = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  stop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private handleResize = (): void => {
    this.resize();
  };

  resize(): void {
    this.width = Math.max(window.innerWidth, 1);
    this.height = Math.max(window.innerHeight, 1);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(this.width, this.height, false);

    const rtW = Math.max(Math.floor(this.width * this.dpr), 1);
    const rtH = Math.max(Math.floor(this.height * this.dpr), 1);
    this.rtA.setSize(rtW, rtH);
    this.rtB.setSize(rtW, rtH);

    for (const scene of this.scenes.values()) {
      scene.resize(this.width, this.height, this.dpr);
    }
  }

  private loop = (now: number): void => {
    this.rafId = requestAnimationFrame(this.loop);

    const rawDelta = Math.min((now - this.lastTimestamp) / 1000, 0.1);
    this.lastTimestamp = now;

    // Smooth palette color transitions even while paused
    const colorLerp = 1 - Math.exp(-rawDelta * 3.2);
    this.currentColors.bg.lerp(this.targetColors.bg, colorLerp);
    this.currentColors.primary.lerp(this.targetColors.primary, colorLerp);
    this.currentColors.secondary.lerp(this.targetColors.secondary, colorLerp);
    this.currentColors.accent.lerp(this.targetColors.accent, colorLerp);

    if (!this.state.paused) {
      this.simTime += rawDelta * this.state.params.speed;

      if (this.state.autoCycle) {
        this.autoCycleTimer += rawDelta;
        if (this.autoCycleTimer >= AUTO_CYCLE_INTERVAL_SEC) {
          this.autoCycleTimer = 0;
          const idx = SCENE_ORDER.indexOf(this.activeSceneId);
          const nextId = SCENE_ORDER[(idx + 1) % SCENE_ORDER.length];
          this.onSceneAutoCycle?.(nextId);
        }
      }
    }

    if (this.transitionProgress < 1) {
      this.transitionProgress = Math.min(
        1,
        this.transitionProgress + rawDelta / CROSSFADE_DURATION_SEC,
      );
      if (this.transitionProgress >= 1) {
        this.previousSceneId = null;
      }
    }

    const ctx: SceneRenderContext = {
      time: this.simTime,
      delta: rawDelta,
      width: this.width,
      height: this.height,
      dpr: this.dpr,
      params: this.state.params,
      colors: this.currentColors,
      audio: this.audioModulation,
    };

    const activeScene = this.scenes.get(this.activeSceneId)!;

    if (this.previousSceneId && this.transitionProgress < 1) {
      const prevScene = this.scenes.get(this.previousSceneId)!;
      prevScene.render(this.renderer, this.rtA, ctx);
      activeScene.render(this.renderer, this.rtB, ctx);

      // Smoothstep easing for liquid crossfade
      const t = this.transitionProgress;
      const eased = t * t * (3 - 2 * t);
      this.compositeMaterial.uniforms.uMix.value = eased;

      this.renderer.setRenderTarget(null);
      this.renderer.render(this.compositeScene, this.compositeCamera);
    } else {
      activeScene.render(this.renderer, null, ctx);
    }
  };

  dispose(): void {
    this.stop();
    window.removeEventListener('resize', this.handleResize);
    for (const scene of this.scenes.values()) {
      scene.dispose();
    }
    this.rtA.dispose();
    this.rtB.dispose();
    this.compositeMesh.geometry.dispose();
    this.compositeMaterial.dispose();
    this.renderer.dispose();
  }
}
