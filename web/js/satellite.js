// Satellite layers for a field and the 1.5 km around it, read straight from public archives.
//   Sentinel-2 (10 m)    greenness NDVI, EVI, open water NDWI, leaf water NDMI
//   Landsat 8 and 9      surface temperature
//   Sentinel-1 radar     surface wetness; works through cloud
import { inside, indices, median, wetness, stress } from './calc.js';
import { T, locale } from './lang.js';
const PC = 'https://planetarycomputer.microsoft.com/api/', PAD = 1500;
const GREEN = [[140, 74, 31], [217, 164, 65], [243, 224, 138], [127, 191, 90], [12, 107, 58]];
const BLUE = [[150, 110, 70], [226, 208, 170], [190, 222, 226], [70, 150, 200], [12, 60, 140]];
const HEAT = [[40, 80, 160], [120, 180, 200], [250, 235, 160], [240, 140, 60], [165, 25, 30]];
export const LAYERS = {
  ndvi: { name: 'Greenness', tech: 'NDVI', ramp: GREEN, lo: .1, hi: .85, ends: ['Bare', 'Dense'] },
  evi: { name: 'Crop strength', tech: 'EVI', ramp: GREEN, lo: .05, hi: .65, ends: ['Weak', 'Strong'] },
  ndwi: { name: 'Open water', tech: 'NDWI', ramp: BLUE, lo: -.7, hi: .3, ends: ['Dry land', 'Water'] },
  ndmi: { name: 'Leaf water', tech: 'NDMI', ramp: BLUE, lo: -.2, hi: .45, ends: ['Dry', 'Moist'] },
  temp: { name: 'Heat', tech: 'Landsat 8/9', ramp: HEAT, ends: ['Cooler', 'Hotter'] },
  radar: { name: 'Ground wetness', tech: 'Sentinel-1', ramp: BLUE, lo: -16, hi: -5, ends: ['Dry or smooth', 'Wet or leafy'] },
};
const get = (o, k) => o.properties[k], date = f => get(f, 'datetime').slice(0, 10);
const day = d => new Date(Date.now() - d * 864e5).toISOString().slice(0, 19) + 'Z';
const say = s => new Date(s + 'T00:00').toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' });
const ago = s => Math.max(0, Math.round((Date.now() - new Date(s)) / 864e5));
const agoText = s => (ago(s) === 0 ? T('Seen from space today.') : ago(s) === 1 ? T('Seen from space yesterday.') : T('Seen from space {0} days ago.', ago(s)));

const tokens = {};
async function signed(h, col, url) {            // Planetary Computer hands out free, short-lived read tokens
  const t = tokens[col]; if (!t || t.till < Date.now()) tokens[col] = { till: Date.now() + 15 * 6e4, v: h.live(PC + 'sas/v1/token/' + col).then(r => r.token) };
  return url + '?' + await tokens[col].v.catch(e => { delete tokens[col]; throw e; });
}
async function cut(url, box, W, H) {            // one band over a box, on a W x H grid
  const im = await (await GeoTIFF.fromUrl(url)).getImage(), [x0, , , y1] = im.getBoundingBox(), res = im.getResolution()[0];
  const win = [Math.round((box[0] - x0) / res), Math.round((y1 - box[3]) / res), Math.round((box[2] - x0) / res), Math.round((y1 - box[1]) / res)];
  return (await im.readRasters({ window: win, width: W, height: H, resampleMethod: 'nearest', samples: [0], fillValue: 0 }))[0];
}
export function frame(f, poly, res, pad) {      // grid in the image's own map projection
  const epsg = get(f, 'proj:epsg') || +String(get(f, 'proj:code')).split(':')[1], z = epsg % 100, south = Math.floor(epsg / 100) === 327;
  const pr = proj4(`+proj=utm +zone=${z}${south ? ' +south' : ''} +datum=WGS84 +units=m`), P = poly.map(([a, o]) => pr.forward([o, a])), g = 60;
  const xs = P.map(p => p[0]), ys = P.map(p => p[1]), box = [Math.floor((Math.min(...xs) - pad) / g) * g, Math.floor((Math.min(...ys) - pad) / g) * g, Math.ceil((Math.max(...xs) + pad) / g) * g, Math.ceil((Math.max(...ys) + pad) / g) * g];
  const W = (box[2] - box[0]) / res, H = (box[3] - box[1]) / res, mask = new Uint8Array(W * H); let n = 0;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) if (inside(box[0] + (i + .5) * res, box[3] - (j + .5) * res, P)) { mask[j * W + i] = 1; n++; }
  if (!n) { const c = [0, 1].map(k => P.reduce((a, p) => a + p[k], 0) / P.length); mask[Math.floor((box[3] - c[1]) / res) * W + Math.floor((c[0] - box[0]) / res)] = 1; n = 1; }
  return { box, W, H, mask, n, res, sw: pr.inverse([box[0], box[1]]), ne: pr.inverse([box[2], box[3]]) };
}
const blank = n => new Float32Array(n).fill(NaN), pick = (a, mask) => median(a.filter((_, i) => mask[i]));

async function optical(f, poly, pad) {
  const g = frame(f, poly, 10, pad), N = g.W * g.H, scl = await cut(f.assets.scl.href, g.box, g.W, g.H), ok = scl.map(c => (c >= 4 && c <= 7 ? 1 : 0)); let c = 0;
  for (let i = 0; i < N; i++) c += g.mask[i] && ok[i]; if (c / g.n < .7) return null;
  const [b, gr, r, n, s] = await Promise.all(['blue', 'green', 'red', 'nir', 'swir16'].map(k => cut(f.assets[k].href, g.box, g.W, g.H)));
  // Newer images carry a fixed offset. Some files already have it removed; the archive says which.
  const o = get(f, 'earthsearch:boa_offset_applied') ? 0 : (f.assets.red['raster:bands']?.[0]?.offset || 0), L = { ndvi: blank(N), evi: blank(N), ndwi: blank(N), ndmi: blank(N) };
  for (let i = 0; i < N; i++) if (ok[i] && r[i]) { const v = indices(...[b, gr, r, n, s].map(a => Math.max(1e-4, a[i] / 1e4 + o))); for (const k in L) L[k][i] = v[k]; }
  return { g, L, date: date(f), f, field: Object.fromEntries(Object.keys(L).map(k => [k, pick(L[k], g.mask)])) };
}
async function find(h, url, col, bbox, days, limit, query) {
  const r = await h.live(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ collections: [col], bbox, datetime: `${day(days)}/${day(0)}`, limit, ...(query && { query }), sortby: [{ field: url.startsWith(PC) ? 'datetime' : 'properties.datetime', direction: 'desc' }] }) });
  return r.features;
}
async function heat(h, poly, bbox) {
  const list = await find(h, PC + 'stac/v1/search', 'landsat-c2-l2', bbox, 75, 20, { platform: { in: ['landsat-8', 'landsat-9'] } });
  for (const f of list) {
    try {
      const g = frame(f, poly, 30, PAD), [t, q] = await Promise.all(['lwir11', 'qa_pixel'].map(async k => cut(await signed(h, 'landsat-c2-l2', f.assets[k].href), g.box, g.W, g.H)));
      const a = blank(t.length); t.forEach((v, i) => { if (v && !(q[i] & 0b11111)) a[i] = v * .00341802 + 149 - 273.15; });   // skip fill, cloud, cirrus and shadow
      const field = pick(a, g.mask); if (field === field) return { g, L: { temp: a }, date: date(f), field, around: median(a) };
    } catch (e) { console.warn('Landsat pass skipped', e); }
  }
  return null;
}
async function radar(h, poly, bbox, alive) {
  const all = await find(h, PC + 'stac/v1/search', 'sentinel-1-rtc', bbox, 365, 100), by = {};
  for (const f of all) (by[get(f, 'sat:relative_orbit') + get(f, 'sat:orbit_state')] ??= []).push(f);       // compare like with like: one viewing angle only
  const list = Object.values(by).sort((a, b) => b.length - a.length)[0] || [], got = []; let i = 0, area = null;
  const work = async () => { while (i < list.length && got.length < 32 && alive()) { const k = i++, f = list[k]; try {
    const g = frame(f, poly, 10, k ? 0 : PAD), v = await cut(await signed(h, 'sentinel-1-rtc', f.assets.vv.href), g.box, g.W, g.H), a = blank(v.length); v.forEach((x, j) => { if (x > 0) a[j] = x; });
    const m = pick(a, g.mask); if (m === m) { got.push({ date: date(f), db: 10 * Math.log10(m) }); if (!k) area = { g, date: date(f), L: { radar: a.map(x => 10 * Math.log10(x)) } }; }
  } catch (e) { console.warn('radar pass skipped', e); } } };
  await Promise.all([work(), work(), work(), work()]);
  got.sort((a, b) => (a.date < b.date ? -1 : 1));
  return got.length ? { ...(area || {}), series: got, last: got.at(-1), pct: wetness(got.map(p => p.db)) } : null;
}

let over = null, again = null; document.addEventListener('lang', () => again?.());
export const clearLayer = () => { if (over) over.remove(); over = null; };
export async function scan({ poly, map, h, out, bar, alive }) {
  const lats = poly.map(p => p[0]), lons = poly.map(p => p[1]), bbox = [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
  const st = { passes: [], area: {}, temp: null, radar: null, layer: 'ndvi', at: null, wait: new Set(['optical', 'heat', 'radar']), bad: new Set(), open: false };
  const draw = () => alive() && show(st);
  const openArea = async p => { st.at = p.date; draw(); if (!st.area[p.date]) { const a = await optical(p.f, poly, PAD).catch(e => (console.warn(e), null)); if (a) st.area[p.date] = a; } draw(); };
  again = draw; out.innerHTML = `<p class="busy">${T('Looking for clear satellite pictures of your field.')}</p>`;
  const part = (name, job) => job().catch(e => { console.error(name, e); st.bad.add(name); }).finally(() => { st.wait.delete(name); draw(); });
  await Promise.all([
    part('optical', async () => {
      const list = await find(h, 'https://earth-search.aws.element84.com/v1/search', 'sentinel-2-l2a', bbox, 365, 150, { 'eo:cloud_cover': { lt: 70 } });
      const near = d => st.passes.some(p => Math.abs(new Date(p.date) - new Date(d)) < 9 * 864e5); let i = 0, tried = 0, failed = 0;
      const work = async () => { while (i < list.length && st.passes.length < 16 && alive()) { const f = list[i++]; if (near(date(f))) continue; tried++; try {
        const p = await optical(f, poly, 0); if (p && alive() && !near(p.date)) { st.passes.push(p); st.passes.sort((a, b) => (a.date < b.date ? 1 : -1)); draw(); }
      } catch (e) { failed++; console.warn('pass skipped', e); } } };
      await Promise.all([work(), work(), work(), work()]);
      if (!st.passes.length && failed && failed === tried) throw Error('no pass could be read');
      if (st.passes.length && alive()) await openArea(st.passes[0]);
    }),
    part('heat', async () => { st.temp = await heat(h, poly, bbox); }),
    part('radar', async () => { st.radar = await radar(h, poly, bbox, alive); }),
  ]);

  function source() { return st.layer === 'temp' ? st.temp : st.layer === 'radar' ? (st.radar?.L ? st.radar : null) : st.area[st.at] || st.passes.find(p => p.date === st.at); }
  function paint() {
    clearLayer(); const s = source(), l = LAYERS[st.layer]; if (!s) return; const a = s.L[st.layer], { W, H, sw, ne } = s.g; let { lo, hi } = l;
    if (lo === undefined) { const v = [...a].filter(x => x === x).sort((p, q) => p - q); lo = v[v.length * .03 | 0]; hi = Math.max(v[v.length * .97 | 0], lo + 1); }
    const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'), im = x.createImageData(W, H);
    a.forEach((v, i) => { if (v !== v) return; const t = Math.min(.9999, Math.max(0, (v - lo) / (hi - lo))) * 4, k = t | 0; im.data.set([...l.ramp[k].map((q, j) => q + (l.ramp[k + 1][j] - q) * (t - k)), 215], i * 4); });
    x.putImageData(im, 0, 0); over = L.imageOverlay(c.toDataURL(), [[sw[1], sw[0]], [ne[1], ne[0]]], { className: 'px' }).addTo(map);
  }
  function show() {
    const p = st.passes[0], e = h.esc, l = LAYERS[st.layer], area = p && st.area[p.date], s = source();
    if (!p && !st.temp && !st.radar) { out.innerHTML = st.wait.size ? `<p class="busy">${T('Looking for clear satellite pictures of your field.')}</p>` : st.bad.size ? `<p class="err">${T('Satellite pictures could not load. Check your connection and press the button again.')}</p>` : `<p class="verdict unsure">${T('No clear satellite picture was found for this field in the last year.')}</p>`; return; }
    const old = p && st.passes.find(q => (new Date(p.date) - new Date(q.date)) / 864e5 >= 12), around = area && Object.fromEntries(['ndvi', 'ndmi'].map(k => [k, median(area.L[k])]));
    const signs = p ? stress({ now: p.field, before: old?.field, around, heat: st.temp && st.temp.field - st.temp.around }) : [];
    let water = ''; if (area) { const w = area.L.ndwi, { W, H, mask } = area.g; let n = 0, all = 0, best = Infinity, cx = 0, cy = 0, m = 0; mask.forEach((v, i) => { if (v) { cx += i % W; cy += i / W | 0; m++; } }); cx /= m; cy /= m;
      for (let i = 0; i < w.length; i++) if (w[i] === w[i]) { all++; if (w[i] > 0) { n++; if (w[i + 1] > 0 && w[i - 1] > 0 && w[i + W] > 0 && w[i - W] > 0) best = Math.min(best, Math.hypot(i % W - cx, (i / W | 0) - cy)); } }
      water = best < Infinity ? T('The nearest open water seen is about {0} m away.', Math.round(best / 5) * 50) : T('No open water was seen within about 1.5 km.'); }
    const fig = [p && [T('Greenness'), p.field.ndvi.toFixed(2), `NDVI, ${say(p.date)}`], p && [T('Crop strength'), p.field.evi.toFixed(2), `EVI, ${say(p.date)}`], p && [T('Leaf water'), p.field.ndmi.toFixed(2), `NDMI, ${say(p.date)}`], p && [T('Open water'), p.field.ndwi.toFixed(2), 'NDWI. ' + T('Above 0 means standing water.')],
      st.temp && [T('Heat'), st.temp.field.toFixed(1) + '°C', `Landsat, ${say(st.temp.date)}`], st.radar?.pct != null && [T('Ground wetness'), Math.round(st.radar.pct) + '%', `${say(st.radar.last.date)}. ${T('0% is the driest this field was in a year, 100% the wettest.')}`]].filter(Boolean);
    const waiting = [...st.wait].map(k => T({ optical: 'crop pictures', heat: 'heat', radar: 'ground wetness' }[k]));
    const v = p?.field.ndvi, wk = p ? (() => { const f = [...p.L.ndvi].filter((x, i) => p.g.mask[i] && x === x); return f.filter(x => x < v - .15).length / f.length; })() : 0;
    const title = T(!p ? 'Cloud is hiding your field' : v < .2 ? 'Mostly bare soil' : v < .4 ? 'The crop cover is thin' : v < .6 ? 'The crop is fairly green' : 'The crop is thick and green');
    out.innerHTML = `<div class="verdict ${signs.length || !p ? 'unsure' : ''}"><h2>${title}</h2><p>${p ? `${agoText(p.date)} ${ago(p.date) > 20 ? T('That was the last day without cloud.') : ''} ${signs.length ? '' : T('Nothing looks wrong compared with the land around it.')}` : T('There was no clear picture in the last year.')}</p>${signs.length ? `<ul>${signs.map(t => `<li>${e(T(...t))}</li>`).join('')}</ul>` : ''}</div>`
      + (wk > .08 ? `<p><b>${T('About {0}% of the field is weaker than the rest.', Math.round(wk * 100))}</b> ${T('Walk to the brown squares on the map first.')}</p>` : '') + (water ? `<p>${water}</p>` : '')
      + (waiting.length ? `<p class="busy">${T('Still reading: {0}.', waiting.join(', '))}</p>` : '') + (st.bad.size && !st.wait.size ? `<p class="note">${T('Could not load:')} ${[...st.bad].map(k => T({ optical: 'crop pictures', heat: 'heat', radar: 'ground wetness' }[k])).join(', ')}.</p>` : '')
      + `<details ${st.open ? 'open' : ''}><summary>${T('All the numbers')}</summary><div class="figs">${fig.map(([a, b, c]) => `<div><b>${b}</b><span>${a}</span><small>${e(c)}</small></div>`).join('')}</div>${st.passes.length > 1 ? `<h3>${T('The last 12 months')}</h3><svg class="line" role="img" aria-label="${T('The last 12 months')}"></svg>` : ''}<p class="note">${T('These are simple comparisons, not a diagnosis. Ground wetness is affected by leaves and does not suit flooded paddy.')}</p></details>`;
    const det = out.querySelector('details'), ln = () => { const g = det.querySelector('.line'); if (det.open && g) line(g, st.passes); }; det.ontoggle = () => { st.open = det.open; ln(); };
    bar.innerHTML = `<p class="note">${T('Colours on the map show:')}</p><div class="tools">${Object.entries(LAYERS).filter(([k]) => (k === 'temp' ? st.temp : k === 'radar' ? st.radar?.L : p)).map(([k, v]) => `<button class="${k === st.layer ? '' : 'quiet'}" data-l="${k}">${T(v.name)}</button>`).join('')}</div>`
      + `<div class="ramp" style="background:linear-gradient(90deg,${l.ramp.map(c => `rgb(${c})`)})"></div><div class="ends"><span>${T(l.ends[0])}</span><span>${l.tech}${s ? ', ' + say(s.date) : ''}</span><span>${T(l.ends[1])}</span></div>`
      + (st.passes.length > 1 ? `<label for="when">${T('Compare dates')}</label><select id="when">${st.passes.map(q => `<option value="${q.date}" ${q.date === st.at ? 'selected' : ''}>${say(q.date)}</option>`).join('')}</select>` : '');
    bar.querySelectorAll('[data-l]').forEach(b => (b.onclick = () => { st.layer = b.dataset.l; show(); }));
    const sel = bar.querySelector('#when'); if (sel) sel.onchange = () => { if (['temp', 'radar'].includes(st.layer)) st.layer = 'ndvi'; openArea(st.passes.find(q => q.date === sel.value)); };
    ln(); paint();
  }
}
function line(svg, passes) {
  const W = svg.clientWidth || 340, H = 200, a = [...passes].reverse(), T = a.map(p => +new Date(p.date)), X = t => 34 + (t - T[0]) / (T.at(-1) - T[0]) * (W - 100), Y = v => H - 24 - (Math.max(-.8, Math.min(1, v)) + .8) / 1.8 * (H - 36);
  const S = [['ndvi', 'var(--c1)', 'NDVI'], ['evi', 'var(--c2)', 'EVI'], ['ndwi', 'var(--c3)', 'NDWI']]; svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const ends = S.map(([k, c, n]) => ({ c, n, y: Y(a.at(-1).field[k]) })).sort((p, q) => p.y - q.y); ends.forEach((q, i) => { if (i) q.y = Math.max(q.y, ends[i - 1].y + 17); });
  svg.innerHTML = [-.5, 0, .5, 1].map(v => `<line x1="34" x2="${W - 66}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="28" y="${Y(v) + 5}" text-anchor="end">${v}</text>`).join('')
    + S.map(([k, c]) => `<path d="M${a.map((p, i) => `${X(T[i])} ${Y(p.field[k])}`).join('L')}" fill="none" stroke="${c}" stroke-width="2.5"/>${a.map((p, i) => `<circle cx="${X(T[i])}" cy="${Y(p.field[k])}" r="3.5" fill="${c}"><title>${say(p.date)}: ${p.field[k].toFixed(2)}</title></circle>`).join('')}`).join('')
    + ends.map(q => `<text x="${W - 58}" y="${q.y + 5}" fill="${q.c}" font-weight="650">${q.n}</text>`).join('') + `<text x="34" y="${H - 4}">${say(a[0].date)}</text><text x="${W - 66}" y="${H - 4}" text-anchor="end">${say(a.at(-1).date)}</text>`;
}
