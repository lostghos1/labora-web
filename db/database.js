// One tiny async wrapper over two databases:
//  - PostgreSQL when DATABASE_URL is set (used on the free host, data survives restarts)
//  - SQLite file (node:sqlite) when it is not (zero-setup local development)
const path = require('path');
const bcrypt = require('bcryptjs');

const usePg = !!process.env.DATABASE_URL;
let run; // (sql, params) -> rows[]

if (usePg) {
  const { Pool } = require('pg');
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false },
    max: 5,
  });
  run = async (sql, params = []) => {
    let i = 0;
    const text = sql.replace(/\?/g, () => `$${++i}`);
    return (await pool.query(text, params)).rows;
  };
} else {
  const { DatabaseSync } = require('node:sqlite');
  const file = process.env.SQLITE_PATH || path.join(__dirname, 'labora.db');
  const sqlite = new DatabaseSync(file);
  sqlite.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  run = async (sql, params = []) => {
    const st = sqlite.prepare(sql);
    return /^\s*select|\breturning\b/i.test(sql) ? st.all(...params) : (st.run(...params), []);
  };
}

const q = {
  all: (sql, p) => run(sql, p),
  get: async (sql, p) => (await run(sql, p))[0],
  run: (sql, p) => run(sql, p),
  now: () => new Date().toISOString(),
};

const ID = usePg ? 'SERIAL PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';

async function init() {
  // Databases created by the old (encrypted) version have different columns. They only held
  // test data, so they are reset to the new layout instead of showing blank names.
  if (!usePg) {
    const old = await run("SELECT name FROM pragma_table_info('categories') WHERE name = 'label_enc'");
    if (old.length) {
      console.log('Old database layout found - resetting categories, locations and comments.');
      await run('DROP TABLE IF EXISTS comments'); await run('DROP TABLE IF EXISTS locations'); await run('DROP TABLE IF EXISTS categories');
    }
  }
  await run(`CREATE TABLE IF NOT EXISTS categories (
    id TEXT PRIMARY KEY, label TEXT NOT NULL, icon TEXT NOT NULL, color TEXT NOT NULL,
    sort_order INTEGER DEFAULT 0, created_at TEXT)`);
  await run(`CREATE TABLE IF NOT EXISTS locations (
    id ${ID}, name TEXT NOT NULL, description TEXT DEFAULT '', lat DOUBLE PRECISION NOT NULL, lng DOUBLE PRECISION NOT NULL,
    category_id TEXT NOT NULL, rating INTEGER, difficulty TEXT, photo TEXT, created_at TEXT, updated_at TEXT)`);
  await run(`CREATE TABLE IF NOT EXISTS comments (
    id ${ID}, location_id INTEGER NOT NULL, name TEXT NOT NULL, comment TEXT NOT NULL, created_at TEXT)`);
  await run(`CREATE TABLE IF NOT EXISTS admins (id ${ID}, code_hash TEXT NOT NULL)`);

  // The ADMIN_CODE environment variable is the single source of truth for the admin password.
  // Change it in Render (Environment tab) and restart: the new code takes effect on boot.
  const code = process.env.ADMIN_CODE || 'changeme123';
  const admin = await q.get('SELECT * FROM admins ORDER BY id LIMIT 1');
  if (!admin) {
    await run('INSERT INTO admins (code_hash) VALUES (?)', [bcrypt.hashSync(code, 10)]);
    console.log('Admin account created from ADMIN_CODE.');
  } else if (!bcrypt.compareSync(code, admin.code_hash)) {
    await run('UPDATE admins SET code_hash = ? WHERE id = ?', [bcrypt.hashSync(code, 10), admin.id]);
    console.log('Admin code updated from ADMIN_CODE.');
  }

  if (!(await q.get('SELECT id FROM categories'))) {
    const cats = [
      ['sports', 'Sports', 'ball', '#3B82F6'], ['water', 'Water', 'droplet', '#0EA5E9'],
      ['views', 'Views', 'image', '#22D3EE'], ['music', 'Music', 'music', '#8B5CF6'],
      ['food', 'Food', 'food', '#F43F5E'], ['others', 'Others', 'pin', '#EC4899'],
    ];
    for (let i = 0; i < cats.length; i++) {
      const [id, label, icon, color] = cats[i];
      await run('INSERT INTO categories (id,label,icon,color,sort_order,created_at) VALUES (?,?,?,?,?,?)', [id, label, icon, color, i + 1, q.now()]);
    }
  }

  if (!(await q.get('SELECT id FROM locations'))) {
    const ex = [
      ['Dresden Frauenkirche', 'Iconic rebuilt baroque church in the heart of Dresden.', 'views', 51.0509, 13.7442],
      ['Bastei Bridge', 'Dramatic sandstone rock formations with a stone bridge, Saxon Switzerland.', 'views', 50.9721, 14.0973],
      ['Chomutov Castle', 'Historic castle grounds on the Czech side of the border.', 'others', 50.4606, 13.4178],
      ['Ore Mountains Trail', 'Popular hiking and biking route along the border ridge.', 'sports', 50.65, 13.1667],
      ['Chomutov Zoo Cafe', 'Local snacks and coffee near the zoo entrance.', 'food', 50.455, 13.41],
    ];
    for (const [name, d, c, lat, lng] of ex) {
      const t = q.now();
      await run('INSERT INTO locations (name,description,lat,lng,category_id,created_at,updated_at) VALUES (?,?,?,?,?,?,?)', [name, d, lat, lng, c, t, t]);
    }
  }
}

module.exports = { q, init, usePg };
