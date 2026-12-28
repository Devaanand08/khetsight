import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { understand, hasDose, TOPICS } from '../web/js/know.js'; import worker from '../helper/worker.js'; import { sacks } from '../web/js/calc.js';
const I = JSON.parse(fs.readFileSync('web/data/diseases.json')), W = JSON.parse(fs.readFileSync('web/data/words.json')), names = t => [t, ...(W[t] || [t, t])];
const got = q => { const u = understand(q, I, names); return u.kind === 'disease' ? I[u.ids[0]].name : u.kind === 'topic' ? u.topic : u.kind; };
test('the built-in helper understands the same question in three languages', () => {
  for (const [want, ...qs] of [['Brown spot', 'My rice leaf has brown spots', 'என் நெல் இலையில் பழுப்பு புள்ளிகள்', 'मेरे धान की पत्ती पर भूरे धब्बे हैं'], ['Late blight', 'late blight in potato', 'உருளைக்கிழங்கு பின்பருவக் கருகல்', 'आलू में पछेती झुलसा'], ['water', 'When should I water?', 'எப்போது தண்ணீர் பாய்ச்ச வேண்டும்?', 'पानी कब देना चाहिए?'], ['quintal', 'what is a quintal', 'குவிண்டால் என்றால் என்ன?', 'क्विंटल क्या होता है?'], ['dose', 'which medicine for rice blast', 'நெல் நோய்க்கு என்ன மருந்து', 'टमाटर में कौन सी दवा छिड़कें'], ['none', 'who won the match']]) for (const q of qs) assert.equal(got(q), want, q);
});
test('every fixed sentence has Tamil and Hindi with the same blanks', () => {
  for (const [k, v] of Object.entries(W)) { assert.equal(v.length, 2, k); for (const t of v) { assert.ok(t.trim(), k); assert.deepEqual([...t.matchAll(/\{\d\}/g)].map(m => m[0]).sort(), [...k.matchAll(/\{\d\}/g)].map(m => m[0]).sort(), k); } }
  for (const t of Object.values(TOPICS)) assert.ok(W[t[1]], t[1]); for (const d of Object.values(I)) for (const s of [d.crop, ...(d.healthy ? [] : [d.name, d.signs, ...d.now, ...d.later])]) assert.ok(W[s], s);
});
test('answers with a spray dose are caught, ordinary amounts are not', () => { for (const s of ['Mix 2 ml per litre of water', '2 मिली प्रति लीटर पानी', 'ஒரு லிட்டர் தண்ணீருக்கு 2 மி.லி']) assert.ok(hasDose(s), s); for (const s of ['1 quintal is 100 kg', '45 bags from 1 acre', 'Water after 5 days']) assert.ok(!hasDose(s), s); });
test('bags are drawn with 1 to 12 sacks', () => { for (const b of [.4, 3, 12, 13, 91, 900, 40000]) { const s = sacks(b); assert.ok(s.count >= 1 && s.count <= 12, b); } });
const ask = (body, env, o = 'https://devaanand08.github.io', ip = '1') => worker.fetch(new Request('https://x.test/', { method: 'POST', headers: { Origin: o, 'CF-Connecting-IP': ip }, body: JSON.stringify(body) }), env);
test('the AI helper sends rules and facts, falls back to a second model, and refuses other sites and floods', async () => {
  const real = globalThis.fetch; globalThis.fetch = async () => new Response(JSON.stringify(I)); const calls = [];
  const env = { AI: { run: async (m, x) => { calls.push([m, x]); if (calls.length === 1) throw Error('busy'); return { choices: [{ message: { content: 'பதில்' } }] }; } } };
  try {
    const r = await ask({ q: 'என்ன செய்வது?', lang: 'தமிழ்', about: ['Rice___Brown_spot', '__proto__', 'nonsense'], crop: 'Rice', before: [{ me: true, text: 'hi' }] }, env), j = await r.json();
    assert.equal(j.a, 'பதில்'); assert.equal(calls.length, 2); assert.notEqual(calls[0][0], calls[1][0]);
    const sys = calls[1][1].messages[0].content; assert.match(sys, /Brown spot: Oval/); assert.match(sys, /Never give the name, dose/); assert.equal(calls[1][1].messages.at(-1).content, 'என்ன செய்வது?');
    assert.equal((await ask({ q: 'x' }, env, 'https://evil.test')).status, 403); assert.equal((await ask({ q: '' }, env)).status, 400);
    let last; for (let i = 0; i < 9; i++) last = await ask({ q: 'x' }, env, undefined, '2'); assert.equal(last.status, 429);
    assert.match(await (await worker.fetch(new Request('https://x.test/'), {})).text(), /MISSING/);
  } finally { globalThis.fetch = real; }
});
