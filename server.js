require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const { init, usePg } = require('./db/database');

const app = express();
app.use(cors());
app.use(express.json({ limit: '2mb' }));

app.use('/api/locations', require('./routes/locations'));
app.use('/api/categories', require('./routes/categories'));
app.use('/api', require('./routes/comments'));
app.use('/api', require('./routes/translate'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

app.use(express.static(path.join(__dirname, 'public')));
app.use((req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

const PORT = process.env.PORT || 3000;
init().then(() => {
  app.listen(PORT, () => console.log(`LABORA running at http://localhost:${PORT} (${usePg ? 'PostgreSQL' : 'local SQLite file'})`));
}).catch(e => { console.error('Database setup failed:', e.message); process.exit(1); });
