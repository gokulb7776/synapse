/**
 * Unit test for seed-demo.js insights computation & banner output (no live Neo4j required).
 */
import { describe, it, expect, vi } from 'vitest';

const mockCreateNote = vi.fn(async (uid, { title }) => ({ id: `id-${title}`, title }));
const mockComputeInsights = vi.fn(async () => ({
  topNotes: [
    { id: 'n1', title: 'Transformer Architecture', score: 0.0488 },
    { id: 'n2', title: 'Neo4j Graph DB', score: 0.046 },
    { id: 'n3', title: 'Tool Calling Protocols', score: 0.0305 },
    { id: 'n4', title: 'Fourth Note', score: 0.02 },
  ],
  communitySizes: { '0': 24, '1': 22, '2': 20, '3': 18, '4': 16 },
  computedAt: '2026-12-20T00:00:00.000Z',
  capped: false,
}));

const neo4jInt = (n) => ({ toNumber: () => n });

vi.mock('../src/config/neo4j.js', () => ({
  getSession: vi.fn(() => ({
    run: vi.fn(async (cypher) => {
      if (cypher.includes('AS nonSeededCount')) {
        return { records: [{ get: () => neo4jInt(0) }] };
      }
      if (cypher.includes('RETURN totalNotes')) {
        return {
          records: [{
            get: (k) => {
              if (k === 'totalNotes') return neo4jInt(115);
              if (k === 'stubs') return neo4jInt(0);
              if (k === 'realNotes') return neo4jInt(115);
              if (k === 'tags') return neo4jInt(15);
              if (k === 'edges') return neo4jInt(180);
              if (k === 'orphans') return neo4jInt(5);
              return neo4jInt(0);
            },
          }],
        };
      }
      return { records: [] };
    }),
    close: vi.fn(async () => {}),
  })),
  verifyConnection: vi.fn(async () => true),
  closeDriver: vi.fn(async () => {}),
}));

vi.mock('../src/services/noteService.js', () => ({
  createNote: (...args) => mockCreateNote(...args),
}));

vi.mock('../src/services/insightsService.js', () => ({
  computeInsights: (...args) => mockComputeInsights(...args),
}));

import { seedDemo } from '../scripts/seed-demo.js';

describe('seed-demo.js insights computation & logging', () => {
  it('calls computeInsights for the target uid and prints community count and top 3 notes', async () => {
    const logs = [];
    const origLog = console.log;
    console.log = (...args) => logs.push(args.join(' '));

    try {
      const result = await seedDemo({ userId: 'demo-user-synapse', force: false });

      expect(mockComputeInsights).toHaveBeenCalledTimes(1);
      expect(mockComputeInsights).toHaveBeenCalledWith('demo-user-synapse');
      expect(result.insights.topNotes.length).toBe(4);
      expect(Object.keys(result.insights.communitySizes).length).toBe(5);

      const output = logs.join('\n');
      expect(output).toContain('Louvain Communities:   5');
      expect(output).toContain('Top 3 Notes by PageRank (Insights):');
      expect(output).toContain('Transformer Architecture');
      expect(output).toContain('Neo4j Graph DB');
      expect(output).toContain('Tool Calling Protocols');
      expect(output).not.toContain('Fourth Note');
    } finally {
      console.log = origLog;
    }
  });
});
