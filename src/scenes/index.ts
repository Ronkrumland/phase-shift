import { AuroraScene } from './auroraScene';
import { ContoursScene } from './contoursScene';
import { LissajousScene } from './lissajousScene';
import { ParticleTerrainScene } from './particleTerrainScene';
import type { SceneId, SceneModule } from '../types';

export const SCENE_ORDER: readonly SceneId[] = [
  'aurora',
  'lissajous',
  'particles',
  'contours',
];

export function createScenes(): Map<SceneId, SceneModule> {
  const list: SceneModule[] = [
    new AuroraScene(),
    new LissajousScene(),
    new ParticleTerrainScene(),
    new ContoursScene(),
  ];
  return new Map(list.map((scene) => [scene.id, scene]));
}
