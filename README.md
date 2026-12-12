# Synapse — Networked Note-Taking

[![CI](https://github.com/gokulb7776/synapse/actions/workflows/ci.yml/badge.svg)](https://github.com/gokulb7776/synapse/actions/workflows/ci.yml)

Synapse is a networked note-taking application where notes link to each other with `[[wiki links]]` and `#tags`, and your entire knowledge base is explorable as an interactive graph.

## Architecture

```mermaid
graph TD
    subgraph Client ["Client (React + Vite)"]
        LP[Landing Page]
        Auth[Firebase Auth]
        Editor[Markdown Editor]
        Graph[Cytoscape.js Graph]
    end

    subgraph Server ["Server (Express)"]
        MW[Auth Middleware]
        API[REST API]
        Parser[Wiki Parser]
        Insights[Graphology Analytics]
    end

    subgraph DB ["Database"]
        Neo4j[(Neo4j Aura)]
    end

    Client -->|ID Token| MW
    MW --> API
    API --> Neo4j
    API --> Parser
    API --> Insights
```

## Stack

| Layer | Technology |
|---|---|
| Frontend | React 18, Vite, React Router, Cytoscape.js (fcose), react-markdown |
| Backend | Node.js, Express, Zod |
| Database | Neo4j Aura Free |
| Auth | Firebase Auth (email/password + Google) |
| Analytics | Graphology (PageRank, Louvain communities) |
| Testing | Vitest |

## Quick Start

### Prerequisites
- Node.js >= 20 (Node 22 LTS recommended; see `.nvmrc` at repo root, run `nvm use`)
- npm (bundled with Node.js)
- Neo4j Aura Free instance
- Firebase project with Auth enabled

### Setup

```bash
# Clone and install
cd knowledge-graph-explorer
cd server && npm install && cd ..
cd client && npm install && cd ..

# Configure environment
cp server/.env.example server/.env   # fill in Neo4j + Firebase creds
cp client/.env.example client/.env   # fill in Firebase web config

# Initialize database
cd server && npm run db:init && cd ..

# Start dev servers
cd server && npm run dev &
cd client && npm run dev
```

### Environment Variables

See [`docs/ENVIRONMENT.md`](docs/ENVIRONMENT.md) for the complete reference table (including required production variables and demo account configuration), and [`server/.env.example`](server/.env.example) / [`client/.env.example`](client/.env.example) for local templates.

### Authentication

- **App Name & Branding**: In the Firebase Console (Project Settings and Google Cloud OAuth Consent Screen), ensure the public-facing project name and OAuth consent screen app name are set to **"Synapse"**.
- **Production Guard**: The development auth bypass flags (`VITE_AUTH_BYPASS` and `DEV_AUTH_BYPASS`) are strictly for local offline development and must **never** be set in production.
- **Firebase Auth Emulator**: To run the Firebase Auth emulator for local testing without adding it as a project dependency:
  ```bash
  npx firebase-tools@latest emulators:start --only auth
  ```
  *(Requires Node >= 20)*

  When running against the emulator, the server requires:
  ```bash
  FIREBASE_AUTH_EMULATOR_HOST=localhost:9099
  ```
  *(Development only; must never be set in production)*

## Graph Schema

```
(:User {id, email})
(:Note {id, title, titleNorm, body, isStub, createdAt, updatedAt})
(:Tag {name, ownerId})

(User)-[:OWNS]->(Note)
(Note)-[:LINKS_TO]->(Note)
(Note)-[:TAGGED]->(Tag)
```

## Project Structure

```
synapse/
├── .github/workflows/  # CI (unit + Neo4j integration + build) and Aura/Render keep-alive
├── client/             # React + Vite frontend
├── server/             # Express + Neo4j backend
├── docs/               # Environment variables documentation
├── render.yaml         # Render Blueprint for backend web service
├── README.md
├── TODO.md
└── DECISIONS.md
```

## Performance

Cytoscape.js slows past ~1,000 nodes. The server enforces:
- A configurable node cap per `/graph` call (default: 500)
- Depth-limited expansion from a center node
- A `truncated` flag with "load more" support on the frontend

### Graph Analytics & Insights (PageRank & Louvain)
- Analytics (PageRank centrality and Louvain community detection) compute in a background `worker_thread` so the Express event loop remains responsive.
- **Auto-recompute debounce**: Triggered on note mutations with a 5-second debounce window.
- **Manual recompute rate limit**: `POST /insights/recompute` enforces a 10-second per-user cooldown.
- **In-memory state**: Note that both the recompute debounce timers and the rate limit records are kept in memory and are lost on server restart.

### Quotas & Rate Limits (Aura Free & Render Free)
- **Per-user quotas**: Up to **1,000 notes** per user (including stub notes), **50,000 characters** per note body, **20 `#tags`** per note, and **200 `[[links]]`** per note.
- **Global database capacity guard**: Total Neo4j nodes across all users are checked (60 s TTL cache). Above **150,000 nodes**, note creation and imports return `503 { error: "capacity_reached" }` while reads remain active.
- **API rate limits**: **300 requests/min per IP** globally (behind `trust proxy = 1`) and **120 write requests/min per user**, plus per-feature limits (5 imports/hour/user, 1 insights recompute/10 s/user, 20 demo logins/min/IP, 30 `/health/db` checks/min/IP). See [`docs/ENVIRONMENT.md`](docs/ENVIRONMENT.md) for the full table.

## Deploy

For the complete table of every server and client variable (plus which variables are refused in production), see [`docs/ENVIRONMENT.md`](docs/ENVIRONMENT.md).

### 1. Database (Neo4j Aura Free)
1. Create a **Neo4j AuraDB Free** instance and save `NEO4J_URI` (`neo4j+s://...`), `NEO4J_USERNAME`, and `NEO4J_PASSWORD`.
2. Initialize constraints and full-text indexes against your Aura instance:
   ```bash
   cd server
   NEO4J_URI="neo4j+s://..." NEO4J_USERNAME="neo4j" NEO4J_PASSWORD="..." npm run db:init
   ```
3. *(Optional)* Seed the read-only demo account (`demo-user-synapse`):
   ```bash
   NEO4J_URI="neo4j+s://..." NEO4J_USERNAME="neo4j" NEO4J_PASSWORD="..." npm run seed:demo -- --uid demo-user-synapse
   ```

### 2. Authentication (Firebase Auth)
1. Enable **Email/Password** and **Google** providers in Firebase Authentication.
2. Generate a Firebase Admin SDK service account private key JSON (for `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, and `FIREBASE_PRIVATE_KEY`).
3. Ensure the Firebase project public name and Google OAuth consent screen app name are set to **`Synapse`**.

### 3. Backend (Render Free Web Service)
1. Deploy using the root Blueprint [`render.yaml`](render.yaml) (or create a Web Service manually):
   - **Root Directory**: `server`
   - **Runtime**: Node `22` (`NODE_VERSION=22`, `engines.node >= 20`)
   - **Build Command**: `npm ci`
   - **Start Command**: `node src/index.js`
   - **Health Check Path**: `/health`
2. Set the required environment variables in the Render dashboard (`NODE_ENV=production`, `CORS_ORIGIN`, `NEO4J_URI`, `NEO4J_USERNAME`, `NEO4J_PASSWORD`, `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`). Never set `DEV_AUTH_BYPASS` or `FIREBASE_AUTH_EMULATOR_HOST` in production—the server refuses to start if any dev-only variable is set.

### 4. Frontend (Vercel)
1. Import the repository in Vercel with **Root Directory** set to `client`:
   - **Node.js Version**: `22.x` (`>= 20`)
   - **Install Command**: `npm ci`
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
   - **Configuration**: [`client/vercel.json`](client/vercel.json) configures SPA rewrites, immutable asset caching (`/assets/*`, `/bg/*`, `*.woff2`), zero-cache `index.html`, and security headers.
2. Set production environment variables in Vercel (`VITE_API_URL` pointing to your Render HTTPS URL, Firebase Web SDK `VITE_FIREBASE_*` keys, and optionally `VITE_SITE_URL` / `VITE_GITHUB_URL`).
3. After Vercel assigns your production domain:
   - Set `CORS_ORIGIN` on Render to your Vercel origin (e.g. `https://your-app.vercel.app`, comma-separated if multiple, no trailing slashes).
   - Add your Vercel domain under **Firebase Console -> Authentication -> Settings -> Authorized domains**.

### 5. Keep-Alive (GitHub Actions)
- **Workflow**: [`.github/workflows/keepalive.yml`](.github/workflows/keepalive.yml) runs daily (and on manual `workflow_dispatch`) to execute `curl --fail --max-time 120 --retry 3 --retry-delay 20 "$API_URL/health/db"`.
- **Setup**: Add a GitHub Actions **Repository Variable** (not a secret) named `API_URL` in **Settings -> Secrets and variables -> Actions -> Variables** set to your Render backend base URL (e.g. `https://synapse-api.onrender.com`).
- **Why**: This wakes the Render free-tier web service and executes a lightweight `RETURN 1` query against Neo4j Aura Free so Aura does not auto-pause due to inactivity.
- **Note**: GitHub may automatically disable scheduled workflows on repositories with no activity for 60 days—re-enable it in the **Actions** tab if paused.

---

*Built as a Knowledge Graph Explorer*
