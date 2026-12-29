import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { hectares, inside, water, softmax, nameCrop, square, expected } from '../web/js/calc.js';
const near = (a, b, t) => assert.ok(Math.abs(a - b) <= t, `${a} is not near ${b}`);

test('a 100 m square is one hectare', () => { const d = 100 / 111195, c = Math.cos(10.8 * Math.PI / 180); near(hectares([[10.8, 79], [10.8 + d, 79], [10.8 + d, 79 + d / c], [10.8, 79 + d / c]]), 1, .002); });
test('point in polygon', () => { const p = [[0, 0], [4, 0], [4, 4], [0, 4]]; assert.ok(inside(1, 1, p)); assert.ok(!inside(5, 1, p)); });
test('one tap makes a field of the right size', () => near(hectares(square([10.8, 79], 2)), 2, .01));
test('expected harvest: 1 t/ha of wheat on 2.47 acres is 10 quintals, and rice is given as paddy', () => { const r = { l: 1, p: 1, h: 2 }; near(expected(r, 'Wheat', 2.47105).usual, 10, 1e-6); near(expected(r, 'Rice', 2.47105).usual, 15, 1e-6); });
test('water: dry spell reaches the limit on the right day', () => {
  // limit = 100*0.6*0.5 = 30 mm; 5 mm a day; watered today
  const r = water({ et0: Array(12).fill(5), rain: Array(12).fill(0), today: 2, daysSince: 0, kc: 1, soil: 100 });
  assert.equal(r.limit, 30); assert.equal(r.now, 0); assert.equal(r.when, 6); });
test('water: rain resets the store and missing values do not break it', () => {
  const r = water({ et0: [5, 5, null, 5], rain: [0, 0, 50, 0], today: 3, daysSince: 3, kc: 1, soil: 100 }); assert.equal(r.now, 5); assert.equal(r.when, null); });
test('water: overdue field says now', () => assert.equal(water({ et0: Array(20).fill(6), rain: Array(20).fill(0), today: 12, daysSince: 12, kc: 1.1, soil: 70 }).when, 0));
test('softmax only shares among allowed classes', () => { const p = softmax([1, 9, 1], [true, false, true]); near(p[0], .5, 1e-9); assert.equal(p[1], 0); });
test('yield files are complete and ordered', () => { const ix = JSON.parse(fs.readFileSync('web/data/yield/index.json')); let n = 0;
  for (const f of Object.values(ix)) for (const c of Object.values(JSON.parse(fs.readFileSync('web/data/yield/' + f)))) for (const s of Object.values(c)) for (const r of Object.values(s)) { n++; assert.ok(r.l > 0 && r.l <= r.p && r.p <= r.h); assert.equal(r.y.length, r.v.length); }
  assert.ok(n > 9000); });
test('every class has advice, and only healthy ones have none', () => { for (const d of Object.values(JSON.parse(fs.readFileSync('web/data/diseases.json')))) assert.ok(d.healthy || (d.signs && d.now.length && d.later.length)); });
test('every crop a farmer can pick has a picture for each class', () => { const D = Object.values(JSON.parse(fs.readFileSync('web/data/diseases.json'))), n = {}; D.forEach(d => (n[d.crop] = (n[d.crop] || 0) + 1)); for (const d of D) if (n[d.crop] > 1) assert.ok(fs.existsSync('web/img/' + d.img)); });
import { indices, wetness, stress, median } from '../web/js/calc.js';
test('satellite indices match hand sums', () => { const v = indices(.04, .08, .05, .45, .2); near(v.ndvi, .8, 1e-9); near(v.ndwi, -.698, .001); near(v.ndmi, .3846, .001); near(v.evi, 2.5 * .4 / (.45 + .3 - .3 + 1), 1e-9); });
test('open water has positive NDWI', () => assert.ok(indices(.06, .07, .05, .02, .01).ndwi > 0));
test('radar wetness runs from this field dry to wet', () => { assert.equal(wetness([-14, -13, -12, -11, -10, -9, -8, -7, -14]), 0); assert.equal(wetness([-14, -13, -12, -11, -10, -9, -8, -7, -7]), 100); assert.equal(wetness([-9, -9]), null); });
test('median ignores cloud gaps', () => assert.equal(median([NaN, 3, 1, 2, NaN]), 2));
test('stress rules stay quiet for a normal field', () => { const f = { ndvi: .7, ndmi: .3 }; assert.deepEqual(stress({ now: f, before: f, around: f, heat: .3 }), []); assert.equal(stress({ now: { ndvi: .45, ndmi: .05 }, before: f, around: f, heat: 3 }).length, 4); });
import { shrink } from '../web/js/calc.js';
test('shrinking averages every pixel, also for uneven sizes', () => { const g = n => { const a = new Uint8ClampedArray(n * n * 4); for (let i = 0; i < n * n; i++) a[i * 4] = i % 2 ? 200 : 0; return a; };
  near(shrink(g(4), 4, 4, 2)[0], 100, 1e-3); const f = new Uint8ClampedArray(7 * 5 * 4).fill(90); shrink(f, 7, 5, 3).forEach(v => near(v, 90, 1e-3)); });
test('the crop is named by adding up its disease scores', () => { const g = nameCrop([.3, .3, .4], ['Rice', 'Rice', 'Maize']); assert.equal(g[0][0], 'Rice'); near(g[0][1], .6, 1e-9); });
test('every disease has steps to act on and at least three to prevent it', () => { for (const d of Object.values(JSON.parse(fs.readFileSync('web/data/diseases.json')))) if (!d.healthy) assert.ok(d.now.length && d.later.length > 2, d.name); });
test('the leaf model has all its parts, the leaf check included', () => { const m = JSON.parse(fs.readFileSync('web/model/leaf.json')); for (const p of m.parts) assert.ok(fs.statSync('web/model/' + p).size > 1000, p); assert.ok(m.parts.at(-1).includes('gate') && Number.isFinite(m.gate.leaf) && Number.isFinite(m.gate.known)); });
