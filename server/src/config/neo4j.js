/**
 * Neo4j connection configuration.
 */
import neo4j from 'neo4j-driver';
import 'dotenv/config';

const uri = process.env.TEST_NEO4J_URI || process.env.NEO4J_URI || 'bolt://localhost:7687';
const username = process.env.TEST_NEO4J_USERNAME || process.env.NEO4J_USERNAME || 'neo4j';
const password = process.env.TEST_NEO4J_PASSWORD || process.env.NEO4J_PASSWORD || 'password123';

const driver = neo4j.driver(
  uri,
  neo4j.auth.basic(username, password),
  {
    maxConnectionPoolSize: 50,
    connectionAcquisitionTimeout: 30000,
    maxTransactionRetryTime: 30000,
    logging: {
      level: process.env.NODE_ENV === 'development' ? 'info' : 'warn',
      logger: (level, message) => console.log(`[neo4j:${level}] ${message}`),
    },
  }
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
 * Close the driver (for graceful shutdown).
 */
export async function closeDriver() {
  await driver.close();
}

export default driver;
