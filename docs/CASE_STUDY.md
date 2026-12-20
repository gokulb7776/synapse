# Synapse: Building a Production Knowledge Graph Note App on Free-Tier Infrastructure

## The Problem

Hierarchical folders force every note into a single parent directory, even though real ideas span multiple themes at once. Traditional Markdown workspaces either stay flat (requiring linear grep to reconstruct context) or trap relationship logic exclusively inside client memory, which breaks down once you want server-side graph queries, topic clustering, or multi-hop discovery across accounts.

**Synapse** solves this by treating every `[[wiki link]]` and `#tag` inside plain Markdown as a synchronized graph edge in Neo4j while keeping private workspaces strictly isolated per authenticated user.

---

## Why a Graph Database for Multi-Hop Questions

Storing notes and backlinks in a relational database works for single-hop lookups, but recursive `JOIN` queries become verbose and brittle for variable-depth traversals. Modeling notes directly as `(:User {id})-[:OWNS]->(:Note)` connected by `[:LINKS_TO]` and `[:TAGGED]` edges lets Cypher express domain questions natively:

- **Neighborhood exploration (`/graph`)**: Expands from a center node up to `depth = 1..5` hops with server-enforced node caps (`500` default via `LIMIT + 1`) and two-way edge scoping so Cytoscape never receives dangling references.
- **Shortest path (`/path`)**: Finds undirected shortest paths up to 10 `LINKS_TO` hops in one Cypher query without streaming an entire vault over HTTP.
- **Full-text retrieval (`/search`)**: Pairs Neo4j's Lucene index (escaping special characters) with ownership filtering to return highlighted snippets.

---

## Link Syncing & the Stub Lifecycle

Every save runs `parseNote()` — a pure, side-effect-free parser that extracts unique `#tags` and `[[wiki links]]` (ignoring fenced code blocks and normalizing `[[Target|alias]]` targets) — then executes inside a single Neo4j write transaction:

1. **Diff & sync**: Compares existing outgoing `LINKS_TO` targets and `TAGGED` relationships against the parsed Markdown, adding new edges and pruning removed ones.
2. **Stub creation & promotion**: Missing link targets automatically materialize as `isStub: true` placeholder `Note` nodes so users can click dead links immediately and visualize unwritten concepts in the graph (styled with dashed borders). Creating or editing that title promotes the stub in place without losing incoming edges.
3. **Orphan cleanup & deletion**: Removing the last reference to a stub deletes it cleanly. Deleting a real note that still has incoming links demotes it back to a stub rather than severing backlinks across other notes.
4. **Two-pass Markdown imports**: Batch `.md` imports create all notes first and sync links in a second `UNWIND` pass so forward references within an uploaded folder resolve directly to real notes rather than temporary stubs.

---

## Handling Renames Safely

Because notes connect via immutable UUIDs (`Note.id`), renaming a note never corrupts graph edges. However, raw Markdown bodies still contain human-written `[[Old Title]]` strings. When a title changes (`newTitleNorm !== oldNote.titleNorm`), `updateNote` checks per-user case-insensitive uniqueness (`409` on duplicate), queries every linking source note owned by the user inside the same database transaction, and runs `rewriteWikiLinks` to update `[[Old Title]]` (and `[[Old Title|alias]]`) to `[[New Title]]` atomically.

---

## Offloading PageRank & Louvain to a `worker_thread`

Graph analytics use `graphology` on non-stub notes only: directed PageRank (`damping: 0.85`, `maxIterations: 100`) and undirected Louvain community detection driven by a seeded PRNG so community IDs remain reproducible across recomputes (sorted largest-first, `0` = largest).

On a synthetic benchmark (**5,000 notes / 20,000 edges, Node 22, my laptop**), the synchronous computation blocked the event loop for roughly **160–300 ms** across runs, and with the worker thread ([`insightsWorker.js`](../server/src/workers/insightsWorker.js)) the maximum event-loop delay was about **11–12 ms**, keeping API health checks and editor autosaves responsive. Writes trigger per-user recomputation on a **5 s** debounce; results persist on `Note` nodes so cold reads stay instant.

---

## Tenant Isolation & Security Verification

Multi-tenant safety is enforced structurally: every Cypher query starts from `MATCH (:User {id: $userId})-[:OWNS]->(n)` using the Firebase UID extracted by auth middleware, returning `404` for unowned IDs to prevent existence enumeration. Verification spans both static query audits and HTTP-level two-user `supertest` integration suites across notes, search, paths, insights, import, export, and account deletion:

- **Server test suite (live Neo4j 5)**: **257** passing tests across **27** files (**153** passing across **15** unit files in the DB-free CI lane).
- **Client unit & security suite (`node:test`)**: **24** passing tests covering XSS protocol stripping (`javascript:`, `data:`, `vbscript:`), zero-`dangerouslySetInnerHTML` snippets, concurrency (`409`), session clearing on sign-out, and graph state synchronization.

---

## Free-Tier Deployment & Measured Lessons

Deploying across **Neo4j Aura Free**, **Render Free**, and **Vercel** imposed constraints that directly shaped engineering choices:

- **Aura Free (200k-node ceiling, 72h pause)**: Enforced per-user quotas (**1,000** notes, **50,000** chars/body, **20** tags/note, **200** links/note), a **150,000-node** global `503 capacity_reached` guard, and a daily GitHub Actions ping on `/health/db`.
- **Render Free cold starts**: Added an `"API is waking up"` banner with capped backoff and separated `/health` from rate-limited `/health/db`.
- **Bundle splitting & visual graph clarity**: Keeping `vendor-firebase` (`51.34 kB` gz) and `vendor-cytoscape` (`144.22 kB` gz) lazy-loaded off `/` kept initial landing JS transferred at **76,992 bytes**. Live Lighthouse medians (measured on the live site against commit `5526c43`, hardware GPU; not re-run after the graph changes) were **100 / 100** Desktop (`FCP/LCP 274 ms`, `TBT 49 ms`, `CLS 0`) and **92 Performance / 100 Accessibility / 100 Best Practices / 100 SEO** Mobile (`FCP/LCP 930 ms`, `TBT 330 ms`, `CLS 0`, `SI 2,234 ms`). On the **120-node** (**115** notes + **5** stubs) / **227-edge** Aura demo graph (**43** bridges, **5** clusters, **17** tags), top-25% label filtering (`31` default labels) and canvas resizing cut overlapping label pairs by **86%–88%** (`50–51` down to `6–7`) with `0` hidden behind panels.

---

## What I'd Do Next

1. **Externalize ephemeral state**: Move Express rate-limit windows and insights debounce timers from process memory to Redis so deploys do not reset cooldowns.
2. **External media attachments**: Store images/PDFs in object storage rather than expanding Aura's node budget.
3. **Offline draft queue**: Persist unsaved local IndexedDB deltas for seamless recovery across flaky mobile connections.
