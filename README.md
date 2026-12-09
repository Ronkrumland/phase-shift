# phase-shift

A full-screen, web-based ambient display and generative WebGL2 visualizer built with **Three.js**, custom **GLSL** shaders, and **TypeScript**.

## Features

- **4 Generative WebGL2 Scenes** with smooth render-target crossfade transitions:
  - **Aurora** — domain-warped fBm noise and slow-shifting luminous color fields
  - **Lissajous** — glowing 3D harmonic oscilloscope waveforms
  - **Particle Terrain** — drifting 3D noise terrain rendered with soft bokeh particles
  - **Contours** — anti-aliased topographic elevation lines using WebGL2 screen-space derivatives
- **Selectable Moods & Palettes** — switch smoothly between Calm / OLED-dark themes (*Midnight Aurora*, *Phosphor CRT*, *Warm Dusk*, *Monochrome Ink*) and Vivid themes (*Solar Vivid*, *Electric Prism*).
- **Real-Time Controls** — adjust `Speed`, `Density`, `Scale`, and `Color Drift`, toggle `Auto-Cycle`, `Pause`, and `Fullscreen`, with all settings saved to `localStorage`.
- **Ambient Display & PWA Ready** — auto-hiding glassmorphic HUD (3.5s idle timeout), responsive desktop/tablet/phone layout with safe-area padding, Screen Wake Lock API support, and offline Service Worker caching.

## Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `Space` | Pause / Resume |
| `←` / `→` | Previous / Next scene |
| `1` – `4` | Jump directly to a scene |
| `F` | Toggle fullscreen |
| `H` | Hide / Show HUD |

## Local Development

```bash
npm install
npm run dev
```

## Production Build & GitHub Pages

```bash
npm run build
npm run preview
```

This repository includes [deploy.yml](.github/workflows/deploy.yml) for automatic GitHub Pages deployment. Enable **Settings → Pages → Source: GitHub Actions** in your GitHub repository, and pushes to `main` will build and publish automatically.
