const express = require('express');
const { q } = require('../db/database');
const { requireAdmin } = require('../middleware/auth');
const router = express.Router();
const DIFF = ['very_easy', 'easy', 'moderate', 'hard', 'very_hard'];
const MAX_PHOTOS = 5;
const MAX_PHOTO_CHARS = 4000000; // about 3 MB per photo after the browser has shrunk it
const PHOTO_URL = /^\/api\/locations\/photo\/(\d+)$/;
const DATA_URL = /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/;
const wrap = fn => (req, res) => fn(req, res).catch(e => { console.error(e); res.status(500).json({ error: 'Server error.' }); });

const photoUrl = id => `/api/locations/photo/${id}`;
const pub = (r, ids = []) => ({ id: r.id, name: r.name, description: r.description || '', lat: r.lat, lng: r.lng, category: r.category_id,
  rating: r.rating, difficulty: r.difficulty, photo: ids.length ? photoUrl(ids[0]) : null, photos: ids.map(photoUrl),
  created_at: r.created_at, updated_at: r.updated_at });

async function photoIds(locationId) {
  return (await q.all('SELECT id FROM photos WHERE location_id = ? ORDER BY sort_order ASC, id ASC', [locationId])).map(r => r.id);
}

// The photo list a request wants: new photos arrive as data URLs, kept photos as their /api/... address.
function wantedPhotos(b) {
  if (Array.isArray(b.photos)) return b.photos;
  if (typeof b.photo === 'string' && b.photo) return [b.photo];   // older single-photo clients
  return undefined;
}

async function validate(b, partial, locationId) {
  const e = [];
  if (!partial || b.name !== undefined) if (typeof b.name !== 'string' || !b.name.trim() || b.name.length > 120) e.push('Name is required (max 120 characters).');
  if (!partial || b.lat !== undefined) if (typeof b.lat !== 'number' || b.lat < -90 || b.lat > 90) e.push('Latitude must be between -90 and 90.');
  if (!partial || b.lng !== undefined) if (typeof b.lng !== 'number' || b.lng < -180 || b.lng > 180) e.push('Longitude must be between -180 and 180.');
  if (b.description != null && String(b.description).length > 2000) e.push('Description is too long.');
  if (b.rating != null && !(Number.isInteger(b.rating) && b.rating >= 1 && b.rating <= 5)) e.push('Rating must be 1 to 5.');
  if (b.difficulty != null && b.difficulty !== '' && !DIFF.includes(b.difficulty)) e.push('Invalid difficulty.');
  const list = wantedPhotos(b);
  if (list !== undefined) {
    if (list.length > MAX_PHOTOS) e.push(`You can add up to ${MAX_PHOTOS} photos.`);
    else {
      const own = locationId ? new Set((await photoIds(locationId)).map(String)) : new Set();
      for (const item of list) {
        const m = typeof item === 'string' && PHOTO_URL.exec(item);
        if (m) { if (!own.has(m[1])) e.push('Unknown photo.'); }
        else if (!(typeof item === 'string' && DATA_URL.test(item) && item.length <= MAX_PHOTO_CHARS)) e.push('Each photo must be an image under about 3 MB.');
      }
    }
  }
  if (b.category !== undefined && !(await q.get('SELECT id FROM categories WHERE id = ?', [b.category]))) e.push('Unknown category.');
  return e;
}

// Make the stored photos match the requested list (keep, add, remove, reorder).
async function syncPhotos(locationId, list) {
  const keep = [];
  for (const item of list) { const m = PHOTO_URL.exec(item); if (m) keep.push(Number(m[1])); }
  const existing = await photoIds(locationId);
  for (const id of existing) if (!keep.includes(Number(id))) await q.run('DELETE FROM photos WHERE id = ?', [id]);
  let order = 0;
  for (const item of list) {
    const m = PHOTO_URL.exec(item);
    if (m) await q.run('UPDATE photos SET sort_order = ? WHERE id = ?', [order, Number(m[1])]);
    else await q.run('INSERT INTO photos (location_id, data, sort_order, created_at) VALUES (?,?,?,?)', [locationId, item, order, q.now()]);
    order++;
  }
}

const COLS = 'id,name,description,lat,lng,category_id,rating,difficulty,created_at,updated_at';
router.get('/', wrap(async (req, res) => {
  const rows = await q.all(`SELECT ${COLS} FROM locations ORDER BY created_at DESC`);
  const byLoc = {};
  for (const p of await q.all('SELECT id, location_id FROM photos ORDER BY location_id, sort_order, id')) (byLoc[p.location_id] = byLoc[p.location_id] || []).push(p.id);
  res.json(rows.map(r => pub(r, byLoc[r.id] || [])));
}));

// Photos are stored as data URLs; serve them as real images so the browser can cache them (a photo's content never changes).
router.get('/photo/:pid', wrap(async (req, res) => {
  const r = await q.get('SELECT data FROM photos WHERE id = ?', [req.params.pid]);
  const m = r && /^data:(image\/[a-z+.-]+);base64,(.+)$/s.exec(r.data);
  if (!m) return res.status(404).end();
  res.set('Content-Type', m[1]);
  res.set('Cache-Control', 'public, max-age=31536000, immutable');
  res.send(Buffer.from(m[2], 'base64'));
}));

router.get('/:id', wrap(async (req, res) => {
  const r = await q.get(`SELECT ${COLS} FROM locations WHERE id = ?`, [req.params.id]);
  r ? res.json(pub(r, await photoIds(r.id))) : res.status(404).json({ error: 'Location not found.' });
}));

// Anyone can suggest a place (public Add mode)
router.post('/', wrap(async (req, res) => {
  const b = req.body || {};
  const e = await validate(b, false, null);
  if (e.length) return res.status(400).json({ error: e.join(' ') });
  const t = q.now();
  const [row] = await q.all(
    'INSERT INTO locations (name,description,lat,lng,category_id,rating,difficulty,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?) RETURNING *',
    [b.name.trim(), (b.description || '').trim(), b.lat, b.lng, b.category || 'others', b.rating || null, b.difficulty || null, t, t]);
  const list = wantedPhotos(b);
  if (list && list.length) await syncPhotos(row.id, list);
  res.status(201).json(pub(row, await photoIds(row.id)));
}));

router.put('/:id', requireAdmin, wrap(async (req, res) => {
  const cur = await q.get('SELECT * FROM locations WHERE id = ?', [req.params.id]);
  if (!cur) return res.status(404).json({ error: 'Location not found.' });
  const b = req.body || {};
  const e = await validate(b, true, cur.id);
  if (e.length) return res.status(400).json({ error: e.join(' ') });
  const has = k => b[k] !== undefined;
  const [row] = await q.all(
    'UPDATE locations SET name=?, description=?, lat=?, lng=?, category_id=?, rating=?, difficulty=?, updated_at=? WHERE id=? RETURNING *',
    [has('name') ? b.name.trim() : cur.name, has('description') ? String(b.description).trim() : cur.description,
     has('lat') ? b.lat : cur.lat, has('lng') ? b.lng : cur.lng, has('category') ? b.category : cur.category_id,
     has('rating') ? b.rating || null : cur.rating, has('difficulty') ? b.difficulty || null : cur.difficulty, q.now(), req.params.id]);
  const list = wantedPhotos(b);
  if (list !== undefined) await syncPhotos(cur.id, list);
  else if (has('photo') && b.photo === null) await syncPhotos(cur.id, []);   // older client removing the photo
  res.json(pub(row, await photoIds(cur.id)));
}));

router.delete('/:id', requireAdmin, wrap(async (req, res) => {
  if (!(await q.get('SELECT id FROM locations WHERE id = ?', [req.params.id]))) return res.status(404).json({ error: 'Location not found.' });
  await q.run("DELETE FROM translations WHERE (kind = 'location' AND ref_id = ?) OR (kind = 'comment' AND ref_id IN (SELECT id FROM comments WHERE location_id = ?))", [req.params.id, req.params.id]);
  await q.run('DELETE FROM comments WHERE location_id = ?', [req.params.id]);
  await q.run('DELETE FROM photos WHERE location_id = ?', [req.params.id]);
  await q.run('DELETE FROM locations WHERE id = ?', [req.params.id]);
  res.json({ success: true });
}));
module.exports = router;
