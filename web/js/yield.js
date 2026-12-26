import { UNITS } from './calc.js';
const $ = i => document.getElementById(i);
let idx, rep, D, h, area = 1, mine = '';
const fill = (el, list, keep) => { el.innerHTML = list.map(v => `<option>${h.esc(v)}</option>`).join(''); if (list.includes(keep)) el.value = keep; };

export async function initYield(helpers) {
  h = helpers; [idx, rep] = await Promise.all([h.json('data/yield/index.json'), h.json('data/yield_report.json')]);
  const s = h.get('yield') || {};
  $('unit').value = s.unit || 'qa'; fill($('state'), Object.keys(idx), s.state || 'Tamil Nadu');
  area = s.area || 1;
  $('state').onchange = () => state({}); $('district').onchange = () => crops({ crop: $('ycrop').value });
  $('ycrop').onchange = () => seasons({}); $('season').onchange = $('unit').onchange = show;
  await state({ district: s.district || 'Thanjavur', crop: s.crop, season: s.season });
}
async function state(s) {
  $('yieldout').innerHTML = '<p class="busy">Loading records.</p>';
  try { D = await h.json('data/yield/' + idx[$('state').value]); }
  catch { $('yieldout').innerHTML = '<p class="err">These records could not load. Connect to the internet and choose the state again.</p>'; return; }
  fill($('district'), Object.keys(D).sort(), s.district); crops(s);
}
function crops(s) { const c = Object.keys(D[$('district').value]).sort(); fill($('ycrop'), c, c.includes(s.crop) ? s.crop : 'Rice'); seasons(s); }
function seasons(s) { fill($('season'), Object.keys(D[$('district').value][$('ycrop').value]), s.season); show(); }

function show() {
  const r = D[$('district').value][$('ycrop').value][$('season').value], u = $('unit').value, [un, k] = UNITS[u], f = v => (v * k).toFixed(v * k < 10 ? 1 : 0), e = h.esc;
  const crop = $('ycrop').value, err = rep.by_crop[crop]?.typical_error_pct, au = u === 'qa' ? 'acres' : 'hectares', tu = u === 'th' ? 'tonnes' : 'quintals';
  h.set('yield', { state: $('state').value, district: $('district').value, crop, season: $('season').value, unit: u, area });
  $('yieldout').innerHTML = `<div class="big"><div><div class="n">${f(r.p)}<small>${un} expected</small></div>
    <p>Likely between <b>${f(r.l)}</b> and <b>${f(r.h)}</b>. In 4 of 5 tests the real yield fell inside this kind of range.</p></div><svg class="chart" id="chart" role="img" aria-label="Past yields by year and the expected yield"></svg></div>
    <p class="note">This is the district average expected from government records up to 2019, not a measurement of your own field.${err ? ` Typical miss for this crop: ${err}%.` : ''}${r.n ? ` The official 2023-24 figure was ${f(r.n)}.` : ''}</p>
    <h2>Compare your own harvest</h2><div class="row two"><div><label for="area">Field size (${au})</label><input id="area" type="number" min="0" step="any" inputmode="decimal" value="${e(area)}"></div>
    <div><label for="mine">Your harvest (${tu} in total)</label><input id="mine" type="number" min="0" step="any" inputmode="decimal" value="${e(mine)}"></div></div><div id="cmp"></div>`;
  const cmp = () => {
    area = $('area').value; mine = $('mine').value; const a = +area, m = +mine;
    h.set('yield', { ...h.get('yield'), area });
    if (!(a > 0)) { $('cmp').innerHTML = '<p>Enter your field size.</p>'; return; }
    const tot = v => { const t = v * k * a; return t.toFixed(t < 100 ? 1 : 0); };
    if (!(m > 0)) { $('cmp').innerHTML = `<p>A field this size would be expected to give about <b>${tot(r.p)} ${tu}</b> (${tot(r.l)} to ${tot(r.h)}). Enter your harvest to compare.</p>`; return; }
    const y = m / a / k, d = Math.round((y / r.p - 1) * 100);
    const [cls, t, b] = y < r.l ? ['bad', 'Below the usual range', 'Something may be holding this field back. Check water, soil nutrition, pests and seed first, and get a soil test.'] : y > r.h ? ['', 'Better than the usual range', 'Check that field size and harvest are typed correctly. If they are, keep notes on what you did this season.'] : ['', 'Within the usual range', y < r.p ? 'It is a little under what your district usually gets, but this is normal variation.' : 'It is at or above what your district usually gets.'];
    $('cmp').innerHTML = `<div class="verdict ${cls}"><h2>${t}</h2><p>You got ${f(y)} ${un}, ${Math.abs(d)}% ${d < 0 ? 'less' : 'more'} than expected. ${b}</p></div>`;
  };
  $('area').oninput = $('mine').oninput = cmp; cmp(); draw(r, k);
}

function draw(r, k) {
  const svg = $('chart'), W = svg.clientWidth || 340, H = 240, pts = r.y.map((y, i) => [y, r.v[i]]); if (r.n) pts.push([2023, r.n]);
  const x0 = Math.min(...r.y), x1 = r.n ? 2023 : 2020, top = Math.max(r.h, ...pts.map(p => p[1])) * 1.12;
  const X = y => 40 + (y - x0) / (x1 - x0 || 1) * (W - 72), Y = v => H - 26 - v / top * (H - 44), lab = v => (v * k).toFixed(top * k < 10 ? 1 : 0);
  let o = [0, .5, 1].map(t => `<line x1="40" x2="${W - 8}" y1="${Y(top * t * .9)}" y2="${Y(top * t * .9)}" stroke="#fff" stroke-opacity=".16"/><text x="32" y="${Y(top * t * .9) + 5}" text-anchor="end">${lab(top * t * .9)}</text>`).join('');
  o += `<rect x="40" width="${W - 72}" y="${Y(r.h)}" height="${Y(r.l) - Y(r.h)}" fill="#ffc629" fill-opacity=".2"/><line x1="40" x2="${W - 32}" y1="${Y(r.p)}" y2="${Y(r.p)}" stroke="#ffc629" stroke-width="2.500"/>`;
  o += `<path d="M${r.y.map((y, i) => `${X(y)} ${Y(r.v[i])}`).join('L')}" fill="none" stroke="#9fd6b4" stroke-width="2"/>` + pts.map(([y, v]) => `<circle cx="${X(y)}" cy="${Y(v)}" r="4.500" fill="${y === 2023 ? '#fff' : '#9fd6b4'}"><title>${y}: ${lab(v)}</title></circle>`).join('');
  o += `<text x="${X(x0)}" y="${H - 5}" text-anchor="start">${x0}</text><text x="${X(r.y.at(-1))}" y="${H - 5}" text-anchor="middle">${r.y.at(-1)}</text>${r.n ? `<text x="${X(2023)}" y="${H - 5}" text-anchor="middle">2023</text>` : ''}<text x="46" y="${Math.max(14, Y(r.h) - 6)}">Expected range</text>`;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.innerHTML = o;
}
export const redraw = () => D && $('yieldout').children.length > 1 && show();
