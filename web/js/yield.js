import { expected } from './calc.js';
const $ = i => document.getElementById(i);
let idx, rep, D, h, got = '', unit = 'q', open = false;
const CROP = { 'Arhar/Tur': 'Tur (pigeon pea)', Bajra: 'Bajra (pearl millet)', Gram: 'Chana (chickpea)', Jowar: 'Jowar (sorghum)', Masoor: 'Masoor (lentil)', 'Moong(Green Gram)': 'Moong (green gram)', Ragi: 'Ragi (finger millet)', 'Rapeseed &Mustard': 'Mustard and rapeseed', Rice: 'Rice (paddy)', Sesamum: 'Til (sesame)', Soyabean: 'Soybean', Urad: 'Urad (black gram)' };
const SEASON = { Kharif: 'Kharif (monsoon)', Rabi: 'Rabi (winter)', Autumn: 'Autumn harvest', Winter: 'Winter harvest', Summer: 'Summer', 'Whole year': 'Whole year' };
const fill = (el, l, keep, names = {}) => { el.innerHTML = l.map(v => `<option value="${h.esc(v)}">${h.esc(names[v] || v)}</option>`).join(''); if (l.includes(keep)) el.value = keep; };
const num = v => (v < 10 ? +v.toFixed(1) : Math.round(v)).toLocaleString('en-IN');

export async function initYield(helpers) {
  h = helpers; [idx, rep] = await Promise.all([h.json('data/yield/index.json'), h.json('data/yield_report.json')]);
  const s = h.get('yield') || {}; fill($('state'), Object.keys(idx), s.state || 'Tamil Nadu'); if (s.area > 0) $('area').value = s.area;
  $('state').onchange = () => state({ crop: $('ycrop').value }); $('district').onchange = () => crops({ crop: $('ycrop').value, season: $('season').value });
  $('ycrop').onchange = () => seasons({}); $('season').onchange = $('area').oninput = show;
  await state({ district: s.district || 'Thanjavur', crop: s.crop, season: s.season });
}
async function state(s) {
  $('yieldout').innerHTML = '<p class="busy">Loading.</p>';
  try { D = await h.json('data/yield/' + idx[$('state').value]); }
  catch { $('yieldout').innerHTML = '<p class="err">This state could not load. Connect to the internet and choose it again.</p>'; return; }
  fill($('district'), Object.keys(D).sort(), s.district); crops(s);
}
function crops(s) { const c = Object.keys(D[$('district').value]).sort((a, b) => (CROP[a] || a).localeCompare(CROP[b] || b)); fill($('ycrop'), c, c.includes(s.crop) ? s.crop : 'Rice', CROP); seasons(s); }
function seasons(s) { fill($('season'), Object.keys(D[$('district').value][$('ycrop').value]), s.season, SEASON); show(); }

function show() {
  const crop = $('ycrop').value, r = D[$('district').value][crop][$('season').value], a = +$('area').value, rice = crop === 'Rice', e = h.esc, bulky = ['Sugarcane', 'Banana'].includes(crop);
  h.set('yield', { state: $('state').value, district: $('district').value, crop, season: $('season').value, area: a });
  if (!(a > 0)) { $('yieldout').innerHTML = '<p>Enter the size of your field in acres.</p>'; return; }
  const x = expected(r, crop, a), what = rice ? 'paddy' : (CROP[crop] || crop).replace(/ \(.*/, '').toLowerCase();
  $('yieldout').innerHTML = `<div class="big"><div><p class="sum">From ${num(a)} ${a === 1 ? 'acre' : 'acres'} in ${e($('district').value)}, expect about</p><div class="n">${num(x.usual)}<small>quintals of ${e(what)}</small></div><p>${bulky ? `That is ${num(x.usual / 10)} tonnes.` : `That is about ${num(x.usual * 2)} bags of 50 kg.`}</p></div>
    <div><p class="sum">In 8 out of 10 seasons, the district average for this area is between</p><div class="scale"><div>Poor season<b>${num(x.low)}</b>quintals</div><div class="mid">Usual<b>${num(x.usual)}</b>quintals</div><div>Good season<b>${num(x.high)}</b>quintals</div></div></div></div>
    <h2>How much did you get?</h2><p>Enter your last harvest to see if your field is doing well.</p>
    <div class="row two"><div><label for="got">My harvest of ${e(what)}</label><input id="got" type="number" min="0" step="any" inputmode="decimal" value="${e(got)}"></div><div><label for="gotu">Counted in</label><select id="gotu"><option value="q">quintals (100 kg)</option><option value="b">bags of 50 kg</option><option value="k">kilograms</option><option value="t">tonnes</option></select></div></div><div id="cmp" aria-live="polite"></div>
    <details id="why" ${open ? 'open' : ''}><summary>Where does this number come from?</summary><p>It is the usual harvest in ${e($('district').value)} district, worked out from government crop records up to 2019${r.n ? ', and drawn beside the 2023 figure' : ''}. Your own field can do better or worse.${rice ? ' Government figures count milled rice. They are shown here as paddy, which weighs about one and a half times as much.' : ''}${rep.by_crop[crop] ? ` For this crop the estimate is usually off by about ${Math.round(rep.by_crop[crop].typical_error_pct)}%.` : ''}</p><p><b>Quintals per acre, year by year</b></p><div class="dark"><svg class="chart" id="chart" role="img" aria-label="Harvest per acre in past years"></svg></div></details>`;
  $('gotu').value = unit;
  const cmp = () => {
    got = $('got').value; unit = $('gotu').value; const m = +got * { q: 1, b: .5, k: .01, t: 10 }[unit]; if (!(m > 0)) { $('cmp').innerHTML = ''; return; }
    const d = Math.abs(m - x.usual), more = m >= x.usual;
    const [cls, t, b] = m > x.high * 1.6 ? ['unsure', 'Please check the numbers', `That is far more than anyone usually gets from ${num(a)} acres. Check the field size and the harvest.`]
      : m < x.low ? ['bad', 'Lower than your district usually gets', `You got ${num(d)} quintals less than usual. Common reasons are too little water, disease or poor soil. <a href="#leaf">Check a leaf</a> or <a href="#field">check your field</a>, and get your soil tested.`]
        : m > x.high ? ['', 'Higher than your district usually gets', `You got ${num(d)} quintals more than usual. Keep doing what works for you.`]
          : ['', 'Normal for your district', d < x.usual * .03 ? 'You got the usual amount.' : `You got ${num(d)} quintals ${more ? 'more' : 'less'} than usual, which is normal from one season to the next.`];
    $('cmp').innerHTML = `<div class="verdict ${cls}"><h2>${t}</h2><p>${b}</p></div>`;
  };
  $('got').oninput = $('gotu').onchange = cmp; cmp();
  const k = expected({ l: 1, p: 1, h: 1 }, crop, 1).usual, why = $('why'); why.ontoggle = () => { open = why.open; if (open) draw(r, k); }; if (open) draw(r, k);
}

function draw(r, k) {
  const svg = $('chart'), W = svg.clientWidth || 340, H = 220, pts = r.y.map((y, i) => [y, r.v[i] * k]); if (r.n) pts.push([2023, r.n * k]);
  const x0 = r.y[0], x1 = Math.max(r.n ? 2023 : 0, r.y.at(-1), x0 + 1), top = Math.max(...pts.map(p => p[1]), r.p * k) * 1.15, X = y => 44 + (y - x0) / (x1 - x0) * (W - 76), Y = v => H - 26 - v / top * (H - 40);
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.innerHTML = [0, .5, 1].map(t => `<line x1="44" x2="${W - 32}" y1="${Y(top * t * .9)}" y2="${Y(top * t * .9)}" stroke="#fff" stroke-opacity=".18"/><text x="36" y="${Y(top * t * .9) + 5}" text-anchor="end">${num(top * t * .9)}</text>`).join('')
    + `<line x1="44" x2="${W - 32}" y1="${Y(r.p * k)}" y2="${Y(r.p * k)}" stroke="#ffc629" stroke-width="2.5"/><text x="${W - 34}" y="${Y(r.p * k) - 7}" text-anchor="end">usual now</text><path d="M${r.y.map((y, i) => `${X(y)} ${Y(r.v[i] * k)}`).join('L')}" fill="none" stroke="#9fd6b4" stroke-width="2"/>`
    + pts.map(([y, v]) => `<circle cx="${X(y)}" cy="${Y(v)}" r="4.5" fill="${y === 2023 ? '#fff' : '#9fd6b4'}"><title>${y}: ${num(v)}</title></circle>`).join('') + `<text x="${X(x0)}" y="${H - 5}">${x0}</text><text x="${X(x1)}" y="${H - 5}" text-anchor="middle">${x1}</text>`;
}
export const redraw = () => D && $('why') && show();
