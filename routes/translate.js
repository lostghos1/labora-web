// Automatic translation of user-written text (location descriptions and comments).
// Uses the free MyMemory service. Results are cached in the database, the original text is never changed,
// and if the service is unavailable the original text is simply returned.
const crypto = require('crypto');
const express = require('express');
const { q } = require('../db/database');
const router = express.Router();

const API = process.env.TRANSLATE_API || 'https://api.mymemory.translated.net/get';
const EMAIL = process.env.TRANSLATE_EMAIL || ''; // optional: raises the free daily limit (5,000 -> 50,000 characters)
const LANGS = ['en', 'cs', 'de'];
const wrap = fn => (req, res) => fn(req, res).catch(e => { console.error(e); res.json({ text: '', changed: false, failed: true }); });
const hash = s => crypto.createHash('sha1').update(s).digest('hex');

function decode(s) {
  return String(s).replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

// MyMemory accepts about 500 characters per request, so long text is cut at sentence ends.
function chunk(text, max = 450) {
  const parts = text.match(/[^.!?\n]+[.!?]*\s*|\n+/g) || [text];
  const out = []; let cur = '';
  const push = piece => {
    while (piece.length > max) { let cut = piece.lastIndexOf(' ', max); if (cut < 1) cut = max; out.push(piece.slice(0, cut)); piece = piece.slice(cut); }
    if (cur.length + piece.length > max) { if (cur) out.push(cur); cur = piece; } else cur += piece;
  };
  parts.forEach(push);
  if (cur) out.push(cur);
  return out.filter(c => c.trim());
}

class Unavailable extends Error {}
async function translateChunk(text, lang) {
  const url = `${API}?q=${encodeURIComponent(text)}&langpair=${encodeURIComponent('Autodetect|' + lang)}` + (EMAIL ? `&de=${encodeURIComponent(EMAIL)}` : '');
  const r = await fetch(url, { signal: AbortSignal.timeout(7000) });
  const j = await r.json().catch(() => null);
  if (!j) throw new Unavailable('bad response');
  const t = j.responseData && j.responseData.translatedText;
  if (/DISTINCT LANGUAGES/i.test(String(t))) return text;                 // already in the target language
  if (Number(j.responseStatus) !== 200 || !t || /MYMEMORY WARNING/i.test(String(t))) throw new Unavailable('quota or error');
  return decode(t);
}

router.get('/translate', wrap(async (req, res) => {
  const { kind, lang } = req.query; const id = parseInt(req.query.id, 10);
  if (!['location', 'comment'].includes(kind) || !LANGS.includes(lang) || !id) return res.status(400).json({ error: 'Bad request.' });
  const row = kind === 'location'
    ? await q.get('SELECT description AS t FROM locations WHERE id = ?', [id])
    : await q.get('SELECT comment AS t FROM comments WHERE id = ?', [id]);
  if (!row) return res.status(404).json({ error: 'Not found.' });
  const src = String(row.t || '').trim();
  if (!src) return res.json({ text: '', changed: false });
  const h = hash(src);

  const cached = await q.get('SELECT text, changed FROM translations WHERE kind = ? AND ref_id = ? AND lang = ? AND src_hash = ?', [kind, id, lang, h]);
  if (cached) return res.json({ text: cached.text, changed: !!Number(cached.changed), cached: true });

  try {
    const parts = [];
    for (const c of chunk(src)) parts.push(await translateChunk(c, lang));
    const text = parts.join('').trim() || src;
    const changed = text.replace(/\s+/g, ' ').toLowerCase() !== src.replace(/\s+/g, ' ').toLowerCase();
    await q.run('DELETE FROM translations WHERE kind = ? AND ref_id = ? AND lang = ?', [kind, id, lang]);
    await q.run('INSERT INTO translations (kind,ref_id,lang,src_hash,text,changed,created_at) VALUES (?,?,?,?,?,?,?)', [kind, id, lang, h, text, changed ? 1 : 0, q.now()]);
    res.json({ text, changed });
  } catch (e) {
    // Service down or daily limit reached: show the original, and do not cache the failure.
    res.json({ text: src, changed: false, failed: true });
  }
}));

module.exports = router;
