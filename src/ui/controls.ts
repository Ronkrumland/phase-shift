import { PALETTES } from '../palettes';
import type { WakeLockStatus } from '../pwa/wakeLock';
import { SCENE_ORDER } from '../scenes';
import { DEFAULT_STATE } from '../storage';
import type { AppState, PaletteId, SceneId, SceneModule, VisualizerParams } from '../types';

const IDLE_HIDE_MS = 3500;

const ICONS = {
  play: `<svg viewBox="0 0 24 24"><polygon points="6 4 20 12 6 20 6 4" fill="currentColor" stroke="none"/></svg>`,
  pause: `<svg viewBox="0 0 24 24"><rect x="6" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none"/></svg>`,
  sliders: `<svg viewBox="0 0 24 24"><line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="17" x2="20" y2="17"/><circle cx="9" cy="7" r="2.5"/><circle cx="15" cy="17" r="2.5"/></svg>`,
  fullscreen: `<svg viewBox="0 0 24 24"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>`,
  exitFullscreen: `<svg viewBox="0 0 24 24"><polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><line x1="14" y1="10" x2="21" y2="3"/><line x1="3" y1="21" x2="10" y2="14"/></svg>`,
};

interface ControlsCallbacks {
  onStateChange: (next: AppState) => void;
}

export class ControlsUI {
  private root: HTMLElement;
  private scenes: SceneModule[];
  private state: AppState;
  private callbacks: ControlsCallbacks;
  private wakeLockStatus: WakeLockStatus = 'inactive';

  private drawerOpen = false;
  private manuallyHidden = false;
  private idleTimer: number | null = null;
  private isInteractingWithControls = false;

  // Cached DOM references
  private sceneLabelEl!: HTMLElement;
  private sceneButtons = new Map<SceneId, HTMLButtonElement>();
  private paletteButtons = new Map<PaletteId, HTMLButtonElement>();
  private pauseBtn!: HTMLButtonElement;
  private settingsBtn!: HTMLButtonElement;
  private fullscreenBtn!: HTMLButtonElement;
  private drawerEl!: HTMLElement;
  private autoCycleSwitch!: HTMLButtonElement;
  private wakeLockSwitch!: HTMLButtonElement;
  private wakeLockSubEl!: HTMLElement;
  private sliderInputs = new Map<keyof VisualizerParams, HTMLInputElement>();
  private sliderValues = new Map<keyof VisualizerParams, HTMLElement>();

  constructor(
    root: HTMLElement,
    scenes: SceneModule[],
    initialState: AppState,
    callbacks: ControlsCallbacks,
  ) {
    this.root = root;
    this.scenes = scenes;
    this.state = structuredClone(initialState);
    this.callbacks = callbacks;

    this.renderDOM();
    this.bindEvents();
    this.syncUI();
    this.scheduleIdleHide();
  }

  setState(next: AppState): void {
    this.state = structuredClone(next);
    this.syncUI();
  }

  setWakeLockStatus(status: WakeLockStatus): void {
    this.wakeLockStatus = status;
    this.syncWakeLockUI();
  }

  private emit(partial: Partial<AppState>): void {
    this.state = {
      ...this.state,
      ...partial,
      params: partial.params ? { ...this.state.params, ...partial.params } : this.state.params,
    };
    this.syncUI();
    this.callbacks.onStateChange(structuredClone(this.state));
  }

  private renderDOM(): void {
    const calmPalettes = PALETTES.filter((p) => p.mood === 'calm');
    const vividPalettes = PALETTES.filter((p) => p.mood === 'vivid');

    const renderPaletteButtons = (list: typeof PALETTES) =>
      list
        .map(
          (p) => `
        <button class="palette-btn" data-palette="${p.id}" type="button">
          <span class="palette-swatch" style="background: linear-gradient(135deg, ${p.primary}, ${p.secondary}, ${p.accent});"></span>
          <span class="palette-name">${p.name}</span>
        </button>
      `,
        )
        .join('');

    this.root.innerHTML = `
      <div class="hud-layer">
        <header class="hud-header">
          <span class="brand-dot" aria-hidden="true"></span>
          <span class="brand-name">phase-shift</span>
          <span class="brand-sep">/</span>
          <span class="scene-label" id="scene-label"></span>
        </header>

        <aside class="drawer" id="settings-drawer" aria-label="Visualizer controls">
          <div class="drawer-header">
            <span class="drawer-title">Controls</span>
            <button class="text-btn" id="reset-btn" type="button">Reset</button>
          </div>

          <div class="section">
            <div class="section-label"><span>Mood &amp; Palette</span></div>
            <div class="mood-group">
              <div class="mood-tag">Calm / OLED Dark</div>
              <div class="palette-grid">${renderPaletteButtons(calmPalettes)}</div>
            </div>
            <div class="mood-group">
              <div class="mood-tag">Vivid</div>
              <div class="palette-grid">${renderPaletteButtons(vividPalettes)}</div>
            </div>
          </div>

          <div class="section">
            <div class="section-label"><span>Parameters</span></div>
            ${this.sliderMarkup('speed', 'Speed', 0.1, 2.5, 0.05)}
            ${this.sliderMarkup('density', 'Density', 0.2, 1.0, 0.01)}
            ${this.sliderMarkup('scale', 'Scale', 0.4, 2.0, 0.05)}
            ${this.sliderMarkup('colorDrift', 'Color Drift', 0.0, 1.0, 0.01)}
          </div>

          <div class="section">
            <div class="toggle-row">
              <div class="toggle-info">
                <span class="toggle-title">Auto-Cycle Scenes</span>
                <span class="toggle-sub">Crossfade every 45 seconds</span>
              </div>
              <button class="switch" id="autocycle-switch" type="button" role="switch" aria-checked="false"></button>
            </div>
            <div class="toggle-row">
              <div class="toggle-info">
                <span class="toggle-title">Keep Screen Awake</span>
                <span class="toggle-sub" id="wakelock-sub">Checking support…</span>
              </div>
              <button class="switch" id="wakelock-switch" type="button" role="switch" aria-checked="false"></button>
            </div>
          </div>

          <div class="shortcuts-hint">
            <kbd>Space</kbd> Pause · <kbd>←</kbd>/<kbd>→</kbd> Scene · <kbd>1</kbd>–<kbd>4</kbd> Jump · <kbd>F</kbd> Fullscreen · <kbd>H</kbd> Hide UI
          </div>
        </aside>

        <nav class="hud-dock" aria-label="Scene switcher and quick actions">
          <div class="scene-tabs">
            ${this.scenes
              .map(
                (s) =>
                  `<button class="scene-tab" data-scene="${s.id}" type="button">${s.name}</button>`,
              )
              .join('')}
          </div>
          <div class="dock-divider" aria-hidden="true"></div>
          <div class="dock-actions">
            <button class="icon-btn" id="pause-btn" type="button" aria-label="Pause or resume" title="Pause / Resume (Space)"></button>
            <button class="icon-btn" id="settings-btn" type="button" aria-label="Open controls" title="Controls">${ICONS.sliders}</button>
            <button class="icon-btn" id="fullscreen-btn" type="button" aria-label="Toggle fullscreen" title="Fullscreen (F)">${ICONS.fullscreen}</button>
          </div>
        </nav>
      </div>
    `;

    this.sceneLabelEl = this.root.querySelector('#scene-label')!;
    this.pauseBtn = this.root.querySelector('#pause-btn')!;
    this.settingsBtn = this.root.querySelector('#settings-btn')!;
    this.fullscreenBtn = this.root.querySelector('#fullscreen-btn')!;
    this.drawerEl = this.root.querySelector('#settings-drawer')!;
    this.autoCycleSwitch = this.root.querySelector('#autocycle-switch')!;
    this.wakeLockSwitch = this.root.querySelector('#wakelock-switch')!;
    this.wakeLockSubEl = this.root.querySelector('#wakelock-sub')!;

    for (const btn of this.root.querySelectorAll<HTMLButtonElement>('[data-scene]')) {
      this.sceneButtons.set(btn.dataset.scene as SceneId, btn);
    }
    for (const btn of this.root.querySelectorAll<HTMLButtonElement>('[data-palette]')) {
      this.paletteButtons.set(btn.dataset.palette as PaletteId, btn);
    }

    const paramKeys: (keyof VisualizerParams)[] = [
      'speed',
      'density',
      'scale',
      'colorDrift',
    ];
    for (const key of paramKeys) {
      this.sliderInputs.set(key, this.root.querySelector(`#slider-${key}`)!);
      this.sliderValues.set(key, this.root.querySelector(`#value-${key}`)!);
    }
  }

  private sliderMarkup(
    key: keyof VisualizerParams,
    label: string,
    min: number,
    max: number,
    step: number,
  ): string {
    return `
      <div class="slider-row">
        <div class="slider-meta">
          <label for="slider-${key}">${label}</label>
          <span class="slider-value" id="value-${key}"></span>
        </div>
        <input id="slider-${key}" type="range" min="${min}" max="${max}" step="${step}" />
      </div>
    `;
  }

  private bindEvents(): void {
    // Scene switching
    for (const [id, btn] of this.sceneButtons) {
      btn.addEventListener('click', () => {
        this.emit({ scene: id });
      });
    }

    // Palette switching
    for (const [id, btn] of this.paletteButtons) {
      btn.addEventListener('click', () => {
        this.emit({ palette: id });
      });
    }

    // Sliders
    for (const [key, input] of this.sliderInputs) {
      input.addEventListener('input', () => {
        const value = parseFloat(input.value);
        this.emit({
          params: {
            ...this.state.params,
            [key]: value,
          },
        });
      });
    }

    // Pause / Resume
    this.pauseBtn.addEventListener('click', () => {
      this.emit({ paused: !this.state.paused });
    });

    // Settings drawer
    this.settingsBtn.addEventListener('click', () => {
      this.setDrawerOpen(!this.drawerOpen);
    });

    // Fullscreen
    if (!document.fullscreenEnabled) {
      this.fullscreenBtn.style.display = 'none';
    } else {
      this.fullscreenBtn.addEventListener('click', () => {
        void this.toggleFullscreen();
      });
      document.addEventListener('fullscreenchange', this.syncFullscreenIcon);
    }

    // Auto-cycle toggle
    this.autoCycleSwitch.addEventListener('click', () => {
      this.emit({ autoCycle: !this.state.autoCycle });
    });

    // Wake Lock toggle
    this.wakeLockSwitch.addEventListener('click', () => {
      this.emit({ wakeLockEnabled: !this.state.wakeLockEnabled });
    });

    // Reset button
    const resetBtn = this.root.querySelector<HTMLButtonElement>('#reset-btn')!;
    resetBtn.addEventListener('click', () => {
      this.emit({
        ...structuredClone(DEFAULT_STATE),
        scene: this.state.scene,
      });
    });

    // Keep HUD visible while hovering/touching controls
    const hudInteractive = this.root.querySelectorAll('.hud-dock, .drawer, .hud-header');
    for (const el of hudInteractive) {
      el.addEventListener('pointerenter', () => {
        this.isInteractingWithControls = true;
        this.showHUD();
      });
      el.addEventListener('pointerleave', () => {
        this.isInteractingWithControls = false;
        this.scheduleIdleHide();
      });
    }

    // Wake HUD on pointer movement or tap on canvas
    window.addEventListener('pointermove', this.handleActivity, { passive: true });
    window.addEventListener('pointerdown', this.handlePointerDown, { passive: true });
    window.addEventListener('keydown', this.handleKeyDown);
  }

  private setDrawerOpen(open: boolean): void {
    this.drawerOpen = open;
    this.drawerEl.classList.toggle('open', open);
    this.settingsBtn.classList.toggle('active', open);
    if (open) {
      this.showHUD();
    } else {
      this.scheduleIdleHide();
    }
  }

  private handleActivity = (): void => {
    if (this.manuallyHidden) return;
    this.showHUD();
    this.scheduleIdleHide();
  };

  private handlePointerDown = (e: PointerEvent): void => {
    const target = e.target as HTMLElement | null;
    const clickedInsideUI = Boolean(
      target?.closest('.hud-dock, .drawer, .hud-header'),
    );

    if (this.manuallyHidden) {
      this.manuallyHidden = false;
      this.showHUD();
      this.scheduleIdleHide();
      return;
    }

    if (!clickedInsideUI && this.drawerOpen) {
      this.setDrawerOpen(false);
    }

    this.showHUD();
    this.scheduleIdleHide();
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
      return;
    }

    if (e.code === 'Space') {
      e.preventDefault();
      this.emit({ paused: !this.state.paused });
      this.handleActivity();
      return;
    }

    if (e.key === 'ArrowRight') {
      e.preventDefault();
      this.cycleScene(1);
      this.handleActivity();
      return;
    }

    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      this.cycleScene(-1);
      this.handleActivity();
      return;
    }

    if (e.key >= '1' && e.key <= '4') {
      const idx = parseInt(e.key, 10) - 1;
      const target = SCENE_ORDER[idx];
      if (target) {
        this.emit({ scene: target });
        this.handleActivity();
      }
      return;
    }

    if (e.key === 'f' || e.key === 'F') {
      if (document.fullscreenEnabled) {
        e.preventDefault();
        void this.toggleFullscreen();
      }
      return;
    }

    if (e.key === 'h' || e.key === 'H') {
      e.preventDefault();
      if (this.manuallyHidden) {
        this.manuallyHidden = false;
        this.showHUD();
        this.scheduleIdleHide();
      } else {
        this.manuallyHidden = true;
        this.setDrawerOpen(false);
        this.hideHUD();
      }
      return;
    }

    if (e.key === 'Escape' && this.drawerOpen) {
      this.setDrawerOpen(false);
    }
  };

  private cycleScene(dir: 1 | -1): void {
    const idx = SCENE_ORDER.indexOf(this.state.scene);
    const nextIdx = (idx + dir + SCENE_ORDER.length) % SCENE_ORDER.length;
    this.emit({ scene: SCENE_ORDER[nextIdx] });
  }

  private async toggleFullscreen(): Promise<void> {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen rejections.
    }
  }

  private syncFullscreenIcon = (): void => {
    const isFs = Boolean(document.fullscreenElement);
    this.fullscreenBtn.innerHTML = isFs ? ICONS.exitFullscreen : ICONS.fullscreen;
    this.fullscreenBtn.classList.toggle('active', isFs);
  };

  private showHUD(): void {
    document.body.classList.remove('hud-hidden');
  }

  private hideHUD(): void {
    if (this.idleTimer !== null) {
      window.clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    document.body.classList.add('hud-hidden');
  }

  private scheduleIdleHide(): void {
    if (this.idleTimer !== null) {
      window.clearTimeout(this.idleTimer);
    }
    if (this.drawerOpen || this.isInteractingWithControls || this.manuallyHidden) {
      return;
    }
    this.idleTimer = window.setTimeout(() => {
      if (!this.drawerOpen && !this.isInteractingWithControls) {
        document.body.classList.add('hud-hidden');
      }
    }, IDLE_HIDE_MS);
  }

  private syncUI(): void {
    const activeScene = this.scenes.find((s) => s.id === this.state.scene);
    this.sceneLabelEl.textContent = activeScene
      ? `${activeScene.name} — ${activeScene.subtitle}`
      : '';

    for (const [id, btn] of this.sceneButtons) {
      const active = id === this.state.scene;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    }

    for (const [id, btn] of this.paletteButtons) {
      const active = id === this.state.palette;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    }

    const formatters: Record<keyof VisualizerParams, (v: number) => string> = {
      speed: (v) => `${v.toFixed(2)}×`,
      density: (v) => `${Math.round(v * 100)}%`,
      scale: (v) => `${v.toFixed(2)}×`,
      colorDrift: (v) => `${Math.round(v * 100)}%`,
    };

    for (const [key, input] of this.sliderInputs) {
      const val = this.state.params[key];
      input.value = String(val);
      this.sliderValues.get(key)!.textContent = formatters[key](val);
    }

    this.pauseBtn.innerHTML = this.state.paused ? ICONS.play : ICONS.pause;
    this.pauseBtn.classList.toggle('active', this.state.paused);

    this.autoCycleSwitch.classList.toggle('on', this.state.autoCycle);
    this.autoCycleSwitch.setAttribute('aria-checked', String(this.state.autoCycle));

    this.syncWakeLockUI();
  }

  private syncWakeLockUI(): void {
    const supported = this.wakeLockStatus !== 'unsupported';
    this.wakeLockSwitch.disabled = !supported;
    this.wakeLockSwitch.classList.toggle('on', supported && this.state.wakeLockEnabled);
    this.wakeLockSwitch.setAttribute(
      'aria-checked',
      String(supported && this.state.wakeLockEnabled),
    );

    if (!supported) {
      this.wakeLockSubEl.textContent = 'Not supported in this browser';
    } else if (this.wakeLockStatus === 'active') {
      this.wakeLockSubEl.textContent = 'Screen wake lock active';
    } else if (this.state.wakeLockEnabled) {
      this.wakeLockSubEl.textContent = 'Acquires while tab is visible';
    } else {
      this.wakeLockSubEl.textContent = 'Disabled';
    }
  }
}
