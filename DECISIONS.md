# Knowledge Graph Explorer — Decisions Log

## D1: Landing page as standalone HTML + React app separate
The Vesper.ai landing page is built as a standalone `client/public/landing.html` per the spec ("One HTML file with inline CSS and a small IIFE"). The React app shares the same CSS custom properties (design tokens) but lives at the Vite entry point `client/index.html`. In production, landing.html is served at `/` and the React SPA at `/app`.

## D2: pnpm as package manager
Using pnpm for faster installs and disk efficiency in the monorepo.

## D3: ES Modules throughout
Both server and client use `"type": "module"` for consistency. Server uses `--watch` for dev (Node 18+).

## D4: Tag scoping via ownerId property
Tags are scoped per user via `Tag {name, ownerId}` rather than using a relationship-based scope. This allows a composite index on `(name, ownerId)` for efficient lookups.

## D5: UUID v4 for Note IDs
Links are keyed by `Note.id` (UUID v4), never by title. This ensures renaming never breaks edges.

## D6: Parser is a pure function module
The parser (`server/src/utils/parser.js`) is a pure, isolated module with zero dependencies on Express, Neo4j, or Firebase. This makes it trivially testable and reusable on the client if needed.

## D7: Theme tokens shared via CSS custom properties
The Vesper.ai theme is defined as CSS custom properties in `client/src/theme/tokens.css`. The same tokens are used for the app UI, markdown preview, and (later) Cytoscape graph styling.

## D8: Single landing page as React component (not standalone HTML)
Per user feedback, we keep only `LandingPage.jsx` rather than also having a `public/landing.html`. This avoids theme/routing drift between two implementations. The React component faithfully applies the Vesper.ai dark liquid-metal aesthetic using the shared design tokens.

## D9: Font fallback strategy
Inter and Instrument Serif are loaded from Google Fonts via `@import`. If Google Fonts is unreachable, the fallback stacks (`system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif` for sans, `"Times New Roman", Times, serif` for serif) ensure the app remains fully usable. No `.woff2` files are required.

## D10: Auth isolation via Cypher scoping
Every Cypher query in `noteService.js` is scoped through `(:User {id: $userId})-[:OWNS]->(n)`. Auth isolation tests (`auth-isolation.test.js`) verify this statically by scanning the source code for patterns, plus checking that no route accepts a user-supplied `userId` parameter.

## D11: Autosave debounce at 800ms
Autosave uses an 800ms debounce to avoid firing on every keystroke. It also compares against the last saved state to skip no-op saves. Failed saves show an error indicator.
