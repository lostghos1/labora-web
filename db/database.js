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
    idleTimeoutMillis: 20000,        // close idle connections ourselves, before the free database does
    connectionTimeoutMillis: 20000,  // the free database needs a moment to wake up
    keepAlive: true,
  });
  // The free database drops idle connections. That is normal: log it and carry on instead of crashing the server.
  pool.on('error', e => console.log('Database connection dropped (will reconnect):', e.message));
  const transient = e => /terminated|ECONNRESET|ETIMEDOUT|EPIPE|timeout|closed|Connection/i.test(String(e && (e.message || e.code)));
  run = async (sql, params = []) => {
    let i = 0;
    const text = sql.replace(/\?/g, () => `$${++i}`);
    for (let attempt = 0; ; attempt++) {
      try { return (await pool.query(text, params)).rows; }
      catch (e) { if (attempt < 2 && transient(e)) { await new Promise(r => setTimeout(r, 400 * (attempt + 1))); continue; } throw e; }
    }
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
  await run(`CREATE TABLE IF NOT EXISTS translations (
    id ${ID}, kind TEXT NOT NULL, ref_id INTEGER NOT NULL, lang TEXT NOT NULL, src_hash TEXT NOT NULL, text TEXT NOT NULL, changed INTEGER DEFAULT 0, created_at TEXT)`);
  await run('CREATE INDEX IF NOT EXISTS idx_translations_lookup ON translations (kind, ref_id, lang)');
  await run(`CREATE TABLE IF NOT EXISTS photos (
    id ${ID}, location_id INTEGER NOT NULL, data TEXT NOT NULL, sort_order INTEGER DEFAULT 0, created_at TEXT)`);
  await run('CREATE INDEX IF NOT EXISTS idx_photos_location ON photos (location_id)');
  await run(`CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT)`);
  await run(`CREATE TABLE IF NOT EXISTS admins (id ${ID}, code_hash TEXT NOT NULL)`);

  // Small migrations for databases created before these columns existed.
  async function addColumn(table, col, type) {
    if (usePg) { await run(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS ${col} ${type}`); return; }
    const has = await run(`SELECT name FROM pragma_table_info('${table}') WHERE name = '${col}'`);
    if (!has.length) await run(`ALTER TABLE ${table} ADD COLUMN ${col} ${type}`);
  }
  await addColumn('comments', 'rating', 'INTEGER');
  await addColumn('categories', 'label_cs', 'TEXT');
  await addColumn('categories', 'label_de', 'TEXT');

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

  // Places used to hold a single photo in the locations table. Move those into the photos table once.
  await run(`INSERT INTO photos (location_id, data, sort_order, created_at)
             SELECT id, photo, 0, created_at FROM locations
             WHERE photo IS NOT NULL AND NOT EXISTS (SELECT 1 FROM photos WHERE photos.location_id = locations.id)`);
  await run('UPDATE locations SET photo = NULL WHERE photo IS NOT NULL');

  // Example data is added only on the very first start. After that, deleting places never brings them back.
  let firstRun = !(await q.get("SELECT value FROM meta WHERE key = 'seeded'"));
  if (firstRun && (await q.get('SELECT id FROM categories'))) firstRun = false; // database already in use before this flag existed
  if (firstRun || !(await q.get('SELECT id FROM categories'))) {
    const cats = [
      ['sports', 'Sports', 'ball', '#3B82F6', 'Sport', 'Sport'], ['water', 'Water', 'droplet', '#0EA5E9', 'Voda', 'Wasser'],
      ['views', 'Views', 'image', '#22D3EE', 'Výhledy', 'Aussichten'], ['music', 'Music', 'music', '#8B5CF6', 'Hudba', 'Musik'],
      ['food', 'Food', 'food', '#F43F5E', 'Jídlo', 'Essen'], ['others', 'Others', 'pin', '#EC4899', 'Ostatní', 'Sonstiges'],
    ];
    for (let i = 0; i < cats.length; i++) {
      const [id, label, icon, color, cs, de] = cats[i];
      await run('INSERT INTO categories (id,label,label_cs,label_de,icon,color,sort_order,created_at) VALUES (?,?,?,?,?,?,?,?)', [id, label, cs, de, icon, color, i + 1, q.now()]);
    }
  }

  if (firstRun) {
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
  await run("INSERT INTO meta (key,value) SELECT 'seeded','1' WHERE NOT EXISTS (SELECT 1 FROM meta WHERE key = 'seeded')");
}

module.exports = { q, init, usePg };
