import { initLeaf } from './leaf.js';
import { initYield, redraw } from './yield.js';
import { openField } from './field.js';
const $ = i => document.getElementById(i);
const h = {
  esc: s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`),
  json: async u => { const r = await fetch(u); if (!r.ok) throw Error(u + ' ' + r.status); return r.json(); },
  live: async (u, o) => { const r = await fetch(u, { ...o, signal: AbortSignal.timeout(30000) }); if (!r.ok) throw Error('HTTP ' + r.status); return r.json(); },
  get: k => { try { return JSON.parse(localStorage.getItem('khetsight.' + k)); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem('khetsight.' + k, JSON.stringify(v)); } catch { /* storage is off: carry on */ } },
};

const started = {};
const fail = (el, e) => { console.error(e); $(el).innerHTML = '<p class="err">This part could not load. Connect to the internet and reload the page.</p>'; };
function route() {
  const v = ['leaf', 'yield', 'field'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'leaf';
  document.querySelectorAll('.view').forEach(s => s.classList.toggle('on', s.id === v));
  document.querySelectorAll('nav a').forEach(a => (a.hash === '#' + v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  scrollTo(0, 0);
  if (v === 'field') openField(h);
  if (v === 'yield') started.yield ? redraw() : (started.yield = initYield(h).catch(e => { started.yield = null; fail('yieldout', e); }));
}

$('about').ontoggle = async () => {
  if (!$('about').open || $('trust').innerHTML) return;
  try {
    const [m, y] = await Promise.all([h.json('model/leaf.json'), h.json('data/yield_report.json')]), t = m.test, p = v => Math.round(v * 100);
    $('trust').innerHTML = `<ul><li><b>Finding the crop:</b> on photos taken in real fields, the app names the crop by itself for ${p(m.auto.field.named_by_itself)} in 100, and is right for ${p(m.auto.field.crop_right_when_named)} in 100 of those. For the rest it asks you. It wrongly names about ${p(m.auto.unknown_crops.wrongly_named)} in 100 photos of crops it does not know.</li><li><b>Finding the disease:</b> right about ${p(m.auto.field.disease_right)} times in 100 on those field photos. For rice, ${p(m.auto.rice.disease_right)} in 100, on photos similar to the ones it learned from.</li><li><b>Harvest estimate:</b> half of the 2023-24 district figures were within ${Math.round(y.test_2023_24.model.median_APE)}% of the estimate. It is a district figure, not a promise for one field.</li><li><b>Field check:</b> the greenness, heat and water readings come from real satellites. The watering advice is calculated from weather and has not been checked with soil sensors.</li></ul><p>Your photos stay on your phone. Your field's location is sent only to the map, weather and satellite services.</p>`;
  } catch (e) { fail('trust', e); }
};

addEventListener('hashchange', route); route();
initLeaf(h).catch(e => fail('leafout', e));
let wide = innerWidth; addEventListener('resize', () => { if (innerWidth !== wide) { wide = innerWidth; if (location.hash === '#yield') redraw(); } });

let prompt; const btn = $('install'), ios = /iphone|ipad/i.test(navigator.userAgent), standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); prompt = e; btn.hidden = false; });
if (ios && !standalone) btn.hidden = false;
btn.onclick = async () => { if (prompt) { prompt.prompt(); await prompt.userChoice; prompt = null; btn.hidden = true; } else btn.textContent = 'Tap Share, then Add to Home Screen'; };
// Files fetched before the offline helper was ready are handed to it, so the first visit is enough.
h.keep = () => navigator.serviceWorker?.ready.then(r => r.active.postMessage({ keep: performance.getEntriesByType('resource').map(e => e.name).filter(u => u.startsWith(location.origin)) }));
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(e => console.warn('offline mode unavailable', e));
h.keep();
