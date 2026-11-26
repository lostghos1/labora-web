# LABORA – Discover Amazing Places

Cross-border (Saxony – Czechia) student map project. Node.js + Express backend, PostgreSQL (hosted) or SQLite (local), plain HTML/CSS/JS frontend with Leaflet.

## Run locally
```
npm install
cp .env.example .env     # set ADMIN_CODE and JWT_SECRET
npm start                # http://localhost:3000  (uses a local SQLite file when DATABASE_URL is empty)
```

## Free hosting (Render + Neon)
1. **Neon** (neon.com, free, no card): create a project, copy the *connection string* (`postgresql://...`).
2. **Render** (render.com): New + > Blueprint > pick this repo. When asked, set
   - `ADMIN_CODE` = your admin code (this env variable *is* the admin password; change it in Render > Environment and the site picks it up on restart)
   - `DATABASE_URL` = the Neon connection string
3. After deploy, open the `onrender.com` URL. Data lives in Neon, so it survives restarts and redeploys.
4. Optional: keep the site awake with a free pinger (cron-job.org, every 10 minutes, GET `/api/categories`).

Only the admin code can edit/delete locations, comments and categories. Anyone can add a location and leave a comment.
