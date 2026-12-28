// Languages, dark mode and the phone's own reading voice.
export const LANGS = { en: ['English', 'en-IN'], ta: ['தமிழ்', 'ta-IN'], hi: ['हिन्दी', 'hi-IN'] };
const ROW = { ta: 0, hi: 1 }, root = document.documentElement;
let words = {}, fixed = null;
export let lang = 'en';
export const locale = () => LANGS[lang][1];
// Every sentence is written in English in the code. data/words.json holds its Tamil and Hindi.
export const T = (s, ...a) => (words[s]?.[ROW[lang]] || s).replace(/\{(\d)\}/g, (_, i) => a[i] ?? '');
export const inLang = (s, l) => words[s]?.[ROW[l]] || s;
export const loadWords = async h => (words = Object.keys(words).length ? words : await h.json('data/words.json'));

function collect() {                         // the words that stand in index.html itself
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), o = [];
  while (w.nextNode()) { const n = w.currentNode, s = n.data.trim(); if (s && !n.parentElement.closest('script,noscript,[data-keep]')) o.push([n, s, n.data]); }
  document.querySelectorAll('[aria-label],[placeholder]').forEach(e => ['aria-label', 'placeholder'].forEach(k => e.hasAttribute(k) && !e.closest('[data-keep]') && o.push([e, e.getAttribute(k), k])));
  return o;
}
export async function setLang(l, h) {
  fixed ??= collect(); if (l !== 'en') await loadWords(h);
  lang = l; root.lang = l; h.set('lang', l);
  for (const [n, s, x] of fixed) n.nodeType === 3 ? (n.data = x.replace(s, T(s))) : n.setAttribute(x, T(s));
  document.querySelectorAll('[data-lang]').forEach(b => b.setAttribute('aria-pressed', b.dataset.lang === l)); document.getElementById('lang').value = l;
  quiet(); document.dispatchEvent(new Event('lang'));
}
export function setTheme(t, h) { root.dataset.theme = t; h.set('theme', t); document.querySelector('meta[name=theme-color]').content = t === 'dark' ? '#0c1913' : '#ffffff'; }

// Reading aloud. The voices belong to the phone, so a language can be missing.
const S = window.speechSynthesis; let turn = 0;
export const script = s => (/[஀-௿]/.test(s) ? 'ta-IN' : /[ఀ-౿]/.test(s) ? 'te-IN' : /[ಀ-೿]/.test(s) ? 'kn-IN' : /[ഀ-ൿ]/.test(s) ? 'ml-IN' : /[ঀ-৿]/.test(s) ? 'bn-IN' : /[઀-૿]/.test(s) ? 'gu-IN' : /[਀-੿]/.test(s) ? 'pa-IN' : /[ऀ-ॿ]/.test(s) ? 'hi-IN' : 'en-IN');
const voices = () => new Promise(r => { const v = S.getVoices(); if (v.length) return r(v); const t = setTimeout(() => r(S.getVoices()), 1200); S.addEventListener('voiceschanged', () => { clearTimeout(t); r(S.getVoices()); }, { once: true }); });
export function quiet() { turn++; S?.cancel(); document.querySelectorAll('.say.on').forEach(b => b.classList.remove('on')); }
export async function speak(text, btn, miss, code = script(text)) {
  if (btn?.classList.contains('on')) return quiet();
  quiet(); if (!S) return miss(T('This browser cannot read aloud. Try Chrome or Safari.'));
  const me = turn, all = await voices(), two = code.slice(0, 2); if (me !== turn) return;
  const v = all.find(x => x.lang.replace('_', '-') === code) || all.find(x => x.lang.toLowerCase().startsWith(two));
  if (!v && all.length && two !== 'en') return miss(T('This phone has no voice for this language. Add it in the phone settings under Text-to-speech, then try again.'));
  const parts = text.match(/[^.!?।\n]+[.!?।]*/g)?.map(s => s.trim()).filter(Boolean) || []; btn?.classList.add('on');
  for (const p of parts) {                   // sentence by sentence: long texts get cut off by some browsers
    if (me !== turn) return;
    await new Promise(r => { const u = new SpeechSynthesisUtterance(p); u.lang = code; if (v) u.voice = v; u.rate = .95; u.onend = u.onerror = r; S.speak(u); });
  }
  if (me === turn) btn?.classList.remove('on');
}
// What a person would read on the page: headings and sentences, without menus, maps and closed parts.
export function pageText(view) {
  const box = [...view.querySelectorAll('[data-read]')].filter(e => e.innerText.trim()), from = box.length ? box : [view], o = [];
  for (const b of from) b.querySelectorAll('h1,h2,h3,p,li,.n,.scale div,.about-pic').forEach(e => {
    if (e.closest('nav,.leaflet-container,button,.hush') || (e.closest('details:not([open])') && !e.closest('summary')) || !e.offsetParent) return;
    const s = e.innerText.replace(/\s+/g, ' ').trim(); if (s) o.push(/[.!?।]$/.test(s) ? s : s + '.');
  });
  return o.join('\n');
}
