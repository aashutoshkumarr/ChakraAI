from __future__ import annotations

import re

# Rich CS, LLM, RAG, Fine-Tuning, Agents, Systems & Cloud Knowledge Base.
# Each entry provides an accurate plain-text technical explanation plus a follow-up interview probe.
KNOWLEDGE_ENCYCLOPEDIA: list[dict] = [
    {
        "id": "qlora_vs_lora",
        "title": "LoRA and QLoRA Fine-Tuning",
        "patterns": [r"\bqlora\b", r"\blora\b", r"low[- ]?rank adapt", r"peft"],
        "explanation": (
            "LoRA freezes the base transformer weights and injects small trainable rank-decomposition matrices (A and B) "
            "into attention and MLP projections, shrinking trainable parameters by over 95 percent. QLoRA goes further by "
            "quantizing the frozen base model to 4-bit NormalFloat (NF4) with double quantization and paged optimizers while "
            "running forward and backward passes through 16-bit LoRA adapters, cutting VRAM requirements dramatically so a "
            "70B model can be tuned on a single high-memory GPU."
        ),
        "probe": "When choosing LoRA rank r and alpha, how do you prevent overfitting on a narrow domain dataset while keeping general reasoning intact?",
    },
    {
        "id": "rag_vs_finetuning",
        "title": "RAG vs Prompting vs Fine-Tuning",
        "patterns": [r"\brag\b.*\bfine[- ]?tun", r"\bfine[- ]?tun.*\brag\b", r"when (?:to )?use rag", r"rag vs"],
        "explanation": (
            "RAG is best when facts change frequently, need citations, or require per-tenant permissions because knowledge "
            "lives in an external updatable index rather than static weights. Fine-tuning teaches the model style, domain formatting, "
            "specialized reasoning patterns, or compact classifier behavior without stuffing huge prompts, and production systems "
            "often combine a fine-tuned domain model with live RAG grounding."
        ),
        "probe": "If your team already sees 15 percent hallucinations in RAG outputs, how would you diagnose whether the bottleneck is retrieval recall or generator faithfulness before reaching for fine-tuning?",
    },
    {
        "id": "hybrid_rag_rrf",
        "title": "Hybrid RAG, BM25, RRF and Reranking",
        "patterns": [r"\bhybrid retrieval\b", r"\bbm25\b", r"\brrf\b", r"reciprocal rank", r"\brerank", r"\bhyde\b", r"\bgraphrag\b"],
        "explanation": (
            "Hybrid retrieval combines sparse lexical search (BM25) for exact IDs, acronyms, error codes, and rare proper nouns "
            "with dense bi-encoder vector embeddings for semantic synonyms. Reciprocal Rank Fusion merges both ranked lists cleanly "
            "without brittle score normalization, and a cross-encoder or late-interaction reranker scores the top 30 to 50 fused chunks "
            "jointly against the query before passing the top few chunks to the LLM."
        ),
        "probe": "How would you decide chunk size, parent-child overlap, and reranker candidate cutoffs while keeping end-to-end latency under 1.2 seconds?",
    },
    {
        "id": "kv_cache_paged_attention",
        "title": "KV Cache, PagedAttention and Speculative Decoding",
        "patterns": [r"\bkv[- ]?cache", r"paged ?attention", r"\bvllm\b", r"speculative decod", r"\bttft\b", r"continuous batch", r"\bgqa\b", r"\bmqa\b"],
        "explanation": (
            "During autoregressive decoding, the KV cache stores previously computed key and value tensors across layers so each "
            "new token avoids recomputing the full prefix, turning generation from O(n^2) to O(n) per token at the cost of VRAM. "
            "PagedAttention in engines like vLLM stores KV blocks in non-contiguous virtual pages with prefix sharing across requests, "
            "while Grouped-Query Attention shrinks KV memory bandwidth and speculative decoding verifies multiple draft tokens in one target pass."
        ),
        "probe": "For long multi-turn interviews or 32k prompts, how do you balance prefix KV cache hit rates against GPU memory pressure and tail latency?",
    },
    {
        "id": "dpo_rlhf_sft",
        "title": "Post-Training Alignment: SFT, DPO, RLHF and GRPO",
        "patterns": [r"\bdpo\b", r"\brlhf\b", r"\bppo\b", r"\bgrpo\b", r"\bsft\b", r"direct preference", r"catastrophic forgetting", r"alignment"],
        "explanation": (
            "Supervised Fine-Tuning teaches target demonstrations via cross-entropy loss, while preference alignment uses chosen versus "
            "rejected response pairs. DPO optimizes the policy directly from preference pairs against a frozen reference model using a simple "
            "classification-like objective without training a separate reward model or unstable PPO loops, while KL regularization and mixed replay "
            "data prevent policy collapse and catastrophic forgetting."
        ),
        "probe": "How do you curate high-signal preference pairs and verify offline that alignment improved helpfulness rather than reward-hacking verbosity?",
    },
    {
        "id": "quantization_serving",
        "title": "LLM Quantization (FP8, INT8, AWQ, GPTQ)",
        "patterns": [r"\bquantiz", r"\bawq\b", r"\bgptq\b", r"\bfp8\b", r"\bint4\b", r"\bint8\b", r"\bgguf\b"],
        "explanation": (
            "Autoregressive token generation is usually memory-bandwidth bound rather than compute bound, so compressing weights from BF16 "
            "to FP8 or INT4 cuts VRAM footprint and boosts tokens per second significantly. Activation-aware quantization (AWQ) protects the small "
            "fraction of salient weight channels identified from calibration activations so 4-bit serving retains near-BF16 quality."
        ),
        "probe": "Which benchmark slices would you run before promoting an AWQ 4-bit quantized checkpoint over BF16 for structured JSON tool calling?",
    },
    {
        "id": "llm_evals_ragas",
        "title": "LLM Evaluations, Faithfulness and LLM-as-a-Judge",
        "patterns": [r"\bevals?\b", r"\bragas\b", r"llm[- ]as[- ]a[- ]judge", r"\bfaithfulness\b", r"hallucinat", r"groundedness"],
        "explanation": (
            "Production LLM evals separate retrieval metrics (Context Recall, MRR, NDCG) from generation metrics (Faithfulness to retrieved context, "
            "Answer Relevance, schema compliance, and latency/cost). Strong teams run deterministic unit assertions on tool schemas alongside calibrated "
            "pairwise or rubric-based LLM-as-a-judge checks calibrated against human-labeled golden sets in CI."
        ),
        "probe": "How do you reduce position bias and self-preference bias when calibrating an LLM judge against human reviewers?",
    },
    {
        "id": "agents_mcp_tool_use",
        "title": "AI Agents, Tool Calling, MCP and Guardrails",
        "patterns": [r"\breact\b", r"\bmcp\b", r"tool call", r"function call", r"prompt injection", r"\bguardrail", r"agent loop"],
        "explanation": (
            "Reliable agents treat model outputs as untrusted plans rather than direct authority: every tool call goes through strict JSON schema validation, "
            "least-privilege server-side authorization, idempotency keys for state-changing mutations, step budgets to halt infinite loops, and clear isolation "
            "between system instructions and untrusted retrieved content to mitigate indirect prompt injection."
        ),
        "probe": "Suppose an agent reads an untrusted web page or PDF containing hidden instructions to exfiltrate workspace tokens. Where in your architecture is that blocked?",
    },
    {
        "id": "embeddings_vector_db",
        "title": "Embeddings, HNSW and Vector Databases",
        "patterns": [r"\bhnsw\b", r"\bivfflat\b", r"\bpgvector\b", r"\bfass\b", r"\bfaiss\b", r"vector db", r"vector index", r"\bembedding"],
        "explanation": (
            "Dense embeddings map text semantics into vectors indexed with approximate nearest neighbor graphs like HNSW, which achieves sub-10ms "
            "high-recall lookup via hierarchical navigable small-world layers. A frequent production trap is combining HNSW with strict metadata or tenant ACL "
            "filters, where post-filtering collapses recall and requires pre-filtered iterative graph traversal or per-tenant partitions."
        ),
        "probe": "Between HNSW memory overhead and IVFFlat inverted lists in pgvector, what corpus size or filter selectivity pushes you toward iterative pre-filtering or dedicated vector storage?",
    },
    {
        "id": "transformers_attention",
        "title": "Transformer Architecture, Attention and RoPE",
        "patterns": [r"\bself[- ]?attention\b", r"\brope\b", r"rotary position", r"\bsoftmax\b", r"\btransformer", r"context length", r"flash ?attention"],
        "explanation": (
            "Scaled dot-product attention computes relevance weights via softmax(QK^T / sqrt(d_k)) multiplied by V, while Rotary Position Embeddings (RoPE) "
            "encode relative token distances cleanly in attention space and FlashAttention tiles the computation in fast GPU SRAM to eliminate O(N^2) HBM memory materialization."
        ),
        "probe": "Why does naively extrapolating RoPE beyond its training context length degrade recall, and how do YaRN or NTK-aware scaling mitigate it?",
    },
    {
        "id": "redis_caching_stampede",
        "title": "Distributed Caching and Stampede Prevention",
        "patterns": [r"cache stampede", r"thundering herd", r"write[- ]through", r"write[- ]behind", r"\bttl\b", r"\bredis\b"],
        "explanation": (
            "A cache stampede happens when a hot key expires and hundreds of concurrent requests miss simultaneously and hammer the primary database. "
            "You prevent it cleanly using request coalescing (singleflight locks), staggered TTL jitter, background refresh ahead (probabilistic early expiration), "
            "or serving stale-while-revalidate values while one worker refreshes asynchronously."
        ),
        "probe": "Between write-through and cache-aside with explicit invalidation, which pattern best prevents stale reads during rapid concurrent updates?",
    },
    {
        "id": "db_indexes_isolation",
        "title": "Database Indexing, MVCC and Isolation Levels",
        "patterns": [r"isolation level", r"mvcc", r"b[- ]?tree", r"explain analyze", r"n\+1", r"serializable", r"deadlock"],
        "explanation": (
            "Relational engines like PostgreSQL use MVCC so readers never block writers, backed by composite B-Tree indexes ordered by equality columns first "
            "and range columns second. High isolation like Serializable prevents subtle write-skew anomalies in financial ledgers, paired with EXPLAIN ANALYZE to eliminate sequential scans and N+1 loops."
        ),
        "probe": "Under heavy concurrent balance updates, why does Read Committed risk lost anomalies without SELECT FOR UPDATE or Serializable retry handling?",
    },
    {
        "id": "kafka_outbox_idempotency",
        "title": "Transactional Outbox, Kafka and Idempotency",
        "patterns": [r"\boutbox\b", r"\bsaga\b", r"idempoten", r"dead[- ]letter", r"\bdlq\b", r"\bkafka\b"],
        "explanation": (
            "To update a database and publish a Kafka event atomically without two-phase commit bottlenecks, services write the business mutation and an outbox event "
            "row in the exact same local ACID transaction, then relay it via polling or CDC. Downstream consumers enforce idempotency keys and isolate poison messages in dead-letter queues."
        ),
        "probe": "When a consumer crashes right after updating its local state but before committing the Kafka offset, how does idempotency keep side effects exactly-once effectively?",
    },
    {
        "id": "webrtc_websocket_realtime",
        "title": "WebRTC vs WebSockets and Real-Time Voice Media",
        "patterns": [r"\bwebrtc\b", r"\bwebsocket\b", r"\bturn\b", r"\bstun\b", r"audioworklet", r"barge[- ]?in"],
        "explanation": (
            "Real-time voice apps split transport cleanly: WebRTC carries low-latency SRTP/UDP audio and video peer-to-peer or via SFUs (using ICE/STUN/TURN for NAT traversal), "
            "while WebSockets handle reliable control signals, partial STT captions, interruption tokens, and state transitions. Browser AudioWorklets capture PCM frames off the UI main thread with sub-20ms jitter."
        ),
        "probe": "In a voice agent pipeline, how do you stop queued TTS audio chunks cleanly within 50ms when the user starts speaking mid-sentence?",
    },
    {
        "id": "k8s_sre_rollout",
        "title": "Kubernetes Scaling, Graceful Shutdown and Canary Rollouts",
        "patterns": [r"oomkilled", r"\bhpa\b", r"readiness probe", r"canary", r"blue[- ]?green", r"sigterm", r"error budget", r"\bslo\b"],
        "explanation": (
            "Preventing 502s during deployments or traffic spikes requires separate liveness and readiness probes, a preStop drain hook so pods stop receiving new traffic from load balancers before closing in-flight requests on SIGTERM, "
            "and progressive canary rollouts gated on p99 latency and error-budget burn rates."
        ),
        "probe": "Why can setting aggressive liveness probes trigger cascading restarts across a cluster during a brief downstream GC or database pause?",
    },
    {
        "id": "moe_sparse_routing",
        "title": "Mixture of Experts (MoE) and Sparse Routing",
        "patterns": [r"\bmoe\b", r"mixture of experts", r"sparse routing", r"router loss", r"load balancing loss"],
        "explanation": (
            "Mixture of Experts replaces dense feed-forward layers with multiple smaller expert MLPs plus a learned gating router that activates only top-k experts per token (for example 2 out of 8). "
            "This decouples total knowledge capacity from per-token FLOPs so inference stays fast while training relies on auxiliary load-balancing loss to prevent routing collapse onto a single expert."
        ),
        "probe": "When serving an MoE model across multiple GPUs, why do all-to-all token routing communication overheads spike at small batch sizes compared to dense models?",
    },
    {
        "id": "constrained_structured_outputs",
        "title": "Structured Outputs and Constrained Decoding",
        "patterns": [r"constrained decod", r"structured output", r"json mode", r"json schema", r"\bfsm\b", r"grammar mask"],
        "explanation": (
            "Constrained decoding compiles a JSON Schema or regular expression into a finite-state machine that masks invalid vocabulary token logits to minus infinity at each decoding step. "
            "That guarantees syntactic schema compliance in one pass without retry loops, while preserving model reasoning quality if key order and concise schema fields are designed carefully."
        ),
        "probe": "How can over-constraining reasoning fields ahead of an answer reduce accuracy on complex tasks, and how does adding a scratchpad field before final enums solve it?",
    },
    {
        "id": "context_window_tokenization",
        "title": "Tokenization, Context Windows and Long-Context Recall",
        "patterns": [r"\btokeniz", r"\bbpe\b", r"lost in the middle", r"needle in a haystack", r"context window"],
        "explanation": (
            "Subword tokenizers like Byte-Pair Encoding split common words compactly while breaking rare identifiers and numbers into extra tokens that raise latency and cost. "
            "In long contexts, models suffer lost-in-the-middle attention decay where facts placed near the start or very end of prompts are recalled far more accurately than buried middle sections."
        ),
        "probe": "When feeding 20 retrieved RAG chunks into a prompt, how do you order them and prune redundant tokens to counteract lost-in-the-middle degradation?",
    },
    {
        "id": "rate_limiting_cap_theorem",
        "title": "Distributed Rate Limiting and Consistency (CAP Theorem)",
        "patterns": [r"\bcap theorem\b", r"rate limit", r"token bucket", r"sliding window", r"eventual consistency"],
        "explanation": (
            "Distributed rate limiters commonly run sliding-window logs or atomic Redis Lua token-bucket scripts so check-and-decrement executes in one non-blocking step. "
            "Under network partitions per CAP, edge gateways typically favor Availability over strict global linearizability by accepting small temporary drift via local burst caches synced asynchronously."
        ),
        "probe": "Between a single global Redis script and local per-pod quotas synchronized every 200ms, how do you balance accuracy against cross-region tail latency?",
    },
    {
        "id": "auth_jwt_owasp_security",
        "title": "JWT Rotation, OAuth and OWASP Application Security",
        "patterns": [r"\bjwt\b", r"\boauth\b", r"refresh token", r"\bcsrf\b", r"\bssrf\b", r"\bxss\b", r"\bcsp\b"],
        "explanation": (
            "Production auth pairs short-lived signed JWT access tokens with HTTP-only SameSite rotating refresh tokens tracked server-side so reuse immediately revokes the token family. "
            "At trust boundaries, strict allowlists block SSRF against cloud metadata IPs, CSP and sanitization defend against XSS, and every mutation verifies server-side ownership."
        ),
        "probe": "If an attacker replays a previously rotated refresh token, how should your auth service respond to protect the legitimate user session?",
    },
    {
        "id": "experimentation_data_leakage",
        "title": "ML Feature Leakage, Imbalanced Metrics and A/B Testing",
        "patterns": [r"feature leakage", r"data leakage", r"target leakage", r"pr[- ]?auc", r"simpson", r"peeking", r"p[- ]?value"],
        "explanation": (
            "Target leakage sneaks future post-event signals or full-dataset scaler statistics into training features, making offline metrics look artificially near 100 percent while failing completely online. "
            "For rare events under 2 percent prevalence, Precision-Recall AUC and calibrated expected calibration error reflect real model utility far better than raw accuracy."
        ),
        "probe": "During an online A/B test, why does stopping as soon as p falls below 0.05 inflate false positives, and how do sequential tests or fixed horizons avoid it?",
    },
]


EXTENDED_AI_QUESTIONS: list[tuple[str, str]] = [
    (
        "RAG & Hybrid Retrieval",
        "Suppose you are building an enterprise RAG assistant over 5 million technical docs with strict tenant permissions and users report stale or hallucinated answers. How would you design chunking, hybrid BM25 plus dense retrieval, RRF fusion, and cross-encoder reranking?",
    ),
    (
        "KV Cache & Inference Latency",
        "Time-to-first-token spikes past two seconds and GPU memory fragments during long multi-turn sessions. How do you optimize serving using prefix KV caching, PagedAttention continuous batching, GQA, and speculative decoding?",
    ),
    (
        "Fine-Tuning, LoRA & Alignment",
        "Walk me through deciding between RAG, prompt optimization, QLoRA supervised fine-tuning, and DPO alignment when customizing a domain model—and how you avoid catastrophic forgetting.",
    ),
    (
        "LLM Evals & Guardrails",
        "How do you design an automated evaluation pipeline in CI before promoting prompt or model updates—measuring retrieval recall, faithfulness, structured tool accuracy, and defense against indirect prompt injection?",
    ),
    (
        "Agent Tool Orchestration & MCP",
        "When an AI agent invokes external APIs or writes to a database via tool calls, how do you enforce schema validation, idempotency keys, step budgets, and least-privilege access controls?",
    ),
    (
        "Quantization & Cost Engineering",
        "Explain the accuracy, throughput, and VRAM trade-offs between BF16, FP8, and 4-bit AWQ or GPTQ quantization, and how you verify no regression on complex reasoning or JSON tool calling.",
    ),
    (
        "Vector Search & HNSW Scaling",
        "You have 50 million embeddings and every query must filter by workspace ACL and recency. How do HNSW parameters, pre-filtering versus post-filtering, and incremental document updates affect recall and p99 latency?",
    ),
    (
        "Structured Outputs & Streaming UX",
        "When an application streams tokens directly to users while also triggering UI cards or database writes from structured fields, how do constrained decoding and streaming parsers eliminate malformed JSON failures?",
    ),
]


EXTENDED_CONCEPT_PROBES: list[tuple[str, str, str]] = [
    (
        r"\b(qlora|lora|peft|adapter|rank|alpha)\b",
        "LoRA & QLoRA Adaptation",
        "Since you brought up LoRA/QLoRA: how did you pick rank r, target modules, and learning rate, and how did you verify the base model did not suffer catastrophic forgetting on out-of-domain tasks?",
    ),
    (
        r"\b(dpo|rlhf|ppo|grpo|sft|preference|reward model|kl)\b",
        "Post-Training Alignment",
        "Touching on alignment and SFT/DPO: how did you construct rejected preference negatives and guard against verbosity bias or reward hacking?",
    ),
    (
        r"\b(rrf|reciprocal rank|rerank|cross[- ]?encoder|colbert|hyde|chunking|chunk)\b",
        "Retrieval Fusion & Reranking",
        "On that retrieval pipeline: what chunk sizing and RRF fusion weights worked best, and how much latency budget did cross-encoder reranking add on the p99 path?",
    ),
    (
        r"\b(kv cache|pagedattention|vllm|speculative|ttft|tpot|continuous batch|flashattention|rope)\b",
        "LLM Inference & Serving",
        "Focusing on inference optimization: how did KV prefix caching or continuous batching change your TTFT and tokens-per-second utilization under burst concurrency?",
    ),
    (
        r"\b(quantiz|awq|gptq|fp8|int4|int8|gguf)\b",
        "Model Quantization",
        "Good call on quantization. Which golden eval regressions or perplexity thresholds do you gate before deploying a 4-bit or FP8 checkpoint over BF16?",
    ),
    (
        r"\b(agent|react|tool call|function call|mcp|constrained decod|structured output)\b",
        "Agentic Tool Orchestration",
        "Inside that agentic loop: how do you enforce tool schema constraints, bound retries against infinite loops, and ensure state-mutating calls remain idempotent?",
    ),
    (
        r"\b(prompt injection|ragas|llm[- ]as[- ]a[- ]judge|golden set)\b",
        "LLM Safety & Evals",
        "On safety and automated evals: how do you prevent untrusted retrieved documents from hijacking tool execution, and how do you calibrate judge scores against human labels?",
    ),
    (
        r"\b(hnsw|ivfflat|hybrid search|acl|metadata filter)\b",
        "Vector Indexing & ACLs",
        "Thinking about vector indexing: how do you enforce tenant metadata or ACL filters cleanly alongside HNSW so strict filters do not collapse top-k recall?",
    ),
    (
        r"\b(figma|wireframe|prototype|usability|design system|design token|heuristic|cognitive load|journey map|user flow)\b",
        "UI/UX & Design Systems",
        "On the UX and design-system side: how did you test usability friction with real users, enforce design tokens with engineering, and verify WCAG contrast and keyboard accessibility?",
    ),
    (
        r"\b(funnel|cohort|churn|ltv|cac|attribution|kpi|north star|segmentation|p[- ]?value|confidence interval|retention curve)\b",
        "Product & Business Analytics",
        "Digging into that analytical approach: how do you separate correlation from causation, control for seasonality or Simpson's paradox, and define guardrail KPIs for leadership?",
    ),
    (
        r"\b(1:1|one[- ]on[- ]one|coaching|okr|roadmap|delegat|performance review|post[- ]?mortem|tech debt|hiring bar|team topology)\b",
        "Engineering Management & Leadership",
        "From a managerial lens: how do you balance delivery pressure with engineer growth and sustainable pace, and measure whether your coaching or process change actually worked?",
    ),
    (
        r"\b(test pyramid|flaky|regression|contract test|load test|k6|locust|chaos testing|smoke test)\b",
        "Quality Engineering & Automation",
        "On quality and test automation: how do you quarantine and eliminate flaky tests, speed up CI feedback under 10 minutes, and balance fast API contract tests with end-to-end flows?",
    ),
]


EXTRA_ROLE_QUESTION_BANKS: dict[str, list[tuple[str, str]]] = {
    "ui_ux_design": [
        (
            "End-to-End User Flow & Information Architecture",
            "Suppose enterprise users drop off midway through a multi-step onboarding and configuration workflow. How do you audit cognitive load, run qualitative usability sessions, and redesign the information architecture?",
        ),
        (
            "Design Systems & Engineering Handoff",
            "Walk me through building or scaling a component library with semantic design tokens across web and mobile—how do you govern variants, accessibility states, and dark mode without slowing product teams down?",
        ),
        (
            "Designing Trust in AI Interfaces",
            "When designing an AI voice assistant or copilot whose answers can be uncertain or slow, what affordances—loading skeletons, citations, inline editability, and undo flows—make users feel in control?",
        ),
        (
            "Accessibility & Inclusive Design",
            "How do you design keyboard navigation, screen-reader landmarks, color contrast, and responsive high-density data tables so complex workflows remain usable on low-vision or touch devices?",
        ),
    ],
    "business_data_analyst": [
        (
            "Funnel Drop-Off & Root-Cause Diagnosis",
            "Weekly paid sign-ups drop 18 percent overnight while landing-page traffic looks normal. Walk me step by step through how you slice segments, inspect event telemetry and SQL funnels, and pinpoint the root cause.",
        ),
        (
            "Cohort Retention & Attribution Modeling",
            "How do you build cohort retention curves, measure LTV versus CAC honestly, and handle noisy multi-touch marketing attribution without over-crediting last-click channels?",
        ),
        (
            "Executive KPI Storytelling & Single Source of Truth",
            "Sales, Finance, and Product show three different active-user numbers in a board prep meeting. How do you align definitions in SQL or dbt models and build a clear executive dashboard?",
        ),
        (
            "Experimentation & Analytical Pitfalls",
            "Explain a situation where an aggregate conversion metric improved while every individual segment went down—how do you check for Simpson's paradox, bots, and statistical power?",
        ),
    ],
    "engineering_manager": [
        (
            "People Growth & Difficult Coaching",
            "Tell me about a high-potential engineer whose performance dipped or who struggled with cross-team collaboration. How did you structure direct feedback, measurable milestones, and fair accountability?",
        ),
        (
            "Roadmap Alignment & Managing Up",
            "Leadership asks your team to ship an ambitious flagship launch in half the realistic timeline. How do you negotiate scope, surface technical risks credibly, and protect team morale?",
        ),
        (
            "Technical Strategy, Tech Debt & Reliability",
            "How do you carve out concrete capacity for architecture debt and reliability alongside urgent product features using SLOs, incident trends, and ROI framing?",
        ),
        (
            "Hiring Calibration & Scaling Teams",
            "As a team grows from 6 to 25 engineers, which rituals, ownership boundaries, and structured interview rubrics prevent coordination bottlenecks and keep the engineering bar high?",
        ),
    ],
    "qa_automation": [
        (
            "Test Pyramid & Eliminating Flaky E2E Suites",
            "Your Playwright or Cypress suite takes 45 minutes and fails randomly 20 percent of the time, causing developers to ignore CI. How do you stabilize it and shift coverage cleanly to contract and integration layers?",
        ),
        (
            "Load, Stress & Fault-Injection Testing",
            "How would you design a load and resilience test plan with k6 or Locust before a 10x traffic event, specifically watching database connection pools, WebSockets, and graceful degradation?",
        ),
        (
            "Zero-Regression Release Gates",
            "What combination of API schema contract checks, seeded synthetic data, canary monitors, and rollback triggers ensures fast continuous deployment without shipping critical bugs?",
        ),
    ],
}


def lookup_knowledge_entry(query: str) -> dict | None:
    """Return the closest matching technical knowledge encyclopedia entry for a candidate/user question."""
    lower = query.lower().strip()
    if not lower:
        return None
    best_entry: dict | None = None
    best_score = 0
    for entry in KNOWLEDGE_ENCYCLOPEDIA:
        score = 0
        for pat in entry["patterns"]:
            if re.search(pat, lower):
                score += 1
        if score > best_score:
            best_score = score
            best_entry = entry
    return best_entry if best_score > 0 else None


def analyze_code_submission(raw_text: str) -> str:
    """Analyze a candidate's submitted code, SQL, or architecture sketch and craft an insightful code-review follow-up."""
    lower = raw_text.lower()
    observations: list[str] = []
    probes: list[str] = []

    if re.search(r"f[\"']select\b|\+\s*user|eval\(|exec\(", lower):
        return (
            "Before we check performance, notice a critical security bug in that snippet: building SQL strings dynamically or evaluating input opens injection risks. "
            "How would you rewrite this using parameterized queries and strict allowlist validation?"
        )

    if re.search(r"\bfloat\s*\(", lower) and any(k in lower for k in ("price", "amount", "balance", "money", "payment", "ledger")):
        return (
            "Watch out for precision drift in financial math: converting money or ledger balances with binary float can introduce rounding errors. "
            "Why should we use integer minor units or fixed Decimal precision here?"
        )

    # Detect nested loops -> O(n^2) quadratic complexity
    for_matches = len(re.findall(r"\b(for|while)\b", lower))
    if for_matches >= 2:
        observations.append("Your nested loop structure runs in O(n^2) quadratic time in the worst case.")
        probes.append("Could you optimize that down to O(n) using a hash map, set, or two-pointer scan, and what auxiliary memory does that trade off?")

    # Detect async/network calls inside loops -> N+1 latency
    if re.search(r"\bfor\b[\s\S]{0,140}\b(await|fetch|requests\.|select\b)", lower):
        observations.append("Calling an async query or I/O operation sequentially inside a loop risks N+1 latency bottlenecks.")
        probes.append("How would you batch those calls or bound concurrency with asyncio.gather, connection pooling, and per-call timeouts?")

    # SQL patterns
    if re.search(r"\bselect\s+\*", lower):
        observations.append("Using SELECT * pulls unnecessary columns and can defeat covering indexes.")
        probes.append("Which explicit columns, composite index order, and pagination cursor would you use so EXPLAIN ANALYZE stays fast on 10M+ rows?")
    elif re.search(r"\b(select|join|group by|create index)\b", lower):
        observations.append("Clean SQL structure targeting filtered relational records.")
        probes.append("If this query ran during peak write traffic, how would your composite index selectivity and transaction isolation hold up?")

    # Hash maps / caching / async primitives
    if not probes and any(k in lower for k in ("dict(", "set(", "map(", "redis", "cache", "unordered_map", "{}")):
        observations.append("Good choice leveraging hash-based O(1) average lookup.")
        probes.append("How does your solution handle hash collisions or memory eviction if the keyspace grows 100x, plus empty or duplicate inputs?")

    if not probes:
        observations.append("Thanks for writing that out cleanly.")
        probes.append("What is the worst-case time and auxiliary space complexity of this implementation, and which edge case could still trip it up?")

    return f"{observations[0]} {probes[0]}"
