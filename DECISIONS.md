# Knowledge Graph Explorer — Decisions Log

## D1: Landing page as standalone HTML + React app separate
The Synapse landing page is built as a standalone `client/public/landing.html` per the spec ("One HTML file with inline CSS and a small IIFE"). The React app shares the same CSS custom properties (design tokens) but lives at the Vite entry point `client/index.html`. In production, landing.html is served at `/` and the React SPA at `/app`.

## D2: npm as package manager
The project uses npm with standard package-lock.json lockfiles across client and server for universal CI/CD compatibility (npm ci).

## D3: ES Modules throughout
Both server and client use `"type": "module"` for consistency. Server uses `--watch` for dev (Node 18+).

## D4: Tag scoping via ownerId property
Tags are scoped per user via `Tag {name, ownerId}` rather than using a relationship-based scope. This allows a composite index on `(name, ownerId)` for efficient lookups.

## D5: UUID v4 for Note IDs
Links are keyed by `Note.id` (UUID v4), never by title. This ensures renaming never breaks edges.

## D6: Parser is a pure function module
The parser (`server/src/utils/parser.js`) is a pure, isolated module with zero dependencies on Express, Neo4j, or Firebase. This makes it trivially testable and reusable on the client if needed.

## D7: Theme tokens shared via CSS custom properties
The Synapse theme is defined as CSS custom properties in `client/src/theme/tokens.css`. The same tokens are used for the app UI, markdown preview, and (later) Cytoscape graph styling.

## D8: Single landing page as React component (not standalone HTML)
Per user feedback, we keep only `LandingPage.jsx` rather than also having a `public/landing.html`. This avoids theme/routing drift between two implementations. The React component faithfully applies the Synapse dark liquid-metal aesthetic using the shared design tokens.

## D9: Font fallback strategy
Inter and Instrument Serif are loaded from Google Fonts via `@import`. If Google Fonts is unreachable, the fallback stacks (`system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif` for sans, `"Times New Roman", Times, serif` for serif) ensure the app remains fully usable. No `.woff2` files are required.

## D10: Auth isolation via Cypher scoping
Every Cypher query in `noteService.js` is scoped through `(:User {id: $userId})-[:OWNS]->(n)`. Auth isolation tests (`auth-isolation.test.js`) verify this statically by scanning the source code for patterns, plus checking that no route accepts a user-supplied `userId` parameter.

## D11: Autosave debounce at 800ms
Autosave uses an 800ms debounce to avoid firing on every keystroke. It also compares against the last saved state to skip no-op saves. Failed saves show an error indicator.

## D12: Dynamic Node Degree Calculation and Sizing
Graph node size is computed dynamically as `Math.max(18, Math.min(54, 18 + degree * 4.5))`. Degree is calculated in Cypher by matching `(n)-[:LINKS_TO]-(other:Note)<-[:OWNS]-(u)`, ensuring undirected connection degree is scoped strictly to notes owned by the caller.

## D13: Context Snippet Extraction for Backlinks
`extractSnippet(body, targetTitle, contextRadius)` identifies the exact `[[Target]]` or `[[Target|alias]]` link in the source note's body, snaps to word boundaries, and adds leading/trailing ellipsis (`…`) if trimmed. If the entire body is within the context window, the full body is preserved cleanly.

## D14: Server-Side Node Truncation with LIMIT + 1 Strategy
The `/graph` endpoint queries `maxNodes + 1` from Neo4j. If `records.length > maxNodes`, `truncated: true` is returned and only the top `maxNodes` (sorted by `degree DESC, title ASC`) are retained. This preserves the most connected core of the graph while preventing unbounded memory consumption.

## D15: Two-Way Edge Scoping
Edges in `/graph` are retrieved with `WHERE source.id IN $nodeIds AND target.id IN $nodeIds` under `(:User {id: $userId})-[:OWNS]->(source)` and `(target)<-[:OWNS]-(u)`. This guarantees Cytoscape never encounters missing source or target references, eliminating layout rendering glitches.

## D16: Cypher Query State Preservation for Phase 3
The backend returns the exact normalized Cypher query string used for each graph execution, which the frontend preserves in component state and attaches to `window.__KG_ACTIVE_CYPHER__` for instant access by the upcoming Phase 3 Query Inspector.

## D17: Graph Depth Validation: HTTP 400 Bad Request
The `/graph` endpoint enforces explicit validation on the `depth` query parameter.
- If `depth` is omitted, it defaults to `2`.
- If `depth` is specified and is not an integer between 1 and 5 (such as `'abc'`, `0`, `-1`, `10`, or Cypher injection strings), the server rejects the request with HTTP 400 Bad Request: `{ "error": "Depth must be an integer between 1 and 5" }`.
- **Rationale**: Strict fail-fast validation prevents silent client-side divergence or masked errors in frontend controls (e.g. out-of-range slider values) while providing robust defense against malformed inputs.

## D18: Deleting a note with incoming links converts it to a stub
When `DELETE /notes/:id` runs on a note that still has incoming `[:LINKS_TO]` edges from other notes owned by the same user, the server clears its body, tags, analytics fields, and outgoing links and sets `isStub = true` instead of dropping incoming edges. Only notes with zero incoming links are `DETACH DELETE`d. This prevents broken graph edges while preserving stub cleanup semantics when those remaining backlinks are later removed.

## D19: Note title limit (200 chars) & optimistic concurrency check
Note titles are limited to 200 characters (trimmed) in `createNoteSchema` and `updateNoteSchema`. `PUT /notes/:id` accepts an optional `expectedUpdatedAt` timestamp and returns `409 Conflict` (`code: "NOTE_CONFLICT"`) with `currentNote` if another session modified the note more recently (unless `force: true` is passed to explicitly overwrite).
