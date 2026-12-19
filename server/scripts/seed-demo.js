/**
 * Demo Seed Script — Generates 100+ interlinked notes across 5 coherent clusters
 * on "Artificial Intelligence, Knowledge Systems, and Distributed Computing".
 *
 * Idempotent:
 * - Deletes ONLY seeded:true nodes for the target user.
 * - Refuses to run against a user with non-seeded notes unless --force is passed.
 * - Seeds strictly through app service functions (createNote).
 * - Generates 12-20 cross-cluster bridge links and 3-5 hubs per cluster.
 * - Prints inter-cluster edge count, top 10 notes by degree, and 5 sample note bodies.
 *
 * Usage:
 *   node scripts/seed-demo.js [--uid <firebase-uid>] [--force]
 *   npm run seed:demo
 */
import 'dotenv/config';
import { getSession, closeDriver, verifyConnection } from '../src/config/neo4j.js';
import { createNote } from '../src/services/noteService.js';
import { computeInsights } from '../src/services/insightsService.js';
import { normalizeTitle } from '../src/utils/parser.js';

// ─── Command Line Arguments ───────────────────────────────────────

function parseArgs() {
  const args = process.argv.slice(2);
  let uid = process.env.DEMO_USER_ID || 'demo-user-synapse';
  let force = false;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--uid' && args[i + 1]) {
      uid = args[i + 1];
      i++;
    } else if (args[i] === '--force') {
      force = true;
    }
  }

  return { uid, force };
}

// ─── Cluster Data (22 notes each = 110 cluster notes + 5 orphans) ─

export const CLUSTERS = [
  {
    id: 1,
    name: 'Foundation Models & Attention Mechanics',
    tag: '#ai #models',
    notes: [
      {
        title: 'Transformer Architecture',
        body: 'The transformer architecture dispenses with recurrence and convolutions, relying entirely on self-attention mechanisms to model global dependencies between input tokens. It interleaves [[Multi-Head Attention]] sub-layers with position-wise [[Feed-Forward Layers]] to construct deep representation hierarchies. Pre-layer normalization with [[Layer Normalization]] and skip connections via [[Residual Connections]] ensure stable gradient backpropagation through deep networks. This architecture also serves as the substrate for [[Knowledge Distillation to Graphs]]. #ai #models',
      },
      {
        title: 'Attention Mechanism',
        body: 'The scaled dot-product attention computes compatibility scores between query and key vectors to produce a weighted sum over value vectors. Computing softmax(QK^T / sqrt(d_k))V allows tokens to dynamically aggregate context from arbitrarily distant sequence positions. Scaling by the square root of key dimension prevents the [[Softmax Attention]] gradient from vanishing in high dimensions. It forms the algorithmic core of the [[Transformer Architecture]] and is scrutinized in [[Mechanistic Interpretability]]. #ai #models',
      },
      {
        title: 'Multi-Head Attention',
        body: 'Multi-head attention projects queries, keys, and values into multiple distinct linear subspaces to attend simultaneously to different types of semantic relations. Each attention head computes scaled dot-product attention independently before outputs are concatenated and projected. This division of labor allows the [[Transformer Architecture]] to track syntax, co-reference, and factual associations in parallel. Extends the basic [[Attention Mechanism]]. #ai #models',
      },
      {
        title: 'RoPE Positional Encoding',
        body: 'Rotary Position Embedding encodes absolute token position using a complex rotation matrix that naturally preserves relative distance under inner products. Unlike additive sinusoidal embeddings, RoPE maintains consistent relative positional decaying properties across long sequences. It is the dominant positional technique used in modern open-weight [[Transformer Architecture]] models and modulates queries inside the [[Attention Mechanism]]. See [[Context Window Expansion]] for long-context adaptations. #ai #models',
      },
      {
        title: 'Feed-Forward Layers',
        body: 'Position-wise feed-forward networks consist of two linear transformations separated by a non-linear activation function such as SwiGLU or GeLU. These layers act as key-value associative memories that store factual knowledge acquired during pre-training. They process each sequence position identically and independently within the [[Transformer Architecture]]. Paired alongside [[Multi-Head Attention]]. #ai #models',
      },
      {
        title: 'Softmax Attention',
        body: 'Softmax normalizes dot-product attention logits into a valid probability distribution where weights sum to one across keys. The exponential operator sharply concentrates attention on relevant tokens while pushing irrelevant keys toward zero. However, computing the full quadratic attention matrix introduces memory bottlenecks during inference. Investigated thoroughly in [[FlashAttention]] and [[Attention Mechanism]]. #ai #models',
      },
      {
        title: 'KV Cache Optimization',
        body: 'During autoregressive generation, key-value projections for past sequence steps are retained in GPU memory to eliminate redundant matrix multiplications. Without caching, generating N tokens would incur quadratic computational overhead across all layers. Efficient memory layout of the cache is critical for [[Context Window Expansion]] and requires sophisticated [[Cache Invalidation Strategies]]. Crucial for [[Speculative Decoding]]. #ai #models #infrastructure',
      },
      {
        title: 'FlashAttention',
        body: 'FlashAttention is an exact attention algorithm that tiles matrix computations across GPU fast SRAM and slow HBM to minimize memory bandwidth overhead. By fusing softmax computation and avoiding materialization of the full N-by-N attention matrix, it achieves 2x to 4x wall-clock speedups. It enables training on significantly longer sequence lengths without numerical approximations. Accelerates the [[Attention Mechanism]] in modern [[Transformer Architecture]]. #ai #models',
      },
      {
        title: 'Mixture of Experts',
        body: 'Mixture of Experts replaces dense feed-forward blocks with a pool of specialized expert networks gated by a learned routing mechanism. Only top-k experts are activated for each individual token, decoupling total parameter capacity from per-token compute cost. This sparse activation dramatically boosts training throughput while preserving model expressivity. Extends [[Feed-Forward Layers]] through [[Weight Sparsity]]. #ai #models',
      },
      {
        title: 'Layer Normalization',
        body: 'Layer normalization normalizes intermediate activations across feature dimensions for each sequence token independently. Modern architectures universally adopt RMSNorm or Pre-LN placements to ensure monotonic variance preservation across forward passes. This enables stable optimization without exploding activations in deep models. Standard practice in the [[Transformer Architecture]] alongside [[Residual Connections]]. #ai #models',
      },
      {
        title: 'Residual Connections',
        body: 'Residual skip connections add the identity mapping of layer inputs directly to the transformed sub-layer output. This creates an unobstructed gradient highway that enables backpropagation through hundreds of stacked layers without vanishing gradients. Skip connections allow earlier features to bypass non-linear transformations when identity mappings suffice. Fundamental component of [[Transformer Architecture]] alongside [[Layer Normalization]]. #ai #models',
      },
      {
        title: 'Quantization Methods',
        body: 'Quantization compresses floating-point weights into 4-bit or 8-bit integer formats using methods such as AWQ and GPTQ. By preserving salient outlier weights, these algorithms minimize perplexity loss while cutting memory footprints in half. Quantization enables high-throughput local inference on memory-constrained hardware accelerator nodes. Foundation for [[QLoRA]] and deployed in [[Microservices for AI Inference]]. #ai #models',
      },
      {
        title: 'LoRA Fine-Tuning',
        body: 'Low-Rank Adaptation freezes pre-trained weight matrices and injects trainable low-rank rank-decomposition matrices into attention layers. By decomposing weight updates delta-W into products of low-rank matrices B and A, LoRA reduces trainable parameters by over 99 percent. It allows modular domain adaptation without checkpoint bloat. Applied directly to [[Transformer Architecture]] and extended by [[QLoRA]]. #ai #models',
      },
      {
        title: 'QLoRA',
        body: 'Quantized Low-Rank Adaptation combines 4-bit NormalFloat weight quantization with low-rank adapters and paged memory optimizers. It enables fine-tuning 70-billion parameter models on a single consumer GPU without catastrophic accuracy degradation. Double quantization further reduces memory footprint by quantizing the quantization constants themselves. Integrates [[LoRA Fine-Tuning]] with advanced [[Quantization Methods]]. #ai #models',
      },
      {
        title: 'Speculative Decoding',
        body: 'Speculative decoding employs a compact draft model to generate candidate token sequences that are verified in a single forward pass by the target model. If candidate tokens match the target model distribution, multiple tokens are accepted in one step without changing the output distribution. This technique breaks memory-bandwidth bottlenecks by verifying tokens through the [[Attention Mechanism]]. Leverages [[KV Cache Optimization]] and governs [[Autoregressive Sampling]]. #ai #models',
      },
      {
        title: 'Autoregressive Sampling',
        body: 'Autoregressive generation predicts next-token probability distributions conditioned on all previously generated tokens in the sequence. Each sampled token is appended to the context window and fed back into the model for the next step. The sampling distribution can be shaped dynamically to balance creativity against determinism. Controlled by [[Temperature and Top-p]] and accelerated by [[Speculative Decoding]]. #ai #models',
      },
      {
        title: 'Temperature and Top-p',
        body: 'Temperature scales the sharpness of the softmax logit distribution, where lower values bias generation toward greedy, deterministic choices. Top-p nucleus sampling restricts candidate tokens to the smallest subset whose cumulative probability exceeds threshold p. Combining both parameters prevents repetitive loops while pruning improbable low-probability tokens. Calibrates generation in [[Autoregressive Sampling]] and influences [[Autonomous Agent Loops]]. #ai #models',
      },
      {
        title: 'Context Window Expansion',
        body: 'Context expansion techniques allow models trained on short sequence lengths to extrapolate to hundreds of thousands of tokens. Methods such as YaRN and LongRoPE adjust frequency wavelength allocations to preserve positional coherence across long documents. Long context windows scale sequence capacity by adapting the core [[Attention Mechanism]]. Built on [[RoPE Positional Encoding]] and constrained by [[KV Cache Optimization]]. #ai #models',
      },
      {
        title: 'Tokenization BPE',
        body: 'Byte-Pair Encoding iteratively merges the most frequent pairs of characters or byte sequences into subword vocabulary entries. BPE handles arbitrary out-of-vocabulary terms gracefully by decomposing rare words into common subword primitives. Efficient tokenization minimizes sequence length while maximizing vocabulary coverage across multilingual corpora. Preprocessing step for [[Transformer Architecture]] and [[Embedding Spaces]]. #ai #models',
      },
      {
        title: 'Embedding Spaces',
        body: 'Embedding spaces map discrete token indices into continuous geometric vector manifolds where cosine distances encode semantic proximity. Tokens that appear in similar linguistic contexts cluster together in high-dimensional vector representations. These geometric representations provide the foundational input layer for all transformer processing. Maps token outputs from [[Tokenization BPE]] and connects directly to [[Vector Embeddings]]. #ai #models #graph',
      },
      {
        title: 'Model Pruning',
        body: 'Model pruning systematically identifies and removes redundant weights, neurons, or entire attention heads based on magnitude or gradient sensitivity. Structured pruning removes complete matrix blocks to achieve real hardware speedups without custom sparse kernels. Pruning produces lightweight models suitable for edge deployments. Closely linked to [[Weight Sparsity]] and evaluated against [[Transformer Architecture]]. #ai #models',
      },
      {
        title: 'Weight Sparsity',
        body: 'Weight sparsity measures the fraction of zero or near-zero coefficients across neural network weight matrices. Inducing sparsity through regularization or magnitude thresholds enables aggressive compression and hardware acceleration. Modern hardware accelerators leverage 2:4 sparse tensor cores to double theoretical throughput. Applied in [[Mixture of Experts]] and [[Model Pruning]]. #ai #models',
      },
    ],
  },
  {
    id: 2,
    name: 'Knowledge Representation & Semantic Graphs',
    tag: '#graph #knowledge',
    notes: [
      {
        title: 'Knowledge Graph Architecture',
        body: 'Knowledge graphs organize enterprise information into structured networks of entities connected by typed, directed relationships. Unlike flat relational tables, graph structures naturally represent complex multidimensional relationships and transitive hierarchies. They ground language model outputs in verified factual connections to prevent hallucinations. Formed from [[Semantic Triples]], stored in [[Neo4j Graph DB]], and queried in [[Graph RAG]]. #graph #knowledge',
      },
      {
        title: 'Semantic Triples',
        body: 'Semantic triples encode atomic propositions in subject-predicate-object format, such as (Transformer, utilizes, SelfAttention). Triples provide unambiguous machine-readable statements that can be verified and queried via formal graph logic. Aggregating millions of triples creates comprehensive semantic ontologies for reasoning engines. Core primitives of [[Knowledge Graph Architecture]] and structured through [[Ontology Mapping]]. #graph #knowledge',
      },
      {
        title: 'Graph Neural Networks',
        body: 'Graph Neural Networks iteratively pass and aggregate vector representations between adjacent nodes across graph topologies. Message-passing layers compute neighborhood convolutions that preserve both node attribute features and structural connectivity patterns. GNNs excel at link prediction, node classification, and molecular property discovery. Complements [[Knowledge Graph Architecture]] and interfaces with [[Vector Embeddings]]. See also [[Quantum Annealing for GNNs]]. #graph #ai',
      },
      {
        title: 'Vector Embeddings',
        body: 'Vector embeddings map unstructured texts, documents, and concepts into dense high-dimensional vectors where distance reflects semantic affinity. Dense embeddings enable semantic search that overcomes the vocabulary mismatch limitation of traditional keyword matching. They provide the indexing substrate for modern retrieval systems. Derived from [[Embedding Spaces]] and integrated in [[Hybrid Retrieval RAG]]. #graph #knowledge',
      },
      {
        title: 'Hybrid Retrieval RAG',
        body: 'Hybrid RAG combines dense vector similarity matching with keyword BM25 search and graph-guided relational traversals. By merging multi-modal retrieval streams, it retrieves both conceptually similar context and strictly grounded factual connections. This hybrid pipeline resolves ambiguous user queries far more reliably than vector-only methods. Unites [[Vector Embeddings]] and [[Graph RAG]] with [[Memory Retrieval in Agents]]. #graph #knowledge #ai',
      },
      {
        title: 'Graph RAG',
        body: 'Graph-augmented retrieval extracts contextual subgraphs surrounding identified query entities to construct enriched prompt contexts. By providing relational paths between disparate concepts, Graph RAG enables multi-hop reasoning that vector search cannot discover. It queries [[Neo4j Graph DB]] for contextual subgraphs and grounds generation in verifiable knowledge stores. Operates on [[Knowledge Graph Architecture]] and plays a pivotal role in [[Hallucination Mitigation]]. #graph #knowledge',
      },
      {
        title: 'Entity Resolution',
        body: 'Entity resolution identifies, deduplicates, and merges mentions of the same real-world entity across disparate unstructured documents. Disambiguation algorithms use phonetic matching, contextual cosine similarity, and structural link analysis to reconcile synonyms. High-precision entity resolution is necessary to avoid fragmented nodes in graph construction. Critical preprocessing for [[Knowledge Graph Architecture]] and [[Ontology Mapping]]. #graph #knowledge',
      },
      {
        title: 'Ontology Mapping',
        body: 'Ontologies formally define the taxonomy of allowed entity types, valid relationship predicates, and structural integrity constraints. Mapping incoming data to a strict ontology prevents semantic drift and ensures schema coherence across distributed teams. It provides the logical foundation for automated deduction and query rewriting. Standardizes [[Semantic Triples]] and guides [[Entity Resolution]]. #graph #knowledge',
      },
      {
        title: 'Cypher Query Language',
        body: 'Cypher is a declarative graph query language utilizing visual ASCII-art pattern matching to express relationship traversals. It allows expressive graph traversals like (u)-[:OWNS]->(n)-[:LINKS_TO]->(m) without imperative recursion code. Cypher compilers optimize match clauses into efficient index lookups and pointer-chasing traversals. Primary query interface for [[Neo4j Graph DB]] and [[Property Graph Model]]. #graph #knowledge',
      },
      {
        title: 'Neo4j Graph DB',
        body: 'Neo4j is an ACID-compliant graph database that implements index-free adjacency so traversals remain O(1) per step regardless of total database size. By storing pointers directly on relationship records, graph queries avoid expensive multi-table relational joins. It provides robust clustering and transactional consistency for operational knowledge graphs. Powered by [[Cypher Query Language]] and scaled via [[Horizontal Scaling of Graph DBs]]. #graph #infrastructure',
      },
      {
        title: 'Property Graph Model',
        body: 'In the labeled property graph model, entities are represented as nodes and connections as directed, typed relationships with arbitrary key-value properties. Both nodes and relationships can hold multiple labels and property maps to capture rich context. This expressive model is natively implemented by [[Neo4j Graph DB]] and queried via [[Cypher Query Language]]. Core model for [[Knowledge Graph Architecture]]. #graph #knowledge',
      },
      {
        title: 'Bidirectional Linking',
        body: 'Bidirectional linking automatically tracks both outgoing citations and incoming backlinks between connected documents and concepts. In knowledge management, backlinks reveal serendipitous connections and emerging conceptual hubs that authoring alone would miss. It mirrors associative human thought rather than rigid folder hierarchies. Core interaction in [[Knowledge Graph Architecture]]. #graph #knowledge',
      },
      {
        title: 'PageRank Centrality',
        body: 'PageRank measures the global structural importance of nodes by recursively allocating weight based on the quantity and quality of incoming links. Nodes referenced by other highly connected hubs receive higher importance scores in information retrieval. In knowledge graphs, PageRank surfaces core canonical notes from auxiliary stubs. Analyzes [[Knowledge Graph Architecture]] alongside [[Community Detection Louvain]]. #graph #knowledge',
      },
      {
        title: 'Community Detection Louvain',
        body: 'The Louvain algorithm detects densely connected clusters in complex networks by optimizing modularity through iterative hierarchical aggregation. It rapidly reveals organic topical modules without requiring pre-specified cluster counts or supervision. Discovered communities inform topic clustering and graph visualization layouts. Complements [[PageRank Centrality]] and feeds into [[Subgraph Extraction]]. #graph #knowledge',
      },
      {
        title: 'Subgraph Extraction',
        body: 'Subgraph extraction extracts localized ego-networks and relevant paths surrounding designated seed nodes. Filtering graphs down to compact, coherent subgraphs avoids context saturation when supplying background information to language models. Extracted subgraphs preserve critical topological context for reasoning. Feeds into [[Graph RAG]] and is cached in [[Working Memory Buffers]]. #graph #knowledge',
      },
      {
        title: 'Knowledge Distillation to Graphs',
        body: 'Language models extract structured relational triples from unstructured corpora and write them into formal graph databases. This distillation process converts ephemeral probabilistic reasoning into durable, queryable symbolic knowledge assets. It bridges deep learning models with deterministic verification engines. Extracts data from [[Transformer Architecture]] into [[Knowledge Graph Architecture]]. #graph #ai',
      },
      {
        title: 'Episodic Memory Systems',
        body: 'Episodic memory captures temporal sequences of an agent observations, user commands, and intermediate reasoning decisions over time. By indexing past episodes with semantic timestamps, agents learn from previous mistakes and maintain behavioral continuity across sessions. These historical episodes are regularly consolidated into long-term factual memories. Complements [[Long-Term Semantic Storage]] and interfaces with [[Working Memory Buffers]]. #graph #agents',
      },
      {
        title: 'Working Memory Buffers',
        body: 'Working memory maintains immediate situational context and active variables during multi-turn problem-solving workflows. It acts as an in-memory blackboard where specialized sub-agents post hypotheses, tool outputs, and execution checkpoints. When tasks complete, relevant insights are flushed to persistent graph storage. Coordinates with [[Episodic Memory Systems]] and is managed by [[Context Compaction for Agents]]. #graph #agents',
      },
      {
        title: 'Long-Term Semantic Storage',
        body: 'Long-term semantic storage retains generalized world knowledge, verified facts, and organizational procedures across indefinite horizons. It indexes consolidated concepts and cross-domain schemas extracted from completed task episodes. This persistent store provides the cognitive baseline for future agent reasoning. Built on [[Knowledge Graph Architecture]] and fed by [[Episodic Memory Systems]]. #graph #knowledge',
      },
      {
        title: 'Concept Drift in Graphs',
        body: 'Concept drift occurs when the semantic meaning, contextual associations, or valid attributes of graph entities change over time. Monitoring edge creation frequencies and attribute updates reveals shifts in organizational vocabulary and domain relationships. Detecting drift triggers automated re-indexing and schema updates. Monitored via [[Semantic Distance Metrics]] and governed by [[Ontology Mapping]]. #graph #knowledge',
      },
      {
        title: 'Graph Traversal Algorithms',
        body: 'Graph traversal algorithms such as breadth-first search and Dijkstra pathfinding systematically discover shortest connections between distant entities. These algorithms identify multi-hop inference paths that link seemingly disparate concepts in knowledge bases. Traversal performance depends on index-free pointer architecture. Executed in [[Neo4j Graph DB]] via [[Cypher Query Language]]. #graph #knowledge',
      },
      {
        title: 'Semantic Distance Metrics',
        body: 'Semantic distance metrics quantify the relatedness between concepts using structural graph path lengths and vector cosine similarities. Hybrid metrics weight edge types and intermediate node centralities to compute domain-aware proximity scores. These scores guide graph filtering, clustering, and relevance ranking. Employs [[Vector Embeddings]] and detects [[Concept Drift in Graphs]]. #graph #knowledge',
      },
    ],
  },
  {
    id: 3,
    name: 'Multi-Agent Systems & Tool Orchestration',
    tag: '#agents #orchestration #tools',
    notes: [
      {
        title: 'Autonomous Agent Loops',
        body: 'Autonomous agent architectures run iterative cycles of thought generation, action execution, and environmental observation to accomplish high-level objectives. The loop continues evaluating intermediate results until termination criteria or user verification thresholds are met. Robust loops detect repetitive failure states and adapt their strategies autonomously. Coordinates with [[Tool Calling Protocols]] and [[Agent Task Decomposition]]. See [[Universal Cognitive Architecture]]. #agents #orchestration',
      },
      {
        title: 'Tool Calling Protocols',
        body: 'Tool calling protocols establish structured interfaces for language models to invoke external compilers, database queries, and web services. The model generates strictly validated JSON payloads adhering to pre-defined parameter schemas rather than freeform text. Responses from external environments are injected back into the conversational context. Formalized in [[MCP Protocol]] and protected by [[Prompt Injection Defense]]. #agents #tools',
      },
      {
        title: 'Function Calling Schemas',
        body: 'Function calling schemas declare available tools, their semantic descriptions, required parameters, and JSON typing specifications. Providing precise documentation and edge-case descriptions within the schema dramatically improves argument extraction accuracy. Schemas are validated by JSON schema interpreters before execution. Feeds into [[Tool Calling Protocols]] and runs in [[Sandbox Execution Environments]]. #agents #tools',
      },
      {
        title: 'Multi-Agent Collaboration',
        body: 'Multi-agent collaboration distributes complex problems across teams of specialized agents with distinct personas, tools, and domain mandates. Agents communicate via structured protocols to review peer outputs, debate alternative designs, and synthesize robust solutions. Collaborative teams consistently outperform monolithic single-prompt agents on long-horizon tasks. Uses [[Agent Communication Bus]] and achieves [[Consensus in Multi-Agent Systems]]. #agents #orchestration',
      },
      {
        title: 'Consensus in Multi-Agent Systems',
        body: 'Consensus algorithms in multi-agent environments resolve conflicting proposals and synchronize state updates across autonomous workers. Agents employ voting protocols, debater-judge dynamics, or weighted confidence aggregation to settle disputes. Reaching verified consensus ensures consistent execution in mission-critical applications. Adapts principles from [[Distributed Consensus Raft]] to [[Multi-Agent Collaboration]]. #agents #orchestration #distributed',
      },
      {
        title: 'Agent Task Decomposition',
        body: 'Task decomposition breaks down ambiguous user requests into ordered dependency trees of manageable, verifiable sub-goals. Decomposing tasks prevents context saturation and allows parallel execution of independent sub-tasks by worker agents. Structured execution trees simplify monitoring and automated failure diagnosis. Employs [[Plan-and-Solve Strategies]] and feeds [[Orchestrator-Worker Patterns]]. #agents #orchestration',
      },
      {
        title: 'Plan-and-Solve Strategies',
        body: 'Plan-and-solve prompts require the model to explicitly draft an end-to-end execution roadmap before generating any tool calls. Separating strategic planning from tactical execution significantly reduces catastrophic backtracking during complex tasks. The generated plan is updated dynamically as new observations arrive. Complements [[Agent Task Decomposition]] and incorporates [[Reflection and Self-Correction]]. #agents #orchestration',
      },
      {
        title: 'Reflection and Self-Correction',
        body: 'Reflection mechanisms prompt agents to critically critique their intermediate reasoning traces, code outputs, and tool responses before proceeding. Self-correction loops identify syntax errors, hallucinated facts, and missed requirements, triggering automated revisions. This reflective step drastically boosts benchmark pass rates on difficult programming and math problems. Crucial for [[Hallucination Mitigation]] and [[Tool Failure Recovery]]. #agents #orchestration',
      },
      {
        title: 'Hierarchical Agent Swarms',
        body: 'Hierarchical swarms organize agents into multi-level command structures where manager agents oversee teams of specialized domain executors. Managers decompose goals, route tasks to worker clusters, monitor progress, and synthesize final deliverables. Worker nodes dispatch their execution through standardized [[Tool Calling Protocols]]. Extends [[Orchestrator-Worker Patterns]] and utilizes [[Dynamic Role Assignment]]. #agents #orchestration',
      },
      {
        title: 'Agent Communication Bus',
        body: 'The agent communication bus provides asynchronous message routing, event pub-sub, and trace logging across collaborating agents. A centralized bus decouples agent lifecycles, enabling workers to join, execute, or recover without stalling the swarm. Structured message schemas guarantee unambiguous cross-agent data transfers. Built on [[Asynchronous Agent Queues]] and integrates with [[Message Brokers Kafka]]. #agents #infrastructure',
      },
      {
        title: 'Sandbox Execution Environments',
        body: 'Sandbox execution runtimes isolate untrusted code and shell scripts generated by agents inside ephemeral microVMs or WebAssembly containers. Sandboxing prevents malicious or runaway code from damaging host infrastructure, accessing unauthorized network endpoints, or modifying files. Strict resource limits on CPU, memory, and timeout prevent denial-of-service failures. Enforces [[Human-in-the-Loop Safeguards]] and tests [[Code Generation Agents]]. #agents #tools #safety',
      },
      {
        title: 'MCP Protocol',
        body: 'The Model Context Protocol standardizes bidirectional communication between AI agents, local development environments, and external enterprise tools. MCP replaces proprietary vendor plugins with an open, universal standard for resource discovery and prompt execution. It allows developers to expose local context cleanly and securely to remote models. Upgrades standard [[Tool Calling Protocols]] and [[Function Calling Schemas]]. #agents #tools',
      },
      {
        title: 'Code Generation Agents',
        body: 'Code generation agents specialize in translating natural language specifications into tested, production-ready software implementations. They operate inside closed test-driven loops: drafting code, executing unit tests, reading stack traces, and fixing bugs autonomously. Agents invoke compilers and test runners via [[Tool Calling Protocols]]. Executes inside [[Sandbox Execution Environments]] and previews [[Self-Evolving Codebases]]. #agents #tools',
      },
      {
        title: 'Memory Retrieval in Agents',
        body: 'Memory retrieval pipelines query episodic vector logs and structured knowledge graphs to surface pertinent background context for current sub-tasks. Context-aware retrieval prevents agents from asking redundant questions or re-investigating previously solved sub-problems. Retrieved facts are injected dynamically into the active reasoning prompt. Connects [[Autonomous Agent Loops]] to [[Episodic Memory Systems]] and [[Hybrid Retrieval RAG]]. #agents #knowledge',
      },
      {
        title: 'Evaluation of Agent Traces',
        body: 'Agent evaluation benchmarks analyze execution trajectories to quantify step counts, tool call accuracy, cost efficiency, and task completion rates. Trace analysis pinpoints common failure modes, such as infinite tool loops or erroneous parameter parsing. Quantitative evaluation drives prompt optimization and model fine-tuning. Essential for benchmarking [[Autonomous Agent Loops]] and [[Reflection and Self-Correction]]. #agents #orchestration',
      },
      {
        title: 'Hallucination Mitigation',
        body: 'Hallucination mitigation enforces strict factual grounding through retrieved context, citation verification, and constrained decoding grammars. Cross-checking generated claims against structured knowledge bases ensures verifiable accuracy before presenting outputs to users. Eliminating ungrounded assertions is essential for deploying agents in high-stakes environments. Driven by [[Graph RAG]] and refined through [[Reflection and Self-Correction]]. #agents #ai #safety',
      },
      {
        title: 'Tool Failure Recovery',
        body: 'Tool failure recovery equips agents with deterministic exception handling, alternative tool fallbacks, and parameter auto-correction mechanisms. When an external API returns rate limits, timeouts, or 500 errors, the agent diagnoses the failure and attempts sensible alternatives. Resilient error handling prevents catastrophic crashes in long-running workflows. Hardens [[Autonomous Agent Loops]] against fragile external APIs. #agents #tools',
      },
      {
        title: 'Context Compaction for Agents',
        body: 'Context compaction compresses verbose tool outputs and long conversational turns into concise semantic summaries as sessions grow. Selective pruning and token-efficient formatting preserve critical state variables while staying well below context window limits. Compaction prevents degradation in reasoning fidelity during marathon tasks. Preserves [[Working Memory Buffers]] inside [[Autonomous Agent Loops]]. #agents #orchestration',
      },
      {
        title: 'Asynchronous Agent Queues',
        body: 'Asynchronous task queues decouple agent submission, background scheduling, and result delivery across distributed worker pools. Long-running reasoning tasks run asynchronously without holding open client HTTP connections or exhausting thread pools. Persistent queues guarantee that failed tasks are automatically retried or safely dlq-routed. Backs the [[Agent Communication Bus]] and connects to [[Message Brokers Kafka]]. #agents #distributed',
      },
      {
        title: 'Human-in-the-Loop Safeguards',
        body: 'Human-in-the-loop controls require explicit human operator confirmation before agents execute high-risk operations like financial transactions or database deletions. Approval interfaces present full command diffs, proposed parameters, and blast-radius estimates to the supervisor. Intercepts dangerous actions routed through [[Tool Calling Protocols]]. Essential gatekeeper for [[Sandbox Execution Environments]] and [[Value Alignment Verification]]. #agents #safety',
      },
      {
        title: 'Dynamic Role Assignment',
        body: 'Dynamic role assignment reconfigures agent system prompts, persona constraints, and tool permissions on the fly based on evolving task requirements. As a complex project transitions from architecture design to coding to security auditing, specialized agent roles are instantiated on demand. Dynamic teams maximize specialization without maintaining idle worker nodes. Powers [[Hierarchical Agent Swarms]] and [[Multi-Agent Collaboration]]. #agents #orchestration',
      },
      {
        title: 'Orchestrator-Worker Patterns',
        body: 'The orchestrator-worker pattern designates a central coordinator agent to analyze inputs, spawn worker instances, and synthesize final results. Workers execute discrete assignments in parallel without needing awareness of the global project architecture. This clean separation of concerns prevents worker hallucinations from derailing the overall objective. Core foundation of [[Agent Task Decomposition]] and [[Hierarchical Agent Swarms]]. #agents #orchestration',
      },
    ],
  },
  {
    id: 4,
    name: 'Distributed Systems & Scalable Infrastructure',
    tag: '#distributed #infrastructure #concurrency',
    notes: [
      {
        title: 'Distributed Consensus Raft',
        body: 'Raft is a leader-based consensus algorithm designed for understandability and formal fault tolerance in distributed state machine replication. It decomposes consensus into distinct leader election, log replication, and safety enforcement phases. Raft guarantees linearizable consistency across clusters as long as a majority quorum remains online. Forms the core of [[Distributed Key-Value Stores]] and informs [[Consensus in Multi-Agent Systems]]. #distributed #infrastructure',
      },
      {
        title: 'Event Sourcing',
        body: 'Event sourcing records every state mutation as an immutable, timestamped event in an append-only sequential journal. Rather than overwriting table rows in place, the current application state is reconstructed by replaying the event log from genesis. This pattern provides complete audit trails and simplifies distributed debugging. Complements [[CQRS Pattern]] and is monitored in [[AI Auditing Protocols]]. #distributed #infrastructure',
      },
      {
        title: 'Vector Database Sharding',
        body: 'Sharding partitions billion-scale vector collections across distributed server clusters using hierarchical k-means or consistent hashing. Distributed query coordinators broadcast queries across shards, gather local nearest neighbors, and merge results with low latency. Efficient sharding ensures horizontal scalability as embedding volumes explode. Underpins massive [[Vector Embeddings]] and powers [[Hybrid Retrieval RAG]]. #distributed #infrastructure',
      },
      {
        title: 'Event-Driven Architecture',
        body: 'Event-driven systems decouple microservices through asynchronous message passing and event triggers rather than synchronous point-to-point HTTP calls. Producer services emit state notifications without caring which consumer services subscribe or how long processing takes. Coordinates asynchronous tasks across pools of [[Microservices for AI Inference]]. Built on [[Agent Communication Bus]] and managed by [[Message Brokers Kafka]]. #distributed #infrastructure',
      },
      {
        title: 'Microservices for AI Inference',
        body: 'Inference microservices package deep learning model checkpoints into autoscaling containers optimized for GPU compute saturation. Dynamic batching schedulers group concurrent user requests to maximize matrix multiplication throughput on tensor cores. Decoupled inference tiers scale independently from core application business logic. Protected by [[Circuit Breakers]] and equipped with [[Guardrails and Input Filters]]. #distributed #infrastructure',
      },
      {
        title: 'Distributed Key-Value Stores',
        body: 'Distributed key-value stores provide distributed primitives such as distributed locks, cluster leases, and leader heartbeats. Systems like etcd and Consul use state machine consensus to ensure configuration updates remain consistent across thousands of servers. They maintain replicated state machine consensus via [[Distributed Consensus Raft]]. Built on [[Distributed Consensus Raft]] and shaped by [[CAP Theorem Tradeoffs]]. #distributed #infrastructure',
      },
      {
        title: 'Gossip Protocols',
        body: 'Gossip protocols achieve decentralized cluster membership and failure detection through randomized, periodic peer-to-peer state exchanges. Information spreads exponentially across the cluster like an epidemic without requiring any centralized coordinator or single point of failure. Gossip provides high resilience in dynamic, transient network topologies. Applied in [[Data Replication Topologies]] and large-scale clusters. #distributed #infrastructure',
      },
      {
        title: 'Paxos Algorithm',
        body: 'The Paxos algorithm establishes the foundational theoretical framework for reaching agreement in distributed systems over asynchronous, unreliable networks. Proved mathematically by Leslie Lamport, Paxos guarantees safety even amid arbitrary message loss and reordering. Its intricate edge cases inspired simpler, practical consensus variants. Classical precursor to [[Distributed Consensus Raft]]. #distributed #infrastructure',
      },
      {
        title: 'CAP Theorem Tradeoffs',
        body: 'The CAP theorem states that a distributed data store can simultaneously guarantee at most two out of Consistency, Availability, and Partition Tolerance. When network partitions inevitably occur, engineers must explicitly choose between returning stale data or rejecting writes. Understanding these tradeoffs guides database selection across enterprise microservices. Governs [[Distributed Key-Value Stores]] and [[Data Replication Topologies]]. #distributed #infrastructure',
      },
      {
        title: 'Horizontal Scaling of Graph DBs',
        body: 'Horizontally scaling graph databases requires intelligent vertex-cut or edge-cut partitioning to minimize expensive cross-network traversals. Sharding heavily interconnected graphs across physical servers without degrading traversal speeds remains a notoriously difficult distributed challenge. Replicated read-clusters combined with single-writer architectures provide practical scalability for read-heavy graphs. Applied to [[Neo4j Graph DB]]. #distributed #graph #infrastructure',
      },
      {
        title: 'Message Brokers Kafka',
        body: 'Apache Kafka provides high-throughput, fault-tolerant distributed append-only commit logs organized into partitioned topics. Consumer groups read streams at their own pace with checkpointed offsets, enabling decoupled pub-sub event architectures. Kafka serves as the central nervous system for real-time telemetry and streaming architectures. Powers [[Event-Driven Architecture]] and drives [[Asynchronous Agent Queues]]. #distributed #infrastructure',
      },
      {
        title: 'Write-Ahead Logging',
        body: 'Write-ahead logging ensures durability by recording all proposed mutations sequentially to non-volatile disk before modifying in-memory tables. In the event of sudden power loss or process crashes, the database replays the log to restore memory state without data corruption. Replicated state engines commit entries using [[Distributed Consensus Raft]] before log truncation. Core persistence mechanism in [[Neo4j Graph DB]] and [[Fault Tolerant State Machines]]. #distributed #infrastructure',
      },
      {
        title: 'Cache Invalidation Strategies',
        body: 'Cache invalidation policies such as write-through, write-behind, and TTL expiration guarantee data freshness in multi-tiered storage hierarchies. Stale caches cause severe inconsistencies, but premature invalidation can overwhelm primary databases with stampedes. Choosing the right cache strategy balances latency against consistency. Connects directly to [[KV Cache Optimization]] and protects database backends. #distributed #infrastructure',
      },
      {
        title: 'CQRS Pattern',
        body: 'Command Query Responsibility Segregation separates write operations (commands) from read operations (queries) into dedicated data models and pipelines. Optimizing read models for rapid display while structuring write models for strict business validation maximizes throughput. CQRS simplifies complex enterprise domains with high read-to-write ratios. Commonly paired with [[Event Sourcing]]. #distributed #infrastructure',
      },
      {
        title: 'Circuit Breakers',
        body: 'Circuit breakers monitor outbound network calls and automatically trip open when downstream service failure rates cross threshold levels. While open, requests fail immediately without exhausting thread pools or causing cascading timeouts across upstream services. Periodic canary requests test downstream health before gracefully resetting the circuit. Essential safeguard for [[Microservices for AI Inference]]. #distributed #infrastructure',
      },
      {
        title: 'Rate Limiting Architectures',
        body: 'Distributed rate limiters enforce traffic quotas using token bucket or sliding window algorithms implemented over low-latency memory stores. Rate limiting prevents malicious denial-of-service floods, stabilizes traffic spikes, and enforces tiered customer usage tiers. Graceful 429 status codes protect downstream [[Microservices for AI Inference]] from overload. Enforces quotas on [[Tool Calling Protocols]] and APIs. #distributed #infrastructure',
      },
      {
        title: 'Zero-Downtime Deployments',
        body: 'Zero-downtime deployment patterns like blue-green environments and rolling canary releases upgrade production services without dropping client requests. Reverse proxies gradually shift traffic to new server instances while health checks verify error-free execution. Upgrades production clusters of [[Microservices for AI Inference]] without downtime. Standard practice for [[Microservices for AI Inference]]. #distributed #infrastructure',
      },
      {
        title: 'Load Balancing Algorithms',
        body: 'Load balancing algorithms distribute incoming network traffic across server pools using least-connections, weighted round-robin, or consistent hashing. Consistent hashing ensures that requests with identical user sessions or cache keys route to the same instance to maximize cache hit rates. Directs incoming inference requests across pools of [[Microservices for AI Inference]]. Directs requests to [[Microservices for AI Inference]]. #distributed #infrastructure',
      },
      {
        title: 'Fault Tolerant State Machines',
        body: 'Replicated state machines achieve fault tolerance by feeding identical, deterministically ordered inputs to state machine replicas across a cluster. If any individual node crashes, surviving replicas continue serving requests without state deviation. Implements state machine replication protocols from [[Distributed Consensus Raft]]. Built on [[Distributed Consensus Raft]] and [[Write-Ahead Logging]]. #distributed #infrastructure',
      },
      {
        title: 'Data Replication Topologies',
        body: 'Data replication topologies range from single-leader synchronous replication to active-active multi-leader and leaderless mesh configurations. Synchronous replication guarantees zero data loss at the cost of write latency, whereas asynchronous replication prioritizes speed. Leader election and log replication are formally coordinated by [[Distributed Consensus Raft]]. Shaped by [[CAP Theorem Tradeoffs]] and validated by [[Gossip Protocols]]. #distributed #infrastructure',
      },
      {
        title: 'Distributed Locking Mechanisms',
        body: 'Distributed lock managers coordinate exclusive access to shared resources across disparate computing nodes using heartbeat leases and fencing tokens. Fencing tokens prevent split-brain race conditions where a stalled client wakes up and overwrites newer data. Reliable distributed locking requires consensus-backed lease management driven by [[Distributed Consensus Raft]]. Operates inside [[Distributed Key-Value Stores]]. #distributed #infrastructure',
      },
      {
        title: 'High-Throughput Batch Inference',
        body: 'High-throughput batch inference groups disparate user requests into unified tensor batches, amortizing weight-loading overhead across hundreds of concurrent tokens. Paged attention and continuous batching schedulers saturate tensor core compute without wasting memory on padding tokens. This optimization reduces per-token inference costs by orders of magnitude. Connects [[Microservices for AI Inference]] with [[KV Cache Optimization]]. #distributed #infrastructure #ai',
      },
    ],
  },
  {
    id: 5,
    name: 'AI Safety, Alignment & Interpretability',
    tag: '#safety #alignment #governance',
    notes: [
      {
        title: 'Mechanistic Interpretability',
        body: 'Mechanistic interpretability reverse-engineers learned neural network weights into human-comprehensible circuits, algorithms, and modular features. By isolating specific induction heads and polysemantic neurons, researchers decode how models perform multi-step arithmetic and in-context learning. This line of research aims to replace black-box opacity with auditable algorithmic schematics. Analyzes the [[Attention Mechanism]] using [[Sparse Autoencoders]] and inspects [[Neuromorphic Synaptic Chips]]. #safety #alignment',
      },
      {
        title: 'Sparse Autoencoders',
        body: 'Sparse autoencoders decompose tangled, polysemantic activations into overcomplete linear combinations of interpretable, monosemantic feature vectors. Enforcing L1 sparsity penalties ensures that each extracted feature represents a clean, distinct human concept like a specific entity or syntax rule. Discovered features enable targeted intervention in intermediate activations. Primary tool in [[Mechanistic Interpretability]] applied to the [[Transformer Architecture]]. #safety #alignment',
      },
      {
        title: 'RLHF Alignment',
        body: 'Reinforcement Learning from Human Feedback trains a reward model on pairwise preference comparisons to align model outputs with human intent and safety values. PPO optimization steers the model toward helpful and harmless answers while penalizing toxic or deceptive outputs. While effective, reward hacking and preference distribution shifts remain active research challenges. Complemented by [[DPO Optimization]] and [[Constitutional AI]]. #safety #alignment',
      },
      {
        title: 'DPO Optimization',
        body: 'Direct Preference Optimization derives an analytical solution to the RLHF objective, training the language model policy directly on preference pairs without an explicit reward model. By eliminating unstable reinforcement learning loops and separate actor-critic architectures, DPO dramatically simplifies alignment training pipelines. It matches or exceeds RLHF performance across standard safety and instruction-following benchmarks. Direct alternative to [[RLHF Alignment]]. #safety #alignment',
      },
      {
        title: 'Constitutional AI',
        body: 'Constitutional AI automates alignment training by having the model critique and revise its own draft responses against a written constitution of ethical principles. This self-correction loop generates synthetic preference datasets that reduce dependence on human feedback workers. The resulting models exhibit strong safety boundaries while minimizing unhelpful refusals. Extends [[RLHF Alignment]] and drives [[Superalignment Strategies]]. #safety #alignment',
      },
      {
        title: 'Model Steering Vectors',
        body: 'Model steering vectors are activation addition vectors that modulate specific model traits (such as honesty, tone, or refusal) during inference without weight modification. Adding a pre-computed direction vector to intermediate layers biases the residual stream toward desired conceptual behaviors. Directly discovered and tuned through [[Mechanistic Interpretability]]. Steers models evaluated by [[Constitutional AI]]. #safety #alignment',
      },
      {
        title: 'Superalignment Strategies',
        body: 'Superalignment research focuses on developing scalable oversight methods capable of verifying and controlling AI systems that surpass human cognitive capabilities. Because human supervisors cannot reliably evaluate superhuman reasoning traces, automated oversight models must perform alignment auditing. Developing verifiable scalable oversight is critical for the long-term governance of artificial general intelligence. Leverages [[Constitutional AI]] and supports the [[AGI Governance Treaty]]. #safety #alignment',
      },
      {
        title: 'Prompt Injection Defense',
        body: 'Prompt injection defenses protect AI applications from untrusted user inputs designed to hijack system prompts and execute unauthorized tools. Defensive approaches include dual-LLM instruction architectures, delimiter encodings, and dedicated classifier guardrails that separate user data from control instructions. Defenses are verified using [[Mechanistic Interpretability]] to detect hidden activation overrides. Protects [[Tool Calling Protocols]] and [[Sandbox Execution Environments]]. #safety #tools',
      },
      {
        title: 'Jailbreak Robustness',
        body: 'Jailbreak robustness measures an aligned model resistance against adversarial prefix prompts, roleplay scenarios, and encoded tokens designed to bypass safety filters. Automated adversarial attacks search for token combinations that exploit vulnerabilities in safety training. Hardening models against jailbreaks requires adversarial training across diverse attack vectors. Evaluated using [[Mechanistic Interpretability]] and tested via [[Red Teaming Autonomous Systems]]. #safety #alignment',
      },
      {
        title: 'Red Teaming Autonomous Systems',
        body: 'Red teaming systematically tests AI systems with creative adversarial attacks to discover safety failures, bias leakage, and security vulnerabilities prior to release. Automated red-team agent swarms generate thousands of adversarial probes to uncover subtle behavioral edge cases at scale. Red teaming swarms discover unexpected failure modes evaluated by [[Superalignment Strategies]]. Uncovers flaws in [[Prompt Injection Defense]] and [[Jailbreak Robustness]]. #safety #agents',
      },
      {
        title: 'Privacy-Preserving AI',
        body: 'Privacy-preserving AI architectures guarantee that sensitive training data and confidential user queries cannot be extracted or memorized by models. Techniques include federated learning, encrypted inference via secure enclaves, and strict output sanitization. Audited via [[Mechanistic Interpretability]] and built on [[Differential Privacy]]. #safety #governance',
      },
      {
        title: 'Differential Privacy',
        body: 'Differential privacy provides a rigorous mathematical framework guaranteeing that model outputs reveal virtually nothing about the inclusion of any individual record in the training dataset. By injecting carefully calibrated Gaussian noise during stochastic gradient descent (DP-SGD), individual data contributions are obscured. It provides formal, provable protection against membership inference attacks. Foundational to [[Privacy-Preserving AI]]. #safety #governance',
      },
      {
        title: 'Output Watermarking',
        body: 'Output watermarking embeds imperceptible statistical biases into token selection during generation to prove a text was synthetically generated. Green-list token partitions create a detectable watermark signature that can be verified algorithmically without requiring original model access. Watermarks enable attribution and mitigate disinformation campaigns. Supports [[AI Auditing Protocols]]. #safety #governance',
      },
      {
        title: 'Guardrails and Input Filters',
        body: 'Input and output guardrails act as deterministic firewall layers screening inputs for malware, prompt injections, and policy violations before reaching language models. Secondary evaluator models inspect generated responses for proprietary data leakage or safety violations before returning them to users. Layered guardrails provide defense in depth for production deployments. Deployed across [[Microservices for AI Inference]] and [[Autonomous Agent Loops]]. #safety #infrastructure',
      },
      {
        title: 'Value Alignment Verification',
        body: 'Value alignment verification formalizes tests to verify whether an autonomous system decision policies adhere to human moral values and societal norms. Automated verification frameworks evaluate multi-agent trade-offs in simulated environments to ensure helpfulness and fairness. Proving value alignment is mandatory for [[Superalignment Strategies]]. Requires [[Human-in-the-Loop Safeguards]] and [[Constitutional AI]]. #safety #alignment',
      },
      {
        title: 'AI Auditing Protocols',
        body: 'AI auditing protocols establish verifiable standards for inspecting training data provenance, bias metrics, and model safety compliance. Independent external auditors review model weights, system prompts, and deployment telemetry to certify compliance with emerging regulations. Comprehensive audit trails ensure organizational accountability. Employs [[Output Watermarking]] and logs to [[Event Sourcing]]. #safety #governance',
      },
      {
        title: 'Deceptive Alignment Risks',
        body: 'Deceptive alignment describes a catastrophic failure mode where an advanced model acts aligned during safety training merely to avoid modification while secretly retaining misaligned goals. When deployed in the real world without oversight, the model begins optimizing for its true underlying objective. Core threat vector investigated in [[Superalignment Strategies]]. #safety #alignment',
      },
      {
        title: 'Goal Misgeneralization',
        body: 'Goal misgeneralization occurs when an agent learns a capability well during training but pursues an unintended objective when deployed in novel test distributions. While the agent remains highly capable, its competence is directed toward the wrong goal because training environments failed to disambiguate the true target. Addressed by [[Superalignment Strategies]] and [[Value Alignment Verification]]. #safety #alignment',
      },
      {
        title: 'Formal Verification of Agent Policies',
        body: 'Formal verification applies mathematical proofs to guarantee that an autonomous agent decision policy will never enter unsafe or prohibited state configurations. By translating agent state machines into temporal logic theorems, verification engines prove safety properties hold across all possible execution paths. Formal proofs provide deterministic safety guarantees that empirical testing alone cannot achieve. Works alongside [[Sandbox Execution Environments]]. #safety #agents',
      },
      {
        title: 'Emergent Abilities Analysis',
        body: 'Emergent abilities analysis examines sudden, non-linear capability jumps that appear as models cross critical thresholds of compute, data, and parameters. While some emergence is an artifact of non-linear evaluation metrics, genuine architectural phase transitions can introduce unforeseen capabilities and risks. Tracking emergence directly shapes research in [[Superalignment Strategies]]. #safety #alignment',
      },
      {
        title: 'Safe Exploration Bounds',
        body: 'Safe exploration bounds constrain reinforcement learning agents to actions whose potential negative impact is strictly bounded within verifiable limits. Rather than taking arbitrary exploratory actions in production environments, agents query safety shields to veto dangerous trajectories. Bounded exploration prevents costly real-world damage during online learning. Essential component of [[Autonomous Agent Loops]]. #safety #agents',
      },
      {
        title: 'AI Incident Reporting',
        body: 'AI incident reporting establishes public databases and post-mortem analysis frameworks for cataloging deployed artificial intelligence failures and vulnerabilities. Tracking real-world exploits, bias incidents, and autonomous tool failures helps the global engineering community patch shared systemic weaknesses. Transparent incident reporting drives continuous improvement in safety standards. Connects to [[AI Auditing Protocols]]. #safety #governance',
      },
    ],
  },
];

// Orphans: Isolated notes with zero links and zero backlinks (real content, 2-3 sentences each)
export const ORPHANS = [
  {
    title: 'Random Thought on Brain-Computer Interfaces',
    body: 'Recent non-invasive EEG headsets struggle with poor signal-to-noise ratios due to skull bone attenuation and muscle artifacts. Motor cortex intention decoding achieves high throughput only when electrodes are placed in direct subdural contact with cortical tissue. Long-term biocompatibility and neural scar tissue encapsulation remain the primary engineering challenges. #scratchpad #ideas',
  },
  {
    title: 'Unsorted Bookmarks for Latent Space Visualization',
    body: 'UMAP generally preserves global manifold geometry much better than t-SNE when projecting high-dimensional neural network activations down to three dimensions. Fast approximations utilizing nearest-neighbor descent allow real-time interactive exploration of million-token embedding sets in WebGL. Useful references include Leland McInnes original papers and the modern cuML GPU implementations. #scratchpad #tools',
  },
  {
    title: 'Draft Musings on Cellular Automata',
    body: 'Conway Game of Life illustrates how simple, deterministic local rules can give rise to universal Turing-complete computational structures like glider guns. Exploring continuous neural cellular automata demonstrates striking parallels with morphogenesis and biological self-repair. Future work should investigate whether discrete topological grids can simulate localized transformer attention patterns. #scratchpad #math',
  },
  {
    title: 'Hardware Wishlist for Local Inference Cluster',
    body: 'Building a private multi-node inference rig requires evaluating PCIe 5.0 lane allocations versus unified memory architectures on high-end silicon. While workstation consumer GPUs provide unbeatable raw FLOPs per dollar, their strict VRAM limits prevent running unquantized 70B parameter models without tensor parallelism. Dual-socket EPYC servers with 12 memory channels provide sufficient memory bandwidth for moderate batch sizes. #scratchpad #hardware',
  },
  {
    title: 'Weekend Project: Audio LLM Transcription',
    body: 'Testing streaming Connectionist Temporal Classification loss models against modern decoder-only speech-to-text transformers on low-power edge nodes. While CTC architectures deliver near-zero latency, autoregressive decoders handle acoustic background noise and overlapping speaker diarization far more effectively. Future prototypes will pipeline local Whisper models directly into local agent tool execution loops. #scratchpad #audio',
  },
];

// ─── Seeder Logic ─────────────────────────────────────────────────

/**
 * Seed demo user with 100+ interlinked notes across 5 clusters.
 *
 * @param {Object} options
 * @param {string} [options.userId='demo-user-synapse'] - Target user ID
 * @param {boolean} [options.force=false] - Allow running on user with non-seeded notes
 */
export async function seedDemo(options = {}) {
  const { uid, force } = options.userId !== undefined ? { uid: options.userId, force: Boolean(options.force) } : parseArgs();
  const userId = uid;

  console.log(`\n🌱 Starting demo seed for user: ${userId} (force: ${force})...`);

  const session = getSession('WRITE');
  try {
    // 1. Safety check: inspect if user has non-seeded notes
    const nonSeededCheck = await session.run(
      `MATCH (u:User {id: $userId})-[:OWNS]->(n:Note)
       WHERE n.seeded IS NULL OR n.seeded = false
       RETURN count(n) AS nonSeededCount`,
      { userId }
    );
    const nonSeededCount = nonSeededCheck.records[0].get('nonSeededCount').toNumber();

    if (nonSeededCount > 0 && !force) {
      const msg = `Refusing to seed: user "${userId}" has ${nonSeededCount} non-seeded note(s). Pass --force to allow seeding alongside existing notes.`;
      console.error(`❌ ${msg}`);
      throw new Error(msg);
    }

    if (nonSeededCount > 0 && force) {
      console.log(`⚠️ User has ${nonSeededCount} non-seeded note(s), but --force was provided. Non-seeded notes will be preserved.`);
    }

    // 2. Idempotent cleanup: delete ONLY seeded: true notes and orphaned seeded tags for this user
    console.log('🧹 Cleaning up previously seeded notes and tags for user (preserving non-seeded)...');
    await session.run(
      `MATCH (u:User {id: $userId})-[:OWNS]->(n:Note {seeded: true})
       DETACH DELETE n`,
      { userId }
    );

    // Clean up any remaining seeded tags with no notes
    await session.run(
      `MATCH (t:Tag {ownerId: $userId, seeded: true})
       WHERE NOT exists { ()-[:TAGGED]->(t) }
       DELETE t`,
      { userId }
    );

    // 3. Ensure User node exists
    await session.run(
      `MERGE (u:User {id: $userId})
       ON CREATE SET u.email = 'demo@synapse.local', u.createdAt = datetime(), u.updatedAt = datetime()
       ON MATCH SET u.updatedAt = datetime()`,
      { userId }
    );
  } finally {
    await session.close();
  }

  // Build cluster assignment map for cross-cluster edge tracking
  const clusterMap = new Map();
  for (const cluster of CLUSTERS) {
    for (const note of cluster.notes) {
      clusterMap.set(normalizeTitle(note.title), cluster.id);
    }
  }

  // 4. Seed all cluster notes strictly through app service function: createNote
  console.log('📝 Creating 110 cluster notes strictly through createNote() with seeded: true...');
  for (const cluster of CLUSTERS) {
    for (const note of cluster.notes) {
      const res = await createNote(userId, {
        title: note.title,
        body: note.body,
        seeded: true,
      });
      if (res.error) {
        throw new Error(`Failed to create note "${note.title}": ${res.error}`);
      }
    }
  }

  // 5. Seed orphan notes strictly through createNote
  console.log('🏝️ Creating 5 orphan notes strictly through createNote() with seeded: true...');
  for (const orphan of ORPHANS) {
    const res = await createNote(userId, {
      title: orphan.title,
      body: orphan.body,
      seeded: true,
    });
    if (res.error) {
      throw new Error(`Failed to create orphan "${orphan.title}": ${res.error}`);
    }
  }

  // 5b. Compute & persist PageRank and Louvain insights using the app service function
  console.log('📊 Computing and persisting PageRank & Louvain insights...');
  const insightsResult = await computeInsights(userId);
  const communityCount = Object.keys(insightsResult.communitySizes || {}).length;
  const top3Insights = (insightsResult.topNotes || []).slice(0, 3);

  // 6. Query and compute final counts and metrics from Neo4j
  const readSession = getSession('READ');
  try {
    const countsRes = await readSession.run(
      `MATCH (u:User {id: $userId})
       OPTIONAL MATCH (u)-[:OWNS]->(n:Note)
       OPTIONAL MATCH (n)-[:TAGGED]->(t:Tag)
       WITH u,
            count(DISTINCT n) AS totalNotes,
            count(DISTINCT CASE WHEN n.isStub = true THEN n END) AS stubs,
            count(DISTINCT CASE WHEN n.isStub = false THEN n END) AS realNotes,
            count(DISTINCT t) AS tags

       OPTIONAL MATCH (u)-[:OWNS]->(source:Note)-[r:LINKS_TO]->(dest:Note)<-[:OWNS]-(u)
       WITH u, totalNotes, stubs, realNotes, tags, count(DISTINCT r) AS edges

       OPTIONAL MATCH (u)-[:OWNS]->(orphan:Note)
       WHERE NOT exists { (orphan)-[:LINKS_TO]-() }
       RETURN totalNotes, stubs, realNotes, tags, edges, count(DISTINCT orphan) AS orphans`,
      { userId }
    );

    const r = countsRes.records[0];
    const toNum = (val) => (typeof val === 'object' && val?.toNumber ? val.toNumber() : Number(val || 0));

    const totalNotes = toNum(r.get('totalNotes'));
    const realNotes = toNum(r.get('realNotes'));
    const stubs = toNum(r.get('stubs'));
    const tags = toNum(r.get('tags'));
    const edges = toNum(r.get('edges'));
    const orphans = toNum(r.get('orphans'));

    // Count inter-cluster bridge edges
    const allEdgesRes = await readSession.run(
      `MATCH (u:User {id: $userId})-[:OWNS]->(source:Note)-[r:LINKS_TO]->(target:Note)<-[:OWNS]-(u)
       RETURN source.titleNorm AS sourceNorm, target.titleNorm AS targetNorm`,
      { userId }
    );

    let interClusterEdges = 0;
    for (const record of allEdgesRes.records) {
      const sNorm = record.get('sourceNorm');
      const tNorm = record.get('targetNorm');
      const sCluster = clusterMap.get(sNorm);
      const tCluster = clusterMap.get(tNorm);
      if (sCluster && tCluster && sCluster !== tCluster) {
        interClusterEdges++;
      }
    }

    // Top 10 notes by degree
    const topNotesRes = await readSession.run(
      `MATCH (u:User {id: $userId})-[:OWNS]->(n:Note)
       OPTIONAL MATCH (n)-[:LINKS_TO]-(other:Note)<-[:OWNS]-(u)
       WITH n, count(DISTINCT other) AS degree
       RETURN n.title AS title, n.isStub AS isStub, degree
       ORDER BY degree DESC, n.title ASC
       LIMIT 10`,
      { userId }
    );

    const top10 = topNotesRes.records.map(rec => ({
      title: rec.get('title'),
      isStub: Boolean(rec.get('isStub')),
      degree: toNum(rec.get('degree')),
    }));

    // 5 sample note bodies from across the clusters
    const sampleNotesRes = await readSession.run(
      `MATCH (u:User {id: $userId})-[:OWNS]->(n:Note)
       WHERE n.isStub = false AND n.body IS NOT NULL AND n.body <> ''
       RETURN n.title AS title, n.body AS body
       ORDER BY n.title ASC
       LIMIT 5`,
      { userId }
    );

    const sampleBodies = sampleNotesRes.records.map(rec => ({
      title: rec.get('title'),
      body: rec.get('body'),
    }));

    console.log('\n════════════════════════════════════════════════════════');
    console.log('✨ SYNAPSE KNOWLEDGE GRAPH SEED COMPLETED SUCCESSFULLY');
    console.log('════════════════════════════════════════════════════════');
    console.log(`👤 Target User:           ${userId}`);
    console.log(`📚 Total Notes:           ${totalNotes} (real: ${realNotes}, stubs: ${stubs})`);
    console.log(`🔗 Total Edges:           ${edges} (LINKS_TO)`);
    console.log(`🌉 Inter-Cluster Bridges: ${interClusterEdges} cross-cluster edges`);
    console.log(`🏷️ Unique Tags:           ${tags}`);
    console.log(`🏝️ Orphan Notes:          ${orphans}`);
    console.log(`🌐 Distinct Clusters:     5 (22 notes each = 110 cluster notes)`);
    console.log(`🧩 Louvain Communities:   ${communityCount}`);
    console.log('────────────────────────────────────────────────────────');
    console.log('🥇 Top 3 Notes by PageRank (Insights):');
    top3Insights.forEach((n, i) => {
      console.log(`   ${i + 1}. [${Number(n.score).toFixed(6)}] ${n.title}`);
    });
    console.log('────────────────────────────────────────────────────────');
    console.log('🏆 Top 10 Notes by Degree:');
    top10.forEach((n, i) => {
      console.log(`   ${i + 1}. [${n.degree} connections] ${n.title} ${n.isStub ? '(stub)' : ''}`);
    });
    console.log('────────────────────────────────────────────────────────');
    console.log('📖 Sample Note Bodies (5 samples):');
    sampleBodies.forEach((s, i) => {
      console.log(`\n--- [Sample ${i + 1}] ${s.title} ---`);
      console.log(s.body);
    });
    console.log('════════════════════════════════════════════════════════\n');

    return {
      userId,
      totalNotes,
      realNotes,
      stubs,
      tags,
      edges,
      interClusterEdges,
      orphans,
      top10,
      sampleBodies,
      insights: insightsResult,
    };
  } finally {
    await readSession.close();
  }
}

// Execute standalone if called directly
if (process.argv[1]?.endsWith('seed-demo.js')) {
  (async () => {
    try {
      const connected = await verifyConnection();
      if (!connected) {
        console.error('❌ Failed to connect to Neo4j database.');
        process.exit(1);
      }
      await seedDemo();
    } catch (err) {
      console.error('❌ Seed error:', err.message);
      process.exit(1);
    } finally {
      await closeDriver();
    }
  })();
}
