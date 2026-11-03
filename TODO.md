# Knowledge Graph Explorer — TODO

## Phase 1 (Completed & Verified)
- [x] Repo scaffold, configs, theme tokens
- [x] Landing page (Vesper.ai theme — React component)
- [x] Parser module + unit tests (44 test cases covering code blocks, #headings vs #tags, URLs, case-insensitivity, whitespace)
- [x] Neo4j connection + db:init script (verified idempotent over 2 consecutive runs)
- [x] Firebase auth middleware (verifies ID tokens, upserts User)
- [x] Note CRUD API with link sync + tag sync (single transaction)
- [x] Stub note lifecycle (create, promote, cleanup)
- [x] React app: auth screens, note list, editor with live preview + autosave
- [x] `[[` autocomplete, clickable wiki links in preview
- [x] Unit tests: parser (44), link sync (12), stub lifecycle (11), static auth isolation (14)
- [x] Live Neo4j multi-user integration tests: verified User B gets 404 on User A's notes for GET, PUT, DELETE, backlinks, and listNotes
- [x] Security: helmet, express-rate-limit, 1mb body limit, Firebase private key `\n` normalization
- [x] `.env` files created from templates and verified ignored in git

## Phase 2 (Completed & Verified)
- [x] Backend: GET /graph?tag=&depth=&center=&orphans= (nodes: id, title, isStub, degree, tags; cap 300; truncated flag; scoped OWNS)
- [x] Backend: GET /notes/:id/backlinks with linking context snippet around [[wiki link]]
- [x] Backend: Integration tests for graph endpoint & backlinks with multi-user auth isolation (124/124 tests pass)
- [x] Frontend: Cytoscape.js + cytoscape-fcose graph view styled with Vesper.ai tokens
- [x] Frontend: Interactions (hover highlight neighbors/dim rest, click node opens note, node size by degree)
- [x] Frontend: Filters (tag selector, depth slider, orphan toggle, center note indicator)
- [x] Frontend: Controls (zoom in/out/fit, load more on truncation)
- [x] Frontend: Backlinks sidebar in editor view with context snippets and click-through navigation
- [x] Frontend: Loading, empty, and error states; responsive mobile layout
- [x] State: Store active Cypher query for Phase 3 Query Inspector (exposed on window & local state)

## Phase 3
- [ ] Shortest path mode
- [ ] PageRank + Louvain (graphology) with caching
- [ ] Full-text search
- [ ] Query inspector panel
- [ ] Insights panel (top notes, communities)

## Phase 4
- [ ] Import/export (.md files)
- [ ] Demo seed (100+ notes)
- [ ] Loading/empty/mobile polish
- [ ] Keyboard shortcuts + command palette
- [ ] Deploy configs (Vercel + Render)
- [ ] docs/CASE_STUDY.md
- [ ] Final README with architecture diagram
