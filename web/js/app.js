import { index, words } from './calc.js';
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
  const v = ['leaf', 'yield', 'field', 'guides', 'help'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'leaf';
  document.querySelectorAll('.view').forEach(s => s.classList.toggle('on', s.id === v));
  document.querySelectorAll('nav a').forEach(a => (a.hash === '#' + v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  scrollTo(0, 0);
  if (v === 'field') openField(h);
  if (v === 'yield') started.yield ? redraw() : (started.yield = initYield(h).catch(e => { started.yield = null; fail('yieldout', e); }));
  if (v === 'guides') started.guides ??= guides().catch(e => { started.guides = null; fail('askout', e); });
  if (v === 'help') started.help ??= help().catch(e => { started.help = null; fail('trust', e); });
}

async function guides() {
  const docs = await h.json('data/guides.json'), search = index(docs);
  $('suggest').innerHTML = ['Seed rate for wheat', 'Maize fertilizer', 'Ragi sowing time', 'Mango malformation symptoms'].map(q => `<button class="quiet">${q}</button>`).join('');
  const go = q => {
    q = q.trim(); if (!q) return; $('q').value = q; const r = search(q).slice(0, 4), want = new Set(words(q));
    $('askout').innerHTML = r.length ? r.map(({ i }) => `<div class="res"><h3>${h.esc(docs[i][0])}</h3><p>${docs[i][1].split(/([A-Za-z]+)/).map(t => (words(t).some(w => want.has(w)) ? `<mark>${h.esc(t)}</mark>` : h.esc(t))).join('')}</p></div>`).join('') + '<p class="note">Passages are copied from scanned crop guides, so a few words may be garbled. Check seed, fertilizer and spray amounts with your local officer.</p>'
      : '<p>Nothing in the guides matches. They cover rice, wheat, maize, millets, cotton, sugarcane, mango, guava, apple, flowers and a few more. Try the crop name with one topic.</p>';
  };
  $('ask').onsubmit = e => { e.preventDefault(); go($('q').value); };
  $('suggest').onclick = e => e.target.tagName === 'BUTTON' && go(e.target.textContent);
}

async function help() {
  $('links').innerHTML = [
    ['PM-KISAN', 'https://pmkisan.gov.in', 'Income support for farmer families. Check your status here.'],
    ['Crop insurance (PMFBY)', 'https://pmfby.gov.in', 'Insure a crop or report a loss.'],
    ['Soil Health Card', 'https://soilhealth.dac.gov.in', 'Get your soil tested and see your results.'],
    ['e-NAM', 'https://enam.gov.in', 'Market prices and online selling.'],
    ['myScheme', 'https://www.myscheme.gov.in', 'Find other central and state schemes you may qualify for.'],
    ['Find your Krishi Vigyan Kendra', 'https://kvk.icar.gov.in', 'Your district farm science centre.'],
  ].map(([t, u, d]) => `<div><a href="${u}" target="_blank" rel="noopener">${t}</a><br>${d}</div>`).join('');
  const [m, y] = await Promise.all([h.json('model/leaf.json'), h.json('data/yield_report.json')]), t = m.test, p = v => Math.round(v * 100) + '%';
  $('trust').innerHTML = `<div class="figs"><div><b>${p(t.leaf.top1_crop_known)}</b><span>One leaf, in the field</span><small>Zoomed to one leaf, crop chosen</small></div><div><b>${p(t.field.top1_crop_known)}</b><span>Whole field photo</span><small>Not zoomed, crop chosen. ${p(t.field.top1)} without the crop</small></div><div><b>${p(t.rice.top1_crop_known)}</b><span>Rice leaves</span><small>Same photo collection it learned from; expect less in new fields</small></div><div><b>${Math.round(100 - y.test_2023_24.model.median_APE)}%</b><span>Yield, typical accuracy</span><small>Half of 2023-24 district forecasts missed by ${Math.round(y.test_2023_24.model.median_APE)}% or less</small></div></div>
  <p>These were measured on photos and years the app had never seen. When it names a disease instead of saying "not sure", it is right about ${p(t.leaf.right_when_sure)} of the time on single leaves, so confirm before you spray. Satellite readings are measurements, but stress signs and watering advice are simple rules that have not been checked against sensors in the ground.</p><p>Your photos and field stay on your device. Your field's location is sent only to the weather, map and satellite services when you use the Field page.</p>`;
}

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
