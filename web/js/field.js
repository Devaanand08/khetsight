import { hectares, square, water } from './calc.js';
import { scan, clearLayer } from './satellite.js';
const $ = i => document.getElementById(i);
let map, poly = [], shape, dots, h, job = 0, exact = false;

export function openField(helpers) {
  if (map) { map.invalidateSize(); return; }
  h = helpers;
  map = L.map('map', { zoomControl: true }).setView([21, 79], 5);
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Imagery: Esri, Maxar, Earthstar Geographics' }).addTo(map);
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19 }).addTo(map);
  dots = L.layerGroup().addTo(map); shape = L.polygon([], { color: '#ffc629', weight: 3, fillOpacity: .08 }).addTo(map);
  map.on('click', ({ latlng: p }) => {
    if (map.getZoom() < 14) { map.setView(p, 16); hint('Good. Now tap the middle of your field.'); return; }
    const q = [+p.lat.toFixed(6), +p.lng.toFixed(6)];
    if (exact) poly.push(q); else poly = square(q, acres() / 2.47105); draw();
  });
  $('size').oninput = () => { if (!exact && poly.length) { const c = shape.getBounds().getCenter(); poly = square([c.lat, c.lng], acres() / 2.47105); draw(); } };
  $('exact').onclick = () => { exact = !exact; $('exact').setAttribute('aria-pressed', exact); $('exact').textContent = exact ? 'Use a simple square instead' : 'Draw the exact shape'; $('size').disabled = exact; poly = []; draw(); };
  $('clear').onclick = () => { poly = []; draw(); };
  $('locate').onclick = () => { hint('Finding you.'); navigator.geolocation ? navigator.geolocation.getCurrentPosition(p => { map.setView([p.coords.latitude, p.coords.longitude], 17); hint('You are here. Tap the middle of your field.'); }, () => hint('Your location is switched off or blocked. Search for your village instead.'), { enableHighAccuracy: true, timeout: 15000 }) : hint('This phone cannot share its location. Search for your village instead.'); };
  $('find').onsubmit = find; $('check').onclick = check;
  const s = h.get('field'); if (Array.isArray(s) && s.length > 2) { poly = s; $('size').value = +(hectares(poly) * 2.47105).toFixed(1); map.fitBounds(shape.setLatLngs(poly).getBounds(), { padding: [60, 60], maxZoom: 17 }); }
  draw();
}
const hint = t => ($('maphint').textContent = t), acres = () => Math.min(500, Math.max(.3, +$('size').value || 2));

async function places(q) {            // the map's own search first, so any name printed on the map can be found
  try {
    const r = await h.live(`https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates?f=json&countryCode=IND&maxLocations=6&outFields=LongLabel&SingleLine=${encodeURIComponent(q)}`);
    const l = (r.candidates || []).filter(c => c.score >= 80).map(c => [c.attributes?.LongLabel?.replace(/, IND$/, '') || c.address, c.location.y, c.location.x]);
    if (l.length) return l;
  } catch (e) { console.warn('first search failed', e); }
  const r = await h.live(`https://geocoding-api.open-meteo.com/v1/search?count=6&countryCode=IN&name=${encodeURIComponent(q)}`);
  return (r.results || []).map(p => [[p.name, p.admin2, p.admin1].filter(Boolean).join(', '), p.latitude, p.longitude]);
}
async function find(e) {
  e.preventDefault(); const q = $('place').value.trim(), box = $('found'); if (!q) return; hint('Searching.'); box.innerHTML = '';
  try {
    const l = (await places(q)).filter((p, i, a) => a.findIndex(o => o[0] === p[0]) === i);
    if (!l.length) { hint(`"${q}" was not found. Check the spelling, add the district (${q}, Salem), or try the nearest town.`); return; }
    const go = ([n, a, o]) => { map.setView([a, o], 16); hint(`${n}. Now tap the middle of your field.`); };
    go(l[0]);
    if (l.length > 1) { box.innerHTML = l.map((p, i) => `<button class="quiet" data-i="${i}">${h.esc(p[0])}</button>`).join(''); box.onclick = ev => { const b = ev.target.closest('[data-i]'); if (b) go(l[b.dataset.i]); }; }
  } catch (err) { console.error(err); hint('Search needs an internet connection.'); }
}

function draw() {
  job++; clearLayer(); $('waterout').innerHTML = $('satout').innerHTML = $('layers').innerHTML = ''; $('check').disabled = false; $('check').textContent = 'Check my field'; $('what').hidden = false;
  shape.setLatLngs(poly); dots.clearLayers(); if (exact) poly.forEach(p => L.circleMarker(p, { radius: 6, color: '#0b3f2c', weight: 2, fillColor: '#ffc629', fillOpacity: 1, interactive: false }).addTo(dots));
  h.set('field', poly);
  hint(exact ? (poly.length < 3 ? `Tap each corner of your field. ${poly.length} of at least 3 marked.` : `${(hectares(poly) * 2.47105).toFixed(1)} acres marked. Tap more corners, or press "Check my field".`) : poly.length ? 'Your field is the yellow square. Tap again to move it, then press "Check my field".' : map.getZoom() < 14 ? 'Search for your village, or tap the map to zoom in.' : 'Tap the middle of your field.');
}

async function check() {
  const a = hectares(poly);
  if (poly.length < 3 || a < .1 || a > 400) { hint(poly.length < 3 ? (exact ? 'Mark at least 3 corners first.' : 'First tap your field on the map. A yellow square will appear.') : a < .1 ? 'This is too small for the satellite. Mark at least a quarter of an acre.' : 'This is too large. Mark one field.'); $('maphint').scrollIntoView({ block: 'center' }); return; }
  const id = ++job, c = shape.getBounds().getCenter(); $('check').disabled = true; $('check').textContent = 'Checking. This takes up to half a minute.'; $('what').hidden = true; $('check').scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
  await Promise.all([weather(c, id), scan({ poly: poly.map(p => [...p]), map, h, out: $('satout'), bar: $('layers'), alive: () => id === job })]);
  if (id === job) { $('check').disabled = false; $('check').textContent = 'Check again'; }
}

async function weather(c, id) {
  const out = $('waterout'); out.innerHTML = '<p class="busy">Reading the weather for your field.</p>';
  try {
    const w = await h.live(`https://api.open-meteo.com/v1/forecast?latitude=${c.lat.toFixed(4)}&longitude=${c.lng.toFixed(4)}&daily=precipitation_sum,et0_fao_evapotranspiration&past_days=30&forecast_days=8&timezone=auto`);
    if (id !== job) return;
    const since = Math.min(30, Math.max(0, Math.round(+$('wet').value || 0))), r = water({ et0: w.daily.et0_fao_evapotranspiration, rain: w.daily.precipitation_sum, today: 30, daysSince: since, kc: +$('stage').value, soil: +$('soil').value });
    const [cls, t] = r.when === 0 ? ['bad', 'Water your field now'] : r.when !== null ? ['unsure', r.when === 1 ? 'Water tomorrow' : `Water in about ${r.when} days`] : ['', 'No need to water this week'];
    out.innerHTML = `<div class="verdict ${cls}"><h2>${t}</h2><p>${r.rainAhead >= 1 ? `About ${Math.round(r.rainAhead)} mm of rain is expected in the next 7 days, and the crop needs about ${Math.round(r.needAhead)} mm.` : `No rain is expected in the next 7 days, and the crop needs about ${Math.round(r.needAhead)} mm of water.`} Dig a hand deep first: if the soil there is still damp, wait.</p></div><p class="note">Worked out from the weather, your soil and your last watering. Not for flooded paddy.</p>`;
  } catch (e) { console.error(e); if (id === job) out.innerHTML = `<p class="err">${String(e).includes('429') ? 'The free weather service has reached its limit for today, so there is no watering advice. The satellite check still works.' : 'The weather could not load, so there is no watering advice. Check your connection and try again.'}</p>`; }
}

