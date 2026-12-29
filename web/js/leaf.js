import { softmax, shrink, nameCrop } from './calc.js';
import { T, lang, quiet } from './lang.js';
const $ = i => document.getElementById(i);
let info, meta, session, data, bmp, view = { z: 1, x: .5, y: .5 }, turn = 0, timer;

let fix = null, force = false, byCrop = {}, names;   // fix: the crop the farmer picked for this photo. force: they say it is a leaf
const list = (a, e) => '<ul>' + a.map(t => `<li>${e(T(t))}</li>`).join('') + '</ul>';
const advice = (t, e) => `<h3>${T('What to do now')}</h3>${list(t.now, e)}<h3>${T('How to prevent it')}</h3>${list(t.later, e)}`;
const more = (t, e) => (t.healthy ? '' : `<details><summary>${T('What to do and how to prevent it')}</summary>${advice(t, e)}</details>`);
const pic = (t, e) => (t.img ? `<img src="img/${t.img}" alt="${e(T(t.name))}">` : '');

export async function initLeaf(h) {
  [info, meta] = await Promise.all([h.json('data/diseases.json'), h.json('model/leaf.json')]);
  for (const c of meta.classes) (byCrop[info[c].crop] ??= []).push(info[c]);
  for (const k in byCrop) if (byCrop[k].length < 2) delete byCrop[k];        // one class only: nothing to compare, so no real check
  const order = ['Rice', 'Tomato', 'Potato', 'Maize', 'Capsicum', 'Grape', 'Apple']; names = Object.keys(byCrop).sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));
  $('crops').innerHTML = names.map(c => button(c, h.esc)).join('');
  $('crops').onclick = e => { const b = e.target.closest('button'); if (b) browse(b.dataset.c, h); };
  $('leaf').addEventListener('click', e => { if (e.target.closest('.pick')) $('file').click(); });
  $('leafout').onclick = e => { const b = e.target.closest('[data-c]'); if (b) pick(b.dataset.c, h); if (e.target.closest('[data-force]')) { force = true; show(h); } };
  $('reset').onclick = reset;
  $('leafout').onchange = e => { if (e.target.id === 'other' && e.target.value) pick(e.target.value, h); };
  $('file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) run(f, h); };
  $('zoom').oninput = () => { view.z = +$('zoom').value; place(); later(h); };
  const cv = $('photo'); let from = null;
  cv.onpointerdown = e => { if (view.z > 1) { from = [e.clientX, e.clientY]; cv.setPointerCapture(e.pointerId); } };
  cv.onpointermove = e => { if (!from) return; const w = cv.clientWidth * view.z, t = cv.clientHeight * view.z; view.x -= (e.clientX - from[0]) / w; view.y -= (e.clientY - from[1]) / t; from = [e.clientX, e.clientY]; place(); };
  cv.onpointerup = cv.onpointercancel = () => { if (from) { from = null; later(h); } };
  document.addEventListener('lang', () => { $('crops').innerHTML = names.map(c => button(c, h.esc)).join(''); browse(h.get('crop'), h); if (data) show(h); });
  const last = h.get('crop'); browse(byCrop[last] ? last : 'Rice', h);
}
const button = (c, e) => { const t = byCrop[c]?.find(d => d.healthy); return `<button data-c="${e(c)}" aria-pressed="false">${t ? `<img src="img/${t.img}" alt="">` : `<i>${e(c[0])}</i>`}${e(T(c))}</button>`; };
const low = t => (lang === 'en' ? t.replace(/^[A-Z](?=[a-z])/, x => x.toLowerCase()) : T(t));       // inside a sentence
const pick = (c, h) => { fix = c; if (byCrop[c]) browse(c, h); show(h); };

function browse(c, h) {                          // the picture guide under the photo check
  h.set('crop', c); const e = h.esc, d = [...byCrop[c]].sort((a, b) => !!b.healthy - !!a.healthy);
  $('crops').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.c === c));
  $('book').innerHTML = `<h2>${T('Healthy and sick {0} leaves', e(low(c)))}</h2><div class="book">${d.map(t => `<article><img src="img/${t.img}" alt="${e(T(c))}: ${e(T(t.name))}" loading="lazy">${t.healthy ? `<h3 class="ok">${T('Healthy')}</h3><p>${T('Even green, with no spots, streaks or powder.')}</p>` : `<h3>${e(T(t.name))}</h3><p>${e(T(t.signs))}</p>${more(t, e)}`}</article>`).join('')}</div>`;
}

async function load() {
  if (session) return session;
  const ort = await import('../vendor/ort.wasm.min.mjs');
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = new URL('../vendor/', import.meta.url).href;
  const parts = await Promise.all(meta.parts.map(async p => { const r = await fetch('model/' + p); if (!r.ok) throw Error(p + ' ' + r.status); return r.arrayBuffer(); }));
  const buf = await new Blob(parts).arrayBuffer();
  session = { ort, s: await ort.InferenceSession.create(buf, { executionProviders: ['wasm'] }) };
  return session;
}

const later = h => { clearTimeout(timer); timer = setTimeout(() => check(h), 350); };
// The part of the photo inside the frame, in photo pixels. The model sees exactly this.
const part = () => { const w = bmp.width / view.z, t = bmp.height / view.z; return [view.x * bmp.width - w / 2, view.y * bmp.height - t / 2, w, t]; };
function place() {
  const e = .5 / view.z; view.x = Math.min(1 - e, Math.max(e, view.x)); view.y = Math.min(1 - e, Math.max(e, view.y));
  const cv = $('photo'), g = cv.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(bmp, ...part(), 0, 0, cv.width, cv.height); cv.classList.toggle('pan', view.z > 1);
}
function reset() {                               // take the photo out again and go back to the start
  turn++; clearTimeout(timer); quiet(); bmp?.close(); bmp = data = fix = seen.id = null; force = false; $('leafout').innerHTML = ''; $('photo').width = $('photo').width; $('mine').hidden = true;
  scrollTo(0, 0); document.querySelector('.hero .pick').focus({ preventScroll: true });
}
async function run(file, h) {
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch { $('leafout').innerHTML = `<p class="err">${T('This file could not be opened as a photo. Try a JPG or PNG.')}</p>`; return; }
  const k = 640 / Math.max(bmp.width, bmp.height), cv = $('photo'); cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
  view = { z: 1, x: .5, y: .5 }; $('zoom').value = 1; $('mine').hidden = false; place(); data = null; fix = null; force = false; seen.id = null; $('mine').scrollIntoView({ block: 'start' });
  $('leafout').innerHTML = `<p class="busy">${T('Checking the leaf. The first check downloads about {0} MB; after that it works without internet.', Math.round(meta.mb + 15))}</p>`;
  await check(h);
}
async function check(h) {
  const me = ++turn, S = meta.size;
  try {
    const { ort, s } = await load(); if (me !== turn) return;
    const [px0, py0, pw, ph] = part(), k = Math.min(1, 2048 / Math.max(pw, ph)), w = Math.max(1, Math.round(pw * k)), t0 = Math.max(1, Math.round(ph * k));
    const full = new OffscreenCanvas(w, t0), c = full.getContext('2d', { willReadFrequently: true }); c.imageSmoothingQuality = 'high'; c.drawImage(bmp, px0, py0, pw, ph, 0, 0, w, t0);
    const px = shrink(c.getImageData(0, 0, w, t0).data, w, t0, S), x = new Float32Array(2 * 3 * S * S), n = S * S;      // squeezed square, as in the accuracy tests
    // second view is the mirror image; averaging both steadies the answer
    for (let y = 0; y < S; y++) for (let u = 0; u < S; u++) for (let k = 0; k < 3; k++) {
      const v = px[(y * S + u) * 3 + k]; x[k * n + y * S + u] = v; x[(3 + k) * n + y * S + S - 1 - u] = v;
    }
    const t = performance.now(), r = await s.run({ image: new ort.Tensor('float32', x, [2, 3, S, S]) }), K = meta.classes.length, L = r.logits.data;
    if (me !== turn) return;
    h.keep?.(); data = { ms: Math.round(performance.now() - t), logits: Array.from({ length: K }, (_, i) => (L[i] + L[K + i]) / 2), cam: r.cam.data, side: r.cam.dims[2], gate: [0, 1].map(i => (r.gate.data[i] + r.gate.data[2 + i]) / 2) };
    show(h);
  } catch (e) { console.error(e); if (me === turn) $('leafout').innerHTML = `<p class="err">${T('The check could not run. If this is your first time, connect to the internet once, then try again.')}</p>`; }
}

function heat(k) {
  const g = $('photo').getContext('2d'), n = data.side, a = data.cam.slice(k * n * n, (k + 1) * n * n), hi = Math.max(...a), lo = Math.max(0, Math.min(...a));
  const m = new OffscreenCanvas(n, n), c = m.getContext('2d'), im = c.createImageData(n, n);
  a.forEach((v, i) => { const t = Math.max(0, (v - lo) / (hi - lo || 1)); im.data.set([255, 198, 41, t > .45 ? t * 150 : 0], i * 4); });
  c.putImageData(im, 0, 0); g.imageSmoothingQuality = 'high'; g.drawImage(m, 0, 0, g.canvas.width, g.canvas.height);
}

const CALL = '<a href="tel:18001801551">1800 180 1551</a>';
export const seen = {};                          // the last result, so the Ask page can talk about it
function show(h) {
  const e = h.esc, n = q => Math.round(q * 100), P = c => softmax(data.logits, meta.classes.map(k => !c || info[k].crop === c), meta.temperature);
  const guess = nameCrop(P(), meta.classes.map(k => info[k].crop)), strange = data.gate[1] <= meta.gate.known, odd = data.gate[0] <= meta.gate.leaf, auto = !strange && !odd && guess[0][1] >= meta.auto.cut, crop = fix || (auto ? guess[0][0] : null), out = $('leafout'); out.dataset.ms = data.ms; out.dataset.crop = crop || ''; place(); seen.id = null;
  const others = `<label for="other">${T('Another crop')}</label><select id="other"><option value="">${T('Choose')}</option>${names.map(c => `<option value="${e(c)}">${e(T(c))}</option>`).join('')}<option value="none">${T('My crop is not in this list')}</option></select>`;
  if (odd && !force) {                           // not a leaf at all: no crop, no disease, no percentages
    out.innerHTML = `<div class="verdict unsure"><h2>${T('This does not look like a crop leaf')}</h2><p>${T('Take a photo of one leaf, close up, in daylight. The leaf should fill the picture.')}</p></div><button class="quiet" data-force>${T('It is a crop leaf. Check it anyway')}</button>`; return;
  }
  if (!crop) {
    out.innerHTML = `<div class="verdict unsure"><h2>${T(strange ? 'The app may not know this plant' : 'Which crop is this?')}</h2><p>${T(strange ? 'If it is one of these crops, tap it. If not, choose "My crop is not in this list".' : 'The app is not sure from this photo. Tap your crop to see the result.')}</p></div><div class="crops">${guess.slice(0, 3).map(g => button(g[0], e)).join('')}</div>${others}<p class="note">${T('A closer photo of one leaf in daylight also helps.')}</p>`; return;
  }
  const wrong = `<details><summary>${crop === 'none' ? T('Change the crop') : T('Not {0}? Change the crop', e(low(crop)))}</summary>${others}</details>`;
  if (!byCrop[crop]) {
    out.innerHTML = `<div class="verdict unsure"><h2>${crop === 'none' ? T('The app cannot check this crop yet') : T('The app cannot check {0} leaves yet', e(low(crop)))}</h2><p>${T('It has not learned enough to tell a healthy leaf from a sick one. It can check: {0}.', names.map(low).join(', '))}</p></div>${wrong}<p class="note">${T('For help with any crop, call the free Kisan Call Centre: {0}.', CALL)}</p>`; return;
  }
  const rank = P(crop).map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]).slice(0, 3).filter(r => r[0] > .05), [v, i] = rank[0], d = info[meta.classes[i]], sure = v >= meta.sure && !odd;
  seen.id = sure ? meta.classes[i] : null; if (sure && !d.healthy) heat(i);
  let o = `<p class="found">${fix ? T('Your crop: {0}', `<b>${e(T(crop))}</b>`) : T('Crop found from the photo: {0}', `<b>${e(T(crop))}</b>`)}</p>` + wrong
    + (strange || odd ? `<p class="err">${T('This photo does not look much like the {0} leaves the app has learned, so the result may be wrong.', e(low(crop)))}</p>` : '')
    + (sure ? `<div class="verdict ${d.healthy ? '' : 'bad'}"><h2>${d.healthy ? T('Your leaf looks healthy') : T('This looks like {0}', e(low(d.name)))}</h2><p>${fix ? T('The app is {0}% sure.', n(v)) : T('If this is {0}, the app is {1}% sure.', e(low(crop)), n(v))}${d.urgent ? ` <b>${T('Act quickly.')}</b>` : ''}</p></div>`
      : `<div class="verdict unsure"><h2>${T('Not sure which disease')}</h2><p>${T('Compare your leaf with the pictures below. Zooming in until one leaf fills the picture can help.')}</p></div>`);
  if (crop === 'Capsicum') o += `<p class="note">${T('Chilli leaves look very similar. The app has not learned chilli, so do not rely on this for chilli.')}</p>`;
  if (sure && d.healthy) o += `<h3>${T('How to keep it healthy')}</h3>` + list(['Check a few leaves every week, top and bottom.', 'Water the soil, not the leaves, and avoid too much nitrogen.', 'Remove any spotted leaves early.'], e);
  if (sure && !d.healthy) o += `<div class="pair">${pic(d, e)}<div><b>${T('Does your leaf look like this?')}</b><br>${e(T(d.signs))} ${T('The yellow glow on your photo shows where the app looked.')}</div></div>${advice(d, e)}`;
  const rest = sure ? rank.slice(1) : rank;
  if (rest.length) o += `<h3>${sure ? T('It could also be') : T('It could be')}</h3>` + rest.map(([q, j]) => { const t = info[meta.classes[j]]; return `<div class="pair">${pic(t, e)}<div><b>${e(T(t.name))}</b>, ${n(q)}%<br>${e(T(t.signs || 'Even green, with no spots, streaks or powder.'))}</div></div>${more(t, e)}`; }).join('');
  out.innerHTML = o + `<p class="note">${T('This is a first guess. Before you spray, ask your agriculture officer or call the free Kisan Call Centre: {0}.', CALL)}</p>`;
}
