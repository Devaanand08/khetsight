import { softmax, shrink } from './calc.js';
const $ = i => document.getElementById(i);
let info, meta, session, data, bmp, view = { z: 1, x: .5, y: .5 }, turn = 0, timer;

export async function initLeaf(h) {
  [info, meta] = await Promise.all([h.json('data/diseases.json'), h.json('model/leaf.json')]);
  const crops = [...new Set(meta.classes.map(c => info[c].crop))].sort();
  $('crop').innerHTML = '<option value="">Not sure</option>' + crops.map(c => `<option>${h.esc(c)}</option>`).join('');
  $('crop').value = h.get('crop') || '';
  $('crop').onchange = () => { h.set('crop', $('crop').value); if (data) show(h); };
  $('file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) run(f, h); };
  $('again').onclick = () => $('file').click();
  $('zoom').oninput = () => { view.z = +$('zoom').value; place(); later(h); };
  const cv = $('photo'); let from = null;
  cv.onpointerdown = e => { if (view.z > 1) { from = [e.clientX, e.clientY]; cv.setPointerCapture(e.pointerId); } };
  cv.onpointermove = e => { if (!from) return; const w = cv.clientWidth * view.z, t = cv.clientHeight * view.z; view.x -= (e.clientX - from[0]) / w; view.y -= (e.clientY - from[1]) / t; from = [e.clientX, e.clientY]; place(); };
  cv.onpointerup = cv.onpointercancel = () => { if (from) { from = null; later(h); } };
  const s = $('shot');
  s.ondragover = e => e.preventDefault();
  s.ondrop = e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) run(f, h); };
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
  view = { z: 1, x: .5, y: .5 }; $('zoom').value = 1; $('frame').hidden = false; $('shot').hidden = true; place(); data = null;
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
  const crop = $('crop').value, allow = meta.classes.map(c => !crop || info[c].crop === crop), e = h.esc;
  const p = softmax(data.logits, allow, meta.temperature), rank = p.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]).slice(0, 3).filter(r => r[0] > .02);
  const [v, i] = rank[0], d = info[meta.classes[i]], sure = v >= meta.sure, only = allow.filter(Boolean).length === 1;
  place();
  if (sure && !d.healthy && !only) heat(i);
  const list = a => '<ul>' + a.map(t => `<li>${e(t)}</li>`).join('') + '</ul>', pct = x => Math.round(x * 100);
  let o;
  if (only) o = `<div class="verdict unsure"><h2>Not enough examples</h2><p>The app has only seen healthy ${e(crop.toLowerCase())} leaves, so it cannot tell you about disease in this crop.</p></div>`;
  else {
    o = sure ? `<div class="verdict ${d.healthy ? '' : 'bad'}"><h2>${e(d.healthy ? 'Looks healthy' : d.name)}</h2><p>${e(d.crop)}${d.cause ? `. Cause: ${e(d.cause.toLowerCase())}` : ''}. ${pct(v)}% confident.</p></div>`
      : `<div class="verdict unsure"><h2>Not sure</h2><p>${crop ? '' : 'Choose the crop above. '}Zoom in until one leaf fills the picture, or take another photo in daylight.</p></div>`;
    o += '<div class="bars">' + rank.map(([q, j]) => { const t = info[meta.classes[j]]; return `<div><span>${e(t.crop)}: ${e(t.name.toLowerCase())}</span><span>${pct(q)}%</span><i style="--w:${q * 100}%"></i></div>`; }).join('') + '</div>';
    if (sure && !d.healthy) o += `<p><b>Check for this:</b> ${e(d.signs)} The yellow glow marks what the app looked at.</p><h3>Do now</h3>${list(d.now)}<h3>Next season</h3>${list(d.later)}`;
    o += `<p class="note">This is a first guess, not a laboratory test. Confirm with your Krishi Vigyan Kendra or call 1800 180 1551 before you spray.</p>`;
  }
  $('leafout').innerHTML = o; $('leafout').dataset.ms = data.ms;
}
