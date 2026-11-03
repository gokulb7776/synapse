/**
 * Demo Seed Script — Generates 100+ interlinked notes across 5 coherent clusters
 * on "Artificial Intelligence, Knowledge Systems, and Distributed Computing".
 *
 * Idempotent: Cleans up previous demo user data before recreating.
 * Respects Aura Free limits (< 200,000 nodes/relationships).
 *
 * Usage: npm run seed:demo
 */
import 'dotenv/config';
import { getSession, closeDriver, verifyConnection } from '../src/config/neo4j.js';
import { createNote } from '../src/services/noteService.js';

const DEMO_USER_ID = process.env.DEMO_USER_ID || 'demo-user-vesper';
const DEMO_USER_EMAIL = 'demo@vesper.ai';

// ─── Data Definitions ─────────────────────────────────────────────

const CLUSTERS = [
  {
    name: 'Foundation Models & Attention Mechanics',
    tag: '#ai #models',
    notes: [
      {
        title: 'Transformer Architecture',
        body: 'The foundational deep learning architecture based on self-attention mechanisms without recurrence. See [[Attention Mechanism]] and [[Feed-Forward Layers]]. Utilizes [[Layer Normalization]] and [[Residual Connections]] for stable gradient propagation. #ai #models',
      },
      {
        title: 'Attention Mechanism',
        body: 'Calculates dynamic relevance between query, key, and value vectors: softmax(QK^T / sqrt(d_k))V. See [[Multi-Head Attention]] and [[Softmax Attention]]. Connects to [[Transformer Architecture]] and [[KV Cache Optimization]]. #ai #models',
      },
      {
        title: 'Multi-Head Attention',
        body: 'Splits projection matrices into multiple representation subspaces, enabling the model to jointly attend to information at different positions. Extends [[Attention Mechanism]] in the [[Transformer Architecture]]. #ai #models',
      },
      {
        title: 'RoPE Positional Encoding',
        body: 'Rotary Position Embedding encodes absolute position with a rotation matrix and naturally incorporates relative position dependency. Replaces traditional sinusoidal embeddings in modern [[Transformer Architecture]]. See [[Context Window Expansion]]. #ai #models',
      },
      {
        title: 'Feed-Forward Layers',
        body: 'Position-wise feed-forward networks applying two linear transformations with an activation function like SwiGLU or GeLU. Core building block of [[Transformer Architecture]] alongside [[Multi-Head Attention]]. #ai #models',
      },
      {
        title: 'Softmax Attention',
        body: 'The normalized exponential function that maps logits to attention probability distributions. Essential component of [[Attention Mechanism]] and investigated in [[FlashAttention]]. #ai #models',
      },
      {
        title: 'KV Cache Optimization',
        body: 'Stores key and value tensors across autoregressive generation steps to avoid redundant recalculation. Crucial for low-latency [[Speculative Decoding]] and large [[Context Window Expansion]]. #ai #models #infrastructure',
      },
      {
        title: 'FlashAttention',
        body: 'IO-aware exact attention algorithm that tiles computation across GPU SRAM and HBM to minimize memory reads and writes. Drastically speeds up [[Attention Mechanism]] in [[Transformer Architecture]]. #ai #models',
      },
      {
        title: 'Mixture of Experts',
        body: 'Replaces dense feed-forward blocks with sparse routed experts, activating only a subset of parameters per token. Extends [[Feed-Forward Layers]] and optimizes [[Weight Sparsity]]. #ai #models',
      },
      {
        title: 'Layer Normalization',
        body: 'Normalizes activations across the channel dimension for each sample independently. Used as Pre-LN or RMSNorm in [[Transformer Architecture]] and [[Residual Connections]]. #ai #models',
      },
      {
        title: 'Residual Connections',
        body: 'Skip connections that add the input of a layer directly to its output, preventing vanishing gradients in deep [[Transformer Architecture]]. Paired with [[Layer Normalization]]. #ai #models',
      },
      {
        title: 'Quantization Methods',
        body: 'Compresses model weights from FP16 to 4-bit or 8-bit integers using techniques like AWQ and GPTQ. Used in [[QLoRA]] and enables high throughput on consumer GPUs. #ai #models',
      },
      {
        title: 'LoRA Fine-Tuning',
        body: 'Low-Rank Adaptation freezes pre-trained model weights and injects trainable rank decomposition matrices. Contrasted with full parameter fine-tuning. See [[QLoRA]] and [[Transformer Architecture]]. #ai #models',
      },
      {
        title: 'QLoRA',
        body: 'Quantized Low-Rank Adaptation combines 4-bit NormalFloat quantization with paged optimizers and double quantization. Extends [[LoRA Fine-Tuning]] and [[Quantization Methods]]. #ai #models',
      },
      {
        title: 'Speculative Decoding',
        body: 'Uses a smaller draft model to generate candidate tokens verified in parallel by a larger target model. Relies on [[KV Cache Optimization]] and [[Autoregressive Sampling]]. #ai #models',
      },
      {
        title: 'Autoregressive Sampling',
        body: 'Generates text token-by-token where each predicted token is appended to the context. Governed by [[Temperature and Top-p]] and [[Speculative Decoding]]. #ai #models',
      },
      {
        title: 'Temperature and Top-p',
        body: 'Decoding hyperparameters controlling randomness and nucleus truncation in [[Autoregressive Sampling]]. Affects diversity in [[Autonomous Agent Loops]]. #ai #models',
      },
      {
        title: 'Context Window Expansion',
        body: 'Techniques including YaRN, ALiBi, and LongRoPE that expand context size beyond pre-training limits. Relies on [[RoPE Positional Encoding]] and interacts with [[KV Cache Optimization]]. #ai #models',
      },
      {
        title: 'Tokenization BPE',
        body: 'Byte-Pair Encoding subword tokenization converting raw strings into token IDs. Foundation for all inputs to [[Transformer Architecture]] and [[Embedding Spaces]]. #ai #models',
      },
      {
        title: 'Embedding Spaces',
        body: 'High-dimensional vector representations capturing semantic relationships between tokens and concepts. Generated from [[Tokenization BPE]] and feeds into [[Vector Embeddings]]. #ai #models #graph',
      },
      {
        title: 'Model Pruning',
        body: 'Removes non-critical weights or entire attention heads to reduce inference latency without significant accuracy degradation. Closely related to [[Weight Sparsity]]. #ai #models',
      },
      {
        title: 'Weight Sparsity',
        body: 'Exploits zero or near-zero parameters in neural networks for computational efficiency. Applied in [[Mixture of Experts]] and [[Model Pruning]]. #ai #models',
      },
    ],
  },
  {
    name: 'Knowledge Representation & Semantic Graphs',
    tag: '#graph #knowledge',
    notes: [
      {
        title: 'Knowledge Graph Architecture',
        body: 'Network-based knowledge representation using nodes for entities and directed edges for relationships. Built on [[Semantic Triples]] and stored in [[Neo4j Graph DB]]. Crucial for [[Graph RAG]] and [[Ontology Mapping]]. #graph #knowledge',
      },
      {
        title: 'Semantic Triples',
        body: 'Subject-Predicate-Object statements defining explicit factual propositions. Fundamental unit of [[Knowledge Graph Architecture]] and validated via [[Ontology Mapping]]. #graph #knowledge',
      },
      {
        title: 'Graph Neural Networks',
        body: 'Neural architectures operating directly on graph structures using message passing between adjacent nodes. Complements [[Knowledge Graph Architecture]] and [[Vector Embeddings]]. See also [[Quantum Annealing for GNNs]]. #graph #ai',
      },
      {
        title: 'Vector Embeddings',
        body: 'Dense numeric vector representations capturing continuous semantic similarity. Generated by [[Embedding Spaces]] and combined with graphs in [[Hybrid Retrieval RAG]]. #graph #knowledge',
      },
      {
        title: 'Hybrid Retrieval RAG',
        body: 'Retrieval Augmented Generation combining dense vector search with sparse keyword search and structured graph traversal. Integrates [[Vector Embeddings]] and [[Graph RAG]]. #graph #knowledge #ai',
      },
      {
        title: 'Graph RAG',
        body: 'Augments language model generation with contextual subgraphs extracted from a [[Knowledge Graph Architecture]]. Outperforms naive vector search for complex relational reasoning. Interacts with [[Hybrid Retrieval RAG]]. #graph #knowledge',
      },
      {
        title: 'Entity Resolution',
        body: 'Disambiguates and deduplicates entity mentions across diverse documents into canonical nodes. Critical ingestion step for [[Knowledge Graph Architecture]] and [[Ontology Mapping]]. #graph #knowledge',
      },
      {
        title: 'Ontology Mapping',
        body: 'Formal specification of conceptual schemas, hierarchies, and relational constraints governing a [[Knowledge Graph Architecture]]. Works with [[Semantic Triples]] and [[Entity Resolution]]. #graph #knowledge',
      },
      {
        title: 'Cypher Query Language',
        body: 'Declarative graph query language using ASCII-art pattern matching for graph traversal. Primary interface for [[Neo4j Graph DB]] and [[Property Graph Model]]. #graph #knowledge',
      },
      {
        title: 'Neo4j Graph DB',
        body: 'Native graph database implementing the [[Property Graph Model]] with index-free adjacency. Queried via [[Cypher Query Language]] and supports [[Horizontal Scaling of Graph DBs]]. #graph #infrastructure',
      },
      {
        title: 'Property Graph Model',
        body: 'Data model where nodes and directed relationships can hold arbitrary key-value properties and labels. Implemented in [[Neo4j Graph DB]] and navigated via [[Cypher Query Language]]. #graph #knowledge',
      },
      {
        title: 'Bidirectional Linking',
        body: 'Hypertext paradigm where creating an outgoing reference automatically registers an incoming backlink on the target note. Central design of [[Knowledge Graph Architecture]]. #graph #knowledge',
      },
      {
        title: 'PageRank Centrality',
        body: 'Link analysis algorithm that assigns numerical weighting to nodes based on incoming link structure. Used to surface key hubs in [[Knowledge Graph Architecture]] and [[Community Detection Louvain]]. #graph #knowledge',
      },
      {
        title: 'Community Detection Louvain',
        body: 'Heuristic algorithm for modularity optimization to detect dense clusters and communities in large networks. Complements [[PageRank Centrality]] in [[Subgraph Extraction]]. #graph #knowledge',
      },
      {
        title: 'Subgraph Extraction',
        body: 'Extracts relevant N-hop neighborhoods or localized communities from a global graph. Essential for feeding focused context into [[Graph RAG]] and [[Working Memory Buffers]]. #graph #knowledge',
      },
      {
        title: 'Knowledge Distillation to Graphs',
        body: 'Extracts structured concepts and relations from unstructured text produced by [[Transformer Architecture]] into a formal [[Knowledge Graph Architecture]]. #graph #ai',
      },
      {
        title: 'Episodic Memory Systems',
        body: 'Stores temporal traces of past agent interactions and observations. Contrasted with [[Long-Term Semantic Storage]] and staged in [[Working Memory Buffers]]. #graph #agents',
      },
      {
        title: 'Working Memory Buffers',
        body: 'Short-term volatile scratchpad retaining immediate context during multi-step reasoning. Feeds into [[Episodic Memory Systems]] and draws from [[Subgraph Extraction]]. #graph #agents',
      },
      {
        title: 'Long-Term Semantic Storage',
        body: 'Persistent knowledge base organizing generalized facts and verified world models. Built on [[Knowledge Graph Architecture]] and populated from [[Episodic Memory Systems]]. #graph #knowledge',
      },
      {
        title: 'Concept Drift in Graphs',
        body: 'Temporal evolution and semantic shifting of concepts over time in dynamic graphs. Monitored via [[Semantic Distance Metrics]] and updated through [[Ontology Mapping]]. #graph #knowledge',
      },
      {
        title: 'Graph Traversal Algorithms',
        body: 'Algorithms including BFS, DFS, Dijkstra, and A* for pathfinding and connectivity queries. Executed in [[Neo4j Graph DB]] via [[Cypher Query Language]]. #graph #knowledge',
      },
      {
        title: 'Semantic Distance Metrics',
        body: 'Measures structural and contextual distance between concepts using shortest path lengths, cosine similarity on [[Vector Embeddings]], and [[Concept Drift in Graphs]]. #graph #knowledge',
      },
    ],
  },
  {
    name: 'Multi-Agent Systems & Tool Orchestration',
    tag: '#agents #orchestration #tools',
    notes: [
      {
        title: 'Autonomous Agent Loops',
        body: 'Execution loop combining reasoning, tool use, and observation (e.g. ReAct). Built on [[Tool Calling Protocols]] and coordinates with [[Agent Task Decomposition]]. See [[Universal Cognitive Architecture]]. #agents #orchestration',
      },
      {
        title: 'Tool Calling Protocols',
        body: 'Structured interface specifications allowing models to invoke external functions with typed arguments. Core to [[Autonomous Agent Loops]] and formalized in [[MCP Protocol]]. #agents #tools',
      },
      {
        title: 'Function Calling Schemas',
        body: 'JSON Schema definitions specifying tool parameters, required fields, and return types. Consumed by [[Tool Calling Protocols]] and executed inside [[Sandbox Execution Environments]]. #agents #tools',
      },
      {
        title: 'Multi-Agent Collaboration',
        body: 'Cooperative problem solving among specialized agents with distinct personas and roles. Uses [[Agent Communication Bus]] and achieves [[Consensus in Multi-Agent Systems]]. #agents #orchestration',
      },
      {
        title: 'Consensus in Multi-Agent Systems',
        body: 'Mechanisms for reconciling disagreements and converging on shared plans among autonomous agents. Connects [[Multi-Agent Collaboration]] to principles of [[Distributed Consensus Raft]]. #agents #orchestration #distributed',
      },
      {
        title: 'Agent Task Decomposition',
        body: 'Breaking complex high-level goals into smaller ordered sub-tasks. Utilizes [[Plan-and-Solve Strategies]] and feeds into [[Orchestrator-Worker Patterns]]. #agents #orchestration',
      },
      {
        title: 'Plan-and-Solve Strategies',
        body: 'Two-phase prompting and execution paradigm where planning precedes execution. Complements [[Agent Task Decomposition]] and incorporates [[Reflection and Self-Correction]]. #agents #orchestration',
      },
      {
        title: 'Reflection and Self-Correction',
        body: 'Meta-cognitive evaluation loop where agents critique their intermediate outputs and adjust failed attempts. Crucial for [[Hallucination Mitigation]] and [[Tool Failure Recovery]]. #agents #orchestration',
      },
      {
        title: 'Hierarchical Agent Swarms',
        body: 'Multi-tiered agent topologies where supervisor agents delegate tasks to worker clusters. Extends [[Orchestrator-Worker Patterns]] and utilizes [[Dynamic Role Assignment]]. #agents #orchestration',
      },
      {
        title: 'Agent Communication Bus',
        body: 'Publish-subscribe messaging infrastructure for inter-agent message passing. Built on [[Asynchronous Agent Queues]] and powers [[Multi-Agent Collaboration]]. #agents #infrastructure',
      },
      {
        title: 'Sandbox Execution Environments',
        body: 'Isolated runtime environments (e.g. WASM or microVMs) for executing untrusted code generated by agents. Governed by [[Human-in-the-Loop Safeguards]] and [[Code Generation Agents]]. #agents #tools #safety',
      },
      {
        title: 'MCP Protocol',
        body: 'Model Context Protocol standardizing how AI models connect to data sources and developer tools. Successor to ad-hoc [[Tool Calling Protocols]] and [[Function Calling Schemas]]. #agents #tools',
      },
      {
        title: 'Code Generation Agents',
        body: 'Autonomous agents specialized in writing, executing, and testing software solutions. Run inside [[Sandbox Execution Environments]] and explore [[Self-Evolving Codebases]]. #agents #tools',
      },
      {
        title: 'Memory Retrieval in Agents',
        body: 'Retrieval pipelines that search past conversational history and factual records. Bridges [[Autonomous Agent Loops]] to [[Episodic Memory Systems]] and [[Hybrid Retrieval RAG]]. #agents #knowledge',
      },
      {
        title: 'Evaluation of Agent Traces',
        body: 'Systematic benchmarking of reasoning trajectories, tool call precision, and step efficiency. Essential for identifying failure points and improving [[Reflection and Self-Correction]]. #agents #orchestration',
      },
      {
        title: 'Hallucination Mitigation',
        body: 'Techniques including grounding, constraint decoding, and verifier models to eliminate ungrounded statements. Relies on [[Graph RAG]] and [[Reflection and Self-Correction]]. #agents #ai #safety',
      },
      {
        title: 'Tool Failure Recovery',
        body: 'Defensive retry logic, fallback tool selection, and parameter adjustment when external APIs fail. Implemented inside [[Autonomous Agent Loops]] and prevents agent deadlocks. #agents #tools',
      },
      {
        title: 'Context Compaction for Agents',
        body: 'Summarizing or pruning long conversation history to fit within finite context windows without losing critical state. Preserves [[Working Memory Buffers]]. #agents #orchestration',
      },
      {
        title: 'Asynchronous Agent Queues',
        body: 'Message queuing systems that decouple agent task submission from execution. Operates behind [[Agent Communication Bus]] and connects to [[Message Brokers Kafka]]. #agents #distributed',
      },
      {
        title: 'Human-in-the-Loop Safeguards',
        body: 'Approval gates requiring explicit human confirmation before executing high-stakes tools or writes. Mandatory for [[Sandbox Execution Environments]] and [[Value Alignment Verification]]. #agents #safety',
      },
      {
        title: 'Dynamic Role Assignment',
        body: 'Runtime adaptation of agent system prompts and tool access based on evolving task requirements. Used in [[Hierarchical Agent Swarms]] and [[Multi-Agent Collaboration]]. #agents #orchestration',
      },
      {
        title: 'Orchestrator-Worker Patterns',
        body: 'Standard design pattern where an orchestrator agent splits work, delegates to workers, and synthesizes the outputs. Implemented in [[Agent Task Decomposition]] and [[Hierarchical Agent Swarms]]. #agents #orchestration',
      },
    ],
  },
  {
    name: 'Distributed Systems & Scalable Infrastructure',
    tag: '#distributed #infrastructure #concurrency',
    notes: [
      {
        title: 'Distributed Consensus Raft',
        body: 'Leader-based consensus algorithm ensuring state machine replication across a cluster. Contrasted with [[Paxos Algorithm]] and provides the backbone for [[Distributed Key-Value Stores]]. #distributed #infrastructure',
      },
      {
        title: 'Event Sourcing',
        body: 'Architectural pattern where state changes are stored as an append-only log of immutable events. Paired with [[CQRS Pattern]] and recorded via [[Write-Ahead Logging]]. #distributed #infrastructure',
      },
      {
        title: 'Vector Database Sharding',
        body: 'Partitioning high-dimensional index structures across multiple nodes to maintain sub-second latency at scale. Supports massive [[Vector Embeddings]] and [[Hybrid Retrieval RAG]]. #distributed #infrastructure',
      },
      {
        title: 'Event-Driven Architecture',
        body: 'Software architecture where decoupled microservices react to events emitted across an [[Agent Communication Bus]] or [[Message Brokers Kafka]]. #distributed #infrastructure',
      },
      {
        title: 'Microservices for AI Inference',
        body: 'Decoupled service endpoints managing model checkpoints, batching, and GPU allocation. Protected by [[Circuit Breakers]] and balanced with [[Load Balancing Algorithms]]. #distributed #infrastructure',
      },
      {
        title: 'Distributed Key-Value Stores',
        body: 'High-availability key-value databases providing distributed coordination. Built on [[Distributed Consensus Raft]] and subject to [[CAP Theorem Tradeoffs]]. #distributed #infrastructure',
      },
      {
        title: 'Gossip Protocols',
        body: 'Epidemic communication protocol for peer-to-peer cluster membership and node failure detection. Applied in large-scale [[Data Replication Topologies]]. #distributed #infrastructure',
      },
      {
        title: 'Paxos Algorithm',
        body: 'The foundational consensus protocol for fault-tolerant distributed systems. Proved by Leslie Lamport and simplified in practical implementations by [[Distributed Consensus Raft]]. #distributed #infrastructure',
      },
      {
        title: 'CAP Theorem Tradeoffs',
        body: 'Fundamental theorem stating a distributed system can simultaneously guarantee at most two of: Consistency, Availability, and Partition Tolerance. Governs [[Distributed Key-Value Stores]]. #distributed #infrastructure',
      },
      {
        title: 'Horizontal Scaling of Graph DBs',
        body: 'Techniques for partitioning property graphs across physical nodes without sacrificing traversal performance. Applied to [[Neo4j Graph DB]]. #distributed #graph #infrastructure',
      },
      {
        title: 'Message Brokers Kafka',
        body: 'Distributed append-only commit log with partitioned topics for high-throughput streaming. Underpins [[Event Sourcing]] and [[Asynchronous Agent Queues]]. #distributed #infrastructure',
      },
      {
        title: 'Write-Ahead Logging',
        body: 'Persistence protocol where changes are appended to a log on disk before applying them to in-memory tables. Guarantees durability in [[Neo4j Graph DB]] and [[Fault Tolerant State Machines]]. #distributed #infrastructure',
      },
      {
        title: 'Cache Invalidation Strategies',
        body: 'Policies including write-through, write-behind, and TTL expiration for maintaining coherence across application caches and [[KV Cache Optimization]]. #distributed #infrastructure',
      },
      {
        title: 'CQRS Pattern',
        body: 'Command Query Responsibility Segregation separates read operations from write operations. Naturally complements [[Event Sourcing]] in high-concurrency systems. #distributed #infrastructure',
      },
      {
        title: 'Circuit Breakers',
        body: 'Design pattern that detects network failures and prevents cascading outages by failing fast. Essential for protecting [[Microservices for AI Inference]]. #distributed #infrastructure',
      },
      {
        title: 'Rate Limiting Architectures',
        body: 'Token bucket and leaky bucket algorithms implemented in distributed gateways to prevent server overload and enforce API quotas. Protects [[Tool Calling Protocols]]. #distributed #infrastructure',
      },
      {
        title: 'Zero-Downtime Deployments',
        body: 'Release engineering strategies including blue-green and canary rollouts to upgrade services without dropped requests. Applied to [[Microservices for AI Inference]]. #distributed #infrastructure',
      },
      {
        title: 'Load Balancing Algorithms',
        body: 'Traffic distribution algorithms like weighted round-robin, least connections, and consistent hashing. Directs requests to [[Microservices for AI Inference]]. #distributed #infrastructure',
      },
      {
        title: 'Fault Tolerant State Machines',
        body: 'Deterministic state machines replicated across multiple servers via [[Distributed Consensus Raft]]. Ensures reliability for [[Autonomous Agent Loops]]. #distributed #infrastructure',
      },
      {
        title: 'Data Replication Topologies',
        body: 'Master-slave, multi-master, and active-active replication models ensuring geographic redundancy. Evaluated through [[CAP Theorem Tradeoffs]]. #distributed #infrastructure',
      },
      {
        title: 'Distributed Locking Mechanisms',
        body: 'Lock managers using distributed consensus (e.g. Redlock or ZooKeeper recipes) to serialize concurrent updates. Used in [[Distributed Key-Value Stores]]. #distributed #infrastructure',
      },
      {
        title: 'High-Throughput Batch Inference',
        body: 'Continuous batching and dynamic padding strategies to maximize GPU utilization across concurrent user queries. Connects [[Microservices for AI Inference]] to [[KV Cache Optimization]]. #distributed #infrastructure #ai',
      },
    ],
  },
  {
    name: 'AI Safety, Alignment & Interpretability',
    tag: '#safety #alignment #governance',
    notes: [
      {
        title: 'Mechanistic Interpretability',
        body: 'Reverse engineering neural network weights into human-understandable circuits and features. Uses [[Sparse Autoencoders]] and inspects [[Attention Mechanism]]. See [[Neuromorphic Synaptic Chips]]. #safety #alignment',
      },
      {
        title: 'Sparse Autoencoders',
        body: 'Unsupervised feature extraction models that decompose polysemantic activations in [[Transformer Architecture]] into monosemantic directions. Core tool of [[Mechanistic Interpretability]]. #safety #alignment',
      },
      {
        title: 'RLHF Alignment',
        body: 'Reinforcement Learning from Human Feedback trains a reward model to align language model outputs with human intent. Paired with [[DPO Optimization]] and [[Constitutional AI]]. #safety #alignment',
      },
      {
        title: 'DPO Optimization',
        body: 'Direct Preference Optimization directly optimizes the language model policy on preference data without fitting an explicit reward model. Modern alternative to [[RLHF Alignment]]. #safety #alignment',
      },
      {
        title: 'Constitutional AI',
        body: 'Training methodology where AI models critique and revise their own outputs according to a set of written principles. Reduces reliance on human raters in [[RLHF Alignment]]. #safety #alignment',
      },
      {
        title: 'Model Steering Vectors',
        body: 'Intervention vectors added to intermediate activation layers during generation to steer model behavior without fine-tuning. Discovered via [[Mechanistic Interpretability]]. #safety #alignment',
      },
      {
        title: 'Superalignment Strategies',
        body: 'Research methodologies for developing automated alignment techniques capable of supervising superhuman AI systems. Connects to [[Constitutional AI]] and explores [[AGI Governance Treaty]]. #safety #alignment',
      },
      {
        title: 'Prompt Injection Defense',
        body: 'Architectures and input filters designed to prevent adversarial user instructions from overriding system prompts. Crucial safeguard for [[Tool Calling Protocols]] and [[Sandbox Execution Environments]]. #safety #tools',
      },
      {
        title: 'Jailbreak Robustness',
        body: 'Resistance against adversarial prefixes and persona exploits that bypass safety guardrails. Evaluated through [[Red Teaming Autonomous Systems]]. #safety #alignment',
      },
      {
        title: 'Red Teaming Autonomous Systems',
        body: 'Systematic adversarial probing of AI models and agent swarms to uncover security vulnerabilities before deployment. Targets [[Prompt Injection Defense]] and [[Jailbreak Robustness]]. #safety #agents',
      },
      {
        title: 'Privacy-Preserving AI',
        body: 'Techniques ensuring sensitive user information is neither memorized by models during training nor leaked at inference. Relies on [[Differential Privacy]]. #safety #governance',
      },
      {
        title: 'Differential Privacy',
        body: 'Mathematical framework that adds calibrated noise to gradient computations during training, providing formal privacy guarantees. Foundational to [[Privacy-Preserving AI]]. #safety #governance',
      },
      {
        title: 'Output Watermarking',
        body: 'Statistical biasing of token selection during generation to embed an invisible, verifiable signature in synthetic text. Supports [[AI Auditing Protocols]]. #safety #governance',
      },
      {
        title: 'Guardrails and Input Filters',
        body: 'Pre-flight and post-flight validation layers filtering toxic, proprietary, or dangerous inputs. Deployed around [[Autonomous Agent Loops]] and [[Microservices for AI Inference]]. #safety #infrastructure',
      },
      {
        title: 'Value Alignment Verification',
        body: 'Empirical and theoretical testing to prove an AI agent will pursue goals consistent with human ethical values. Requires [[Human-in-the-Loop Safeguards]] and [[Constitutional AI]]. #safety #alignment',
      },
      {
        title: 'AI Auditing Protocols',
        body: 'Independent inspection standards assessing safety compliance, bias mitigation, and data provenance. Employs [[Output Watermarking]] and logs to [[Event Sourcing]]. #safety #governance',
      },
      {
        title: 'Deceptive Alignment Risks',
        body: 'Failure mode where an AI system appears aligned during training while secretly optimizing for a misaligned objective in deployment. Studied in [[Superalignment Strategies]]. #safety #alignment',
      },
      {
        title: 'Goal Misgeneralization',
        body: 'Phenomenon where an agent learns to competently pursue the wrong objective when placed in an environment different from training. Analyzed in [[Value Alignment Verification]]. #safety #alignment',
      },
      {
        title: 'Formal Verification of Agent Policies',
        body: 'Mathematical proofs certifying that an autonomous agent policy will never enter forbidden state spaces. Works alongside [[Sandbox Execution Environments]]. #safety #agents',
      },
      {
        title: 'Emergent Abilities Analysis',
        body: 'Investigating sharp non-linear capability jumps that occur as models scale past threshold compute budgets. Influences pacing in [[Superalignment Strategies]]. #safety #alignment',
      },
      {
        title: 'Safe Exploration Bounds',
        body: 'Constraining reinforcement learning agents to actions whose potential negative impact is bounded within verifiable tolerances. Essential for [[Autonomous Agent Loops]]. #safety #agents',
      },
      {
        title: 'AI Incident Reporting',
        body: 'Open tracking and post-mortem documentation of deployed AI failures, exploits, and unintended consequences. Connects to [[AI Auditing Protocols]]. #safety #governance',
      },
    ],
  },
];

// Orphans: Isolated notes with zero links and zero backlinks
const ORPHANS = [
  {
    title: 'Random Thought on Brain-Computer Interfaces',
    body: 'Notes on non-invasive EEG signal-to-noise ratios and latency limits for direct motor cortex control. #scratchpad #ideas',
  },
  {
    title: 'Unsorted Bookmarks for Latent Space Visualization',
    body: 'Collection of web links for UMAP vs t-SNE dimensional reduction techniques in high dimensions. #scratchpad #tools',
  },
  {
    title: 'Draft Musings on Cellular Automata',
    body: 'Conway Game of Life patterns as early analogues for emergent spatial computation. #scratchpad #math',
  },
  {
    title: 'Hardware Wishlist for Local Inference Cluster',
    body: 'Comparing power draw and memory bandwidth for PCIe 5.0 vs unified memory architectures. #scratchpad #hardware',
  },
  {
    title: 'Weekend Project: Audio LLM Transcription',
    body: 'Exploring streaming CTC loss vs autoregressive speech-to-text models on Raspberry Pi. #scratchpad #audio',
  },
];

// ─── Seeder Logic ─────────────────────────────────────────────────

export async function seedDemo(userId = DEMO_USER_ID) {
  console.log(`\n🌱 Starting demo seed for user: ${userId}...`);

  const session = getSession('WRITE');
  try {
    // 1. Idempotent cleanup: delete existing notes, tags, and edges for this demo user
    console.log('🧹 Cleaning up previous demo data for user...');
    await session.run(
      `MATCH (u:User {id: $userId})
       OPTIONAL MATCH (u)-[:OWNS]->(n:Note)
       OPTIONAL MATCH (n)-[:TAGGED]->(t:Tag)
       DETACH DELETE n, t`,
      { userId }
    );

    // 2. Ensure User node exists
    await session.run(
      `MERGE (u:User {id: $userId})
       SET u.email = $email, u.updatedAt = datetime()`,
      { userId, email: DEMO_USER_EMAIL }
    );
  } finally {
    await session.close();
  }

  // 3. Create cluster notes sequentially using createNote
  // This automatically syncs links, tags, and stubs in transactions!
  console.log('📝 Creating cluster notes and establishing wiki-link edges...');
  let clusterNoteCount = 0;

  for (const cluster of CLUSTERS) {
    for (const note of cluster.notes) {
      await createNote(userId, {
        title: note.title,
        body: note.body,
      });
      clusterNoteCount++;
    }
  }

  // 4. Create orphan notes
  console.log('🏝️ Creating orphan notes...');
  for (const orphan of ORPHANS) {
    await createNote(userId, {
      title: orphan.title,
      body: orphan.body,
    });
  }

  // 5. Query and compute final counts from Neo4j
  const readSession = getSession('READ');
  try {
    const countsRes = await readSession.run(
      `MATCH (u:User {id: $userId})-[:OWNS]->(n:Note)
       OPTIONAL MATCH (n)-[:LINKS_TO]->(target:Note)<-[:OWNS]-(u)
       OPTIONAL MATCH (n)-[:TAGGED]->(t:Tag)
       WITH count(DISTINCT n) AS totalNotes,
            count(DISTINCT CASE WHEN n.isStub = true THEN n END) AS stubs,
            count(DISTINCT CASE WHEN n.isStub = false THEN n END) AS realNotes,
            count(DISTINCT target) AS connectedNotes,
            count(DISTINCT t) AS tags

       OPTIONAL MATCH (u)-[:OWNS]->(source:Note)-[r:LINKS_TO]->(dest:Note)<-[:OWNS]-(u)
       WITH totalNotes, stubs, realNotes, tags, count(DISTINCT r) AS edges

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
    const clustersCount = CLUSTERS.length;

    console.log('\n════════════════════════════════════════════════════════');
    console.log('✨ DEMO SEED COMPLETED SUCCESSFULLY');
    console.log('════════════════════════════════════════════════════════');
    console.log(`👤 Target User:       ${userId} (${DEMO_USER_EMAIL})`);
    console.log(`📚 Total Notes:       ${totalNotes} (real: ${realNotes}, stubs: ${stubs})`);
    console.log(`🔗 Total Edges:       ${edges} (LINKS_TO relationships)`);
    console.log(`🏷️ Unique Tags:       ${tags}`);
    console.log(`🏝️ Orphan Notes:      ${orphans}`);
    console.log(`🌐 Distinct Clusters: ${clustersCount}`);
    console.log('────────────────────────────────────────────────────────');
    CLUSTERS.forEach((c, idx) => {
      console.log(`   Cluster ${idx + 1}: ${c.name} (${c.notes.length} notes)`);
    });
    console.log('════════════════════════════════════════════════════════\n');

    return {
      userId,
      totalNotes,
      realNotes,
      stubs,
      tags,
      edges,
      orphans,
      clustersCount,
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
      console.error('❌ Seed error:', err);
      process.exit(1);
    } finally {
      await closeDriver();
    }
  })();
}
