const express = require('express');
const { q } = require('../db/database');
const { requireAdmin } = require('../middleware/auth');
const router = express.Router();
const ICONS = ['ball', 'droplet', 'image', 'music', 'food', 'pin', 'star', 'tree', 'building', 'camera'];
const wrap = fn => (req, res) => fn(req, res).catch(e => { console.error(e); res.status(500).json({ error: 'Server error.' }); });
const slug = s => String(s).toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '').slice(0, 40);

router.get('/', wrap(async (req, res) => {
  const cats = await q.all('SELECT * FROM categories ORDER BY sort_order ASC, created_at ASC');
  const counts = await q.all('SELECT category_id, COUNT(*) AS c FROM locations GROUP BY category_id');
  const m = Object.fromEntries(counts.map(c => [c.category_id, Number(c.c)]));
  res.json(cats.map(c => ({ id: c.id, label: c.label, label_cs: c.label_cs || null, label_de: c.label_de || null, icon: c.icon, color: c.color, sort_order: c.sort_order, count: m[c.id] || 0 })));
}));

router.post('/', requireAdmin, wrap(async (req, res) => {
  const { label, icon, color } = req.body || {};
  const clean = v => (v && String(v).trim() ? String(v).trim().slice(0, 40) : null);
  const label_cs = clean(req.body && req.body.label_cs), label_de = clean(req.body && req.body.label_de);
  if (!label || !String(label).trim() || String(label).length > 40) return res.status(400).json({ error: 'Category name is required (max 40 characters).' });
  if (!ICONS.includes(icon)) return res.status(400).json({ error: 'Pick an icon.' });
  if (!/^#[0-9A-Fa-f]{6}$/.test(color || '')) return res.status(400).json({ error: 'Color must be a hex value like #3B82F6.' });
  const id = slug(label);
  if (!id) return res.status(400).json({ error: 'Invalid name.' });
  if (await q.get('SELECT id FROM categories WHERE id = ?', [id])) return res.status(409).json({ error: 'That category already exists.' });
  const m = await q.get('SELECT MAX(sort_order) AS m FROM categories');
  const order = (Number(m && m.m) || 0) + 1;
  await q.run('INSERT INTO categories (id,label,label_cs,label_de,icon,color,sort_order,created_at) VALUES (?,?,?,?,?,?,?,?)', [id, String(label).trim(), label_cs, label_de, icon, color, order, q.now()]);
  res.status(201).json({ id, label: String(label).trim(), label_cs, label_de, icon, color, sort_order: order, count: 0 });
}));

router.put('/:id', requireAdmin, wrap(async (req, res) => {
  const cur = await q.get('SELECT * FROM categories WHERE id = ?', [req.params.id]);
  if (!cur) return res.status(404).json({ error: 'Category not found.' });
  const { label, icon, color } = req.body || {};
  const clean = v => (v && String(v).trim() ? String(v).trim().slice(0, 40) : null);
  if (!label || !String(label).trim() || String(label).length > 40) return res.status(400).json({ error: 'Category name is required (max 40 characters).' });
  if (!ICONS.includes(icon)) return res.status(400).json({ error: 'Pick an icon.' });
  if (!/^#[0-9A-Fa-f]{6}$/.test(color || '')) return res.status(400).json({ error: 'Color must be a hex value like #3B82F6.' });
  await q.run('UPDATE categories SET label=?, label_cs=?, label_de=?, icon=?, color=? WHERE id=?',
    [String(label).trim(), clean(req.body.label_cs), clean(req.body.label_de), icon, color, req.params.id]);
  const m = await q.get('SELECT COUNT(*) AS c FROM locations WHERE category_id = ?', [req.params.id]);
  res.json({ id: cur.id, label: String(label).trim(), label_cs: clean(req.body.label_cs), label_de: clean(req.body.label_de), icon, color, sort_order: cur.sort_order, count: Number(m.c) });
}));

router.delete('/:id', requireAdmin, wrap(async (req, res) => {
  const { id } = req.params;
  if (id === 'others') return res.status(400).json({ error: 'The "Others" category cannot be deleted.' });
  if (!(await q.get('SELECT id FROM categories WHERE id = ?', [id]))) return res.status(404).json({ error: 'Category not found.' });
  await q.run("UPDATE locations SET category_id = 'others' WHERE category_id = ?", [id]);
  await q.run('DELETE FROM categories WHERE id = ?', [id]);
  res.json({ success: true });
}));
module.exports = router;
