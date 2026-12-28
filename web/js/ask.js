import { understand, hasDose, TOPICS } from './know.js';
import { T, lang, LANGS, inLang, loadWords, speak, quiet, script } from './lang.js';
import { seen } from './leaf.js';
import { HELPER } from './config.js';
const $ = i => document.getElementById(i), Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
const PHONE = '1800 180 1551', MORE = { 'te-IN': 'తెలుగు', 'kn-IN': 'ಕನ್ನಡ', 'ml-IN': 'മലയാളം', 'mr-IN': 'मराठी', 'bn-IN': 'বাংলা', 'gu-IN': 'ગુજરાતી', 'pa-IN': 'ਪੰਜਾਬੀ' };
const IDEAS = ['My rice leaf has brown spots. What should I do?', 'When should I water?', 'What is a quintal?', 'How do I test my soil?'];
let h, info, log = [], busy = false, rec = null, ready = null;
const all = t => [t, inLang(t, 'ta'), inLang(t, 'hi')];

export const openAsk = helpers => (ready ??= (async () => {
  h = helpers; [info] = await Promise.all([h.json('data/diseases.json'), loadWords(h)]);
  const sp = $('speech'); sp.hidden = !HELPER;                 // more spoken languages need the AI helper
  sp.innerHTML = Object.values(LANGS).map(([n, c]) => `<option value="${c}">${n}</option>`).join('') + (HELPER ? Object.entries(MORE).map(([c, n]) => `<option value="${c}">${n}</option>`).join('') : ''); sp.value = LANGS[lang][1];
  $('askform').onsubmit = e => { e.preventDefault(); const t = $('q').value.trim(); if (t) { $('q').value = ''; send(t, false); } };
  $('mic').onclick = listen; $('ideas').onclick = e => { const b = e.target.closest('button'); if (b) send(b.textContent, false); };
  $('talk').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.say) { const m = log[+b.dataset.say]; speak(spoken(m), b, note); } else if (b.dataset.id) push({ kind: 'disease', ids: [b.dataset.id] });
    else if (b.dataset.crop) { const last = [...log].reverse().find(m => m.me); push(last ? understand(last.text + ' ' + b.dataset.crop, info, all) : { kind: 'crop', crop: b.dataset.crop, ids: [] }); }
  };
  document.addEventListener('lang', () => { sp.value = LANGS[lang][1]; if (rec) rec.abort(); ideas(); draw(); note(''); });
  ideas(); log.push({ kind: 'topic', topic: 'hello', ids: [] }); draw();
})().catch(e => { ready = null; throw e; }));

const note = t => ($('micnote').textContent = t), ideas = () => ($('ideas').innerHTML = IDEAS.map(t => `<button class="quiet">${h.esc(T(t))}</button>`).join(''));
function push(m) { log.push(m); draw(); const all = document.querySelectorAll('.msg'), last = all[all.length - (m.me ? 1 : 2)] || all[0]; last?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); return m; }

const go = { leaf: ['Leaf', 'Check a leaf photo'], yield: ['Harvest', 'Open Harvest'], field: ['My field', 'Open My field'] };
const link = k => (k === 'call' ? `<a class="btn" href="tel:18001801551">${T('Call {0}', PHONE)}</a>` : go[k] ? `<a class="btn" href="#${k}">${T(go[k][1])}</a>` : '');
const li = a => `<ul>${a.map(t => `<li>${h.esc(T(t))}</li>`).join('')}</ul>`;
function html(m) {
  const e = h.esc, pics = m.ids?.length ? `<div class="crops">${m.ids.map(k => `<button data-id="${e(k)}">${info[k].img ? `<img src="img/${info[k].img}" alt="">` : ''}${e(T(info[k].name))}</button>`).join('')}</div>` : '';
  switch (m.kind) {
    case 'ai': return `<p>${e(m.text).replace(/\n+/g, '</p><p>')}</p><small>${T('Answered by AI. It can be wrong, so check with your agriculture officer.')}</small>`;
    case 'disease': { const d = info[m.ids[0]]; return `${d.img ? `<img src="img/${d.img}" alt="">` : ''}<h2>${e(T(d.crop))}: ${e(T(d.name))}</h2><p>${e(T(d.signs))}</p><h3>${T('What to do now')}</h3>${li(d.now)}<h3>${T('How to prevent it')}</h3>${li(d.later)}<p>${T('To be surer, check a photo of the leaf.')}</p>${link('leaf')}`; }
    case 'crop': return `<p>${T(m.ids.length ? 'It could be one of these. Tap the one that looks like your leaf, or check a photo.' : 'What do you see on the leaf? Tell me the colour and shape of the spots, or check a photo.')}</p>${pics}${link('leaf')}`;
    case 'which': return `<p>${T('Which crop is it?')}</p><div class="tools">${['Rice', 'Tomato', 'Potato', 'Maize', 'Capsicum', 'Grape', 'Apple'].map(c => `<button class="quiet" data-crop="${c}">${e(T(c))}</button>`).join('')}</div>${link('leaf')}`;
    case 'other': return `<p>${T('I have not learned the diseases of that crop yet. Please call the free Kisan Call Centre on 1800 180 1551.')}</p>${link('call')}`;
    case 'topic': return `<p>${T(TOPICS[m.topic][1])}</p>${pics}${link(TOPICS[m.topic][2])}`;
    case 'wait': return `<p class="busy">${T('Thinking.')}</p>`;
    default: return `<p>${T('I did not understand that. Try other words, such as "yellow spots on tomato leaf", or call the free Kisan Call Centre on 1800 180 1551.')}</p>${link('call')}`;
  }
}
function draw() {
  const show = log.map((m, i) => (m.me ? `<div class="msg me">${h.esc(m.text)}</div>` : `<div class="msg">${m.down ? `<p><small>${T('The AI helper did not answer, so this comes from the app itself.')}</small></p>` : ''}${html(m)}${m.kind === 'wait' ? '' : `<br><button class="read quiet" data-say="${i}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10v4h4l5 4V6l-5 4ZM16.500 9a4 4 0 0 1 0 6M19 6.500a8 8 0 0 1 0 11"/></svg><span class="off">${T('Listen')}</span><span class="onn">${T('Stop reading')}</span></button>`}</div>`));
  $('talk').innerHTML = show.join('');
}
const spoken = m => { const d = document.createElement('div'); d.innerHTML = html(m); d.querySelectorAll('.btn,button,small').forEach(x => x.remove()); return [...d.querySelectorAll('h2,h3,p,li')].map(x => { const s = x.textContent.trim(); return /[.!?।]$/.test(s) ? s : s + '.'; }).join('\n'); };

async function send(text, voice) {
  if (busy) return; busy = true; quiet(); note(''); push({ me: true, text });
  const u = understand(text, info, all); let m = u;
  if (HELPER && navigator.onLine !== false && !(u.kind === 'topic' && ['dose', 'quintal', 'tonne', 'call', 'thanks', 'hello'].includes(u.topic))) {
    const wait = push({ kind: 'wait' });
    try {
      const say = log.filter(x => x.me || x.kind === 'ai').slice(-6, -1).map(x => ({ me: !!x.me, text: x.text.slice(0, 400) }));
      const r = await h.live(HELPER, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ q: text, lang: $('speech').selectedOptions[0].textContent, about: [...new Set([...(u.ids || []), ...(seen.id ? [seen.id] : [])])].slice(0, 4), crop: u.crop || '', seen: seen.id || '', before: say }) });
      const a = String(r.a || '').replace(/[*#`]+/g, '').trim(); if (!a) throw Error('empty answer');
      m = hasDose(a) ? { kind: 'topic', topic: 'dose', ids: [] } : { kind: 'ai', text: a };
    } catch (e) { console.warn('AI helper', e); m = { ...u, down: true }; }
    log.splice(log.indexOf(wait), 1);
  }
  push(m); busy = false; if (voice) speak(spoken(m), document.querySelector(`[data-say="${log.length - 1}"]`), note, m.kind === 'ai' ? (script(m.text) === 'hi-IN' && $('speech').value === 'mr-IN' ? 'mr-IN' : undefined) : LANGS[lang][1]);
}

function listen() {
  if (rec) { rec.stop(); return; }
  if (!Rec) return note(T('This browser cannot listen. Use Chrome or Safari, or the microphone on your phone keyboard.'));
  quiet(); note(''); const r = (rec = new Rec()), b = $('mic'); let heard = '', bad = '';
  r.lang = $('speech').value; r.interimResults = true; r.maxAlternatives = 1;
  r.onresult = e => { heard = [...e.results].map(x => x[0].transcript).join(' ').trim(); $('q').value = heard; };
  r.onerror = e => { bad = e.error; };
  r.onend = () => { rec = null; b.classList.remove('on'); b.setAttribute('aria-label', T('Tap and speak'));
    if (heard) { $('q').value = ''; send(heard, true); } else if (bad !== 'aborted') note(T({ 'not-allowed': 'The microphone is blocked. Allow it for this site in your browser settings.', 'service-not-allowed': 'The microphone is blocked. Allow it for this site in your browser settings.', network: 'Listening needs internet. You can type your question instead.', 'language-not-supported': 'This browser cannot listen in this language. You can type your question instead.' }[bad] || 'I could not hear you. Tap the button and speak again.')); };
  b.classList.add('on'); b.setAttribute('aria-label', T('Listening. Tap when done.'));
  try { r.start(); } catch (e) { console.warn(e); rec = null; b.classList.remove('on'); }
}
