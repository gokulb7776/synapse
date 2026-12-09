/**
 * Neo4j connection configuration optimized for Neo4j Aura Free & local instances.
 * - maxConnectionLifetime strictly under 5 minutes (4 minutes = 240,000 ms) so Aura's
 *   idle connection reaper never leaves stale sockets in the pool.
 * - Sensible connectionAcquisitionTimeout, connectionTimeout, and maxTransactionRetryTime
 *   for transient error retries.
 */
import neo4j from 'neo4j-driver';
import 'dotenv/config';

const uri = process.env.TEST_NEO4J_URI || process.env.NEO4J_URI || 'bolt://localhost:7687';
const username = process.env.TEST_NEO4J_USERNAME || process.env.NEO4J_USERNAME || 'neo4j';
const password = process.env.TEST_NEO4J_PASSWORD || process.env.NEO4J_PASSWORD || 'password123';

export const NEO4J_DRIVER_CONFIG = {
  maxConnectionLifetime: 4 * 60 * 1000, // 4 minutes (< 5 min Aura idle drop)
  maxConnectionPoolSize: 20,
  connectionAcquisitionTimeout: 15000,  // 15s wait for pooled connection
  connectionTimeout: 10000,             // 10s initial socket connect timeout
  maxTransactionRetryTime: 15000,       // Retry transient errors up to 15s
  logging: {
    level: process.env.NODE_ENV === 'development' ? 'info' : 'warn',
    logger: (level, message) => console.log(`[neo4j:${level}] ${message}`),
  },
};

const driver = neo4j.driver(
  uri,
  neo4j.auth.basic(username, password),
  NEO4J_DRIVER_CONFIG
);

/**
 * Verify connectivity on startup.
 */
export async function verifyConnection() {
  try {
    await driver.verifyConnectivity();
    console.log('[neo4j] Connected successfully');
    return true;
  } catch (err) {
    console.error('[neo4j] Connection failed:', err.message);
    return false;
  }
}

/**
 * Get a session for read or write operations.
 * @param {'READ'|'WRITE'} mode
 * @returns {import('neo4j-driver').Session}
 */
export function getSession(mode = 'WRITE') {
  return driver.session({
    defaultAccessMode: mode === 'READ' ? neo4j.session.READ : neo4j.session.WRITE,
  });
}

/**
 * Run a managed Neo4j transaction with built-in driver retries on transient errors.
 * @param {'READ'|'WRITE'} mode
 * @param {(tx: import('neo4j-driver').ManagedTransaction) => Promise<any>} work
 */
export async function executeWithRetry(mode, work) {
  const session = getSession(mode);
  try {
    if (mode === 'READ' && typeof session.executeRead === 'function') {
      return await session.executeRead(work);
    }
    if (typeof session.executeWrite === 'function') {
      return await session.executeWrite(work);
    }
    return await work(session);
  } finally {
    await session.close();
  }
}

/**
 * Close the driver (for graceful shutdown).
 */
export async function closeDriver() {
  await driver.close();
}

export default driver;
