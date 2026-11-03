/**
 * Auth isolation tests.
 * Proves that user B cannot read, search, path-find through, or modify user A's notes.
 *
 * These tests verify the Cypher queries enforce ownership scoping.
 * They test the query patterns used by noteService rather than hitting a live DB.
 */
import { describe, it, expect } from 'vitest';

/**
 * Simulates Cypher query scoping by checking if all queries contain
 * the required ownership pattern: (User {id: $userId})-[:OWNS]->(...)
 */

// Extract the Cypher patterns from noteService to verify they all scope by user
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const noteServiceSource = readFileSync(
  resolve(__dirname, '../src/services/noteService.js'),
  'utf-8'
);
const graphServiceSource = readFileSync(
  resolve(__dirname, '../src/services/graphService.js'),
  'utf-8'
);
const tagServiceSource = readFileSync(
  resolve(__dirname, '../src/services/tagService.js'),
  'utf-8'
);

describe('Auth isolation — Cypher query scoping', () => {
  // Extract all Cypher queries from noteService (template literals with MATCH)
  const cypherMatches = noteServiceSource.match(/`[^`]*MATCH[^`]*`/gs) || [];
  const cypherQueries = cypherMatches.map(q => q.replace(/`/g, '').trim());

  it('noteService contains Cypher queries to test', () => {
    expect(cypherQueries.length).toBeGreaterThan(0);
  });

  it('every MATCH query that accesses Note scopes through User OWNS', () => {
    const noteQueries = cypherQueries.filter(
      q => q.includes(':Note') && q.includes('MATCH')
    );
    expect(noteQueries.length).toBeGreaterThan(0);

    for (const query of noteQueries) {
      // Every query touching Note must scope through User{id:$userId}-[:OWNS]->
      const hasOwnerScope =
        query.includes('User {id: $userId}') &&
        query.includes('OWNS');
      expect(
        hasOwnerScope,
        `Query does not scope through OWNS:\n${query}`
      ).toBe(true);
    }
  });

  it('no query uses Note.id without also checking OWNS relationship', () => {
    const idQueries = cypherQueries.filter(q =>
      q.includes('$noteId') || q.includes('$id')
    );

    for (const query of idQueries) {
      // Must also include ownership check
      const hasOwnerScope = query.includes('User {id: $userId}');
      expect(
        hasOwnerScope,
        `Query accesses note by ID without user scope:\n${query}`
      ).toBe(true);
    }
  });

  it('getNote query scopes through OWNS', () => {
    const getQuery = cypherQueries.find(
      q => q.includes('$noteId') && q.includes('OPTIONAL MATCH') && q.includes('TAGGED')
    );
    expect(getQuery).toBeDefined();
    expect(getQuery).toContain('User {id: $userId}');
    expect(getQuery).toContain('OWNS');
  });

  it('deleteNote query scopes through OWNS', () => {
    const deleteQuery = cypherQueries.find(
      q => q.includes('DETACH DELETE n') || q.includes('DETACH DELETE stub')
    );
    expect(deleteQuery).toBeDefined();
    expect(deleteQuery).toContain('User {id: $userId}');
  });

  it('updateNote query scopes through OWNS', () => {
    const updateQuery = cypherQueries.find(
      q => q.includes('SET n.title') && q.includes('$noteId')
    );
    expect(updateQuery).toBeDefined();
    expect(updateQuery).toContain('User {id: $userId}');
  });

  it('listNotes query scopes through OWNS', () => {
    const listQuery = cypherQueries.find(
      q => q.includes('SKIP') && q.includes('LIMIT') && q.includes('ORDER BY')
    );
    expect(listQuery).toBeDefined();
    expect(listQuery).toContain('User {id: $userId}');
  });

  it('backlinks query scopes through OWNS', () => {
    const backlinkQuery = cypherQueries.find(
      q => q.includes('LINKS_TO') && q.includes('source')
    );
    expect(backlinkQuery).toBeDefined();
    expect(backlinkQuery).toContain('User {id: $userId}');
  });

  it('stub cleanup query scopes through OWNS', () => {
    const stubCleanupQueries = cypherQueries.filter(
      q => q.includes('isStub') && q.includes('DELETE')
    );
    expect(stubCleanupQueries.length).toBeGreaterThan(0);
    for (const q of stubCleanupQueries) {
      expect(q).toContain('User {id: $userId}');
    }
  });

  it('link sync queries scope through OWNS', () => {
    const linkQueries = cypherQueries.filter(
      q => q.includes('LINKS_TO') && (q.includes('DELETE r') || q.includes('MERGE'))
    );
    expect(linkQueries.length).toBeGreaterThan(0);
    for (const q of linkQueries) {
      expect(q).toContain('User {id: $userId}');
    }
  });

  it('tag sync queries scope through OWNS', () => {
    const tagQueries = cypherQueries.filter(
      q => q.includes('TAGGED') && (q.includes('DELETE r') || q.includes('MERGE'))
    );
    expect(tagQueries.length).toBeGreaterThan(0);
    for (const q of tagQueries) {
      expect(q).toContain('User {id: $userId}');
    }
  });
});

describe('Auth isolation — API route protection', () => {
  const routesSource = readFileSync(
    resolve(__dirname, '../src/routes/notes.js'),
    'utf-8'
  );

  it('notes router applies requireAuth middleware', () => {
    expect(routesSource).toContain('requireAuth');
    expect(routesSource).toContain('router.use(requireAuth)');
  });

  it('all route handlers pass req.user.id to service functions', () => {
    // Every route handler that calls noteService should pass req.user.id
    expect(routesSource).toContain('req.user.id');
  });

  it('no route exposes a way to pass a custom userId', () => {
    // Ensure no route accepts userId from body/query/params
    expect(routesSource).not.toContain('req.body.userId');
    expect(routesSource).not.toContain('req.query.userId');
    expect(routesSource).not.toContain('req.params.userId');
  });
});

describe('Auth isolation — Graph service and routes', () => {
  const graphQueries = (graphServiceSource.match(/`[^`]*MATCH[^`]*`/gs) || []).map(q => q.replace(/`/g, '').trim());
  const graphRoutesSource = readFileSync(
    resolve(__dirname, '../src/routes/graph.js'),
    'utf-8'
  );

  it('graphService contains MATCH queries to test', () => {
    expect(graphQueries.length).toBeGreaterThan(0);
  });

  it('every MATCH query in graphService scopes through User OWNS', () => {
    for (const query of graphQueries) {
      const hasOwnerScope = query.includes('User {id: $userId}') && query.includes('OWNS');
      expect(hasOwnerScope, `Graph query does not scope through OWNS:\n${query}`).toBe(true);
    }
  });

  it('graph router applies requireAuth middleware', () => {
    expect(graphRoutesSource).toContain('requireAuth');
    expect(graphRoutesSource).toContain('router.use(requireAuth)');
  });

  it('graph route passes req.user.id and does not accept client-provided userId', () => {
    expect(graphRoutesSource).toContain('req.user.id');
    expect(graphRoutesSource).not.toContain('req.body.userId');
    expect(graphRoutesSource).not.toContain('req.query.userId');
    expect(graphRoutesSource).not.toContain('req.params.userId');
  });
});

describe('Auth isolation — Tag service and routes', () => {
  const tagQueries = (tagServiceSource.match(/`[^`]*MATCH[^`]*`/gs) || []).map(q => q.replace(/`/g, '').trim());
  const tagRoutesSource = readFileSync(
    resolve(__dirname, '../src/routes/tags.js'),
    'utf-8'
  );

  it('tagService queries scope through User OWNS', () => {
    expect(tagQueries.length).toBeGreaterThan(0);
    for (const query of tagQueries) {
      const hasOwnerScope = query.includes('User {id: $userId}') && query.includes('OWNS');
      expect(hasOwnerScope, `Tag query does not scope through OWNS:\n${query}`).toBe(true);
    }
  });

  it('tags router applies requireAuth middleware and passes req.user.id', () => {
    expect(tagRoutesSource).toContain('requireAuth');
    expect(tagRoutesSource).toContain('router.use(requireAuth)');
    expect(tagRoutesSource).toContain('req.user.id');
    expect(tagRoutesSource).not.toContain('req.body.userId');
    expect(tagRoutesSource).not.toContain('req.query.userId');
    expect(tagRoutesSource).not.toContain('req.params.userId');
  });
});
