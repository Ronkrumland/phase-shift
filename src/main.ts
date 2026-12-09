import './ui/styles.css';
import { VisualizerEngine } from './engine/VisualizerEngine';
import { registerServiceWorker } from './pwa/registerSW';
import { WakeLockManager } from './pwa/wakeLock';
import { loadState, saveState } from './storage';
import type { AppState, SceneId } from './types';
import { ControlsUI } from './ui/controls';

function bootstrap(): void {
  const canvas = document.getElementById('visualizer-canvas') as HTMLCanvasElement | null;
  const uiRoot = document.getElementById('ui-root');
  if (!canvas || !uiRoot) return;

  let state: AppState = loadState();
  let controls: ControlsUI | null = null;

  const wakeLock = new WakeLockManager((status) => {
    controls?.setWakeLockStatus(status);
  });

  const applyState = (next: AppState): void => {
    const wakeLockChanged = next.wakeLockEnabled !== state.wakeLockEnabled;
    state = next;
    engine.updateState(state);
    controls?.setState(state);
    saveState(state);

    if (wakeLockChanged) {
      void wakeLock.setEnabled(state.wakeLockEnabled);
    }
  };

  const handleAutoCycle = (nextScene: SceneId): void => {
    applyState({ ...state, scene: nextScene });
  };

  const engine = new VisualizerEngine(canvas, state, handleAutoCycle);
  controls = new ControlsUI(uiRoot, engine.getSceneList(), state, {
    onStateChange: applyState,
  });

  controls.setWakeLockStatus(wakeLock.getStatus());
  void wakeLock.setEnabled(state.wakeLockEnabled);

  engine.start();
  registerServiceWorker();
}

bootstrap();
