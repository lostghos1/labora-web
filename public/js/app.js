// ===================== Config =====================
const API_BASE = '/api';
const ICON_KEYS = ['ball', 'droplet', 'image', 'music', 'food', 'pin', 'star', 'tree', 'building', 'camera'];
const DIFFICULTY_LEVELS = [
  { key: 'very_easy', label: 'Very easy', color: '#22C55E' },
  { key: 'easy', label: 'Easy', color: '#84CC16' },
  { key: 'moderate', label: 'Moderate', color: '#F59E0B' },
  { key: 'hard', label: 'Hard', color: '#F97316' },
  { key: 'very_hard', label: 'Very hard', color: '#EF4444' },
];
const RATING_LABELS = new Proxy({}, { get: (_, k) => tr('r' + k) });
const SELECT_ZOOM = 16;

const COPY = {
  en:{ view:"View", add:"Add", admin:"Admin",
       viewSub:"Discover places", near:"Near me", nearOff:"Show all places", nearTitle:"Within about 2 hours of you", nearNone:"No saved places within about 2 hours of your location.", nearLocating:"Locating…", nearDenied:"Could not get your location. Allow location access in the browser.", youAreHere:"You are here", noMatch:"No matching places.", heroTitle:"Discover amazing places", adminSub:"Manage content",
       viewDesc:"Browse and explore amazing locations shared by the community",
       categories:"Categories", mapHint:"Click the map or search an address to place a pin", addrPh:"Search an address or place…", showOnly:"Show only these on the map", showingOnly:"Showing only these · Show all", noPlaces:"No places here yet.", ofN:"of", places:"places", addrSaved:"Saved places", addrAddr:"Addresses", addrNone:"No results. Try a street and city.", locate:"Show my location",
       locations:"locations", location:"location", search:"Search locations…", clearFilter:"Clear Filter" },
  cs:{ view:"Zobrazit", add:"Přidat", admin:"Správa",
       viewSub:"Objevte místa", near:"Poblíž", nearOff:"Zobrazit všechna místa", nearTitle:"Do cca 2 hodin jízdy od vás", nearNone:"V okruhu cca 2 hodin jízdy nejsou žádná uložená místa.", nearLocating:"Zjišťuji polohu…", nearDenied:"Polohu se nepodařilo zjistit. Povolte přístup k poloze v prohlížeči.", youAreHere:"Jste zde", noMatch:"Žádná odpovídající místa.", heroTitle:"Objevte úžasná místa", adminSub:"Spravovat obsah",
       viewDesc:"Procházejte a objevujte úžasná místa sdílená komunitou",
       categories:"Kategorie", mapHint:"Klikněte na mapu nebo vyhledejte adresu", addrPh:"Hledat adresu nebo místo…", showOnly:"Zobrazit na mapě jen tyto", showingOnly:"Zobrazeno jen tyto · Zobrazit vše", noPlaces:"Zatím tu nejsou žádná místa.", ofN:"z", places:"míst", addrSaved:"Uložená místa", addrAddr:"Adresy", addrNone:"Nic nenalezeno. Zkuste ulici a město.", locate:"Zobrazit mou polohu",
       locations:"míst", location:"místo", search:"Hledat místa…", clearFilter:"Zrušit filtr" },
  de:{ view:"Ansicht", add:"Hinzufügen", admin:"Verwaltung",
       viewSub:"Orte entdecken", near:"In meiner Nähe", nearOff:"Alle Orte zeigen", nearTitle:"Etwa 2 Stunden Fahrt von Ihnen", nearNone:"Keine gespeicherten Orte im Umkreis von etwa 2 Stunden Fahrt.", nearLocating:"Standort wird ermittelt…", nearDenied:"Standort nicht verfügbar. Erlauben Sie den Standortzugriff im Browser.", youAreHere:"Sie sind hier", noMatch:"Keine passenden Orte.", heroTitle:"Entdecken Sie großartige Orte", adminSub:"Inhalte verwalten",
       viewDesc:"Durchstöbern Sie großartige Orte aus der Community",
       categories:"Kategorien", mapHint:"Auf die Karte klicken oder Adresse suchen", addrPh:"Adresse oder Ort suchen…", showOnly:"Nur diese auf der Karte zeigen", showingOnly:"Nur diese sichtbar · Alle zeigen", noPlaces:"Noch keine Orte hier.", ofN:"von", places:"Orte", addrSaved:"Gespeicherte Orte", addrAddr:"Adressen", addrNone:"Keine Treffer. Versuchen Sie Straße und Stadt.", locate:"Meinen Standort zeigen",
       locations:"Orte", location:"Ort", search:"Orte suchen…", clearFilter:"Filter löschen" }
};

for (const code in window.EXTRA_COPY) Object.assign(COPY[code], window.EXTRA_COPY[code]);
function tr(key) { return (COPY[lang] && COPY[lang][key]) || COPY.en[key] || key; }
function catName(c) {
  if (!c) return '';
  if (lang === 'cs' && c.label_cs) return c.label_cs;
  if (lang === 'de' && c.label_de) return c.label_de;
  const b = window.CAT_NAMES[c.id];
  return (lang !== 'en' && b && b[lang]) || c.label;
}

// ===================== State =====================
let mode = 'view';
let lang = 'en';
let theme = localStorage.getItem('labora_theme') || 'dark';
let locations = [];
let categories = [];
let markers = {};
let adminToken = sessionStorage.getItem('labora_admin_token') || null;
let currentDetailsId = null;
let activeFilters = new Set();
const expandedCatsAdmin = new Set();

// Wizard state
let wizardStep = 1;
let wizardLatLng = null;
const MAX_PHOTOS = 5;
let wizardPhotos = [];
let editPhotos = [];
let editingCatId = null;

hydrateIcons();

// ===================== Theme =====================
const themeToggleEl = document.getElementById('themeToggle');
function applyTheme() {
  document.documentElement.setAttribute('data-theme', theme);
  themeToggleEl.checked = theme === 'light';
}
themeToggleEl.addEventListener('change', () => {
  theme = themeToggleEl.checked ? 'light' : 'dark';
  localStorage.setItem('labora_theme', theme);
  applyTheme();
  if (typeof setTiles === 'function') setTiles();
});
applyTheme();

// ===================== Map setup =====================
const map = L.map('map', { zoomControl: true }).setView([50.7, 13.5], 7);
const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const TILE_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
let tileLayer = null;
// Free OpenStreetMap tiles need no key. Dark mode darkens them with a CSS filter (see .osm-tiles).
function setTiles() {
  if (tileLayer) return;
  tileLayer = L.tileLayer(TILE_URL, { maxZoom: 19, className: 'osm-tiles', attribution: TILE_ATTR }).addTo(map);
}
setTiles();

function pinIcon(color, iconKey) {
  const inner = ICONS[iconKey] || ICONS.pin;
  return L.divIcon({
    className: 'leaflet-div-icon pin-drop',
    html: `<div class="pin" style="position:relative;width:32px;height:42px;filter:drop-shadow(0 4px 6px rgba(0,0,0,.45));">
      <svg width="32" height="42" viewBox="0 0 30 40" xmlns="http://www.w3.org/2000/svg">
        <path d="M15 0C6.7 0 0 6.7 0 15c0 10.5 15 25 15 25s15-14.5 15-25C30 6.7 23.3 0 15 0z" fill="${color}" stroke="#fff" stroke-width="1.6"/>
      </svg>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="position:absolute;top:6px;left:9px;">${inner}</svg>
    </div>`,
    iconSize: [32, 42],
    iconAnchor: [16, 42],
  });
}

map.on('click', (e) => {
  if (mode !== 'add') return;
  if (wizardLatLng) { relocateWizard(e.latlng); return; }   // wizard already open: just move the pin
  openWizard(e.latlng);
});
function relocateWizard(latlng) {
  wizardLatLng = latlng;
  showSearchPin(latlng.lat, latlng.lng, '');
  document.getElementById('wizCoords').textContent = `${latlng.lat.toFixed(4)}, ${latlng.lng.toFixed(4)}`;
  setWizardAddress('');
  reverseGeocode(latlng).then(a => { if (a && wizardLatLng === latlng) setWizardAddress(a); });
}

// ===================== API helpers =====================
async function api(path, opts = {}) {
  const headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});
  if (adminToken) headers['Authorization'] = `Bearer ${adminToken}`;
  const res = await fetch(API_BASE + path, { ...opts, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((COPY[lang].errs || {})[data.error] || data.error || `Request failed (${res.status})`);
  return data;
}
function categoryById(id) {
  return categories.find(c => c.id === id) || { id, label: id, icon: 'pin', color: '#888888' };
}
async function refreshCategoryCounts() {
  try { categories = await api('/categories'); } catch (e) {}
}
async function loadAll() {
  document.getElementById('loadingBanner').classList.remove('hidden');
  try {
    [categories, locations] = await Promise.all([api('/categories'), api('/locations')]);
  } catch (err) {
    showToast(err.message, true);
    categories = []; locations = [];
  }
  document.getElementById('loadingBanner').classList.add('hidden');
  populateCategorySelects();
  renderCategoryLists();
  renderMarkers();
  updateStatusCluster();
}

// ===================== Category rendering ====================
function renderCategoryLists() {
  renderViewCategoryList();
  renderAdminCategoryList();
}

var expandedCatView = null;
var viewRoute = null;

function sortedByAge(list) { return [...list].sort((x, y) => String(x.created_at).localeCompare(String(y.created_at)) || x.id - y.id); }

function renderViewCategoryList() {
  const el = document.getElementById('categoryListView');
  const t = COPY[lang];
  el.innerHTML = '';
  categories.forEach((cat, idx) => {
    const n = locations.filter(l => l.category === cat.id).length;
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'cat-card' + (expandedCatView === cat.id ? ' open' : '') + (activeFilters.has(cat.id) ? ' filtered' : '');
    card.dataset.cat = cat.id;
    card.setAttribute('aria-expanded', expandedCatView === cat.id);
    card.style.setProperty('--i', idx);
    card.style.setProperty('--cat', cat.color);
    card.innerHTML = `<span class="cat-card-ico">${iconSvg(cat.icon, 18)}</span><span class="cat-card-name">${escapeHtml(catName(cat))}</span><span class="cat-card-count">${n}</span>`;
    card.addEventListener('click', () => setExpandedCatView(expandedCatView === cat.id ? null : cat.id));
    el.appendChild(card);
  });
  document.getElementById('clearFiltersBtn').classList.toggle('hidden', activeFilters.size === 0);
  renderCascade();
  updateBannerStats();
  drawRoute();
}

function updateBannerStats() {
  const t = COPY[lang];
  document.getElementById('statPlaces').textContent = locations.length;
  document.getElementById('statCats').textContent = categories.length;
  document.getElementById('statPlacesLabel').textContent = t.places;
  document.getElementById('statCatsLabel').textContent = t.categories.toLowerCase();
}

// the places of the open category cascade out below the category row as cards
function renderCascade() {
  if (typeof nearState !== 'undefined' && nearState) return renderNearCascade();
  const box = document.getElementById('catCascade');
  const t = COPY[lang];
  const cat = expandedCatView && categories.find(c => c.id === expandedCatView);
  if (!cat) { box.classList.remove('open'); return; }
  const locs = sortedByAge(locations.filter(l => l.category === cat.id));
  const filtered = activeFilters.has(cat.id);
  box.style.setProperty('--cat', cat.color);
  box.innerHTML = `<div class="cascade-inner">
    <div class="cascade-head">
      <span class="cascade-title"><span class="cat-card-ico">${iconSvg(cat.icon, 16)}</span>${escapeHtml(catName(cat))}<small>${locs.length} ${t.places}</small></span>
      <span class="cascade-actions">
        ${locs.length ? `<button class="cat-filter-btn${filtered ? ' on' : ''}" id="cascadeFilter">${filtered ? t.showingOnly : t.showOnly}</button>` : ''}
        <button class="x-btn" id="cascadeClose" aria-label="Close">${iconSvg('x', 16)}</button>
      </span>
    </div>
    <div class="cascade-row">
      ${locs.length ? locs.map((l, n) => `
        <button class="place-card" data-id="${l.id}" style="--n:${n}">
          <span class="place-media"${l.photo ? ` style="background-image:url('${l.photo.replace(/'/g, '%27')}')"` : ''}>
            ${l.photo ? '' : `<span class="place-fallback">${iconSvg(cat.icon, 30)}</span>`}
            <span class="place-num">${n + 1}</span>
            ${l.rating ? `<span class="place-rate">${l.rating}${iconSvg('star', 11)}</span>` : ''}
          </span>
          <span class="place-name">${escapeHtml(l.name)}</span>
          <span class="place-desc">${escapeHtml((l.description || '').slice(0, 70))}</span>
        </button>`).join('') : `<div class="empty-note">${t.noPlaces}</div>`}
    </div>
  </div>`;
  box.classList.add('open');
  box.querySelector('#cascadeClose').addEventListener('click', () => setExpandedCatView(null));
  const fb = box.querySelector('#cascadeFilter');
  if (fb) fb.addEventListener('click', () => toggleFilter(cat.id));
  box.querySelectorAll('.place-card').forEach(card => card.addEventListener('click', () => {
    const loc = locations.find(l => l.id === +card.dataset.id);
    if (!loc) return;
    showMap();
    flyToPlace(loc.lat, loc.lng, SELECT_ZOOM);
    openDetailsPanel(loc.id);
  }));
}

function setExpandedCatView(id) {
  if (nearState) stopNear(true);
  expandedCatView = id;
  document.querySelectorAll('#categoryListView .cat-card').forEach(b => {
    const on = b.dataset.cat === id;
    b.classList.toggle('open', on);
    b.setAttribute('aria-expanded', on);
  });
  renderCascade();
  drawRoute();
  if (id) {
    const pts = locations.filter(l => l.category === id).map(l => [l.lat, l.lng]);
    if (pts.length === 1) flyToPlace(pts[0][0], pts[0][1], 14);
    else if (pts.length > 1) flyToBoundsOffset(pts);
  }
}

// a dashed, softly moving line that links the places of the open category in the order they were added
function drawRoute() {
  if (viewRoute) { map.removeLayer(viewRoute); viewRoute = null; }
  if (mode !== 'view' || !expandedCatView) return;
  const pts = sortedByAge(locations.filter(l => l.category === expandedCatView)).map(l => [l.lat, l.lng]);
  if (pts.length < 2) return;
  viewRoute = L.polyline(pts, { className: 'route-line', weight: 3, dashArray: '2 11', lineCap: 'round', interactive: false, color: '#2F6FED' }).addTo(map);
}

// ---------- camera helpers: smooth flights, aware of the side panel ----------
function panelOffsetPx() {
  return window.innerWidth > 860 ? { x: 200, y: 0 } : { x: 0, y: Math.round(window.innerHeight * 0.2) };
}
function flyToPlace(lat, lng, zoom) {
  const z = Math.max(map.getZoom() > zoom ? map.getZoom() : zoom, zoom);
  const o = panelOffsetPx();
  const target = map.unproject(map.project([lat, lng], z).add([o.x, o.y]), z);
  map.flyTo(target, z, { duration: 1.15, easeLinearity: 0.22 });
}
function flyToBoundsOffset(pts) {
  const o = panelOffsetPx();
  map.flyToBounds(L.latLngBounds(pts), { paddingTopLeft: [60, 60], paddingBottomRight: [60 + (o.x ? 0 : 0), 60], maxZoom: 15, duration: 1.3, easeLinearity: 0.22 });
}

// ---------- Near me: places within about 2 hours' drive, connected to where you are ----------
var nearState = null, nearLayer = null, nearBusy = false;
const NEAR_MAX_MIN = 120;
function haversineKm(a, b) {
  const R = 6371, rad = x => x * Math.PI / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
function showMap() { const w = document.getElementById('mapWrap'); if (w.getBoundingClientRect().top > window.innerHeight * 0.45 || w.getBoundingClientRect().bottom < 0) w.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
function fmtDrive(min) { min = Math.round(min); return min >= 60 ? `${Math.floor(min / 60)} h ${min % 60 ? (min % 60) + ' min' : ''}`.trim() : `${min} min`; }
function setNearLabel() {
  const on = !!nearState, t = COPY[lang];
  document.getElementById('nearLabel').textContent = nearBusy ? t.nearLocating : on ? t.nearOff : t.near;
  const ic = document.querySelector('#nearBtn .btn-icon');
  if (ic) ic.innerHTML = iconSvg(on ? 'x' : 'target', 16);
  document.getElementById('nearBtn').classList.toggle('on', on);
}
async function roadTimes(origin, locs) {
  // real driving distances/times from the free OSRM demo server; falls back to an estimate
  try {
    const coords = [origin, ...locs].map(p => `${p.lng},${p.lat}`).join(';');
    const res = await fetch(`https://router.project-osrm.org/table/v1/driving/${coords}?sources=0&annotations=duration,distance`);
    const j = await res.json();
    if (j.code !== 'Ok') throw new Error('osrm');
    return locs.map((l, i) => ({ loc: l, min: j.durations[0][i + 1] / 60, km: j.distances[0][i + 1] / 1000, road: true }));
  } catch {
    return locs.map(l => { const km = haversineKm(origin, l) * 1.3; return { loc: l, min: km / 70 * 60, km, road: false }; });
  }
}
function startNear() {
  if (nearBusy) return;
  if (!navigator.geolocation) return showToast(COPY[lang].nearDenied, true);
  nearBusy = true; setNearLabel();
  navigator.geolocation.getCurrentPosition(async (pos) => {
    const origin = { lat: pos.coords.latitude, lng: pos.coords.longitude };
    const candidates = locations.filter(l => haversineKm(origin, l) <= 170);
    let items = candidates.length ? await roadTimes(origin, candidates) : [];
    items = items.filter(x => x.min <= NEAR_MAX_MIN).sort((x, y) => x.min - y.min);
    nearBusy = false;
    if (!items.length) { setNearLabel(); return showToast(COPY[lang].nearNone, true); }
    expandedCatView = null; activeFilters.clear();
    nearState = { origin, items };
    renderViewCategoryList(); renderMarkers(); drawNear(); updateStatusCluster(); setNearLabel();
  }, () => { nearBusy = false; setNearLabel(); showToast(COPY[lang].nearDenied, true); },
  { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 });
}
function drawNear() {
  if (nearLayer) { map.removeLayer(nearLayer); nearLayer = null; }
  if (!nearState) return;
  const { origin, items } = nearState;
  nearLayer = L.layerGroup().addTo(map);
  showMap();
  items.forEach(({ loc }, idx) => {
    const line = L.polyline([[origin.lat, origin.lng], [loc.lat, loc.lng]], { className: 'near-line', weight: 3, dashArray: '2 10', lineCap: 'round', interactive: false }).addTo(nearLayer);
    if (idx < 8) fetch(`https://router.project-osrm.org/route/v1/driving/${origin.lng},${origin.lat};${loc.lng},${loc.lat}?overview=simplified&geometries=geojson`)
      .then(r => r.json()).then(j => {
        if (!nearState || !nearLayer || j.code !== 'Ok') return;
        nearLayer.removeLayer(line);
        L.polyline(j.routes[0].geometry.coordinates.map(c => [c[1], c[0]]), { className: 'near-road', weight: 4, interactive: false }).addTo(nearLayer);
      }).catch(() => {});
  });
  L.marker([origin.lat, origin.lng], { interactive: false, keyboard: false,
    icon: L.divIcon({ className: 'leaflet-div-icon', iconSize: [28, 28], iconAnchor: [14, 14], html: '<div class="search-pin"><span></span></div>' }) })
    .bindTooltip(COPY[lang].youAreHere, { permanent: true, direction: 'top', offset: [0, -14], className: 'search-tip' }).addTo(nearLayer);
  map.flyToBounds(L.latLngBounds([[origin.lat, origin.lng], ...items.map(x => [x.loc.lat, x.loc.lng])]), { padding: [70, 70], maxZoom: 12, duration: 1.3 });
}
function stopNear(silent) {
  if (!nearState) return;
  nearState = null;
  if (nearLayer) { map.removeLayer(nearLayer); nearLayer = null; }
  setNearLabel();
  if (!silent) { renderViewCategoryList(); renderMarkers(); updateStatusCluster(); }
}
function renderNearCascade() {
  const box = document.getElementById('catCascade'), t = COPY[lang];
  const { items } = nearState;
  box.style.setProperty('--cat', 'var(--mode)');
  box.innerHTML = `<div class="cascade-inner">
    <div class="cascade-head">
      <span class="cascade-title"><span class="cat-card-ico">${iconSvg('target', 16)}</span>${t.nearTitle}<small>${items.length} ${t.places}</small></span>
      <span class="cascade-actions"><button class="cat-filter-btn on" id="cascadeFilter">${t.nearOff}</button></span>
    </div>
    <div class="cascade-row">${items.map(({ loc, km, min, road }, n) => {
      const cat = categoryById(loc.category);
      return `<button class="place-card" data-id="${loc.id}" style="--n:${n};--cat:${cat.color}">
        <span class="place-media"${loc.photo ? ` style="background-image:url('${loc.photo.replace(/'/g, '%27')}')"` : ''}>
          ${loc.photo ? '' : `<span class="place-fallback">${iconSvg(cat.icon, 30)}</span>`}
          <span class="place-num">${n + 1}</span>
        </span>
        <span class="place-name">${escapeHtml(loc.name)}</span>
        <span class="place-meta">${road ? '' : '≈ '}${Math.round(km)} km · ${fmtDrive(min)}</span>
      </button>`; }).join('')}</div></div>`;
  box.classList.add('open');
  box.querySelector('#cascadeFilter').addEventListener('click', () => stopNear());
  box.querySelectorAll('.place-card').forEach(card => card.addEventListener('click', () => {
    const loc = locations.find(l => l.id === +card.dataset.id);
    if (loc) { showMap(); flyToPlace(loc.lat, loc.lng, 14); openDetailsPanel(loc.id); }
  }));
}
document.getElementById('nearBtn').addEventListener('click', () => { nearState ? stopNear() : startNear(); });

// ---------- search in the banner: best matches cascade under the field ----------
var vsItems = [], vsActive = -1;
const vsInput = document.getElementById('searchInputView');
const vsBox = document.getElementById('viewSearchResults');
function scoreMatch(l, term) {
  const name = l.name.toLowerCase(), cat = (catName(categoryById(l.category)) || '').toLowerCase(), desc = (l.description || '').toLowerCase();
  if (name === term) return 120;
  if (name.startsWith(term)) return 100;
  if (name.split(/[\s\-,.]+/).some(w => w.startsWith(term))) return 80;
  if (name.includes(term)) return 60;
  if (cat.includes(term)) return 40;
  if (desc.includes(term)) return 20;
  return 0;
}
function renderViewSearch() {
  const term = vsInput.value.toLowerCase().trim();
  if (!term) { vsBox.classList.add('hidden'); vsItems = []; return; }
  vsItems = locations.map(l => ({ l, s: scoreMatch(l, term) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s || a.l.name.localeCompare(b.l.name)).slice(0, 6).map(x => x.l);
  vsBox.innerHTML = vsItems.length
    ? vsItems.map((l, i) => { const c = categoryById(l.category); return `<div class="addr-item${i === 0 ? ' active' : ''}" role="option" data-i="${i}"><span class="addr-badge" style="background:${c.color}26;color:${c.color}">${iconSvg(c.icon, 15)}</span><span class="addr-text"><b>${escapeHtml(l.name)}</b><small>${escapeHtml(catName(c))}</small></span></div>`; }).join('')
    : `<div class="addr-empty">${COPY[lang].noMatch}</div>`;
  vsActive = vsItems.length ? 0 : -1;
  vsBox.classList.remove('hidden');
}
function pickViewSearch(l) {
  if (!l) return;
  vsBox.classList.add('hidden');
  vsInput.value = l.name;
  showMap();
  flyToPlace(l.lat, l.lng, SELECT_ZOOM);
  openDetailsPanel(l.id);
}
vsInput.addEventListener('input', renderViewSearch);
vsInput.addEventListener('focus', renderViewSearch);
vsInput.addEventListener('keydown', (e) => {
  const rows = [...vsBox.querySelectorAll('.addr-item')];
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    if (!rows.length) return; e.preventDefault();
    vsActive = (vsActive + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length;
    rows.forEach((r, i) => r.classList.toggle('active', i === vsActive));
  } else if (e.key === 'Enter') { e.preventDefault(); pickViewSearch(vsItems[Math.max(vsActive, 0)]); }
  else if (e.key === 'Escape') { vsBox.classList.add('hidden'); vsInput.blur(); }
});
vsBox.addEventListener('mousedown', (e) => { const r = e.target.closest('.addr-item'); if (r) { e.preventDefault(); pickViewSearch(vsItems[+r.dataset.i]); } });
document.addEventListener('click', (e) => { if (!e.target.closest('.vb-actions .search-box')) vsBox.classList.add('hidden'); });

function renderAdminCategoryList() {
  const el = document.getElementById('categoryListAdmin');
  el.innerHTML = '';
  const term = document.getElementById('searchInputAdmin').value.toLowerCase().trim();

  categories.forEach(cat => {
    const block = document.createElement('div');
    block.className = 'cat-block';
    const catLocs = locations.filter(l => l.category === cat.id && (
      !term || l.name.toLowerCase().includes(term) || (l.description || '').toLowerCase().includes(term)
    ));
    const isExpanded = expandedCatsAdmin.has(cat.id) || (term && catLocs.length > 0);
    if (isExpanded) block.classList.add('expanded');

    const canDeleteCat = cat.id !== 'others';
    const header = document.createElement('div');
    header.className = 'cat-row';
    header.innerHTML = `
      <span class="cat-chevron">${iconSvg('chevronRight', 14)}</span>
      <span class="cat-icon-badge" style="background:${cat.color}33;color:${cat.color};">${iconSvg(cat.icon, 15)}</span>
      <span class="cat-name">${escapeHtml(catName(cat))}</span>
      <span class="cat-count">${cat.count}</span>
      <button class="cat-edit-btn" title="${tr('edit')}">${iconSvg('pencil', 14)}</button>
      ${canDeleteCat ? `<button class="cat-delete-btn" title="${tr('delete')}">${iconSvg('trash', 14)}</button>` : ''}
    `;
    header.querySelector('.cat-edit-btn').addEventListener('click', (e) => { e.stopPropagation(); startEditCategory(cat); });
    header.addEventListener('click', (e) => {
      if (e.target.closest('.cat-delete-btn') || e.target.closest('.cat-edit-btn')) return;
      if (expandedCatsAdmin.has(cat.id)) expandedCatsAdmin.delete(cat.id);
      else expandedCatsAdmin.add(cat.id);
      renderAdminCategoryList();
    });
    if (canDeleteCat) header.querySelector('.cat-delete-btn').addEventListener('click', () => deleteCategory(cat.id));
    block.appendChild(header);

    const nested = document.createElement('div');
    nested.className = 'cat-locations' + (isExpanded ? '' : ' hidden');
    if (catLocs.length === 0) {
      nested.innerHTML = `<div class="empty-note">${term ? tr('noLocationsMatch') : tr('noLocationsYet')}</div>`;
    } else {
      catLocs.forEach(loc => {
        const row = document.createElement('div');
        row.className = 'cat-loc-row';
        row.innerHTML = `
          <span class="name">${escapeHtml(loc.name)}</span>
          <span class="row-actions">
            <button class="edit" title="Edit">${iconSvg('pencil', 13)}</button>
            <button class="del" title="Delete">${iconSvg('trash', 13)}</button>
          </span>`;
        row.querySelector('.name').addEventListener('click', () => {
          flyToPlace(loc.lat, loc.lng, SELECT_ZOOM);
          openDetailsPanel(loc.id);
        });
        row.querySelector('.edit').addEventListener('click', (e) => { e.stopPropagation(); openDetailsPanel(loc.id, true); });
        row.querySelector('.del').addEventListener('click', (e) => { e.stopPropagation(); deleteLocation(loc.id); });
        nested.appendChild(row);
      });
    }
    block.appendChild(nested);
    el.appendChild(block);
  });
}
document.getElementById('searchInputAdmin').addEventListener('input', () => renderAdminCategoryList());

// Search in View mode: text search still narrows the map/markers alongside category filters

function toggleFilter(catId) {
  if (activeFilters.has(catId)) activeFilters.delete(catId);
  else activeFilters.add(catId);
  renderViewCategoryList();
  renderMarkers();
  updateStatusCluster();
  const pts = locations.filter(l => activeFilters.size === 0 || activeFilters.has(l.category)).map(l => [l.lat, l.lng]);
  if (pts.length > 1) flyToBoundsOffset(pts);
}
document.getElementById('clearFiltersBtn').addEventListener('click', () => {
  activeFilters.clear();
  renderViewCategoryList();
  renderMarkers();
  updateStatusCluster();
});

function populateCategorySelects() {
  ['wizCategory', 'editCategory'].forEach(id => {
    const sel = document.getElementById(id);
    const current = sel.value;
    sel.innerHTML = categories.map(c => `<option value="${c.id}">${escapeHtml(catName(c))}</option>`).join('');
    if (current) sel.value = current;
  });
  const newCatIcon = document.getElementById('newCatIcon');
  if (!newCatIcon.dataset.populated) {
    newCatIcon.innerHTML = ICON_KEYS.map(k => `<option value="${k}">${k.charAt(0).toUpperCase() + k.slice(1)}</option>`).join('');
    newCatIcon.dataset.populated = '1';
  }
}

// ===================== Status cluster (mode dot, filter tags, count) ====================
function updateStatusCluster() {
  const t = COPY[lang];
  document.getElementById('statusDot').className = 'status-dot mode-' + mode;
  document.getElementById('statusLabel').textContent = mode === 'view' ? t.view : mode === 'add' ? t.add : t.admin;

  const tagsEl = document.getElementById('filterTags');
  tagsEl.innerHTML = '';
  if (mode === 'view' && activeFilters.size > 0) {
    activeFilters.forEach(catId => {
      const cat = categoryById(catId);
      const tag = document.createElement('span');
      tag.className = 'filter-tag';
      tag.innerHTML = `${iconSvg(cat.icon, 12)} ${escapeHtml(catName(cat))} <button>${iconSvg('x', 11)}</button>`;
      tag.querySelector('button').addEventListener('click', () => toggleFilter(catId));
      tagsEl.appendChild(tag);
    });
  }

  const visibleCount = getVisibleLocations().length;
  const countPill = document.getElementById('countPill');
  if (mode === 'view' && (activeFilters.size > 0 || nearState)) {
    countPill.textContent = `${visibleCount} ${visibleCount === 1 ? t.location : t.locations} (${locations.length} ${tr('total')})`;
  } else {
    countPill.textContent = `${locations.length} ${locations.length === 1 ? t.location : t.locations}`;
  }
}

// ===================== Marker rendering (respects View filters + search) ====================
function getVisibleLocations() {
  if (mode !== 'view') return locations;
  if (typeof nearState !== 'undefined' && nearState) { const ids = new Set(nearState.items.map(x => x.loc.id)); return locations.filter(l => ids.has(l.id)); }
  return locations.filter(l => activeFilters.size === 0 || activeFilters.has(l.category));
}

function renderMarkers() {
  Object.values(markers).forEach(m => map.removeLayer(m));
  markers = {};
  getVisibleLocations().forEach(loc => {
    const cat = categoryById(loc.category);
    const marker = L.marker([loc.lat, loc.lng], { icon: pinIcon(cat.color, cat.icon) }).addTo(map);
    marker.bindTooltip(escapeHtml(loc.name), { direction: 'top', offset: [0, -40], className: 'pin-tip', opacity: 1 });
    marker.on('click', () => {
      flyToPlace(loc.lat, loc.lng, SELECT_ZOOM);
      openDetailsPanel(loc.id);
    });
    markers[loc.id] = marker;
  });
  updateStatusCluster();
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str || '';
  return div.innerHTML;
}
function showToast(message, isError = false) {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.className = 'toast' + (isError ? ' error' : '');
  toast.classList.remove('hidden');
  setTimeout(() => toast.classList.add('hidden'), 3200);
}

// ===================== Mode switching =====================
function setMode(next) {
  if (next === 'admin' && !adminToken) {
    document.getElementById('adminOverlay').classList.remove('hidden');
    document.getElementById('adminCode').focus();
    return;
  }
  mode = next;
  document.body.dataset.mode = mode;
  if (typeof stopNear === 'function') stopNear(true);
  if (typeof clearSearchPin === 'function') clearSearchPin();
  document.getElementById('viewModeBtn').classList.toggle('active', mode === 'view');
  document.getElementById('addModeBtn').classList.toggle('active', mode === 'add');
  document.getElementById('adminModeBtn').classList.toggle('active', mode === 'admin');
  document.getElementById('sidebarView').classList.toggle('hidden', mode !== 'view');
  document.getElementById('mapWrap').parentElement.dataset.mode = mode;
  document.getElementById('sidebarAdmin').classList.toggle('hidden', mode !== 'admin');
  document.getElementById('mainLayout').classList.toggle('full-map', mode !== 'admin');
  [document.getElementById('sidebarView'), document.getElementById('sidebarAdmin')]
    .forEach(el => el.classList.remove('collapsed'));
  document.getElementById('sidebarToggle').classList.remove('open');
  document.getElementById('mapHint').classList.toggle('hidden', mode !== 'add');
  document.getElementById('sidebarToggle').classList.toggle('hidden', mode !== 'admin');
  if (mode !== 'add' && !document.getElementById('addWizardOverlay').classList.contains('hidden')) closeWizard();
  document.getElementById('mapWrap').classList.toggle('add-cursor', mode === 'add');
  renderMarkers();
  if (typeof drawRoute === 'function') drawRoute();
  updateStatusCluster();
}
document.getElementById('viewModeBtn').addEventListener('click', () => setMode('view'));
document.getElementById('addModeBtn').addEventListener('click', () => setMode('add'));
document.getElementById('adminModeBtn').addEventListener('click', () => setMode('admin'));

document.getElementById('sidebarToggle').addEventListener('click', () => {
  const visible = document.querySelector('.sidebar:not(.hidden)');
  if (!visible) return;
  visible.classList.toggle('collapsed');
  document.getElementById('sidebarToggle').classList.toggle('open');
});

// ===================== Language =====================
function setLang(code) {
  lang = code;
  const t = COPY[lang];
  const flagMap = { en: '🇬🇧 English', de: '🇩🇪 Deutsch', cs: '🇨🇿 Čeština' };
  document.getElementById('langBtn').textContent = flagMap[code];
  document.getElementById('langMenu').classList.add('hidden');

  document.querySelector('#viewModeBtn').lastChild.textContent = t.view;
  document.querySelector('#addModeBtn').lastChild.textContent = t.add;
  document.querySelector('#adminModeBtn').lastChild.textContent = t.admin;
  document.querySelector('#mapHint').lastChild.textContent = ' ' + t.mapHint;
  document.getElementById('addrInput').placeholder = t.addrPh;
  document.getElementById('addrInput').setAttribute('aria-label', t.addrPh);
  document.getElementById('locateBtn').title = t.locate;
  if (typeof setNearLabel === 'function') { setNearLabel(); renderViewCategoryList(); }

  document.querySelector('#sidebarView h2').textContent = t.heroTitle;
  document.querySelector('#sidebarView .sidebar-sub').textContent = t.viewSub;
  document.querySelector('#sidebarView .sidebar-desc').textContent = t.viewDesc;
  document.querySelector('#sidebarAdmin h2').textContent = t.admin;
  document.querySelector('#sidebarAdmin .sidebar-sub').textContent = t.adminSub;

  document.querySelectorAll('.cat-heading').forEach(el => { el.textContent = t.categories; });
  if (typeof updateBannerStats === 'function') updateBannerStats();
  document.getElementById('searchInputView').placeholder = t.search;
  document.getElementById('searchInputAdmin').placeholder = t.search;
  document.querySelector('#clearFiltersBtn').lastChild.textContent = t.clearFilter;

  document.documentElement.lang = code;
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = tr(el.getAttribute('data-i18n')); });
  document.querySelectorAll('[data-i18n-ph]').forEach(el => { el.placeholder = tr(el.getAttribute('data-i18n-ph')); });
  document.querySelectorAll('[data-i18n-title]').forEach(el => { el.title = tr(el.getAttribute('data-i18n-title')); });
  // Redraw things whose text comes from data (category names, labels in open popups).
  if (typeof populateCategorySelects === 'function' && categories.length) {
    populateCategorySelects();
    if (typeof renderCategoryLists === 'function') renderCategoryLists();
    if (typeof renderMarkers === 'function') { try { renderMarkers(); } catch (e) {} }
    if (nearState && typeof renderNearCascade === 'function') { try { renderNearCascade(); } catch (e) {} }
  }
  const rl = document.getElementById('wizRatingLabel'); if (rl) rl.textContent = RATING_LABELS[parseInt(document.getElementById('wizRatingStars').dataset.value, 10) || 0];
  const dv = document.getElementById('wizDifficultyPicker').dataset.value; const dl = DIFFICULTY_LEVELS.find(d => d.key === dv);
  document.getElementById('wizDifficultyLabel').textContent = dl ? tr('d_' + dl.key) : tr('notSet');
  const cv = parseInt(document.getElementById('commentStars').dataset.value, 10) || 0; document.getElementById('commentRatingLabel').textContent = cv ? tr('r' + cv) : '';
  if (currentDetailsId && !document.getElementById('detailsOverlay').classList.contains('hidden') && document.getElementById('detailsEditBody').classList.contains('hidden')) {
    const keepName = document.getElementById('commentName').value, keepText = document.getElementById('commentText').value;
    openDetailsPanel(currentDetailsId).then(() => { document.getElementById('commentName').value = keepName; document.getElementById('commentText').value = keepText; document.getElementById('commentCharCount').textContent = keepText.length; });
  }

  updateStatusCluster();
}
document.getElementById('langBtn').addEventListener('click', () => document.getElementById('langMenu').classList.toggle('hidden'));
document.getElementById('langMenu').addEventListener('click', (e) => {
  const code = e.target.closest('[data-lang]') ? e.target.closest('[data-lang]').getAttribute('data-lang') : null;
  if (code) setLang(code);
});
document.addEventListener('click', (e) => {
  if (!e.target.closest('.lang-select')) document.getElementById('langMenu').classList.add('hidden');
});

// ===================== Star picker / display ====================
function buildStarPicker(containerId, onChange) {
  const el = document.getElementById(containerId);
  el.innerHTML = '';
  el.dataset.value = '0';
  for (let i = 1; i <= 5; i++) {
    const btn = document.createElement('span');
    btn.className = 'star-btn';
    btn.dataset.i = i;
    btn.innerHTML = iconSvg('starOutline', 22);
    btn.addEventListener('click', () => {
      const current = parseInt(el.dataset.value, 10);
      const next = current === i ? 0 : i;
      setStarPickerValue(containerId, next);
      if (onChange) onChange(next);
    });
    el.appendChild(btn);
  }
}
function setStarPickerValue(containerId, value) {
  const el = document.getElementById(containerId);
  el.dataset.value = String(value);
  el.querySelectorAll('.star-btn').forEach(btn => {
    const filled = parseInt(btn.dataset.i, 10) <= value;
    btn.classList.toggle('filled', filled);
    btn.innerHTML = iconSvg(filled ? 'star' : 'starOutline', 22);
  });
}
function renderStarDisplay(containerId, value) {
  const el = document.getElementById(containerId);
  el.innerHTML = '';
  for (let i = 1; i <= 5; i++) {
    const span = document.createElement('span');
    span.className = 'star-btn' + (i <= value ? ' filled' : '');
    span.innerHTML = iconSvg(i <= value ? 'star' : 'starOutline', 18);
    el.appendChild(span);
  }
}
buildStarPicker('wizRatingStars', (val) => { document.getElementById('wizRatingLabel').textContent = RATING_LABELS[val]; });
buildStarPicker('editRatingStars');

// ===================== Difficulty picker / display ====================
function buildDifficultyPicker(containerId, onChange) {
  const el = document.getElementById(containerId);
  el.innerHTML = '';
  el.dataset.value = '';
  DIFFICULTY_LEVELS.forEach((level, idx) => {
    const span = document.createElement('span');
    span.className = 'diff-icon';
    span.dataset.idx = idx;
    span.innerHTML = iconSvg('mountain', 20);
    span.addEventListener('click', () => {
      const currentIdx = DIFFICULTY_LEVELS.findIndex(d => d.key === el.dataset.value);
      const next = currentIdx === idx ? '' : level.key;
      setDifficultyPickerValue(containerId, next);
      if (onChange) onChange(next);
    });
    el.appendChild(span);
  });
}
function setDifficultyPickerValue(containerId, key) {
  const el = document.getElementById(containerId);
  el.dataset.value = key;
  const idx = DIFFICULTY_LEVELS.findIndex(d => d.key === key);
  el.querySelectorAll('.diff-icon').forEach((span, i) => {
    const on = idx >= 0 && i <= idx;
    span.classList.toggle('on', on);
    if (on) span.style.setProperty('--diff-color', DIFFICULTY_LEVELS[idx].color);
  });
}
function renderDifficultyDisplay(levelKey) {
  const wrap = document.getElementById('detailsDifficultyIcons');
  const labelEl = document.getElementById('detailsDifficultyLabel');
  wrap.innerHTML = '';
  const idx = DIFFICULTY_LEVELS.findIndex(d => d.key === levelKey);
  const level = DIFFICULTY_LEVELS[idx];
  DIFFICULTY_LEVELS.forEach((d, i) => {
    const span = document.createElement('span');
    span.className = 'diff-icon' + (i <= idx ? ' on' : '');
    if (i <= idx) span.style.setProperty('--diff-color', level.color);
    span.innerHTML = iconSvg('mountain', 18);
    wrap.appendChild(span);
  });
  labelEl.textContent = level ? tr('d_' + level.key) : '';
}
buildDifficultyPicker('wizDifficultyPicker', (val) => {
  const level = DIFFICULTY_LEVELS.find(d => d.key === val);
  document.getElementById('wizDifficultyLabel').textContent = level ? tr('d_' + level.key) : tr('notSet');
});
buildDifficultyPicker('editDifficultyPicker');
buildStarPicker('commentStars', (val) => { document.getElementById('commentRatingLabel').textContent = val ? tr('r' + val) : ''; });

// ===================== Photo compression ====================
function compressImage(file, maxDim = 1600, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width > height) { height = Math.round(height * (maxDim / width)); width = maxDim; }
          else { width = Math.round(width * (maxDim / height)); height = maxDim; }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width; canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, width, height); // PNGs with transparency would turn black as JPEG
        ctx.drawImage(img, 0, 0, width, height);
        let q = quality, out = canvas.toDataURL('image/jpeg', q);
        while (out.length > 3500000 && q > 0.4) { q -= 0.1; out = canvas.toDataURL('image/jpeg', q); } // stay under the server limit
        resolve(out);
      };
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// Shows the chosen photos as small tiles with a remove button, and keeps the "n / 5" counter.
function renderPhotoGrid(gridId, countId, list, dropId) {
  const grid = document.getElementById(gridId);
  grid.innerHTML = '';
  list.forEach((src, i) => {
    const tile = document.createElement('div');
    tile.className = 'photo-tile';
    tile.innerHTML = `<img alt="" /><button type="button" class="photo-x" aria-label="${tr('remove')}">${iconSvg('x', 12)}</button>${i === 0 ? `<span class="photo-main">${tr('mainPhoto')}</span>` : ''}`;
    tile.querySelector('img').src = src;
    tile.querySelector('.photo-x').addEventListener('click', () => { list.splice(i, 1); renderPhotoGrid(gridId, countId, list, dropId); });
    grid.appendChild(tile);
  });
  document.getElementById(countId).textContent = list.length ? `${list.length} / ${MAX_PHOTOS}` : '';
  const drop = document.getElementById(dropId);
  if (drop) drop.classList.toggle('hidden', list.length >= MAX_PHOTOS);
}
// iPhone photos are often HEIC, which most browsers cannot open. Convert them to JPEG first (the converter loads only when needed).
let heicLoader = null;
function loadHeicConverter() {
  if (window.heic2any) return Promise.resolve();
  if (!heicLoader) heicLoader = new Promise((resolve, reject) => {
    const el = document.createElement('script');
    el.src = '/vendor/heic2any/heic2any.min.js';
    el.onload = resolve;
    el.onerror = () => { heicLoader = null; el.remove(); reject(new Error('converter')); };
    document.head.appendChild(el);
  });
  return heicLoader;
}
const isHeic = f => /hei[cf]/i.test(f.type || '') || /\.(heic|heif)$/i.test(f.name || '');
async function photoToDataUrl(file) {
  try { return await compressImage(file); }                       // normal case (and Safari, which can read HEIC itself)
  catch (err) {
    if (!isHeic(file)) throw err;
    showToast(tr('tConverting'));
    await loadHeicConverter();
    let out = await window.heic2any({ blob: file, toType: 'image/jpeg', quality: 0.9 });
    if (Array.isArray(out)) out = out[0];
    return compressImage(out);
  }
}
async function addPhotoFiles(files, list, gridId, countId, dropId) {
  const room = MAX_PHOTOS - list.length;
  const picked = Array.from(files).filter(f => /^image\//.test(f.type) || /\.(jpe?g|png|webp|gif|heic|heif)$/i.test(f.name));
  if (picked.length > room) showToast(tr('tTooManyPhotos'), true);
  for (const f of picked.slice(0, Math.max(room, 0))) {
    try { list.push(await photoToDataUrl(f)); renderPhotoGrid(gridId, countId, list, dropId); }
    catch { showToast(tr('tImgFail'), true); }
  }
}

// ===================== Add New Location — wizard ====================
const addWizardOverlay = document.getElementById('addWizardOverlay');

function openWizard(latlng, address) {
  wizardLatLng = latlng;
  wizardStep = 1;
  wizardPhotos = [];
  document.getElementById('wizName').value = '';
  document.getElementById('wizNameCount').textContent = '0';
  document.getElementById('wizCategory').value = categories[0] ? categories[0].id : 'others';
  document.getElementById('wizDesc').value = '';
  document.getElementById('wizDescCount').textContent = '0';
  setStarPickerValue('wizRatingStars', 0);
  document.getElementById('wizRatingLabel').textContent = RATING_LABELS[0];
  setDifficultyPickerValue('wizDifficultyPicker', '');
  document.getElementById('wizDifficultyLabel').textContent = tr('notSet');
  document.getElementById('wizPhotoInput').value = '';
  renderPhotoGrid('wizPhotoGrid', 'wizPhotoCount', wizardPhotos, 'wizPhotoDrop');
  document.getElementById('wizCoords').textContent = `${latlng.lat.toFixed(4)}, ${latlng.lng.toFixed(4)}`;
  setWizardAddress(address || '');
  if (!address) reverseGeocode(latlng).then(a => { if (a && wizardLatLng === latlng) setWizardAddress(a); });

  showWizardStep(1);
  addWizardOverlay.classList.remove('hidden');
  if (typeof showSearchPin === 'function') showSearchPin(latlng.lat, latlng.lng, '');
  setTimeout(() => map.panInside([latlng.lat, latlng.lng], { paddingTopLeft: [60, 60], paddingBottomRight: [window.innerWidth > 860 ? 500 : 60, window.innerWidth > 860 ? 60 : Math.round(window.innerHeight * 0.55)] }), address ? 1400 : 60);
}
function closeWizard() {
  if (typeof clearSearchPin === 'function') clearSearchPin();
  addWizardOverlay.classList.add('hidden');
  wizardLatLng = null;
}
function showWizardStep(n) {
  wizardStep = n;
  document.querySelectorAll('.wizard-step').forEach(el => {
    el.classList.toggle('hidden', parseInt(el.dataset.wizardStep, 10) !== n);
  });
  document.querySelectorAll('.wizard-step-dot').forEach(dot => {
    const s = parseInt(dot.dataset.step, 10);
    dot.classList.toggle('done', s < n);
    dot.classList.toggle('current', s === n);
    dot.textContent = s < n ? '✓' : s;
  });
  document.querySelectorAll('.wizard-step-line').forEach(line => {
    line.classList.toggle('done', parseInt(line.dataset.line, 10) < n);
  });
  document.getElementById('wizPrevBtn').classList.toggle('hidden', n === 1);
  document.getElementById('wizNextBtn').classList.toggle('hidden', n === 4);
  document.getElementById('wizSubmitBtn').classList.toggle('hidden', n !== 4);
}
document.getElementById('wizardCloseBtn').addEventListener('click', closeWizard);
document.getElementById('wizCancelBtn').addEventListener('click', closeWizard);
document.getElementById('wizName').addEventListener('input', (e) => {
  document.getElementById('wizNameCount').textContent = e.target.value.length;
});
document.getElementById('wizDesc').addEventListener('input', (e) => {
  document.getElementById('wizDescCount').textContent = e.target.value.length;
});
document.getElementById('wizNextBtn').addEventListener('click', () => {
  if (wizardStep === 1 && !document.getElementById('wizName').value.trim()) {
    showToast(tr('tNeedName'), true);
    return;
  }
  showWizardStep(Math.min(wizardStep + 1, 4));
});
document.getElementById('wizPrevBtn').addEventListener('click', () => showWizardStep(Math.max(wizardStep - 1, 1)));

document.getElementById('wizPhotoInput').addEventListener('change', async (e) => {
  await addPhotoFiles(e.target.files, wizardPhotos, 'wizPhotoGrid', 'wizPhotoCount', 'wizPhotoDrop');
  e.target.value = '';
});

document.getElementById('wizSubmitBtn').addEventListener('click', async () => {
  const name = document.getElementById('wizName').value.trim();
  if (!name || !wizardLatLng) { showToast(tr('tNeedName'), true); showWizardStep(1); return; }
  const category = document.getElementById('wizCategory').value;
  const description = document.getElementById('wizDesc').value.trim();
  const ratingVal = parseInt(document.getElementById('wizRatingStars').dataset.value, 10);
  const difficulty = document.getElementById('wizDifficultyPicker').dataset.value || null;

  try {
    const created = await api('/locations', {
      method: 'POST',
      body: JSON.stringify({
        name, description, category, lat: wizardLatLng.lat, lng: wizardLatLng.lng,
        rating: ratingVal > 0 ? ratingVal : null,
        difficulty,
        photos: wizardPhotos,
      })
    });
    locations.unshift(created);
    await refreshCategoryCounts();
    renderCategoryLists();
    renderMarkers();
    updateStatusCluster();
    showToast(tr('tAdded'));
    closeWizard();
  } catch (err) {
    showToast(err.message, true);
  }
});

// ===================== Admin: login =====================
const adminOverlay = document.getElementById('adminOverlay');
document.getElementById('adminCancelBtn').addEventListener('click', () => adminOverlay.classList.add('hidden'));
document.getElementById('adminModalCloseBtn').addEventListener('click', () => adminOverlay.classList.add('hidden'));

document.getElementById('adminLoginBtn').addEventListener('click', async () => {
  const code = document.getElementById('adminCode').value;
  const errBox = document.getElementById('adminLoginError');
  errBox.classList.add('hidden');
  try {
    const data = await api('/admin/login', { method: 'POST', body: JSON.stringify({ code }) });
    adminToken = data.token;
    sessionStorage.setItem('labora_admin_token', adminToken);
    adminOverlay.classList.add('hidden');
    document.getElementById('adminCode').value = '';
    setMode('admin');
    renderCategoryLists();
    showToast(tr('tUnlocked'));
  } catch (err) {
    errBox.textContent = err.message;
    errBox.classList.remove('hidden');
  }
});
document.getElementById('adminCode').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') document.getElementById('adminLoginBtn').click();
});
document.getElementById('adminLogoutBtn').addEventListener('click', () => {
  adminToken = null;
  sessionStorage.removeItem('labora_admin_token');
  setMode('view');
  renderCategoryLists();
  showToast(tr('tLoggedOut'));
});

// ===================== Admin: categories =====================
function setCategoryFormMode(editId) {
  editingCatId = editId;
  const btn = document.getElementById('saveAddCategoryBtn');
  btn.setAttribute('data-i18n', editId ? 'save' : 'addCategory');
  btn.textContent = tr(editId ? 'save' : 'addCategory');
}
function resetCategoryForm() {
  ['newCatLabel', 'newCatLabelCs', 'newCatLabelDe'].forEach(id => { document.getElementById(id).value = ''; });
  document.getElementById('newCatColor').value = '#3B82F6';
  setCategoryFormMode(null);
}
function startEditCategory(cat) {
  populateCategorySelects();
  setCategoryFormMode(cat.id);
  document.getElementById('newCatLabel').value = cat.label || '';
  document.getElementById('newCatLabelCs').value = cat.label_cs || '';
  document.getElementById('newCatLabelDe').value = cat.label_de || '';
  document.getElementById('newCatIcon').value = cat.icon;
  document.getElementById('newCatColor').value = cat.color;
  const form = document.getElementById('addCategoryForm');
  form.classList.remove('hidden');
  form.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  document.getElementById('newCatLabel').focus();
}
document.getElementById('showAddCategoryBtn').addEventListener('click', () => {
  const form = document.getElementById('addCategoryForm');
  if (editingCatId) { resetCategoryForm(); form.classList.remove('hidden'); return; }
  form.classList.toggle('hidden');
});
document.getElementById('cancelAddCategoryBtn').addEventListener('click', () => {
  document.getElementById('addCategoryForm').classList.add('hidden');
  resetCategoryForm();
});
document.getElementById('saveAddCategoryBtn').addEventListener('click', async () => {
  const label = document.getElementById('newCatLabel').value.trim();
  const icon = document.getElementById('newCatIcon').value;
  const color = document.getElementById('newCatColor').value;
  const label_cs = document.getElementById('newCatLabelCs').value.trim(), label_de = document.getElementById('newCatLabelDe').value.trim();
  if (!label) { showToast(tr('tCatNameReq'), true); return; }
  const editing = editingCatId;
  try {
    await api(editing ? `/categories/${editing}` : '/categories', { method: editing ? 'PUT' : 'POST', body: JSON.stringify({ label, label_cs, label_de, icon, color }) });
    categories = await api('/categories');
    populateCategorySelects();
    renderCategoryLists();
    if (editing) { renderMarkers(); updateStatusCluster(); }
    document.getElementById('addCategoryForm').classList.add('hidden');
    resetCategoryForm();
    showToast(tr(editing ? 'tCatUpdated' : 'tCatAdded'));
  } catch (err) {
    showToast(err.message, true);
  }
});
async function deleteCategory(id) {
  if (!confirm(tr('cConfirmCat'))) return;
  try {
    await api(`/categories/${id}`, { method: 'DELETE' });
    [categories, locations] = await Promise.all([api('/categories'), api('/locations')]);
    populateCategorySelects();
    renderCategoryLists();
    renderMarkers();
    activeFilters.delete(id);
    updateStatusCluster();
    showToast(tr('tCatDeleted'));
  } catch (err) {
    showToast(err.message, true);
  }
}

// ===================== Location Details panel (non-blocking) ====================
const detailsOverlay = document.getElementById('detailsOverlay');

function mapsLinks(lat, lng) {
  return {
    navigate: `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`,
    view: `https://www.google.com/maps?q=${lat},${lng}`,
  };
}

function renderGallery(photos) {
  const box = document.getElementById('detailsGallery'), main = document.getElementById('detailsPhoto'), thumbs = document.getElementById('detailsThumbs');
  thumbs.innerHTML = '';
  if (!photos.length) { box.classList.add('hidden'); main.removeAttribute('src'); return; }
  box.classList.remove('hidden');
  const show = i => {
    main.src = photos[i];
    main.onclick = () => window.open(photos[i], '_blank');
    thumbs.querySelectorAll('button').forEach((b, k) => b.classList.toggle('on', k === i));
  };
  if (photos.length > 1) photos.forEach((src, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'gallery-thumb'; b.style.backgroundImage = `url('${src}')`; b.setAttribute('aria-label', `${i + 1} / ${photos.length}`);
    b.addEventListener('click', () => show(i));
    thumbs.appendChild(b);
  });
  show(0);
}

async function openDetailsPanel(id, startInEdit = false) {
  const loc = locations.find(l => l.id === id);
  if (!loc) return;
  currentDetailsId = id;
  const cat = categoryById(loc.category);

  document.getElementById('detailsEditBtn').classList.toggle('hidden', !adminToken);
  document.getElementById('detailsDeleteBtn').classList.toggle('hidden', !adminToken);
  document.getElementById('detailsPanel').classList.remove('wide');

  renderGallery(loc.photos || []);

  document.getElementById('detailsName').textContent = loc.name;
  document.getElementById('detailsCategory').innerHTML = `${iconSvg(cat.icon, 13)} ${escapeHtml(catName(cat))}`;
  document.getElementById('detailsCoords').textContent = `${loc.lat.toFixed(4)}, ${loc.lng.toFixed(4)}`;

  const links = mapsLinks(loc.lat, loc.lng);
  document.getElementById('detailsNavigateBtn').onclick = () => window.open(links.navigate, '_blank');
  document.getElementById('detailsMapsBtn').onclick = () => window.open(links.view, '_blank');

  const ratingSection = document.getElementById('detailsRatingSection');
  if (loc.rating) { ratingSection.classList.remove('hidden'); renderStarDisplay('detailsStars', loc.rating); }
  else ratingSection.classList.add('hidden');

  const diffSection = document.getElementById('detailsDifficultySection');
  if (loc.difficulty) { diffSection.classList.remove('hidden'); renderDifficultyDisplay(loc.difficulty); }
  else diffSection.classList.add('hidden');

  const descSection = document.getElementById('detailsDescSection');
  if (loc.description) { descSection.classList.remove('hidden'); document.getElementById('detailsDesc').textContent = loc.description; descSection.querySelectorAll('.auto-trans').forEach(n => n.remove()); attachTranslation(document.getElementById('detailsDesc'), 'location', loc.id, loc.description, descSection); }
  else descSection.classList.add('hidden');

  document.getElementById('detailsAdded').textContent = tr('addedOn') + ' ' + new Date(loc.created_at).toLocaleDateString(lang === 'cs' ? 'cs-CZ' : lang === 'de' ? 'de-DE' : undefined);

  document.getElementById('commentName').value = '';
  document.getElementById('commentText').value = '';
  document.getElementById('commentCharCount').textContent = '0';
  setStarPickerValue('commentStars', 0); document.getElementById('commentRatingLabel').textContent = '';
  await loadComments(id);

  document.getElementById('detailsViewBody').classList.remove('hidden');
  document.getElementById('detailsEditBody').classList.add('hidden');
  detailsOverlay.classList.remove('hidden');
  markSelected(id);
  renderPager(id);
  const vb = document.getElementById('detailsViewBody'); vb.classList.remove('flash'); void vb.offsetWidth; vb.classList.add('flash');

  if (startInEdit && adminToken) openEditBody(loc);
}
document.getElementById('detailsCloseBtn').addEventListener('click', () => {
  detailsOverlay.classList.add('hidden');
  markSelected(null);
  currentDetailsId = null;
});
document.getElementById('detailsDeleteBtn').addEventListener('click', async () => {
  if (!currentDetailsId) return;
  await deleteLocation(currentDetailsId);
  detailsOverlay.classList.add('hidden');
});
document.getElementById('detailsEditBtn').addEventListener('click', () => {
  const loc = locations.find(l => l.id === currentDetailsId);
  if (loc) openEditBody(loc);
});

function openEditBody(loc) {
  document.getElementById('detailsPanel').classList.add('wide');
  document.getElementById('editName').value = loc.name;
  document.getElementById('editDesc').value = loc.description || '';
  document.getElementById('editCategory').value = loc.category;
  setStarPickerValue('editRatingStars', loc.rating || 0);
  setDifficultyPickerValue('editDifficultyPicker', loc.difficulty || '');
  editPhotos = [...(loc.photos || [])];
  renderPhotoGrid('editPhotoGrid', 'editPhotoCount', editPhotos, 'editPhotoAdd');
  document.getElementById('editPhotoInput').value = '';

  document.getElementById('detailsViewBody').classList.add('hidden');
  document.getElementById('detailsEditBody').classList.remove('hidden');
}
document.getElementById('editPhotoInput').addEventListener('change', async (e) => {
  await addPhotoFiles(e.target.files, editPhotos, 'editPhotoGrid', 'editPhotoCount', 'editPhotoAdd');
  e.target.value = '';
});
document.getElementById('editCancelBtn').addEventListener('click', () => {
  document.getElementById('detailsPanel').classList.remove('wide');
  document.getElementById('detailsEditBody').classList.add('hidden');
  document.getElementById('detailsViewBody').classList.remove('hidden');
});
document.getElementById('editSaveBtn').addEventListener('click', async () => {
  const name = document.getElementById('editName').value.trim();
  if (!name || !currentDetailsId) return;
  const description = document.getElementById('editDesc').value.trim();
  const category = document.getElementById('editCategory').value;
  const ratingVal = parseInt(document.getElementById('editRatingStars').dataset.value, 10);
  const difficulty = document.getElementById('editDifficultyPicker').dataset.value || null;

  try {
    const updated = await api(`/locations/${currentDetailsId}`, {
      method: 'PUT',
      body: JSON.stringify({
        name, description, category,
        rating: ratingVal > 0 ? ratingVal : null,
        difficulty,
        photos: editPhotos,
      })
    });
    locations = locations.map(l => (l.id === updated.id ? updated : l));
    await refreshCategoryCounts();
    renderCategoryLists();
    renderMarkers();
    showToast(tr('tUpdated'));
    openDetailsPanel(updated.id);
  } catch (err) {
    showToast(err.message, true);
  }
});

async function deleteLocation(id) {
  if (!confirm(tr('cConfirmLoc'))) return;
  try {
    await api(`/locations/${id}`, { method: 'DELETE' });
    locations = locations.filter(l => l.id !== id);
    await refreshCategoryCounts();
    renderCategoryLists();
    renderMarkers();
    updateStatusCluster();
    showToast(tr('tDeleted'));
  } catch (err) {
    showToast(err.message, true);
  }
}

// ===================== Automatic translation of user text =====================
// Shows the visitor's language by default, keeps the original one click away, and falls back to the original on any error.
function attachTranslation(el, kind, id, original, noteHost) {
  const myLang = lang, myPlace = currentDetailsId;
  if (!original || !original.trim()) return;
  fetch(`${API_BASE}/translate?kind=${kind}&id=${id}&lang=${myLang}`).then(r => r.json()).then(d => {
    if (!d || !d.changed || !d.text || lang !== myLang || currentDetailsId !== myPlace || !el.isConnected) return;
    let showing = true;
    const note = document.createElement('div');
    note.className = 'auto-trans';
    const label = document.createElement('span');
    const btn = document.createElement('button');
    btn.type = 'button';
    note.append(label, document.createTextNode(' · '), btn);
    const paint = () => { el.textContent = showing ? d.text : original; label.textContent = showing ? tr('autoTrans') : ''; btn.textContent = showing ? tr('showOrig') : tr('showTrans'); label.style.display = showing ? '' : 'none'; note.childNodes[1].textContent = showing ? ' · ' : ''; };
    btn.addEventListener('click', () => { showing = !showing; paint(); });
    paint();
    noteHost.appendChild(note);
  }).catch(() => {});
}

// ===================== Comments =====================
async function loadComments(locationId) {
  const list = document.getElementById('commentsList');
  list.innerHTML = `<div class="empty-note">${tr('loadingC')}</div>`;
  try {
    const comments = await api(`/locations/${locationId}/comments`);
    document.getElementById('commentsCount').textContent = comments.length;
    const rated = comments.filter(c => c.rating);
    const avgEl = document.getElementById('commentsAvg');
    if (rated.length) {
      const avg = rated.reduce((n, c) => n + c.rating, 0) / rated.length;
      avgEl.innerHTML = `${iconSvg('star', 12)} ${avg.toFixed(1)} <small>${tr('avgRating')}</small>`;
      avgEl.classList.remove('hidden');
    } else avgEl.classList.add('hidden');
    list.innerHTML = '';
    if (comments.length === 0) {
      list.innerHTML = `<div class="empty-note">${tr('noCommentsYet')}</div>`;
      return;
    }
    comments.forEach(c => {
      const row = document.createElement('div');
      row.className = 'comment-row';
      row.innerHTML = `
        <div class="top">
          <span class="author">${escapeHtml(c.name)}</span>
          <span class="date">${new Date(c.created_at).toLocaleDateString(lang === 'cs' ? 'cs-CZ' : lang === 'de' ? 'de-DE' : undefined)}</span>
        </div>
        ${c.rating ? `<div class="c-stars" aria-label="${c.rating}/5">${[1,2,3,4,5].map(i => iconSvg(i <= c.rating ? 'star' : 'starOutline', 13)).join('')}</div>` : ''}
        <div class="body">${escapeHtml(c.comment)}</div>
        ${adminToken ? `<button class="del-comment" title="${tr('delete')}">${iconSvg('trash', 12)}</button>` : ''}
      `;
      if (adminToken) {
        row.querySelector('.del-comment').addEventListener('click', async () => {
          try { await api(`/comments/${c.id}`, { method: 'DELETE' }); loadComments(locationId); }
          catch (err) { showToast(err.message, true); }
        });
      }
      list.appendChild(row);
      attachTranslation(row.querySelector('.body'), 'comment', c.id, c.comment, row);
    });
  } catch (err) {
    list.innerHTML = `<div class="empty-note">${tr('commentsFail')}</div>`;
  }
}
document.getElementById('commentText').addEventListener('input', (e) => {
  document.getElementById('commentCharCount').textContent = e.target.value.length;
});
document.getElementById('commentSubmitBtn').addEventListener('click', async () => {
  if (!currentDetailsId) return;
  const name = document.getElementById('commentName').value.trim();
  const comment = document.getElementById('commentText').value.trim();
  const crating = parseInt(document.getElementById('commentStars').dataset.value, 10) || null;
  if (!name) { showToast(tr('tNeedYourName'), true); return; }
  if (!comment) { showToast(tr('tNeedComment'), true); return; }
  try {
    await api(`/locations/${currentDetailsId}/comments`, { method: 'POST', body: JSON.stringify({ name, comment, rating: crating }) });
    document.getElementById('commentName').value = '';
    document.getElementById('commentText').value = '';
    document.getElementById('commentCharCount').textContent = '0';
    setStarPickerValue('commentStars', 0); document.getElementById('commentRatingLabel').textContent = '';
    loadComments(currentDetailsId);
    showToast(tr('tCommentAdded'));
  } catch (err) {
    showToast(err.message, true);
  }
});

// ===================== Init =====================
setLang('en');
setMode('view');
loadAll();

if (adminToken) {
  api('/admin/me').catch(() => {
    adminToken = null;
    sessionStorage.removeItem('labora_admin_token');
  });
}



// ===================== Address search (above the map) =====================
// Free geocoding by Photon (OpenStreetMap data). Results bias toward Saxony / Czechia.
const addrInput = document.getElementById('addrInput');
const addrResults = document.getElementById('addrResults');
const addrClear = document.getElementById('addrClear');
var addrTimer = null, addrSeq = 0, searchPin = null, addrItems = [], addrActive = -1;

function setWizardAddress(text) {
  const el = document.getElementById('wizAddress');
  el.textContent = text; el.classList.toggle('hidden', !text);
}
function formatPhoton(f) {
  const p = f.properties || {};
  const street = [p.street, p.housenumber].filter(Boolean).join(' ');
  const title = p.name || street || p.city || p.state || p.country || 'Place';
  const sub = [p.name && street ? street : '', p.postcode, p.city || p.town || p.village || p.district, p.country].filter(Boolean).join(', ');
  const [lng, lat] = f.geometry.coordinates;
  return { title, sub, lat, lng, label: [title, sub].filter(Boolean).join(', ') };
}
async function geocode(q) {
  const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=5&lat=50.7&lon=13.5&lang=${lang === 'de' ? 'de' : 'en'}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('geocode');
  return (await res.json()).features.map(formatPhoton);
}
async function reverseGeocode(ll) {
  try {
    const res = await fetch(`https://photon.komoot.io/reverse?lat=${ll.lat}&lon=${ll.lng}&lang=${lang === 'de' ? 'de' : 'en'}`);
    const f = (await res.json()).features[0];
    return f ? formatPhoton(f).label : '';
  } catch { return ''; }
}
function hideAddrResults() { addrResults.classList.add('hidden'); addrActive = -1; }
function renderAddrResults(places, geo, loading) {
  const t = COPY[lang];
  addrItems = [];
  let html = '';
  if (places.length) {
    html += `<div class="addr-group">${t.addrSaved}</div>`;
    places.forEach(l => {
      const cat = categoryById(l.category);
      addrItems.push({ type: 'saved', loc: l });
      html += `<div class="addr-item" role="option" data-i="${addrItems.length - 1}"><span class="addr-badge" style="background:${cat.color}26;color:${cat.color}">${iconSvg(cat.icon, 15)}</span><span class="addr-text"><b>${escapeHtml(l.name)}</b><small>${escapeHtml(catName(cat))}</small></span></div>`;
    });
  }
  if (geo.length) {
    html += `<div class="addr-group">${t.addrAddr}</div>`;
    geo.forEach(g => {
      addrItems.push({ type: 'addr', g });
      html += `<div class="addr-item" role="option" data-i="${addrItems.length - 1}"><span class="addr-badge">${iconSvg('pin', 15)}</span><span class="addr-text"><b>${escapeHtml(g.title)}</b><small>${escapeHtml(g.sub)}</small></span></div>`;
    });
  }
  if (!html) html = `<div class="addr-empty">${loading ? '…' : t.addrNone}</div>`;
  addrResults.innerHTML = html;
  addrResults.classList.remove('hidden');
  addrActive = -1;
}
function clearSearchPin() { if (searchPin) { map.removeLayer(searchPin); searchPin = null; } }
function showSearchPin(lat, lng, label) {
  clearSearchPin();
  searchPin = L.marker([lat, lng], {
    icon: L.divIcon({ className: 'leaflet-div-icon', iconSize: [28, 28], iconAnchor: [14, 14],
      html: '<div class="search-pin"><span></span></div>' }),
    keyboard: false,
  }).addTo(map);
  if (label) searchPin.bindTooltip(label, { direction: 'top', offset: [0, -14], className: 'search-tip' }).openTooltip();
}
function chooseAddrItem(item) {
  hideAddrResults();
  if (item.type === 'saved') {
    const l = item.loc;
    addrInput.value = l.name;
    flyToPlace(l.lat, l.lng, SELECT_ZOOM);
    clearSearchPin();
    openDetailsPanel(l.id);
  } else {
    const g = item.g;
    addrInput.value = g.label;
    flyToPlace(g.lat, g.lng, 17);
    if (mode === 'add') {
      if (wizardLatLng) { relocateWizard({ lat: g.lat, lng: g.lng }); setWizardAddress(g.label); }
      else openWizard({ lat: g.lat, lng: g.lng }, g.label);
    }
    else showSearchPin(g.lat, g.lng, g.title);
  }
  addrClear.classList.remove('hidden');
}
async function runAddrSearch(q) {
  const seq = ++addrSeq;
  const term = q.toLowerCase();
  const places = locations.filter(l => l.name.toLowerCase().includes(term)).slice(0, 4);
  renderAddrResults(places, [], true);
  try {
    const geo = q.length >= 3 ? await geocode(q) : [];
    if (seq === addrSeq) renderAddrResults(places, geo, false);
  } catch { if (seq === addrSeq) renderAddrResults(places, [], false); }
}
addrInput.addEventListener('input', () => {
  const q = addrInput.value.trim();
  addrClear.classList.toggle('hidden', !q);
  clearTimeout(addrTimer);
  if (!q) { hideAddrResults(); clearSearchPin(); return; }
  addrTimer = setTimeout(() => runAddrSearch(q), 350);
});
addrInput.addEventListener('keydown', (e) => {
  const rows = [...addrResults.querySelectorAll('.addr-item')];
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    if (!rows.length) return;
    e.preventDefault();
    addrActive = (addrActive + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length;
    rows.forEach((r, i) => r.classList.toggle('active', i === addrActive));
  } else if (e.key === 'Enter') {
    e.preventDefault();
    if (addrActive >= 0 && addrItems[addrActive]) chooseAddrItem(addrItems[addrActive]);
    else if (addrItems.length) chooseAddrItem(addrItems.find(i => i.type === 'addr') || addrItems[0]);
    else if (addrInput.value.trim()) runAddrSearch(addrInput.value.trim());
  } else if (e.key === 'Escape') { hideAddrResults(); addrInput.blur(); }
});
addrResults.addEventListener('mousedown', (e) => {
  const row = e.target.closest('.addr-item');
  if (row) { e.preventDefault(); chooseAddrItem(addrItems[+row.dataset.i]); }
});
addrInput.addEventListener('focus', () => { if (addrInput.value.trim() && addrItems.length) addrResults.classList.remove('hidden'); });
document.addEventListener('click', (e) => { if (!e.target.closest('#addrSearch')) hideAddrResults(); });
addrClear.addEventListener('click', () => { addrInput.value = ''; addrClear.classList.add('hidden'); hideAddrResults(); clearSearchPin(); addrInput.focus(); });
document.getElementById('locateBtn').addEventListener('click', () => {
  if (!navigator.geolocation) return showToast(tr('tNoGeo'), true);
  navigator.geolocation.getCurrentPosition(
    (pos) => { map.setView([pos.coords.latitude, pos.coords.longitude], 16); showSearchPin(pos.coords.latitude, pos.coords.longitude, ''); },
    () => showToast(tr('tGeoFail'), true),
    { enableHighAccuracy: true, timeout: 8000 });
});
// clicking the map in Add mode drops a pin where you clicked

// keep side panels below the sticky header so the mode buttons stay reachable
function syncHeaderHeight() { document.documentElement.style.setProperty('--header-h', document.querySelector('header.top').offsetHeight + 'px'); }
syncHeaderHeight(); window.addEventListener('resize', syncHeaderHeight);

// highlight the pin whose details are open
var selectedMarkerId = null;
function markSelected(id) {
  selectedMarkerId = id;
  Object.entries(markers).forEach(([k, m]) => { if (m._icon) m._icon.classList.toggle('selected', String(k) === String(id)); });
}
const _renderMarkers = renderMarkers;
renderMarkers = function () { _renderMarkers(); if (selectedMarkerId != null) markSelected(selectedMarkerId); };

// ---------- previous / next place inside the details panel ----------
function renderPager(id) {
  const loc = locations.find(l => l.id === id);
  const pager = document.getElementById('detailsPager');
  if (!loc) return pager.classList.add('hidden');
  const list = sortedByAge(locations.filter(l => l.category === loc.category));
  if (list.length < 2) return pager.classList.add('hidden');
  const i = list.findIndex(l => l.id === id);
  const cat = categoryById(loc.category);
  document.getElementById('pagerText').textContent = `${i + 1} ${COPY[lang].ofN} ${list.length} · ${catName(cat)}`;
  pager.classList.remove('hidden');
  const go = (d) => {
    const n = list[(i + d + list.length) % list.length];
    flyToPlace(n.lat, n.lng, SELECT_ZOOM);
    openDetailsPanel(n.id);
  };
  document.getElementById('pagerPrev').onclick = () => go(-1);
  document.getElementById('pagerNext').onclick = () => go(1);
}


// keyboard flow: ← → step through places of the open category, Esc closes the panel
document.addEventListener('keydown', (e) => {
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) return;
  const open = !document.getElementById('detailsOverlay').classList.contains('hidden');
  if (!open) return;
  if (e.key === 'Escape') document.getElementById('detailsCloseBtn').click();
  else if (e.key === 'ArrowRight' && !document.getElementById('detailsPager').classList.contains('hidden')) document.getElementById('pagerNext').click();
  else if (e.key === 'ArrowLeft' && !document.getElementById('detailsPager').classList.contains('hidden')) document.getElementById('pagerPrev').click();
});

// the map must re-measure itself whenever the banner/cascade above it changes the layout
if (window.ResizeObserver) new ResizeObserver(() => map.invalidateSize({ animate: false })).observe(document.getElementById('map'));
window.addEventListener('load', () => map.invalidateSize());
