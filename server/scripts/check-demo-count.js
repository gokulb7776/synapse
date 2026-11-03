import { getSession, closeDriver } from '../src/config/neo4j.js';

async function main() {
  const session = getSession('READ');
  try {
    const res = await session.run(
      `MATCH (u:User {id: "demo-user-vesper"})-[:OWNS]->(n:Note)
       RETURN count(n) AS cnt`
    );
    const count = res.records[0].get('cnt').toNumber();
    console.log(`DEMO_USER_NOTE_COUNT: ${count}`);
  } finally {
    await session.close();
    await closeDriver();
  }
}

main().catch(console.error);
