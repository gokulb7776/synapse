/**
 * Database initialization script.
 * Creates constraints, indexes, and full-text indexes idempotently.
 *
 * Usage: npm run db:init
 */
import 'dotenv/config';
import { getSession, verifyConnection, closeDriver } from '../src/config/neo4j.js';

const CONSTRAINTS_AND_INDEXES = [
  // Unique constraints
  {
    name: 'constraint_user_id',
    cypher: 'CREATE CONSTRAINT constraint_user_id IF NOT EXISTS FOR (u:User) REQUIRE u.id IS UNIQUE',
  },
  {
    name: 'constraint_note_id',
    cypher: 'CREATE CONSTRAINT constraint_note_id IF NOT EXISTS FOR (n:Note) REQUIRE n.id IS UNIQUE',
  },
  // Indexes
  {
    name: 'index_note_titlenorm',
    cypher: 'CREATE INDEX index_note_titlenorm IF NOT EXISTS FOR (n:Note) ON (n.titleNorm)',
  },
  {
    name: 'index_tag_name_owner',
    cypher: 'CREATE INDEX index_tag_name_owner IF NOT EXISTS FOR (t:Tag) ON (t.name, t.ownerId)',
  },
];

// Full-text indexes require a separate call pattern
const FULLTEXT_INDEXES = [
  {
    name: 'fulltext_note_search',
    cypher: `CREATE FULLTEXT INDEX fulltext_note_search IF NOT EXISTS
             FOR (n:Note)
             ON EACH [n.title, n.body]`,
  },
];

async function init() {
  console.log('[db:init] Connecting to Neo4j...');
  const connected = await verifyConnection();
  if (!connected) {
    console.error('[db:init] Cannot connect to Neo4j. Check your .env settings.');
    process.exit(1);
  }

  const session = getSession('WRITE');
  try {
    // Create constraints and indexes
    for (const { name, cypher } of CONSTRAINTS_AND_INDEXES) {
      try {
        await session.run(cypher);
        console.log(`[db:init] ✓ ${name}`);
      } catch (err) {
        // Index/constraint may already exist with different syntax
        if (err.message.includes('already exists') || err.message.includes('equivalent')) {
          console.log(`[db:init] ✓ ${name} (already exists)`);
        } else {
          console.error(`[db:init] ✗ ${name}: ${err.message}`);
        }
      }
    }

    // Create full-text indexes
    for (const { name, cypher } of FULLTEXT_INDEXES) {
      try {
        await session.run(cypher);
        console.log(`[db:init] ✓ ${name}`);
      } catch (err) {
        if (err.message.includes('already exists') || err.message.includes('equivalent')) {
          console.log(`[db:init] ✓ ${name} (already exists)`);
        } else {
          console.error(`[db:init] ✗ ${name}: ${err.message}`);
        }
      }
    }

    console.log('[db:init] Done! Database schema is ready.');
  } finally {
    await session.close();
    await closeDriver();
  }
}

init().catch(err => {
  console.error('[db:init] Fatal error:', err);
  process.exit(1);
});
