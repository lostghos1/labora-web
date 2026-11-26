const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { q } = require('../db/database');
const { requireAdmin, JWT_SECRET } = require('../middleware/auth');
const router = express.Router();
const wrap = fn => (req, res) => fn(req, res).catch(e => { console.error(e); res.status(500).json({ error: 'Server error.' }); });

router.post('/login', wrap(async (req, res) => {
  const { code } = req.body || {};
  if (!code) return res.status(400).json({ error: 'Admin code is required.' });
  const admin = (await q.all('SELECT * FROM admins')).find(a => bcrypt.compareSync(String(code), a.code_hash));
  if (!admin) return res.status(401).json({ error: 'Invalid admin code.' });
  res.json({ token: jwt.sign({ id: admin.id }, JWT_SECRET, { expiresIn: '12h' }) });
}));

router.get('/me', requireAdmin, (req, res) => res.json({ ok: true }));

module.exports = router;
