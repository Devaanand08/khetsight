// Pure sums, kept apart from the page so they can be tested.
export const UNITS = { th: ['tonnes per hectare', 1], qh: ['quintals per hectare', 10], qa: ['quintals per acre', 10 / 2.47105] };

export function softmax(logits, allow, T = 1) {
  const v = logits.map((x, i) => (allow[i] ? x / T : -Infinity)), m = Math.max(...v);
  const e = v.map(x => Math.exp(x - m)), s = e.reduce((a, b) => a + b, 0);
  return e.map(x => x / s);
}

// Area of a small polygon [[lat,lng],...] in hectares.
export function hectares(p) {
  if (p.length < 3) return 0;
  const R = 6371008.8, k = Math.PI / 180, c = Math.cos(p[0][0] * k);
  let a = 0;
  p.forEach(([y, x], i) => { const [y2, x2] = p[(i + 1) % p.length]; a += (x - p[0][1]) * (y2 - p[0][0]) - (x2 - p[0][1]) * (y - p[0][0]); });
  return Math.abs(a) / 2 * k * k * R * R * c / 1e4;
}

export function inside(x, y, poly) {
  let r = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) r = !r;
  }
  return r;
}

// Daily root-zone water balance in the style of FAO-56. The soil is full on the day it was watered.
// Daily use is reference evapotranspiration times a crop factor; stress starts when half the store is used.
export function water({ et0, rain, today, daysSince, kc, soil, root = 0.6 }) {
  const limit = soil * root * 0.5;
  let used = 0, when = null, now = 0;
  for (let i = Math.max(0, today - daysSince + 1); i < et0.length; i++) {
    used = Math.max(0, used + (et0[i] ?? 0) * kc - (rain[i] ?? 0));
    if (i === today) now = used;
    if (i >= today && when === null && used >= limit) when = i - today;
  }
  return { limit, now, when, rainAhead: rain.slice(today + 1).reduce((a, b) => a + (b ?? 0), 0), needAhead: et0.slice(today + 1).reduce((a, b) => a + (b ?? 0) * kc, 0) };
}

const STOP = new Set('a an the of for to in on is are and or how what when which my i do does can should much many with at by from it be need'.split(' '));
export const words = s => (s.toLowerCase().match(/[a-z]{2,}|\d+/g) || []).filter(w => !STOP.has(w)).map(w => (w.length > 4 ? w.replace(/(ing|es|s)$/, '') : w));
// BM25 text search. docs: [[title, text], ...]
export function index(docs) {
  const tf = docs.map(([t, b]) => { const m = {}; for (const w of [...words(t), ...words(t), ...words(b)]) m[w] = (m[w] || 0) + 1; return m; });
  const len = tf.map(m => Object.values(m).reduce((a, b) => a + b, 0)), avg = len.reduce((a, b) => a + b, 0) / len.length, df = {};
  tf.forEach(m => Object.keys(m).forEach(w => (df[w] = (df[w] || 0) + 1)));
  return q => {
    const qs = [...new Set(words(q))], N = docs.length;
    return docs.map((d, i) => {
      let s = 0, hit = 0;
      for (const w of qs) if (tf[i][w]) { hit++; s += Math.log(1 + (N - df[w] + .5) / (df[w] + .5)) * tf[i][w] * 2.2 / (tf[i][w] + 1.2 * (.25 + .75 * len[i] / avg)); }
      return { i, s: s * hit / (qs.length || 1), hit };
    }).filter(r => r.hit).sort((a, b) => b.s - a.s);
  };
}

export function median(a) { const s = Array.from(a).filter(x => x === x).sort((p, q) => p - q); return s.length ? s[s.length >> 1] : NaN; }
// Standard satellite indices from surface reflectance (0 to 1): blue, green, red, near infrared, shortwave infrared.
export const indices = (b, g, r, n, s) => ({ ndvi: (n - r) / (n + r), evi: Math.max(-1, Math.min(1.5, 2.5 * (n - r) / Math.max(.05, n + 6 * r - 7.5 * b + 1))), ndwi: (g - n) / (g + n), ndmi: (n - s) / (n + s) });
// Radar change detection: where the latest reading sits between this field's own dry and wet extremes.
// A field whose signal hardly moves (buildings, trees) gets no number.
export function wetness(db) {
  if (db.length < 8) return null; const s = [...db].sort((a, b) => a - b), lo = s[Math.floor(s.length * .05)], hi = s[Math.ceil(s.length * .95) - 1];
  return hi - lo < 2.5 ? null : Math.max(0, Math.min(100, (db.at(-1) - lo) / (hi - lo) * 100));
}
// Plain rules, so every warning can be explained.
export function stress({ now, before, around, heat }) {
  const o = [];
  if (before && now.ndvi < before.ndvi - .1) o.push('Greenness has dropped since the earlier pass. Normal if the crop is ripening or harvested.');
  if (around && now.ndvi < around.ndvi - .12) o.push('The field is less green than the land around it.');
  if (around && now.ndvi > .4 && now.ndmi < around.ndmi - .1) o.push('Leaves hold less water than the land around it.');
  if (heat != null && heat > 1.5) o.push(`The surface is ${heat.toFixed(1)}°C hotter than the land around it, which can mean dry soil.`);
  return o;
}

// Shrink RGBA pixels to S x S by averaging every source pixel. Browsers skip pixels when shrinking a lot, which costs accuracy.
export function shrink(px, w, h, S) {
  const axis = n => Array.from({ length: S }, (_, i) => { const a = i * n / S, b = (i + 1) * n / S, o = []; for (let k = Math.floor(a); k < Math.min(n, Math.ceil(b - 1e-9)); k++) o.push([k, Math.min(b, k + 1) - Math.max(a, k)]); return o; });
  const X = axis(w), Y = axis(h), row = new Float32Array(h * S * 3), out = new Float32Array(S * S * 3), fx = S / w, fy = S / h;
  for (let y = 0; y < h; y++) for (let i = 0; i < S; i++) for (const [k, q] of X[i]) for (let c = 0; c < 3; c++) row[(y * S + i) * 3 + c] += px[(y * w + k) * 4 + c] * q * fx;
  for (let j = 0; j < S; j++) for (const [k, q] of Y[j]) for (let i = 0; i < S * 3; i++) out[j * S * 3 + i] += row[k * S * 3 + i] * q * fy;
  return out;
}
