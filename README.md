# ADSA Updates Server

## Commands

```bat
cd server
npm install
npm run build
npm start
```

## URLs

- Admin: `http://localhost:6060/admin`
- TV: `http://localhost:6060/tv`
- Health: `http://localhost:6060/api/health`

## Data

- `data/state.json`: slides, presets, wings, marks, reminder, settings, special message, committee poster
- `data/media.json`: media metadata
- `data/published.json`: current TV snapshot
- `data/users.json`: salted password hashes and roles
- `uploads/`: uploaded files
- `logs/activity.jsonl`: safe activity log

Admin source is in `admin-src/`. Production admin files are generated into `public/admin/`.
