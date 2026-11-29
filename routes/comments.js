const express = require('express');
const { q } = require('../db/database');
const { requireAdmin } = require('../middleware/auth');
const router = express.Router();
const wrap = fn => (req, res) => fn(req, res).catch(e => { console.error(e); res.status(500).json({ error: 'Server error.' }); });

router.get('/locations/:id/comments', wrap(async (req, res) => {
  if (!(await q.get('SELECT id FROM locations WHERE id = ?', [req.params.id]))) return res.status(404).json({ error: 'Location not found.' });
  res.json(await q.all('SELECT id, location_id, name, comment, rating, created_at FROM comments WHERE location_id = ? ORDER BY created_at ASC', [req.params.id]));
}));

router.post('/locations/:id/comments', wrap(async (req, res) => {
  if (!(await q.get('SELECT id FROM locations WHERE id = ?', [req.params.id]))) return res.status(404).json({ error: 'Location not found.' });
  const { name, comment } = req.body || {};
  const rating = req.body && req.body.rating;
  if (rating != null && !(Number.isInteger(rating) && rating >= 1 && rating <= 5)) return res.status(400).json({ error: 'Rating must be 1 to 5.' });
  if (!name || !String(name).trim()) return res.status(400).json({ error: 'Your name is required.' });
  if (String(name).trim().length > 60) return res.status(400).json({ error: 'Name must be 60 characters or fewer.' });
  if (!comment || !String(comment).trim()) return res.status(400).json({ error: 'Comment text is required.' });
  if (String(comment).trim().length > 500) return res.status(400).json({ error: 'Comment must be 500 characters or fewer.' });
  const [row] = await q.all('INSERT INTO comments (location_id,name,comment,rating,created_at) VALUES (?,?,?,?,?) RETURNING *',
    [req.params.id, String(name).trim(), String(comment).trim(), rating || null, q.now()]);
  res.status(201).json(row);
}));

router.delete('/comments/:id', requireAdmin, wrap(async (req, res) => {
  if (!(await q.get('SELECT id FROM comments WHERE id = ?', [req.params.id]))) return res.status(404).json({ error: 'Comment not found.' });
  await q.run("DELETE FROM translations WHERE kind = 'comment' AND ref_id = ?", [req.params.id]);
  await q.run('DELETE FROM comments WHERE id = ?', [req.params.id]);
  res.json({ success: true });
}));
module.exports = router;
