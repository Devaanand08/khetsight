import { expected, sacks } from './calc.js';
import { T, lang } from './lang.js';
const $ = i => document.getElementById(i);
let idx, rep, D, h, got = '', unit = 'b', open = false;
const CROP = { 'Arhar/Tur': 'Tur (pigeon pea)', Bajra: 'Bajra (pearl millet)', Gram: 'Chana (chickpea)', Jowar: 'Jowar (sorghum)', Masoor: 'Masoor (lentil)', 'Moong(Green Gram)': 'Moong (green gram)', Ragi: 'Ragi (finger millet)', 'Rapeseed &Mustard': 'Mustard and rapeseed', Rice: 'Rice (paddy)', Sesamum: 'Til (sesame)', Soyabean: 'Soybean', Urad: 'Urad (black gram)' };
const SEASON = { Kharif: 'Kharif (monsoon)', Rabi: 'Rabi (winter)', Autumn: 'Autumn harvest', Winter: 'Winter harvest', Summer: 'Summer', 'Whole year': 'Whole year' };
const fill = (el, l, keep, names = {}) => { el.innerHTML = l.map(v => `<option value="${h.esc(v)}">${h.esc(T(names[v] || v))}</option>`).join(''); if (l.includes(keep)) el.value = keep; };
const num = v => (v < 10 ? +v.toFixed(1) : Math.round(v)).toLocaleString('en-IN'), title = c => T(CROP[c] || c);

export async function initYield(helpers) {
  h = helpers; [idx, rep] = await Promise.all([h.json('data/yield/index.json'), h.json('data/yield_report.json')]);
  const s = h.get('yield') || {}; fill($('state'), Object.keys(idx), s.state || 'Tamil Nadu'); if (s.area > 0) $('area').value = s.area;
  $('state').onchange = () => state({ crop: $('ycrop').value }); $('district').onchange = () => crops({ crop: $('ycrop').value, season: $('season').value });
  $('ycrop').onchange = () => seasons({}); $('season').onchange = $('area').oninput = show;
  document.addEventListener('lang', () => { const k = { crop: $('ycrop').value, season: $('season').value }; fill($('state'), Object.keys(idx), $('state').value); if (D) crops(k); });
  await state({ district: s.district || 'Thanjavur', crop: s.crop, season: s.season });
}
async function state(s) {
  $('yieldout').innerHTML = `<p class="busy">${T('Loading.')}</p>`;
  try { D = await h.json('data/yield/' + idx[$('state').value]); }
  catch { D = null; $('yieldout').innerHTML = `<p class="err">${T('This state could not load. Connect to the internet and choose it again.')}</p>`; return; }
  fill($('district'), Object.keys(D).sort(), s.district); crops(s);
}
function crops(s) { const c = Object.keys(D[$('district').value]).sort((a, b) => title(a).localeCompare(title(b), lang)); fill($('ycrop'), c, c.includes(s.crop) ? s.crop : 'Rice', CROP); seasons(s); }
function seasons(s) { fill($('season'), Object.keys(D[$('district').value][$('ycrop').value]), s.season, SEASON); show(); }

const SACK = '<svg viewBox="0 0 28 36" aria-hidden="true"><path d="M8 7C3 14 1 22 3 31c.5 3 2 4 5 4h12c3 0 4.500-1 5-4 2-9 0-17-5-24ZM7 1h14l-2 5H9Z"/></svg>';
function show() {
  const crop = $('ycrop').value, r = D[$('district').value][crop][$('season').value], a = +$('area').value, rice = crop === 'Rice', e = h.esc, bulky = ['Sugarcane', 'Banana'].includes(crop), place = $('district').value;
  h.set('yield', { state: $('state').value, district: place, crop, season: $('season').value, area: a });
  if (!(a > 0)) { $('yieldout').innerHTML = `<p>${T('Enter the size of your field in acres.')}</p>`; return; }
  // Farmers count in 50 kg bags. Sugarcane and banana are weighed in tonnes.
  const x = expected(r, crop, a), U = bulky ? .1 : 2, u = T(bulky ? 'tonnes' : 'bags'), n = q => num(q * U), plain = rice ? T('Paddy') : title(crop).replace(/ \(.*/, ''), what = lang === 'en' ? plain.toLowerCase() : plain, kg = x.usual * 2 < 10 ? Math.round(x.usual * 10) * 10 : Math.round(x.usual * 2) * 50;
  const pic = sacks(x.usual * 2);
  $('yieldout').innerHTML = `<div class="big" data-read><div><p class="sum">${a === 1 ? T('From 1 acre in {0}, expect about', e(place)) : T('From {0} acres in {1}, expect about', num(a), e(place))}</p><div class="n">${n(x.usual)} ${u}</div><p class="sub">${bulky ? T('of {0}', e(what)) : T('of {0}, 50 kg in each bag', e(what))}</p>
    ${bulky ? '' : `<div class="sacks">${SACK.repeat(pic.count)}</div><p class="about-pic">${pic.each === 1 ? '' : T('1 picture means {0} bags.', pic.each)} ${kg >= 100 ? T('Total weight about {0} kg.', kg.toLocaleString('en-IN')) : ''}</p>`}</div>
    <div><p class="sum">${T('In 8 out of 10 years, fields here give on average between')}</p><div class="scale">${[['Bad year', x.low], ['Usual', x.usual, 'mid'], ['Good year', x.high]].map(([t, v, c]) => `<div class="${c || ''}">${T(t)}<b>${n(v)}</b>${u}</div>`).join('')}</div></div></div>
    <h2>${T('How much did you get?')}</h2><p>${T('Enter your last harvest to see if your field is doing well.')}</p>
    <div class="row two"><div><label for="got">${T('My harvest')}</label><input id="got" type="number" min="0" step="any" inputmode="decimal" value="${e(got)}"></div><div><label for="gotu">${T('Counted in')}</label><select id="gotu"><option value="b">${T('bags of 50 kg')}</option><option value="k">${T('kilograms')}</option><option value="q">${T('quintals (1 quintal is 100 kg, or 2 bags)')}</option><option value="t">${T('tonnes (1 tonne is 1,000 kg, or 20 bags)')}</option></select></div></div><div id="cmp" aria-live="polite"></div>
    <details id="why" ${open ? 'open' : ''}><summary>${T('Where does this number come from?')}</summary><p>${T('It is the usual harvest in {0} district, worked out from government crop records up to 2019. Your own field can do better or worse.', e(place))}${rice ? ' ' + T('Government figures count milled rice. They are shown here as paddy, which weighs about one and a half times as much.') : ''}${rep.by_crop[crop] ? ' ' + T('For this crop the estimate is usually off by about {0}%.', Math.round(rep.by_crop[crop].typical_error_pct)) : ''}</p><p><b>${bulky ? T('Tonnes per acre, year by year') : T('Bags per acre, year by year')}</b></p><div class="dark"><svg class="chart" id="chart" role="img" aria-label="${T('Harvest per acre in past years')}"></svg></div></details>`;
  if (bulky && unit === 'b') unit = 't'; $('gotu').value = unit;
  const cmp = () => {
    got = $('got').value; unit = $('gotu').value; const m = +got * { q: 1, b: .5, k: .01, t: 10 }[unit]; if (!(m > 0)) { $('cmp').innerHTML = ''; return; }
    const d = `${n(Math.abs(m - x.usual))} ${u}`;
    const [cls, t, b] = m > x.high * 1.6 ? ['unsure', T('Please check the numbers'), T('That is far more than anyone usually gets from this field. Check the field size and the harvest.')]
      : m < x.low ? ['bad', T('Lower than your district usually gets'), `${T('You got {0} less than usual.', d)} ${T('Common reasons are too little water, disease or poor soil. Check a leaf, check your field, and get your soil tested.')}`]
        : m > x.high ? ['', T('Higher than your district usually gets'), `${T('You got {0} more than usual.', d)} ${T('Keep doing what works for you.')}`]
          : ['', T('Normal for your district'), Math.abs(m - x.usual) < x.usual * .03 ? T('You got the usual amount.') : `${m >= x.usual ? T('You got {0} more than usual.', d) : T('You got {0} less than usual.', d)} ${T('That is normal from one season to the next.')}`];
    $('cmp').innerHTML = `<div class="verdict ${cls}" data-read><h2>${t}</h2><p>${b}</p></div>`;
  };
  $('got').oninput = $('gotu').onchange = cmp; cmp();
  const k = expected({ l: 1, p: 1, h: 1 }, crop, 1).usual * U, why = $('why'); why.ontoggle = () => { open = why.open; if (open) draw(r, k); }; if (open) draw(r, k);
}

function draw(r, k) {
  const svg = $('chart'), W = svg.clientWidth || 340, H = 220, pts = r.y.map((y, i) => [y, r.v[i] * k]); if (r.n) pts.push([2023, r.n * k]);
  const x0 = r.y[0], x1 = Math.max(r.n ? 2023 : 0, r.y.at(-1), x0 + 1), top = Math.max(...pts.map(p => p[1]), r.p * k) * 1.15, X = y => 44 + (y - x0) / (x1 - x0) * (W - 76), Y = v => H - 26 - v / top * (H - 40);
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.innerHTML = [0, .5, 1].map(t => `<line x1="44" x2="${W - 32}" y1="${Y(top * t * .9)}" y2="${Y(top * t * .9)}" stroke="#fff" stroke-opacity=".18"/><text x="36" y="${Y(top * t * .9) + 5}" text-anchor="end">${num(top * t * .9)}</text>`).join('')
    + `<line x1="44" x2="${W - 32}" y1="${Y(r.p * k)}" y2="${Y(r.p * k)}" stroke="#ffc629" stroke-width="2.5"/><text x="${W - 34}" y="${Y(r.p * k) - 7}" text-anchor="end">${T('usual now')}</text><path d="M${r.y.map((y, i) => `${X(y)} ${Y(r.v[i] * k)}`).join('L')}" fill="none" stroke="#9fd6b4" stroke-width="2"/>`
    + pts.map(([y, v]) => `<circle cx="${X(y)}" cy="${Y(v)}" r="4.5" fill="${y === 2023 ? '#fff' : '#9fd6b4'}"><title>${y}: ${num(v)}</title></circle>`).join('') + `<text x="${X(x0)}" y="${H - 5}">${x0}</text><text x="${X(x1)}" y="${H - 5}" text-anchor="middle">${x1}</text>`;
}
export const redraw = () => D && $('why') && show();
