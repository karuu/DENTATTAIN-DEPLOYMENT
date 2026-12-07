/**
 * Theme-aware chart palette.
 *
 * Charts never hard-code ink: every series, track and point color resolves to a
 * CSS custom property defined per theme in styles/tokens.css, so switching
 * Dark Obsidian ↔ Light Quartz recolors every chart instantly with no re-render.
 *
 * SVG presentation attributes (fill="", stroke="", stop-color="") do not accept
 * var(), so chart code emits these values through style="" (see paint()).
 */

export const CHART = {
  blue: 'var(--chart-blue)',
  indigo: 'var(--chart-indigo)',
  red: 'var(--chart-red)',
  amber: 'var(--chart-amber)',
  green: 'var(--chart-green)',
  champagne: 'var(--chart-champagne)',
  point: 'var(--chart-point)',
  diag: 'var(--chart-diag)',
  track: 'var(--chart-track)',
  ink: 'var(--text-main)'
};

/* Hex values stored in saved data (dentist colors) and older call sites, mapped to theme tokens. */
const LEGACY = {
  '#38BDF8': CHART.blue, '#0EA5E9': CHART.blue, '#0A84FF': CHART.blue, '#007AFF': CHART.blue,
  '#A5B4FC': CHART.indigo,
  '#F87171': CHART.red,
  '#FBBF24': CHART.amber,
  '#34D399': CHART.green,
  '#E9CF9B': CHART.champagne
};

/** Resolve any color (legacy hex, token, or arbitrary CSS color) to its theme-aware form. */
export const cv = (c) => LEGACY[String(c).toUpperCase()] || c;

/** Inline style for SVG paint so CSS variables work: paint({ fill: c, stroke: c }) → ' style="fill:…;stroke:…"' */
export function paint(props) {
  const css = Object.keys(props).filter((k) => props[k] != null).map((k) => k + ':' + cv(props[k])).join(';');
  return css ? ' style="' + css + '"' : '';
}

/** Risk lane → token, shared by charts, rings and pills. */
export const levelToken = (l) => l === 'High' ? CHART.red : l === 'Medium' ? CHART.amber : CHART.green;
