// The look of the app: Mist, Glow or Classic, plus accent color, heading font and the rest of
// Customize. All of it is saved with your other settings, so it syncs.
import { useEffect, useState } from 'react';
import { useSettings } from '../store.js';
import { tell } from './native.js';
import { DEFAULT_HEART, heartIconPNG } from './logo.js';

export const ACCENTS = [
  { id: 'sunflower', name: 'Sunflower', hex: '#ffcf5c' },
  { id: 'tangerine', name: 'Tangerine', hex: '#ff9f4a' },
  { id: 'coral', name: 'Coral', hex: '#ff8f7a' },
  { id: 'rose', name: 'Rose', hex: '#ff86b8' },
  { id: 'lilac', name: 'Lilac', hex: '#bba9ff' },
  { id: 'sky', name: 'Sky', hex: '#7cc4ff' },
  { id: 'mint', name: 'Mint', hex: '#7fdca0' },
  { id: 'cobalt', name: 'Cobalt', hex: '#2f55e8' },
];

// `accent` and `font` are what each look was designed with. Switching looks keeps your own unless you ask for these.
export const LOOKS = [
  { id: 'mist', name: 'Mist', accent: '#7fdca0', font: 'geist' },
  { id: 'glow', name: 'Glow', accent: '#ff9f4a', font: 'instrument' },
  { id: 'classic', name: 'Classic', accent: '#ffcf5c', font: 'bricolage' },
];
export const MODES = [{ id: 'light', name: 'Light' }, { id: 'dark', name: 'Dark' }, { id: 'auto', name: 'Match iPhone' }];
export const SPACINGS = [{ id: 'compact', name: 'Compact' }, { id: 'cozy', name: 'Cozy' }, { id: 'roomy', name: 'Roomy' }];
export const CORNERS = [{ id: 'round', name: 'Round' }, { id: 'soft', name: 'Soft' }, { id: 'tight', name: 'Tight' }];
export const BACKDROPS = [{ id: 'off', name: 'Off' }, { id: 'soft', name: 'Soft' }, { id: 'strong', name: 'Strong' }];

export const FONTS = [
  { id: 'bricolage', name: 'Bricolage Grotesque', family: "'Bricolage Grotesque'", query: 'Bricolage+Grotesque:opsz,wght@12..96,800', weight: 800, tracking: '-0.045em' },
  { id: 'geist', name: 'Geist', family: "'Geist'", query: 'Geist:wght@400..600', weight: 500, tracking: '-0.045em' },
  { id: 'fraunces', name: 'Fraunces', family: "'Fraunces'", query: 'Fraunces:opsz,wght@9..144,700', weight: 700, tracking: '-0.03em' },
  { id: 'syne', name: 'Syne', family: "'Syne'", query: 'Syne:wght@800', weight: 800, tracking: '-0.035em', scale: 0.86 },
  { id: 'unbounded', name: 'Unbounded', family: "'Unbounded'", query: 'Unbounded:wght@700', weight: 700, tracking: '-0.045em', scale: 0.78 },
  { id: 'instrument', name: 'Instrument Serif', family: "'Instrument Serif'", query: 'Instrument+Serif', weight: 400, tracking: '-0.015em', scale: 1.18 },
  { id: 'outfit', name: 'Outfit', family: "'Outfit'", query: 'Outfit:wght@800', weight: 800, tracking: '-0.04em' },
];

export const fontById = (id) => FONTS.find((f) => f.id === id) || FONTS[0];

function loadFonts(list, key) {
  if (document.getElementById(key)) return;
  const link = document.createElement('link');
  link.id = key;
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?${list.map((f) => `family=${f.query}`).join('&')}&display=swap`;
  document.head.appendChild(link);
}

/** Loads every heading font, for previews in Settings. */
export const loadAllFonts = () => loadFonts(FONTS, 'font-all');

/* ---------- Color math ---------- */
const toRgb = (hex) => {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const toHex = (rgb) => `#${rgb.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;
const luminance = (rgb) => {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

export function accentTokens(hex) {
  const rgb = toRgb(/^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(hex) ? hex : ACCENTS[0].hex);
  const light = luminance(rgb) > 0.4;
  return {
    accent: toHex(rgb),
    edge: toHex(rgb.map((v) => v * 0.72)), // the pressed-button lip under accent buttons
    ink: light ? toHex(rgb.map((v) => v * 0.17)) : '#ffffff', // readable text on the accent
  };
}

/** The accent as a text color on a light page: the same hue, darkened until it's easy to read. */
export function accentText(hex) {
  let rgb = toRgb(accentTokens(hex).accent);
  for (let i = 0; i < 30 && 1.05 / (luminance(rgb) + 0.05) < 5.6; i++) rgb = rgb.map((v) => v * 0.93);
  return toHex(rgb);
}

/* ---------- Light, dark, or whatever the iPhone is set to ---------- */
const darkQuery = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

export function useMode() {
  const { lookMode } = useSettings();
  const [phoneDark, setPhoneDark] = useState(() => !darkQuery || darkQuery.matches);
  useEffect(() => {
    if (!darkQuery) return;
    const on = (e) => setPhoneDark(e.matches);
    darkQuery.addEventListener('change', on);
    return () => darkQuery.removeEventListener('change', on);
  }, []);
  return lookMode === 'auto' ? (phoneDark ? 'dark' : 'light') : lookMode;
}

/** 'mist' or 'glow', or null in Classic (which keeps its original layout). */
export function useSkin() {
  const { look } = useSettings();
  return look === 'classic' ? null : look;
}

// The strip of color behind the iPhone's clock and battery, by look.
const BAR = { mist: { light: '#e6e8e7', dark: '#1b1f20' }, glow: { light: '#f7f7f5', dark: '#171513' }, classic: { light: '#262624', dark: '#262624' } };

/** Applies everything from Customize to the page. Mount once. */
export function useTheme() {
  const { accent, headingFont, look, lookMode, spacing, corners, backdrop } = useSettings();
  const chosen = useMode();
  const mode = look === 'classic' ? 'dark' : chosen; // Classic is dark by design
  useEffect(() => {
    const d = document.documentElement.dataset;
    if (look === 'classic') delete d.skin;
    else d.skin = look;
    Object.assign(d, { mode, spacing, corners, backdrop });
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = (BAR[look] || BAR.mist)[mode];
    if (look !== 'classic') loadFonts([fontById('geist')], 'font-geist');
  }, [look, mode, spacing, corners, backdrop]);
  useEffect(() => {
    const t = accentTokens(accent || ACCENTS[0].hex);
    const root = document.documentElement.style;
    root.setProperty('--sun', t.accent);
    root.setProperty('--sun-edge', t.edge);
    root.setProperty('--sun-ink', t.ink);
    if (mode === 'light') root.setProperty('--sun-t', accentText(accent || ACCENTS[0].hex));
    else root.removeProperty('--sun-t');
  }, [accent, mode]);
  useEffect(() => {
    const f = fontById(headingFont);
    if (f.id !== 'bricolage') loadFonts([f], `font-${f.id}`);
    const root = document.documentElement.style;
    root.setProperty('--display', `${f.family}, 'Avenir Next', system-ui, sans-serif`);
    root.setProperty('--display-weight', String(f.weight));
    root.setProperty('--display-tracking', f.tracking);
    root.setProperty('--display-scale', String(f.scale || 1)); // some fonts run big or small for their size
  }, [headingFont]);
  // The iPhone app's widgets, Lock Screen cards and watch follow along (ios/, Theme.swift).
  const native = JSON.stringify({ look, mode: look === 'classic' ? 'dark' : lookMode, accent: accentTokens(accent || ACCENTS[0].hex).accent, font: fontById(headingFont).id, corners, backdrop });
  useEffect(() => {
    const t = setTimeout(() => tell('theme.set', { theme: JSON.parse(native) }), 400);
    return () => clearTimeout(t);
  }, [native]);
  // Read by index.html before the app loads, so the loading screen matches.
  useEffect(() => {
    const f = fontById(headingFont);
    const href = f.id === 'bricolage' ? null : `https://fonts.googleapis.com/css2?family=${f.query}&display=swap`;
    try {
      localStorage.setItem('lifestyleplus.splash', JSON.stringify({ id: f.id, family: f.family, weight: f.weight, scale: f.scale || 1, accent: accentTokens(accent || ACCENTS[0].hex).accent, data: { spacing, corners, backdrop }, href }));
    } catch {
      /* private browsing */
    }
  }, [headingFont, accent, spacing, corners, backdrop]);
}

/**
 * Keeps the tab icon and the Home Screen icon in your heart color. iPhone copies the icon when you
 * add the app to the Home Screen, so a new color shows there after you remove and add it again.
 */
export function useHeartIcon() {
  const { heartColor } = useSettings();
  const color = heartColor || DEFAULT_HEART;
  useEffect(() => {
    if (color.toLowerCase() === DEFAULT_HEART) {
      document.querySelectorAll('link[data-default-href]').forEach((l) => (l.href = l.dataset.defaultHref));
      return;
    }
    let live = true;
    heartIconPNG(color, 180)
      .then((png) => {
        if (!live) return;
        for (const l of document.querySelectorAll('link[rel="apple-touch-icon"], link[rel="icon"]')) {
          if (!l.dataset.defaultHref) l.dataset.defaultHref = l.href;
          l.href = png;
        }
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [color]);
}
