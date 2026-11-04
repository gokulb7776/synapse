import neo4j from 'neo4j-driver';
import dotenv from 'dotenv';
dotenv.config();

const uri = process.env.TEST_NEO4J_URI || process.env.NEO4J_URI || 'bolt://localhost:7687';
const username = process.env.TEST_NEO4J_USER || process.env.NEO4J_USERNAME || 'neo4j';
const password = process.env.TEST_NEO4J_PASSWORD || process.env.NEO4J_PASSWORD || 'password123';

const driver = neo4j.driver(uri, neo4j.auth.basic(username, password));
const session = driver.session();

async function check() {
  const users = await session.run('MATCH (u:User) RETURN u.id, u.email');
  for (const r of users.records) {
    const id = r.get('u.id');
    const email = r.get('u.email');
    const notesRes = await session.run(
      'MATCH (u:User {id: $id})-[:OWNS]->(n:Note) RETURN n.id, n.title, n.seeded',
      { id }
    );
    console.log(`User id="${id}", email="${email}" has ${notesRes.records.length} note(s):`);
    for (const nr of notesRes.records) {
      console.log(`   - [${nr.get('n.id')}] "${nr.get('n.title')}" (seeded: ${nr.get('n.seeded')})`);
    }
  }
  await session.close();
  await driver.close();
}

check().catch(console.error);
