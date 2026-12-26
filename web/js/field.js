import { hectares, water } from './calc.js';
import { scan, clearLayer } from './satellite.js';
const $ = i => document.getElementById(i);
let map, poly = [], shape, dots, h, job = 0;

export function openField(helpers) {
  if (map) { map.invalidateSize(); return; }
  h = helpers;
  map = L.map('map', { zoomControl: true }).setView([21, 79], 5);
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Imagery: Esri, Maxar, Earthstar Geographics' }).addTo(map);
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19 }).addTo(map);
  dots = L.layerGroup().addTo(map); shape = L.polygon([], { color: '#ffc629', weight: 3, fillOpacity: .08 }).addTo(map);
  map.on('click', e => { if (map.getZoom() < 13) { hint('Zoom in further before you mark corners.'); return; } poly.push([+e.latlng.lat.toFixed(6), +e.latlng.lng.toFixed(6)]); drawPoly(); });
  $('undo').onclick = () => { poly.pop(); drawPoly(); }; $('clear').onclick = () => { poly = []; drawPoly(); };
  $('locate').onclick = () => { hint('Finding you.'); navigator.geolocation ? navigator.geolocation.getCurrentPosition(p => { map.setView([p.coords.latitude, p.coords.longitude], 17); drawPoly(); }, () => hint('Your location is blocked or unavailable. Search for your village instead.'), { enableHighAccuracy: true, timeout: 15000 }) : hint('This device cannot share its location. Search for your village instead.'); };
  $('find').onsubmit = find; $('check').onclick = check;
  const s = h.get('field'); if (Array.isArray(s) && s.length > 2) { poly = s; drawPoly(); map.fitBounds(shape.getBounds(), { padding: [40, 40], maxZoom: 17 }); }
}
const hint = t => ($('maphint').textContent = t);

async function find(e) {
  e.preventDefault(); const q = $('place').value.trim(); if (!q) return; hint('Searching.');
  try {
    const r = (await h.live(`https://geocoding-api.open-meteo.com/v1/search?count=10&name=${encodeURIComponent(q)}`)).results || [], p = r.find(x => x.country_code === 'IN') || r[0];
    if (!p) { hint(`No place called "${q}" was found. Try the nearest town.`); return; }
    map.setView([p.latitude, p.longitude], 14); hint(`${[p.name, p.admin2, p.admin1].filter(Boolean).join(', ')}. Zoom in and tap each corner of your field.`);
  } catch { hint('Search needs an internet connection.'); }
}

function drawPoly() {
  job++; clearLayer(); $('waterout').innerHTML = $('satout').innerHTML = $('layers').innerHTML = '';
  shape.setLatLngs(poly); dots.clearLayers(); poly.forEach(p => L.circleMarker(p, { radius: 6, color: '#0b3f2c', weight: 2, fillColor: '#ffc629', fillOpacity: 1, interactive: false }).addTo(dots));
  const a = hectares(poly), ok = a >= .1 && a <= 400; $('check').disabled = !ok; h.set('field', poly);
  hint(poly.length < 3 ? 'Zoom in and tap each corner of your field.' : a < .1 ? 'This field is too small for the satellite, which sees squares of 10 by 10 metres.' : a > 400 ? 'This area is too large. Mark a single field.' : `${(a * 2.47105).toFixed(2)} acres (${a.toFixed(2)} hectares) marked.`);
}

async function check() {
  const id = ++job, c = shape.getBounds().getCenter(); $('check').disabled = true;
  await Promise.all([weather(c, id), scan({ poly: poly.map(p => [...p]), map, h, out: $('satout'), bar: $('layers'), alive: () => id === job })]);
  if (id === job) $('check').disabled = false;
}

async function weather(c, id) {
  const out = $('waterout'); out.innerHTML = '<p class="busy">Reading the weather for your field.</p>';
  try {
    const w = await h.live(`https://api.open-meteo.com/v1/forecast?latitude=${c.lat.toFixed(4)}&longitude=${c.lng.toFixed(4)}&daily=precipitation_sum,et0_fao_evapotranspiration&past_days=30&forecast_days=8&timezone=auto`);
    if (id !== job) return;
    const since = Math.min(30, Math.max(0, Math.round(+$('wet').value || 0))), r = water({ et0: w.daily.et0_fao_evapotranspiration, rain: w.daily.precipitation_sum, today: 30, daysSince: since, kc: +$('stage').value, soil: +$('soil').value });
    const [cls, t] = r.when === 0 ? ['bad', 'Water now'] : r.when !== null ? ['unsure', r.when === 1 ? 'Water tomorrow' : `Water in about ${r.when} days`] : ['', 'No watering needed this week'];
    out.innerHTML = `<div class="verdict ${cls}"><h2>${t}</h2><p>The crop has used about ${Math.round(r.now)} mm of stored water and starts to suffer near ${Math.round(r.limit)} mm. Over the next 7 days it needs about ${Math.round(r.needAhead)} mm and ${Math.round(r.rainAhead)} mm of rain is forecast.</p></div><p class="note">Estimated from weather, your soil type and the date you watered. Dig a hand deep to check before you decide. Not for flooded paddy.</p>`;
  } catch (e) { console.error(e); if (id === job) out.innerHTML = '<p class="err">Weather could not load. Check your connection and press the button again.</p>'; }
}

