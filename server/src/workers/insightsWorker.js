import { parentPort, workerData } from 'worker_threads';
import Graph from 'graphology';
import pagerank from 'graphology-metrics/centrality/pagerank.js';
import louvain from 'graphology-communities-louvain';

function createSeededRng(seed = 42) {
  let s = seed >>> 0;
  return function () {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function computeGraphAlgorithms(nodeIds, edges, seed = 42) {
  // 1. Directed graph for PageRank
  const directedGraph = new Graph({ type: 'directed' });
  for (const id of nodeIds) {
    directedGraph.addNode(id);
  }
  for (const e of edges) {
    if (e.source !== e.target && !directedGraph.hasEdge(e.source, e.target)) {
      directedGraph.addEdge(e.source, e.target);
    }
  }

  let pageRanks = {};
  if (nodeIds.length === 1) {
    pageRanks[nodeIds[0]] = 1.0;
  } else {
    try {
      pageRanks = pagerank(directedGraph, { damping: 0.85, maxIterations: 100, tolerance: 1e-6 });
    } catch {
      const uniform = 1 / nodeIds.length;
      for (const id of nodeIds) {
        pageRanks[id] = uniform;
      }
    }
  }

  // 2. Undirected graph for Louvain
  const undirectedGraph = new Graph({ type: 'undirected' });
  for (const id of nodeIds) {
    undirectedGraph.addNode(id);
  }
  for (const e of edges) {
    if (e.source !== e.target && !undirectedGraph.hasEdge(e.source, e.target)) {
      undirectedGraph.addEdge(e.source, e.target);
    }
  }

  const rng = createSeededRng(seed);
  let rawCommunities = {};
  try {
    rawCommunities = louvain(undirectedGraph, { rng });
  } catch {
    for (const id of nodeIds) {
      rawCommunities[id] = 0;
    }
  }

  // 3. Relabel communities by size (0 = largest community)
  const sizeMap = new Map();
  for (const id of nodeIds) {
    const comm = rawCommunities[id] ?? 0;
    sizeMap.set(comm, (sizeMap.get(comm) || 0) + 1);
  }

  const sortedRaw = [...sizeMap.keys()].sort((a, b) => {
    const diff = sizeMap.get(b) - sizeMap.get(a);
    return diff !== 0 ? diff : String(a).localeCompare(String(b));
  });

  const rawToRanked = new Map();
  const communitySizes = {};
  sortedRaw.forEach((rawComm, rank) => {
    rawToRanked.set(rawComm, rank);
    communitySizes[String(rank)] = sizeMap.get(rawComm);
  });

  const updates = [];
  for (const id of nodeIds) {
    const score = Number((pageRanks[id] || 0).toFixed(6));
    const rawComm = rawCommunities[id] ?? 0;
    const communityId = rawToRanked.get(rawComm) ?? 0;
    updates.push({ id, pageRank: score, communityId });
  }

  return {
    pageRanks,
    communitySizes,
    updates,
  };
}

if (parentPort && workerData) {
  try {
    const { nodeIds, edges, seed } = workerData;
    const result = computeGraphAlgorithms(nodeIds, edges, seed);
    parentPort.postMessage(result);
  } catch (err) {
    parentPort.postMessage({ error: err.message || String(err) });
  }
}
