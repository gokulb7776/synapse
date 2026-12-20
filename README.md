# Synapse

[![CI](https://github.com/gokulb7776/synapse/actions/workflows/ci.yml/badge.svg)](https://github.com/gokulb7776/synapse/actions/workflows/ci.yml)

**Synapse** is a full-stack networked note-taking application where Markdown notes connect via `[[wiki links]]` and `#tags`, automatically creating bidirectional graph edges and stub notes on every save so you can traverse multi-hop paths, detect topic communities, and explore your personal knowledge base visually in Neo4j and Cytoscape.js.

- **Live App & Interactive Demo**: **[https://my-synapse.vercel.app](https://my-synapse.vercel.app)** — Click **"Explore the demo"** on the landing page to enter a 120-node AI & Distributed Systems knowledge graph (read-only mode, no signup required).
  > **Free-tier cold start note:** The API runs on Render's free tier and sleeps after 15 minutes of inactivity. The very first request after an idle period can take **30–60 seconds** while the backend wakes and reconnects to Neo4j Aura; the UI shows an **"API is waking up"** status banner and retries automatically.
- **Engineering Case Study**: Read [`docs/CASE_STUDY.md`](docs/CASE_STUDY.md) for architectural trade-offs, Neo4j link-sync mechanics, `worker_thread` analytics profiling, and production deployment notes.

---

## Visual Walkthrough

![Synapse landing page with interactive liquid-metal WebGL shader background](docs/media/landing-hero.gif)

| Graph Insights & Community Filtering | Shortest Path Traversal |
| :---: | :---: |
| ![Interactive graph insights with Louvain community colouring and chip filtering](docs/media/demo-insights.gif) | ![Shortest-path traversal across Neo4j LINKS_TO edges](docs/media/demo-path.gif) |

| Full-Text Search & Command Palette (`Ctrl/Cmd+K`) | Live `[[Wiki Links]]`, Stubs & Rename Cascade |
| :---: | :---: |
| ![Full-text search with highlighted snippets and Command Palette](docs/media/demo-search-palette.gif) | ![Wiki-link stub creation and rename cascade in editor](docs/media/editor-links-rename.gif) |

<details>
<summary>1440x900 Portfolio Screenshots (Landing & Graph Insights)</summary>

![Landing page screenshot at 1440x900](docs/media/landing-1440x900.png)

![Graph view with Louvain Insights enabled at 1440x900](docs/media/graph-insights-1440x900.png)

</details>

---

## Features

- **Markdown Editor & Live Split Preview**: Side-by-side editor and sanitized live preview with `[[wiki link]]` autocomplete, `#tag` pills, 800 ms debounced autosave, optimistic concurrency detection (`409 Conflict` with reload or overwrite), and offline/retry banners.
- **Automatic Link Sync, Stubs & Rename Propagation**: Saving a note parses `[[Target]]` / `[[Target|alias]]` references in one Neo4j transaction, creating or pruning `LINKS_TO` relationships, auto-generating clickable stub notes for unwritten targets, and rewriting `[[Old Title]]` across every linking note on rename without breaking IDs. Deleting a note with incoming links converts it back into a stub instead of severing edges.
- **Interactive Graph Explorer (`Cytoscape.js` + `fcose`)**: Deterministic force-directed layout with server-enforced node caps (`500` default + `Load more`), `#tag` filtering, hop-depth expansion (`1–5` hops from any note), orphan toggling, top-25% label decluttering (expanding on zoom >= `1.15`), and a live Cypher query inspector.
- **Graph Analytics (`Graphology` Insights)**: On-demand and write-debounced PageRank centrality and deterministic seeded-RNG Louvain community detection, grouping singleton nodes into an `Isolated (N)` chip with click-to-isolate filtering and a colour-blind-safe palette.
- **Shortest Path, Full-Text Search & Command Palette**: Undirected shortest-path finder (up to `10` hops) with searchable From/To comboboxes or direct canvas clicks; Neo4j full-text search with Lucene special-character escaping and highlighted snippets; keyboard-driven Command Palette (`Ctrl/Cmd+K`) and shortcuts modal (`?`).
- **Batch Markdown Import, ZIP Export & Account Portability**: Two-pass `.md` folder/file import (resolves forward `[[links]]` across files in one batch, strips UTF-8 BOM & YAML frontmatter, up to `200` files / `10 MB`) and streamed `.zip` archive export (`<= 5,000` notes). Includes self-serve full account deletion (`DELETE /account`).

---

## Architecture

```mermaid
flowchart LR
    subgraph Client ["Client — React 18 + Vite 6 (Vercel)"]
        Landing["Landing Page<br/>WebGL Shader Hero"]
        Editor["Markdown Editor<br/>& Import / Export UI"]
        GraphUI["Graph Explorer<br/>Cytoscape.js + fcose"]
        Palette["Search Bar &<br/>Command Palette"]
    end

    subgraph AuthProvider ["Authentication"]
        FirebaseClient["Firebase Auth Web SDK<br/>(Email/Password + Google)"]
        FirebaseAdmin["Firebase Admin SDK<br/>JWT Verification & Custom Tokens"]
    end

    subgraph Server ["Backend API — Express + Zod (Render)"]
        SecurityMW["Helmet, Strict CORS,<br/>Rate Limiters & Request Logger"]
        AuthMW["Auth & Read-Only<br/>Demo Guard Middleware"]
        NoteSvc["Note, Sync, Search,<br/>Path & Batch Import/Export"]
        Worker["worker_threads<br/>PageRank & Louvain (Graphology)"]
    end

    subgraph Database ["Graph Database"]
        Neo4j[("Neo4j Aura Free<br/>(:User)-[:OWNS]->(:Note)<br/>[:LINKS_TO], [:TAGGED]")]
    end

    Client -->|HTTPS + Bearer ID Token| SecurityMW
    Client -.->|Sign In / Refresh Token| FirebaseClient
    FirebaseClient -.-> FirebaseAdmin
    SecurityMW --> AuthMW
    AuthMW --> FirebaseAdmin
    AuthMW --> NoteSvc
    NoteSvc -->|Batched Cypher Tx & Full-Text Index| Neo4j
    NoteSvc -->|Debounced / On-Demand Offload| Worker
    Worker -->|Persist pageRank & communityId| Neo4j
```

---

## Stack

| Layer | Technology |
|---|---|
| Frontend | React 18, Vite 6, React Router v7, Cytoscape.js (`cytoscape-fcose`), `react-markdown`, `remark-gfm` |
| Backend | Node.js 22 (`engines >= 20`), Express 4, Zod v4, Helmet, `multer`, `archiver` |
| Database | Neo4j Aura Free (Constraints + Lucene Full-Text Index) |
| Authentication | Firebase Auth (Email/Password, Google, Custom Tokens for Read-Only Demo) |
| Graph Analytics | Graphology (`graphology-metrics`, `graphology-communities-louvain`) inside Node `worker_threads` |
| Testing & CI | Vitest, Supertest, Node `node:test`, GitHub Actions (`neo4j:5` service container) |

---

## Graph Schema

```
(:User {id, email, insightsComputedAt})
(:Note {id, title, titleNorm, body, isStub, seeded, pageRank, communityId, createdAt, updatedAt})
(:Tag {name, ownerId})

(:User)-[:OWNS]->(:Note)
(:Note)-[:LINKS_TO]->(:Note)
(:Note)-[:TAGGED]->(:Tag)
```

---

## Local Setup

### Prerequisites
- **Node.js `>= 20`** (`22` LTS recommended; `.nvmrc` is at the repository root — run `nvm use`)
- **Neo4j** (local Docker `neo4j:5` container or a Neo4j Aura Free instance)
- **Firebase project** with Authentication enabled (or run the local Auth Emulator / offline dev bypass)

### 1. Install Dependencies & Configure Env

```bash
git clone https://github.com/gokulb7776/synapse.git
cd synapse

cd server && npm install && cd ..
cd client && npm install && cd ..

cp server/.env.example server/.env   # set NEO4J_* and Firebase Admin credentials
cp client/.env.example client/.env   # set VITE_API_URL and VITE_FIREBASE_* keys
```

See [`docs/ENVIRONMENT.md`](docs/ENVIRONMENT.md) for every variable, production rules, and placeholder examples.

### 2. Initialize Database & Seed Sample Graph

```bash
cd server
npm run db:init                                  # creates unique constraints & full-text index
npm run seed:demo -- --uid demo-user-synapse     # seeds 120 notes (115 real + 5 stubs), 227 edges, 43 bridges, 5 clusters, 17 tags
```

### 3. Run Locally

```bash
# Terminal 1 — API (port 3001)
cd server && npm run dev

# Terminal 2 — Client (port 5173)
cd client && npm run dev
```

For quick offline UI development without Firebase credentials (never use in production):
```bash
cd server && DEV_AUTH_BYPASS=true NODE_ENV=development node src/index.js
cd client && VITE_AUTH_BYPASS=true npx vite --port 5173
```

### Authentication Notes & Emulator

- **Branding**: Keep the Firebase public-facing name and Google Cloud OAuth consent screen set to **Synapse**.
- **Firebase Auth Emulator**: To test real sign-up/log-in flows locally without adding emulator packages to `package.json`:
  ```bash
  npx firebase-tools@latest emulators:start --only auth
  ```
  Then start the server with `FIREBASE_AUTH_EMULATOR_HOST=localhost:9099` and client with `VITE_USE_AUTH_EMULATOR=true` (development only).

---

## Running Tests & Builds

```bash
# Server unit suite (mocked/in-memory, same command CI uses before Neo4j job)
cd server && npm run test:unit

# Full server unit + integration suite (requires Neo4j on bolt://localhost:7687)
cd server && TEST_NEO4J_URI=bolt://localhost:7687 npm test

# Client unit/security tests + production build
cd client && npm test && npm run build
```

---

## Security Architecture

- **Tenant Isolation by Construction**: Every read, search, path, graph, analytics, import, export, and delete Cypher query matches `(:User {id: $userId})-[:OWNS]->(n)` using `req.user.id` derived solely from the verified Firebase ID token — never from request parameters or bodies. Verified with HTTP-level two-user `supertest` integration suites and static query audits (`auth-isolation.test.js`, `http-auth-isolation.test.js`, `integration-auth-isolation.test.js`).
- **Read-Only Public Demo Enforcement**: The `demo-user-synapse` UID mints tokens only through `POST /auth/demo` (`createCustomToken`, IP rate-limited). All write endpoints (`POST/PUT/DELETE /notes`, `/import`, `/insights/recompute`, `DELETE /account`) and background recomputes enforce HTTP `403` for the demo UID server-side rather than relying on hidden UI controls.
- **XSS Hardening**: Markdown preview renders via `react-markdown` with raw HTML disabled and explicit protocol filtering blocking `javascript:`, `data:`, and `vbscript:` links (`external` links force `rel="noopener noreferrer"`). Full-text search snippets and UI labels are escaped and rendered strictly as React text nodes — never `dangerouslySetInnerHTML`.
- **Startup Production Guards & Redacted Logging**: `server/src/config/env.js` exits cleanly (`code 1`) in production if required secrets are missing or if any development bypass variable (`DEV_AUTH_BYPASS`, `DEV_BYPASS_UID`, `DEV_BYPASS_EMAIL`, `FIREBASE_AUTH_EMULATOR_HOST`) is present. Structured single-line request logs omit bodies/emails and redact `Authorization` headers and key-like tokens.
- **Quotas & Rate Limiting**: Protected behind `trust proxy = 1` with **300 req/min/IP** globally, **120 writes/min/user**, **5 imports/hr/user**, **1 insights recompute/10s/user**, per-user note cap (**1,000** notes including stubs, **50,000** chars/body, **20** `#tags`/note, **200** `[[links]]`/note), and a **150,000-node** global Neo4j capacity guard returning `503 { "error": "capacity_reached" }` on writes while reads continue.

---

## Performance & Quotas

- **Landing Bundle Isolation**: `vendor-firebase` and `vendor-cytoscape` are code-split and dynamically imported on demand, keeping initial landing page JS transferred lightweight while scoring **92 / 100** (mobile) and **100 / 100** (desktop) Performance in live Lighthouse medians (`CLS = 0`, measured at commit `5526c43`).
- **Non-Blocking Analytics**: Computing PageRank + Louvain on 5,000 notes / 20,000 edges synchronously blocked the main Node thread for roughly 160–300 ms across runs; running inside `worker_threads` keeps maximum event-loop delay around 11–12 ms.
- **Rate Limits & Quotas Reference**: See [`docs/ENVIRONMENT.md`](docs/ENVIRONMENT.md#free-tier-quotas--rate-limits).

---

## Known Limitations

- **Render Free Tier Cold Starts**: Idle API containers spin down after 15 minutes, introducing a 30–60s cold start on the first request (mitigated by client wake-up retry UI and a daily `.github/workflows/keepalive.yml` ping).
- **Neo4j Aura Free Caps & Auto-Pause**: Aura Free enforces a 200,000-node database ceiling and pauses after 72 hours of zero queries. Synapse pauses writes cleanly at 150,000 nodes and pings `GET /health/db` daily via GitHub Actions (note: GitHub disables scheduled workflows after 60 days without repo activity).
- **In-Memory Debounce & Rate-Limit Counters**: Per-user insights recompute debounce timers (5 s) and Express rate-limit windows live in server process memory and reset on redeploy/restart.

---

## Deployment

Production runs across **Neo4j Aura Free** (database), **Render Free** (API via [`render.yaml`](render.yaml)), and **Vercel** (frontend via [`client/vercel.json`](client/vercel.json)), plus GitHub Actions CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) and daily Keep-Alive ([`.github/workflows/keepalive.yml`](.github/workflows/keepalive.yml)).

For complete step-by-step deployment commands and required environment variables, see [`docs/ENVIRONMENT.md`](docs/ENVIRONMENT.md) and:
1. Run `npm run db:init` (constraints + Lucene index) and `npm run seed:demo -- --uid demo-user-synapse` in `server/` against Aura.
2. Deploy `server/` on Render (`render.yaml`, `NODE_ENV=production`, `CORS_ORIGIN`, Neo4j + Firebase Admin env vars — never dev bypass vars).
3. Deploy `client/` on Vercel (`VITE_API_URL`, `VITE_FIREBASE_*`), then add the Vercel domain to Firebase **Authorized domains** and Render `CORS_ORIGIN`.
4. Add GitHub Actions repository variable `API_URL` for `keepalive.yml`.

---

## Project Structure

```
synapse/
├── .github/
│   ├── dependabot.yml        # Weekly grouped updates (patch/minor)
│   └── workflows/            # CI (unit + Neo4j 5 integration + build) & daily keep-alive
├── client/                   # React 18 + Vite 6 frontend, Cytoscape.js graph, WebGL landing
├── server/                   # Express API, Cypher services, worker_threads analytics, seeders
├── docs/
│   ├── CASE_STUDY.md         # Engineering case study & measured benchmarks
│   ├── ENVIRONMENT.md        # Complete env vars, quotas & rate-limit matrix
│   └── media/                # Portfolio GIFs (800px) and 1440x900 screenshots
├── render.yaml               # Render web service Blueprint
├── DECISIONS.md              # Architecture decision log
├── SECURITY.md               # Vulnerability disclosure policy
├── LICENSE                   # MIT License
└── README.md
```

---

## Roadmap

- End-to-end encrypted local/offline draft buffer paired with background conflict sync
- Shared read-only collection publishing with opt-in per-note snapshots (separate from private graphs)
- Embedded image/attachment uploads stored in external object storage outside Neo4j's node budget
- Backlink graph diff view showing how a note's neighborhood evolves over time
