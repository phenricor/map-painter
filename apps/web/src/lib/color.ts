// Small color utilities for map modes (no dependencies).

export type RGB = [number, number, number];

export function hexToRgb(hex: string): RGB {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const v = parseInt(h, 16);
  if (Number.isNaN(v)) return [136, 136, 136];
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}
export function rgbToHex([r, g, b]: RGB): string {
  const c = (x: number) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}
/** linear mix: t=0 → a, t=1 → b */
export function mix(a: string, b: string, t: number): string {
  const A = hexToRgb(a);
  const B = hexToRgb(b);
  return rgbToHex([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t]);
}
/** reduce saturation by blending with the color's own luminance grey */
export function desaturate(hex: string, amount: number): string {
  const [r, g, b] = hexToRgb(hex);
  const l = 0.299 * r + 0.587 * g + 0.114 * b;
  return rgbToHex([r + (l - r) * amount, g + (l - g) * amount, b + (l - b) * amount]);
}
/** piecewise ramp over evenly spaced stops, t in 0..1 */
export function ramp(stops: string[], t: number): string {
  const x = Math.max(0, Math.min(1, t)) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(x));
  return mix(stops[i], stops[i + 1], x - i);
}

export interface MapPalette {
  paper: string;
  land: string; // neutral land (ambition mode etc.)
  sea: string;
  ink: string;
  war: string;
  gilt: string;
  good: string;
  seqDev: string[];
  seqUnrest: string[];
  diverging: string[]; // -100 .. 0 .. 100
  /** final tint applied to every land fill (dark mode darkens the map) */
  tint: (hex: string) => string;
}

export const LIGHT: MapPalette = {
  paper: '#ece4d2',
  land: '#d9cfb8',
  sea: '#a9b5b3',
  ink: '#2b2117',
  war: '#8e2a1f',
  gilt: '#b08a2e',
  good: '#4d6b3c',
  seqDev: ['#efe6cf', '#d9c99a', '#b6a35f', '#7f7a3a', '#4b5a2c'],
  seqUnrest: ['#eee5cf', '#e2c49a', '#cf9264', '#ad5a3c', '#7d2a1f'],
  diverging: ['#8e2a1f', '#c47f62', '#e6dcc4', '#86a28c', '#3f6b5a'],
  tint: (h) => desaturate(mix(h, '#ece4d2', 0.2), 0.3),
};

export const DARK: MapPalette = {
  paper: '#1e1b16',
  land: '#3b362d',
  sea: '#232c2e',
  ink: '#e7dcc5',
  war: '#d0644f',
  gilt: '#c9a44e',
  good: '#8daa74',
  seqDev: ['#2c2820', '#4d4630', '#6e6a3a', '#80894a', '#9fb066'],
  seqUnrest: ['#2c2820', '#56402c', '#7c4a32', '#a24f37', '#c95b44'],
  diverging: ['#b2493a', '#7a4b3d', '#3d382f', '#4f6b5c', '#6f9a83'],
  tint: (h) => desaturate(mix(h, '#14120e', 0.45), 0.32),
};

// ---------------------------------------------------------------- the 1840 sheet (docs/08-ui § 10, "Folha de 1840")
function toHsl(hex: string): [number, number, number] {
  const [r, g, b] = hexToRgb(hex).map((x) => x / 255);
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  const d = mx - mn;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60;
  return [h < 0 ? h + 360 : h, s, l];
}
function fromHsl(h: number, s: number, l: number): string {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return rgbToHex([(r + m) * 255, (g + m) * 255, (b + m) * 255]);
}
/** a country's watercolour wash on the paper: its hue, little pigment, light */
export function sheetWash(hex: string): string {
  const [h, s] = toHsl(hex);
  return fromHsl((h + 4) % 360, Math.min(s, 0.5) * 0.7, 0.83);
}
/** the stronger band the colourist laid inside each border */
export function sheetBand(hex: string): string {
  const [h, s] = toHsl(hex);
  return fromHsl(h, Math.min(0.55, s * 0.95), 0.62);
}
