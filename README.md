# Synapse — Knowledge Graph Explorer

Synapse is an operational AI and knowledge-graph note-taking platform where notes link to each other with `[[wiki links]]` and `#tags`, and the whole knowledge base is explorable as an interactive graph.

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
- Node.js 18+
- pnpm
- Neo4j Aura Free instance
- Firebase project with Auth enabled

### Setup

```bash
# Clone and install
cd knowledge-graph-explorer
cd server && pnpm install && cd ..
cd client && pnpm install && cd ..

# Configure environment
cp server/.env.example server/.env   # fill in Neo4j + Firebase creds
cp client/.env.example client/.env   # fill in Firebase web config

# Initialize database
cd server && pnpm run db:init && cd ..

# Start dev servers
cd server && pnpm run dev &
cd client && pnpm run dev
```

### Environment Variables

See `server/.env.example` and `client/.env.example` for the full list.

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

## Deploy

- **Frontend**: Vercel (config in `client/vercel.json`)
- **Backend**: Render (config in `server/render.yaml`)

---

*Built with ❤️ as a Knowledge Graph Explorer*
