const express = require('express');
const { q } = require('../db/database');
const { requireAdmin } = require('../middleware/auth');
const router = express.Router();
const DIFF = ['very_easy', 'easy', 'moderate', 'hard', 'very_hard'];
const wrap = fn => (req, res) => fn(req, res).catch(e => { console.error(e); res.status(500).json({ error: 'Server error.' }); });

const pub = r => ({ id: r.id, name: r.name, description: r.description || '', lat: r.lat, lng: r.lng, category: r.category_id,
  rating: r.rating, difficulty: r.difficulty, photo: r.photo, created_at: r.created_at, updated_at: r.updated_at });

async function validate(b, partial) {
  const e = [];
  if (!partial || b.name !== undefined) if (typeof b.name !== 'string' || !b.name.trim() || b.name.length > 120) e.push('Name is required (max 120 characters).');
  if (!partial || b.lat !== undefined) if (typeof b.lat !== 'number' || b.lat < -90 || b.lat > 90) e.push('Latitude must be between -90 and 90.');
  if (!partial || b.lng !== undefined) if (typeof b.lng !== 'number' || b.lng < -180 || b.lng > 180) e.push('Longitude must be between -180 and 180.');
  if (b.description != null && String(b.description).length > 2000) e.push('Description is too long.');
  if (b.rating != null && !(Number.isInteger(b.rating) && b.rating >= 1 && b.rating <= 5)) e.push('Rating must be 1 to 5.');
  if (b.difficulty != null && b.difficulty !== '' && !DIFF.includes(b.difficulty)) e.push('Invalid difficulty.');
  if (b.photo != null && b.photo !== '' && !(typeof b.photo === 'string' && /^data:image\//.test(b.photo) && b.photo.length <= 900000)) e.push('Photo must be an image under about 650 KB.');
  if (b.category !== undefined && !(await q.get('SELECT id FROM categories WHERE id = ?', [b.category]))) e.push('Unknown category.');
  return e;
}

router.get('/', wrap(async (req, res) => {
  res.json((await q.all('SELECT * FROM locations ORDER BY created_at DESC')).map(pub));
}));

router.get('/:id', wrap(async (req, res) => {
  const r = await q.get('SELECT * FROM locations WHERE id = ?', [req.params.id]);
  r ? res.json(pub(r)) : res.status(404).json({ error: 'Location not found.' });
}));

// Anyone can suggest a place (public Add mode)
router.post('/', wrap(async (req, res) => {
  const b = req.body || {};
  const e = await validate(b, false);
  if (e.length) return res.status(400).json({ error: e.join(' ') });
  const t = q.now();
  const [row] = await q.all(
    'INSERT INTO locations (name,description,lat,lng,category_id,rating,difficulty,photo,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?) RETURNING *',
    [b.name.trim(), (b.description || '').trim(), b.lat, b.lng, b.category || 'others', b.rating || null, b.difficulty || null, b.photo || null, t, t]);
  res.status(201).json(pub(row));
}));

router.put('/:id', requireAdmin, wrap(async (req, res) => {
  const cur = await q.get('SELECT * FROM locations WHERE id = ?', [req.params.id]);
  if (!cur) return res.status(404).json({ error: 'Location not found.' });
  const b = req.body || {};
  const e = await validate(b, true);
  if (e.length) return res.status(400).json({ error: e.join(' ') });
  const has = k => b[k] !== undefined;
  const [row] = await q.all(
    'UPDATE locations SET name=?, description=?, lat=?, lng=?, category_id=?, rating=?, difficulty=?, photo=?, updated_at=? WHERE id=? RETURNING *',
    [has('name') ? b.name.trim() : cur.name, has('description') ? String(b.description).trim() : cur.description,
     has('lat') ? b.lat : cur.lat, has('lng') ? b.lng : cur.lng, has('category') ? b.category : cur.category_id,
     has('rating') ? b.rating || null : cur.rating, has('difficulty') ? b.difficulty || null : cur.difficulty,
     has('photo') ? b.photo || null : cur.photo, q.now(), req.params.id]);
  res.json(pub(row));
}));

router.delete('/:id', requireAdmin, wrap(async (req, res) => {
  if (!(await q.get('SELECT id FROM locations WHERE id = ?', [req.params.id]))) return res.status(404).json({ error: 'Location not found.' });
  await q.run("DELETE FROM translations WHERE (kind = 'location' AND ref_id = ?) OR (kind = 'comment' AND ref_id IN (SELECT id FROM comments WHERE location_id = ?))", [req.params.id, req.params.id]);
  await q.run('DELETE FROM comments WHERE location_id = ?', [req.params.id]);
  await q.run('DELETE FROM locations WHERE id = ?', [req.params.id]);
  res.json({ success: true });
}));
module.exports = router;
