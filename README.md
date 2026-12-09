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

See `server/.env.example` and `client/.env.example` for the full list.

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
knowledge-graph-explorer/
├── client/          # React frontend
├── server/          # Express backend
├── docs/            # Case study, benchmarks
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

## Deploy

### Frontend (Vercel)
- **Node.js Version**: `>= 20` (Node 22 recommended, matching `.nvmrc` and `engines`)
- **Configuration**: [`client/vercel.json`](file:///client/vercel.json) handles SPA routing, immutable asset caching (`/assets/*`, `/bg/*`, `*.woff2`), and zero-cache `index.html`.
- **Root Directory**: `client`
- **Install Command**: `npm ci`
- **Build Command**: `npm run build`
- **Output Directory**: `dist`
- **Environment Variables**:
  - `VITE_SITE_URL`: (Optional) Base URL of the deployed frontend (e.g. `https://your-domain.com`). When unset, canonical and `og:url` tags are cleanly omitted.
  - `VITE_API_URL`: Production backend URL (e.g. `https://synapse-api.onrender.com`)
  - `VITE_FIREBASE_API_KEY`: Firebase Web API key
  - `VITE_FIREBASE_AUTH_DOMAIN`: `<project-id>.firebaseapp.com`
  - `VITE_FIREBASE_PROJECT_ID`: Firebase project ID
  - `VITE_FIREBASE_STORAGE_BUCKET`: `<project-id>.appspot.com`
  - `VITE_FIREBASE_MESSAGING_SENDER_ID`: Firebase sender ID
  - `VITE_FIREBASE_APP_ID`: Firebase web application ID

### Backend (Render)
- **Node.js Version**: `>= 20` (Node 22 recommended, matching `.nvmrc` and `engines`)
- **Configuration**: [`server/render.yaml`](file:///server/render.yaml)
- **Root Directory**: `server`
- **Build Command**: `npm ci`
- **Start Command**: `node src/index.js`
- **Health Check Path**: `/health`
- **Environment Variables**:
  - `PORT`: `3001`
  - `NODE_ENV`: `production`
  - `CORS_ORIGIN`: Allowed frontend origin (e.g. `http://localhost:5173` in development or your production frontend domain)
  - `NEO4J_URI`: Neo4j Aura connection URI (`neo4j+s://...`)
  - `NEO4J_USERNAME`: Database username
  - `NEO4J_PASSWORD`: Database password
  - `FIREBASE_PROJECT_ID`: Firebase project ID
  - `FIREBASE_CLIENT_EMAIL`: Service account client email
  - `FIREBASE_PRIVATE_KEY`: Service account private key string (with escaped newlines)

### Keep-Alive (GitHub Actions)
- **Workflow**: [`.github/workflows/keepalive.yml`](.github/workflows/keepalive.yml) runs on a daily schedule (plus manual `workflow_dispatch`) against `${{ vars.API_URL }}/health/db` (using a GitHub repository variable `API_URL`, not a secret).
- **Why**: This wakes the Render free-tier web service and executes a trivial `RETURN 1` query against Neo4j Aura Free so Aura does not auto-pause due to inactivity.
- **Note**: GitHub may automatically disable scheduled workflows on public or private repositories that have no commit/push activity for 60 days — re-enable the workflow in the Actions tab if needed.

---

*Built with ❤️ as a Knowledge Graph Explorer*
