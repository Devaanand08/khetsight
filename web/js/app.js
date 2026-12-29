import { initLeaf } from './leaf.js';
import { initYield, redraw } from './yield.js';
import { openField } from './field.js';
import { openAsk } from './ask.js';
import { LANGS, T, setLang, setTheme, speak, quiet, pageText } from './lang.js';
const $ = i => document.getElementById(i);
const h = {
  esc: s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`),
  json: async u => { const r = await fetch(u); if (!r.ok) throw Error(u + ' ' + r.status); return r.json(); },
  live: async (u, o) => { const r = await fetch(u, { ...o, signal: AbortSignal.timeout(30000) }); if (!r.ok) throw Error('HTTP ' + r.status); return r.json(); },
  get: k => { try { return JSON.parse(localStorage.getItem('khetsight.' + k)); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem('khetsight.' + k, JSON.stringify(v)); } catch { /* storage is off: carry on */ } },
};

const started = {}, VIEWS = ['leaf', 'yield', 'field', 'ask'];
const fail = (el, e) => { console.error(e); $(el).innerHTML = `<p class="err">${T('This part could not load. Connect to the internet and reload the page.')}</p>`; };
const now = () => (VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'leaf');
function route() {
  const v = now(); quiet();
  document.querySelectorAll('.view').forEach(s => s.classList.toggle('on', s.id === v));
  document.querySelectorAll('nav a').forEach(a => (a.hash === '#' + v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  scrollTo(0, 0);
  if (v === 'field') openField(h);
  if (v === 'yield') started.yield ? redraw() : (started.yield = initYield(h).catch(e => { started.yield = null; fail('yieldout', e); }));
  if (v === 'ask') openAsk(h).catch(e => fail('talk', e));
}

async function trust() {
  if (!$('about').open) return;
  try {
    const [m, y] = await Promise.all([h.json('model/leaf.json'), h.json('data/yield_report.json')]), a = m.auto, p = v => Math.round(v * 100);
    $('trust').innerHTML = `<ul><li>${T('Checking that it is a leaf: {0} in 100 everyday photos were refused. {1} in 100 real leaf photos from fields were refused by mistake.', p(a.not_a_leaf.refused), p(a.field.refused_as_not_a_leaf))}</li><li>${T('Finding the crop: on photos taken in real fields, the app names the crop by itself for {0} in 100, and is right for {1} in 100 of those. For the rest it asks you.', p(a.field.named_by_itself), p(a.field.crop_right_when_named))} ${T('It wrongly names about {0} in 100 photos of crops it does not know.', p(a.unknown_crops.wrongly_named))}</li><li>${T('Finding the disease: right about {0} times in 100 on those field photos. For rice, {1} in 100, on photos similar to the ones it learned from.', p(a.field.disease_right), p(a.rice.disease_right))}</li><li>${T('Harvest: half of the 2023-24 district figures were within {0}% of the estimate. It is a district figure, not a promise for one field.', Math.round(y.test_2023_24.model.median_APE))}</li><li>${T('My field: the greenness, heat and water readings come from real satellites. The watering advice is calculated from weather and has not been checked with soil sensors.')}</li><li>${T('Ask: the helper can misunderstand you. Check important advice with your agriculture officer.')}</li></ul><p>${T('Your photos stay on your phone. Your field\'s location is sent only to the map, weather and satellite services.')} ${T('When you speak, your browser may send the sound to its maker to turn it into text.')}</p>`;
  } catch (e) { fail('trust', e); }
}
$('about').ontoggle = trust;

document.querySelectorAll('[data-lang]').forEach(b => (b.onclick = () => change(b.dataset.lang))); $('lang').onchange = () => change($('lang').value);
const change = l => setLang(l, h).then(trust).catch(e => { console.error(e); $('lang').value = document.documentElement.lang; alert('This language could not load. Connect to the internet once and try again.'); });
$('theme').onclick = () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark', h);
document.addEventListener('click', e => { const b = e.target.closest('.read'); if (b) speak(pageText(b.closest('.view')), b, m => { const p = b.parentElement; p.querySelector('.err')?.remove(); b.insertAdjacentHTML('afterend', `<p class="err hush">${h.esc(m)}</p>`); }); });
addEventListener('pagehide', quiet);

addEventListener('hashchange', route);
(async () => {
  const l = h.get('lang') || (navigator.languages || []).map(x => x.slice(0, 2)).find(x => LANGS[x]) || 'en';
  await setLang(LANGS[l] ? l : 'en', h).catch(e => { console.error(e); return setLang('en', h); });
  route(); initLeaf(h).catch(e => fail('leafout', e));
})();
let wide = innerWidth; addEventListener('resize', () => { if (innerWidth !== wide) { wide = innerWidth; if (now() === 'yield') redraw(); } });

let prompt; const btn = $('install'), ios = /iphone|ipad/i.test(navigator.userAgent), standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); prompt = e; btn.hidden = false; });
if (ios && !standalone) btn.hidden = false;
btn.onclick = async () => { if (prompt) { prompt.prompt(); await prompt.userChoice; prompt = null; btn.hidden = true; } else btn.textContent = T('Tap Share, then Add to Home Screen'); };
// Files fetched before the offline helper was ready are handed to it, so the first visit is enough.
h.keep = () => navigator.serviceWorker?.ready.then(r => r.active.postMessage({ keep: performance.getEntriesByType('resource').map(e => e.name).filter(u => u.startsWith(location.origin)) }));
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(e => console.warn('offline mode unavailable', e));
h.keep();
