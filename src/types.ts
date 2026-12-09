import type * as THREE from 'three';

export type SceneId = 'lissajous' | 'aurora' | 'particles' | 'contours';

export type PaletteId =
  | 'midnight-aurora'
  | 'phosphor'
  | 'warm-dusk'
  | 'monochrome'
  | 'solar-vivid'
  | 'electric-prism';

export type MoodCategory = 'calm' | 'vivid';

export interface Palette {
  id: PaletteId;
  name: string;
  mood: MoodCategory;
  bg: string;
  primary: string;
  secondary: string;
  accent: string;
}

export interface VisualizerParams {
  speed: number;
  density: number;
  scale: number;
  colorDrift: number;
}

/**
 * Reserved modulation payload for future Web Audio API AnalyserNode integration.
 * All values remain 0.0 in purely generative mode.
 */
export interface AudioModulation {
  energy: number;
  bass: number;
  mid: number;
  treble: number;
}

export interface AppState {
  scene: SceneId;
  palette: PaletteId;
  params: VisualizerParams;
  paused: boolean;
  autoCycle: boolean;
  wakeLockEnabled: boolean;
}

export interface InterpolatedColors {
  bg: THREE.Color;
  primary: THREE.Color;
  secondary: THREE.Color;
  accent: THREE.Color;
}

export interface SceneRenderContext {
  time: number;
  delta: number;
  width: number;
  height: number;
  dpr: number;
  params: VisualizerParams;
  colors: InterpolatedColors;
  audio: AudioModulation;
}

export interface SceneModule {
  readonly id: SceneId;
  readonly name: string;
  readonly subtitle: string;
  init(renderer: THREE.WebGLRenderer): void;
  resize(width: number, height: number, dpr: number): void;
  render(
    renderer: THREE.WebGLRenderer,
    target: THREE.WebGLRenderTarget | null,
    ctx: SceneRenderContext,
  ): void;
  dispose(): void;
}
