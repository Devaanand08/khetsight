import { softmax, shrink } from './calc.js';
const $ = i => document.getElementById(i);
let info, meta, session, data, bmp, view = { z: 1, x: .5, y: .5 }, turn = 0, timer;

let crop = null, byCrop = {};
const list = (a, e) => '<ul>' + a.map(t => `<li>${e(t)}</li>`).join('') + '</ul>';

export async function initLeaf(h) {
  [info, meta] = await Promise.all([h.json('data/diseases.json'), h.json('model/leaf.json')]);
  for (const c of meta.classes) (byCrop[info[c].crop] ??= []).push(info[c]);
  for (const k in byCrop) if (byCrop[k].length < 2) delete byCrop[k];        // nothing to compare for these
  const order = ['Rice', 'Tomato', 'Potato', 'Maize', 'Capsicum', 'Grape', 'Apple'], names = Object.keys(byCrop).sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));
  $('crops').innerHTML = names.map(c => `<button data-c="${h.esc(c)}" aria-pressed="false"><img src="img/${byCrop[c].find(d => d.healthy).img}" alt="">${h.esc(c)}</button>`).join('') + '<button data-c="" aria-pressed="false"><i>?</i>Not listed or not sure</button>';
  $('crops').onclick = e => { const b = e.target.closest('button'); if (b) choose(b.dataset.c, h); };
  $('leaf').addEventListener('click', e => { if (e.target.closest('.pick')) $('file').click(); });
  $('file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) run(f, h); };
  $('zoom').oninput = () => { view.z = +$('zoom').value; place(); later(h); };
  const cv = $('photo'); let from = null;
  cv.onpointerdown = e => { if (view.z > 1) { from = [e.clientX, e.clientY]; cv.setPointerCapture(e.pointerId); } };
  cv.onpointermove = e => { if (!from) return; const w = cv.clientWidth * view.z, t = cv.clientHeight * view.z; view.x -= (e.clientX - from[0]) / w; view.y -= (e.clientY - from[1]) / t; from = [e.clientX, e.clientY]; place(); };
  cv.onpointerup = cv.onpointercancel = () => { if (from) { from = null; later(h); } };
  const last = h.get('crop'); choose(byCrop[last] ? last : 'Rice', h);
}

function choose(c, h) {
  crop = c; h.set('crop', c); const e = h.esc;
  $('crops').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.c === c));
  const d = [...(byCrop[c] || [])].sort((a, b) => !!b.healthy - !!a.healthy), low = c.toLowerCase();
  $('book').innerHTML = `<div class="upload"><div><b>${c ? `Check my ${e(low)} leaf` : 'Check my leaf'}</b>Take one leaf, close up, in daylight.</div><button class="pick">Take or choose a photo</button></div>`
    + (c ? `<h2>Healthy and sick ${e(low)} leaves</h2><p>Compare your leaf with these pictures.</p><div class="book">${d.map(t => `<article><img src="img/${t.img}" alt="${e(c)} leaf: ${e(t.name.toLowerCase())}" loading="lazy">${t.healthy ? '<h3 class="ok">Healthy</h3><p>Even green, with no spots, streaks or powder.</p>' : `<h3>${e(t.name)}</h3><p>${e(t.signs)}</p><details><summary>What to do</summary><b>Now</b>${list(t.now, e)}<b>Next season</b>${list(t.later, e)}</details>`}</article>`).join('')}</div>`
      : '<p>The app knows diseases of the crops shown above. For any other crop, such as cotton, wheat or pulses, it cannot give a useful answer yet.</p>');
  if (data) show(h);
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
async function run(file, h) {
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch { $('leafout').innerHTML = '<p class="err">This file could not be opened as a photo. Try a JPG or PNG.</p>'; return; }
  const k = 640 / Math.max(bmp.width, bmp.height), cv = $('photo'); cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
  view = { z: 1, x: .5, y: .5 }; $('zoom').value = 1; $('mine').hidden = false; place(); data = null; $('mine').scrollIntoView({ block: 'start' });
  $('leafout').innerHTML = `<p class="busy">Checking the leaf. The first check downloads the model (about ${Math.round(meta.mb + 15)} MB); after that it works offline.</p>`;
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
    h.keep?.(); data = { ms: Math.round(performance.now() - t), logits: Array.from({ length: K }, (_, i) => (L[i] + L[K + i]) / 2), cam: r.cam.data, side: r.cam.dims[2] };
    show(h);
  } catch (e) { console.error(e); if (me === turn) $('leafout').innerHTML = '<p class="err">The check could not run. If this is your first time, connect to the internet once so the model can download, then try again.</p>'; }
}

function heat(k) {
  const g = $('photo').getContext('2d'), n = data.side, a = data.cam.slice(k * n * n, (k + 1) * n * n), hi = Math.max(...a), lo = Math.max(0, Math.min(...a));
  const m = new OffscreenCanvas(n, n), c = m.getContext('2d'), im = c.createImageData(n, n);
  a.forEach((v, i) => { const t = Math.max(0, (v - lo) / (hi - lo || 1)); im.data.set([255, 198, 41, t > .45 ? t * 150 : 0], i * 4); });
  c.putImageData(im, 0, 0); g.imageSmoothingQuality = 'high'; g.drawImage(m, 0, 0, g.canvas.width, g.canvas.height);
}

function show(h) {
  const allow = meta.classes.map(c => (crop ? info[c].crop === crop : true)), e = h.esc;
  const rank = softmax(data.logits, allow, meta.temperature).map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]).slice(0, 3).filter(r => r[0] > .05);
  const [v, i] = rank[0], d = info[meta.classes[i]], sure = v >= meta.sure, name = t => (crop ? '' : t.crop + ': ') + (t.healthy ? 'healthy' : t.name.toLowerCase()), n = q => Math.round(q * 100);
  place(); if (sure && !d.healthy) heat(i);
  const pic = t => (t.img ? `<img src="img/${t.img}" alt="Example of ${e(t.name.toLowerCase())}">` : '');
  let o = sure ? `<div class="verdict ${d.healthy ? '' : 'bad'}"><h2>${d.healthy ? 'Your leaf looks healthy' : 'This looks like ' + e(d.name.replace(/^[A-Z](?=[a-z])/, x => x.toLowerCase()))}</h2><p>${crop ? '' : e(d.crop) + '. '}The app is ${n(v)}% sure.${d.urgent ? ' <b>Act quickly.</b>' : ''}</p></div>`
    : `<div class="verdict unsure"><h2>Not sure yet</h2><p>${crop ? '' : 'Choose your crop above. '}Zoom in until one leaf fills the picture, or take another photo in daylight.</p></div>`;
  if (sure && !d.healthy) o += `<div class="pair">${pic(d)}<div><b>Does your leaf look like this?</b><br>${e(d.signs)} The yellow glow on your photo shows where the app looked.</div></div><h3>What to do now</h3>${list(d.now, e)}<h3>Next season</h3>${list(d.later, e)}`;
  const rest = sure ? rank.slice(1) : rank;
  if (rest.length) o += `<h3>${sure ? 'It could also be' : 'It could be'}</h3>` + rest.map(([q, j]) => `<div class="pair">${pic(info[meta.classes[j]])}<div><b>${e(name(info[meta.classes[j]]).replace(/^./, x => x.toUpperCase()))}</b>, ${n(q)}%<br>${e(info[meta.classes[j]].signs || 'Even green, with no spots.')}</div></div>`).join('');
  $('leafout').innerHTML = o + '<p class="note">This is a first guess. Before you spray, ask your agriculture officer or call the free Kisan Call Centre: <a href="tel:18001801551">1800 180 1551</a>.</p>'; $('leafout').dataset.ms = data.ms;
}
