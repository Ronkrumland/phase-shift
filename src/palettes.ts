import type { Palette, PaletteId } from './types';

export const PALETTES: readonly Palette[] = [
  {
    id: 'midnight-aurora',
    name: 'Midnight Aurora',
    mood: 'calm',
    bg: '#04070e',
    primary: '#22d3ee',
    secondary: '#6366f1',
    accent: '#34d399',
  },
  {
    id: 'phosphor',
    name: 'Phosphor CRT',
    mood: 'calm',
    bg: '#030a06',
    primary: '#34d399',
    secondary: '#10b981',
    accent: '#a7f3d0',
  },
  {
    id: 'warm-dusk',
    name: 'Warm Dusk',
    mood: 'calm',
    bg: '#0b060a',
    primary: '#f59e0b',
    secondary: '#e11d48',
    accent: '#fbbf24',
  },
  {
    id: 'monochrome',
    name: 'Monochrome Ink',
    mood: 'calm',
    bg: '#050507',
    primary: '#e5e7eb',
    secondary: '#6b7280',
    accent: '#ffffff',
  },
  {
    id: 'solar-vivid',
    name: 'Solar Vivid',
    mood: 'vivid',
    bg: '#12050d',
    primary: '#ff5e3a',
    secondary: '#ff2a85',
    accent: '#ffd166',
  },
  {
    id: 'electric-prism',
    name: 'Electric Prism',
    mood: 'vivid',
    bg: '#060314',
    primary: '#00f5d4',
    secondary: '#9b5de5',
    accent: '#f15bb5',
  },
] as const;

export function getPalette(id: PaletteId): Palette {
  return PALETTES.find((p) => p.id === id) ?? PALETTES[0];
}
