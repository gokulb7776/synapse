# Environment Variables Reference

This document lists every environment variable read by the **Synapse** server (`server/`) and client (`client/`).

---

## Server Environment Variables (`server/`)

| Name | Used Where | Required in Production? | Placeholder Example | Dev-Only? |
|---|---|---|---|---|
| `NODE_ENV` | `src/index.js`, `src/config/env.js`, `src/config/neo4j.js`, `src/middleware/auth.js`, `src/routes/auth.js` | **Yes** (`production`) | `production` | No |
| `PORT` | `src/index.js`, `src/config/env.js` | No (defaults to `3001`; Render sets automatically) | `3001` | No |
| `CORS_ORIGIN` | `src/index.js`, `src/config/cors.js`, `src/config/env.js` | **Yes** | `https://your-app.vercel.app` | No |
| `NEO4J_URI` | `src/config/neo4j.js`, `src/config/env.js` | **Yes** | `neo4j+s://xxxxxxxx.databases.neo4j.io` | No |
| `NEO4J_USERNAME` | `src/config/neo4j.js`, `src/config/env.js` | **Yes** | `neo4j` | No |
| `NEO4J_PASSWORD` | `src/config/neo4j.js`, `src/config/env.js` | **Yes** | `your-neo4j-aura-password` | No |
| `FIREBASE_PROJECT_ID` | `src/config/firebase.js`, `src/config/env.js` | **Yes** | `my-project-id` | No |
| `FIREBASE_CLIENT_EMAIL` | `src/config/firebase.js`, `src/config/env.js` | **Yes** | `firebase-adminsdk-xxx@my-project.iam.gserviceaccount.com` | No |
| `FIREBASE_PRIVATE_KEY` | `src/config/firebase.js`, `src/config/env.js` | **Yes** | `"-----BEGIN PRIVATE KEY-----\nYOUR_KEY\n-----END PRIVATE KEY-----\n"` | No |
| `DEMO_USER_ID` | `src/config/demo.js`, `scripts/seed-demo.js` | No (defaults to `demo-user-synapse`) | `demo-user-synapse` | No |
| `DEMO_UID` | `src/config/demo.js` (fallback alias if `DEMO_USER_ID` is unset) | No (defaults to `demo-user-synapse`) | `demo-user-synapse` | No |
| `DEV_AUTH_BYPASS` | `src/middleware/auth.js`, `src/routes/auth.js`, `src/config/env.js` | **Refused in production** | `true` | **Yes** |
| `DEV_BYPASS_UID` | `src/middleware/auth.js`, `src/config/env.js` | **Refused in production** | `dev-user-bypass` | **Yes** |
| `DEV_BYPASS_EMAIL` | `src/middleware/auth.js`, `src/config/env.js` | **Refused in production** | `dev@synapse.local` | **Yes** |
| `FIREBASE_AUTH_EMULATOR_HOST` | Firebase Admin SDK, `src/config/env.js` | **Refused in production** | `localhost:9099` | **Yes** |
| `TEST_NEO4J_URI` | `src/config/neo4j.js`, `scripts/check-all-users.js`, `tests/*.test.js` | No (test override) | `bolt://localhost:7687` | **Yes (Test)** |
| `TEST_NEO4J_USERNAME` | `src/config/neo4j.js` | No (test override) | `neo4j` | **Yes (Test)** |
| `TEST_NEO4J_USER` | `scripts/check-all-users.js` | No (script override) | `neo4j` | **Yes (Test)** |
| `TEST_NEO4J_PASSWORD` | `src/config/neo4j.js`, `scripts/check-all-users.js` | No (test override) | `testpassword` | **Yes (Test)** |

---

## Client Environment Variables (`client/`)

| Name | Used Where | Required in Production? | Placeholder Example | Dev-Only? |
|---|---|---|---|---|
| `VITE_API_URL` | `src/services/api.js`, `src/hooks/useAuth.jsx`, `src/pages/LandingPage.jsx` | **Yes** | `https://synapse-api.onrender.com` | No |
| `VITE_FIREBASE_API_KEY` | `src/services/firebase.js` | **Yes** | `AIzaSyExampleKeyHere` | No |
| `VITE_FIREBASE_AUTH_DOMAIN` | `src/services/firebase.js` | **Yes** | `my-project.firebaseapp.com` | No |
| `VITE_FIREBASE_PROJECT_ID` | `src/services/firebase.js` | **Yes** | `my-project-id` | No |
| `VITE_FIREBASE_STORAGE_BUCKET` | `src/services/firebase.js` | **Yes** | `my-project.appspot.com` | No |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | `src/services/firebase.js` | **Yes** | `123456789012` | No |
| `VITE_FIREBASE_APP_ID` | `src/services/firebase.js` | **Yes** | `1:123456789012:web:abcdef` | No |
| `VITE_SITE_URL` | `vite.config.js` (canonical, OG URL, `sitemap.xml`, `robots.txt`) | No | `https://synapse.example.com` | No |
| `VITE_GITHUB_URL` | `src/pages/LandingPage.jsx` (optional header GitHub link) | No | `https://github.com/your-org/synapse` | No |
| `VITE_AUTH_BYPASS` | `src/hooks/useAuth.jsx`, `src/pages/LandingPage.jsx`, `src/services/firebase.js` | No (ignored in prod build) | `true` | **Yes** |
| `VITE_DEV_BYPASS_UID` | `src/hooks/useAuth.jsx` | No (ignored in prod build) | `dev-user-bypass` | **Yes** |
| `VITE_DEV_BYPASS_EMAIL` | `src/hooks/useAuth.jsx` | No (ignored in prod build) | `dev@synapse.local` | **Yes** |
| `VITE_USE_AUTH_EMULATOR` | `src/services/firebase.js` | No (ignored in prod build) | `false` | **Yes** |
| `VITE_AUTH_EMULATOR_HOST` | `src/services/firebase.js` | No (ignored in prod build) | `http://localhost:9099` | **Yes** |
| `VITE_ENABLE_DEBUG_HOOKS` | `src/components/landing/InteractiveHeroBackground.jsx` | No (must stay unset/`false` in prod) | `false` | **Yes** |
| `VITE_SOURCEMAP` | `vite.config.js` (build-time sourcemap flag) | No (must stay unset/`false` in prod) | `false` | **Yes** |
| `GENERATE_SOURCEMAP` | `vite.config.js` (build-time sourcemap flag) | No (must stay unset/`false` in prod) | `false` | **Yes** |

---

## Read-Only Demo Account UID & Seeding

The read-only demo account UID is held by:

- **Constant**: `DEMO_UID` in `server/src/config/demo.js` (defaults to **`demo-user-synapse`**).
- **Override env vars**: `DEMO_USER_ID` (or `DEMO_UID` as a fallback in `server/src/config/demo.js`). Note that `server/scripts/seed-demo.js` reads `process.env.DEMO_USER_ID` (falling back to `'demo-user-synapse'`), or accepts `--uid <uid>` on the CLI.

To seed the demo account cleanly against the configured Neo4j database (`NEO4J_URI` or `TEST_NEO4J_URI`):

```bash
cd server
npm run db:init
npm run seed:demo -- --uid demo-user-synapse
```

If non-seeded notes already exist under that UID and you want to preserve them while refreshing the seeded notes, pass `--force`:

```bash
cd server
npm run seed:demo -- --uid demo-user-synapse --force
```

---

## Free-Tier Quotas & Rate Limits

To operate safely within Neo4j Aura Free's 200,000-node limit and Render's free web service resources, the API enforces:

| Limit | Value | Scope / Behavior |
|---|---|---|
| Notes per user | **1,000** notes | Includes stub notes; enforced on note creation and import (`400`) |
| Note body length | **50,000** characters | Enforced via Zod validation and service layer (`400`) |
| Tags per note | **20** tags | Enforced on note create/update and markdown import (`400`) |
| Outgoing links per note | **200** `[[links]]` | Enforced on note create/update and markdown import (`400`) |
| Global node capacity guard | **150,000** Neo4j nodes | Total node count cached for 60 s; above 150,000, note creation and import return `503 { "error": "capacity_reached" }` while reads stay available |
| Global API rate limit | **300** requests / min / IP | Applied behind `trust proxy = 1` using real client IP (`429`) |
| Per-user write rate limit | **120** requests / min / user | Applied to write routes (`/notes`, `/import`, `/insights/recompute`, `/account`) (`429`) |
| Feature rate limits | Import: 5/hr/user; Insights recompute: 1/10s/user; Demo login: 20/min/IP; Health DB: 30/min/IP | All return `429` with readable error messages |
