import { PALETTES } from './palettes';
import type { AppState, PaletteId, SceneId } from './types';

const STORAGE_KEY = 'phase-shift:v1:state';

const VALID_SCENES: readonly SceneId[] = [
  'lissajous',
  'aurora',
  'particles',
  'contours',
];

const VALID_PALETTES = new Set<PaletteId>(PALETTES.map((p) => p.id));

export const DEFAULT_STATE: AppState = {
  scene: 'aurora',
  palette: 'midnight-aurora',
  params: {
    speed: 1.0,
    density: 0.65,
    scale: 1.0,
    colorDrift: 0.35,
  },
  paused: false,
  autoCycle: false,
  wakeLockEnabled: true,
};

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, value));
}

export function loadState(): AppState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_STATE);

    const parsed = JSON.parse(raw) as Partial<AppState>;
    const scene = VALID_SCENES.includes(parsed.scene as SceneId)
      ? (parsed.scene as SceneId)
      : DEFAULT_STATE.scene;

    const palette = VALID_PALETTES.has(parsed.palette as PaletteId)
      ? (parsed.palette as PaletteId)
      : DEFAULT_STATE.palette;

    const rawParams = parsed.params ?? DEFAULT_STATE.params;

    return {
      scene,
      palette,
      params: {
        speed: clamp(rawParams.speed, 0.1, 2.5, DEFAULT_STATE.params.speed),
        density: clamp(rawParams.density, 0.2, 1.0, DEFAULT_STATE.params.density),
        scale: clamp(rawParams.scale, 0.4, 2.0, DEFAULT_STATE.params.scale),
        colorDrift: clamp(rawParams.colorDrift, 0.0, 1.0, DEFAULT_STATE.params.colorDrift),
      },
      paused: typeof parsed.paused === 'boolean' ? parsed.paused : DEFAULT_STATE.paused,
      autoCycle:
        typeof parsed.autoCycle === 'boolean' ? parsed.autoCycle : DEFAULT_STATE.autoCycle,
      wakeLockEnabled:
        typeof parsed.wakeLockEnabled === 'boolean'
          ? parsed.wakeLockEnabled
          : DEFAULT_STATE.wakeLockEnabled,
    };
  } catch {
    return structuredClone(DEFAULT_STATE);
  }
}

export function saveState(state: AppState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private-mode restrictions.
  }
}
