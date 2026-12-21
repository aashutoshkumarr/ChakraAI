from __future__ import annotations

import re

from .domain_knowledge import (
    EXTENDED_AI_QUESTIONS,
    EXTENDED_CONCEPT_PROBES,
    EXTRA_ROLE_QUESTION_BANKS,
    KNOWLEDGE_ENCYCLOPEDIA,
    lookup_knowledge_entry,
)

# Curated multi-domain interview questions across roles and round types.
# Each entry is (topic_name, question_text).
ROLE_QUESTION_BANKS: dict[str, list[tuple[str, str]]] = {
    "ai_engineer": EXTENDED_AI_QUESTIONS,
    "forward_deployed": [
        (
            "Customer Scoping & Ambiguity",
            "An enterprise customer asks you to integrate an AI workflow into a legacy ERP system with incomplete docs and a two-week pilot deadline. How do you scope the MVP, align stakeholders, and avoid over-engineering?",
        ),
        (
            "Production Integration & Webhooks",
            "How would you design a resilient bidirectional sync between our platform and a customer's flaky on-prem API, handling rate limits, partial failures, schema drift, and auditability?",
        ),
        (
            "Customer-Specific vs Platform Code",
            "When a flagship customer asks for custom logic during deployment, how do you decide what belongs in reusable core product abstractions versus isolated customer configuration?",
        ),
        (
            "Security & Tenant Isolation",
            "A regulated customer insists on strict PII redaction, tenant isolation, and auditable access logs before go-live. Walk through your technical checklist to unblock deployment safely.",
        ),
        (
            "Post-Launch Adoption & Telemetry",
            "Once an integration goes live, which telemetry, error budgets, and user-behavior signals do you track to prove ROI and convert the pilot into an expansion?",
        ),
    ],
    "customer_experience": [
        (
            "Systematic Workflow Debugging",
            "A key customer reports that an AI-assisted workflow intermittently fails only on Monday mornings with no obvious UI error. Walk me through how you isolate the root cause across frontend logs, API traces, and backend state.",
        ),
        (
            "High-Severity Incident Triage",
            "You receive three simultaneous escalations: a billing webhook mismatch, a slow search query for one tenant, and a UI crash affecting everyone on Safari. How do you prioritize, communicate, and resolve?",
        ),
        (
            "Turning Support Into Engineering Fixes",
            "Tell me how you transform a recurring customer friction point into a permanent engineering fix—from writing a minimal reproduction and regression test to updating observability alerts.",
        ),
        (
            "Empathy & Clear Technical RCA",
            "Suppose a bug caused a customer's automated pipeline to stall for three hours. How do you structure both the immediate workaround and the honest post-mortem communication?",
        ),
        (
            "AI Edge-Case Troubleshooting",
            "When a customer complains that an AI assistant gave confident wrong answers on their account data, how do you inspect retrieval context, model confidence, and prompt state to fix it?",
        ),
    ],
    "ai_product": [
        (
            "AI Feature Prioritization & ROI",
            "How do you decide whether a user problem truly warrants a generative AI solution versus deterministic rules or better UX, and what North Star metric would prove it succeeded?",
        ),
        (
            "Accuracy, Latency & Cost Trade-Offs",
            "Your engineering team can reach 95% accuracy with a 4-second frontier model or 86% accuracy in 600 milliseconds at one-fifth the cost. How do you frame that product decision and ship safely?",
        ),
        (
            "Designing Trust & HITL UX",
            "AI outputs are probabilistic. How do you design citations, confidence indicators, undo flows, and escalation paths so users trust the product without blindly rubber-stamping errors?",
        ),
        (
            "Experimentation & Evals",
            "Before rolling out a major AI workflow redesign to 100% of users, how do you combine offline benchmark datasets with online shadow testing and cohort A/B experiments?",
        ),
        (
            "Go-to-Market & Adoption",
            "Suppose an AI copilot launches with high day-one curiosity but weak week-four retention. How do you diagnose activation friction and iterate with engineering and design?",
        ),
    ],
    "fullstack_backend": [
        (
            "End-to-End Request Lifecycle & Bottlenecks",
            "Walk me through what happens from the moment a user submits a heavy search or mutation in React until it commits in PostgreSQL—and where you check first if p99 latency degrades.",
        ),
        (
            "Database Indexing & Concurrency",
            "Explain how you diagnose a slow multi-table query, design composite indexes, and prevent race conditions or double-writes under concurrent API requests.",
        ),
        (
            "Caching & Invalidation",
            "If you introduce Redis in front of your database for high-read endpoints, how do you choose eviction policies, handle cache stampedes, and keep stale data from leaking?",
        ),
        (
            "Real-Time Streaming & State Sync",
            "When building real-time WebSocket or WebRTC features, how do you handle reconnect storms, out-of-order events, backpressure, and state reconciliation?",
        ),
        (
            "Testing, CI/CD & Rollbacks",
            "How do you structure unit, integration, and contract tests so a backend schema change can deploy safely with zero downtime?",
        ),
    ],
    "system_design": [
        (
            "Distributed Rate Limiter",
            "Let's design a distributed rate limiter handling 50,000 requests per second across multiple regions with low latency. Which algorithm and shared state store would you choose?",
        ),
        (
            "Notification & Event Fan-Out",
            "Design a multi-channel notification system supporting millions of users across WebSockets, push, and email with strict retry guarantees and deduplication.",
        ),
        (
            "Scaling Read & Write Paths",
            "Imagine write throughput jumps 20x overnight on your analytics ingestion pipeline. How do you partition queues, batch writes, and protect primary transactional databases?",
        ),
        (
            "High Availability & Failover",
            "If a primary region or cache cluster goes dark mid-traffic, how do your health checks, circuit breakers, and read replicas keep the core experience degraded gracefully instead of down?",
        ),
    ],
    "behavioral": [
        (
            "High-Stakes Disagreement",
            "Tell me about a time you strongly disagreed with a teammate or manager on architecture or product direction. How did you use evidence to resolve it, and what happened?",
        ),
        (
            "Ownership Under Pressure",
            "Describe a critical production outage or missed deadline you owned end to end. What did you fix immediately, and what systemic change prevented it from recurring?",
        ),
        (
            "Leading Through Ambiguity",
            "Walk me through a project where requirements were unclear or shifting every week. How did you create clarity for yourself and the team?",
        ),
        (
            "Mentorship & Cross-Team Impact",
            "Share an example where you unblocked another team or elevated engineering quality through tooling, code review culture, or documentation.",
        ),
    ],
    "data_ml_science": [
        (
            "Feature Leakage & Class Imbalance",
            "Suppose you are training a fraud or churn model where positives are under 1%. How do you prevent target leakage during feature engineering, split chronologically, and choose between PR-AUC, F1, and calibrated thresholds?",
        ),
        (
            "Data Pipelines & Incremental ETL",
            "Walk me through designing an idempotent daily and streaming ETL pipeline with Spark, dbt, or Airflow so backfills and late-arriving events never corrupt downstream warehouse tables.",
        ),
        (
            "SQL Window Functions & Query Tuning",
            "How would you write an efficient rolling 7-day active cohort query using SQL window functions and partition pruning when the event table holds billions of rows?",
        ),
        (
            "Online Experimentation & Power",
            "During an A/B test, novelty effects make day-2 metrics look great while week-2 retention stays flat. How do you compute sample power, prevent peeking, and catch heterogeneous treatment effects?",
        ),
        (
            "Model Drift & Monitoring",
            "Once a model ships to production, how do you detect covariate drift, concept drift, and silent upstream schema changes before business KPIs degrade?",
        ),
    ],
    "devops_sre_cloud": [
        (
            "Kubernetes Scaling & Pod Reliability",
            "Services start getting OOMKilled and 502s during sudden traffic spikes on Kubernetes. How do you tune requests vs limits, readiness probes, HPA signals, and graceful SIGTERM draining?",
        ),
        (
            "Zero-Downtime Releases & Rollbacks",
            "Walk me through running a backward-compatible database migration alongside a canary or blue-green deployment so you can roll back cleanly in under two minutes if error rates rise.",
        ),
        (
            "Infrastructure as Code & Secrets",
            "How do you structure Terraform modules across dev, staging, and prod with remote state locking, drift detection, and short-lived OIDC or KMS credentials instead of static keys?",
        ),
        (
            "Observability & Error Budgets",
            "How do you define meaningful golden signals, SLO error budgets, and distributed OpenTelemetry traces so on-call alerts catch real user pain without alert fatigue?",
        ),
    ],
    "security_appsec": [
        (
            "Authentication & Session Hardening",
            "Compare short-lived JWT access tokens with rotating refresh tokens versus server-side Redis sessions — how do you protect against XSS token theft, CSRF, and immediate revocation on compromise?",
        ),
        (
            "Injection, SSRF & Defense in Depth",
            "A feature lets users import webhooks and filter complex queries. How do you block SSRF against cloud metadata endpoints, SQL injection, and unsafe HTML rendering via CSP?",
        ),
        (
            "AI Security & Prompt Injection",
            "When an LLM agent reads untrusted PDFs, emails, or web pages and has access to tools, how do you enforce least privilege, strict JSON schemas, and server-side authorization checks?",
        ),
        (
            "Data Encryption & Multi-Tenant Isolation",
            "How do you design envelope encryption with KMS, row-level tenant isolation, and tamper-evident audit logs for regulated enterprise data?",
        ),
    ],
    "frontend_mobile": [
        (
            "Core Web Vitals & Rendering Performance",
            "A complex dashboard suffers slow interactions (INP) and layout shifts (CLS). How do you diagnose React reconciliation bottlenecks, memoization traps, virtualization, and bundle code-splitting?",
        ),
        (
            "Real-Time Media, AudioWorklet & Offline UX",
            "When building live WebRTC or AudioWorklet streaming experiences, how do you keep main-thread jank near zero, recover from transient disconnects, and surface clear states to the user?",
        ),
        (
            "State Management & Optimistic Updates",
            "How do you separate server cache state from ephemeral UI state, handle optimistic mutations cleanly, and roll back gracefully if an API request fails?",
        ),
        (
            "Accessibility & Cross-Device Resilience",
            "Walk through how you verify keyboard navigation, ARIA live regions for dynamic captions, focus trapping in dialogs, and responsive layouts across low-end mobile devices.",
        ),
    ],
    **EXTRA_ROLE_QUESTION_BANKS,
}

# Maps specific technical/product concepts mentioned in a candidate's answer
# to sharp, knowledgeable follow-up probes referencing what they just said.
CONCEPT_PROBES: list[tuple[str, str, str]] = [
    (
        r"\b(rag|retrieval|vector|embedding|bm25|faiss|pinecone|pgvector)\b",
        "RAG & Retrieval",
        "You mentioned retrieval — how do you pick chunk overlap sizes and handle semantic misses where lexical BM25 beats dense vectors, or when documents have permission ACLs?",
    ),
    (
        r"\b(hallucinat|grounding|faithfulness|eval|benchmark|guardrail)\b",
        "Evals & Safety",
        "Good point on grounding and evaluation. How do you catch silent regressions or edge-case hallucinations automatically in CI before shipping to production users?",
    ),
    (
        r"\b(prompt|system prompt|context window|token|kv cache|streaming)\b",
        "Prompting & Inference",
        "Since you brought up prompts and token context, how do you balance context richness against token cost and time-to-first-token latency when conversations grow long?",
    ),
    (
        r"\b(fine[- ]?tun|lora|qlora|training|weights|dataset)\b",
        "Model Adaptation",
        "If you go the fine-tuning route, how do you curate clean negative examples and verify that new domain behavior doesn't cause catastrophic forgetting on general reasoning?",
    ),
    (
        r"\b(redis|cache|ttl|invalidation|memcache|lru)\b",
        "Caching Strategy",
        "You highlighted caching — how do you prevent a cache stampede when a hot key expires under burst traffic, and how do you guarantee consistency on writes?",
    ),
    (
        r"\b(postgres|postgresql|mysql|sql|database|db|index|join|acid|transaction)\b",
        "Database Internals",
        "Digging deeper into the database layer you mentioned: how would you inspect an EXPLAIN ANALYZE plan here, and what isolation level or locking trade-offs matter under heavy writes?",
    ),
    (
        r"\b(shard(?:ed|ing)?|partition(?:ed|ing)?|replica|read replica|consistent hash)\b",
        "Data Partitioning",
        "When partitioning or sharding that data, what shard key avoids hot-partition skew, and how do you handle cross-shard queries cleanly?",
    ),
    (
        r"\b(kafka|queue|rabbitmq|sqs|worker|celery|async|pub/?sub|event)\b",
        "Async Queues & Reliability",
        "With an event-driven queue like you described, how do you guarantee idempotent processing, handle poison-pill messages with dead-letter queues, and scale consumers on lag?",
    ),
    (
        r"\b(websocket|webrtc|socket|real[- ]?time|sse|live stream|audio stream|video stream)\b",
        "Real-Time Transport",
        "In the real-time connection flow you outlined, how do you handle dropped mobile connections, duplicate messages on reconnect, and backpressure if a client reads slowly?",
    ),
    (
        r"\b(react|dom|virtual|state|redux|zustand|hook|render|memo|frontend|ui)\b",
        "Frontend Architecture",
        "Focusing on the UI side you mentioned: what triggers unnecessary re-renders there, and how do you keep state updates responsive for low-end devices or poor networks?",
    ),
    (
        r"\b(docker|kubernetes|k8s|container|helm|pod|autoscale|aws|gcp|cloud|ecs)\b",
        "Cloud & Deployment",
        "On the infrastructure side you described, how do you tune readiness probes, graceful pod shutdown during in-flight requests, and autoscaling thresholds without cold-start spikes?",
    ),
    (
        r"\b(rate limit|token bucket|sliding window|leaky bucket|throttle|ddos)\b",
        "Rate Limiting",
        "In that rate-limiting design, how do you keep counters atomic across distributed nodes without adding a blocking cross-region round trip on every request?",
    ),
    (
        r"\b(auth|jwt|oauth|session|rbac|tenant|security|encrypt|pii)\b",
        "Security & Auth",
        "Thinking about security on the auth path you mentioned: how do you handle token revocation immediately on compromise and enforce strict tenant isolation?",
    ),
    (
        r"\b(hash ?map|dictionary|set|two pointer|sliding window|binary search|heap|priority queue|tree|graph|bfs|dfs|dp|dynamic programming)\b",
        "Algorithms & Data Structures",
        "Good choice of data structure and traversal. What is the exact worst-case time and auxiliary space complexity, and which tricky edge case (empty input, duplicates, skewed graph) could break it?",
    ),
    (
        r"\b(o\(n\)|o\(1\)|o\(log ?n\)|o\(n log ?n\)|complexity|bottleneck|memory)\b",
        "Complexity Analysis",
        "Nice complexity breakdown. If the input stopped fitting cleanly in memory or grew 100x larger, what part of your solution becomes the first bottleneck?",
    ),
    (
        r"\b(a/b|experiment|metric|kpi|retention|conversion|roi|north star)\b",
        "Product Metrics & Experiments",
        "Good metric framing. What guardrail metric would stop you from rolling out that feature even if your primary engagement metric jumped 10%?",
    ),
    (
        r"\b(customer|stakeholder|client|pilot|sla|support|escalat|bug|reproduc|log|trace)\b",
        "Customer & Production Triage",
        "I like how you grounded that in the customer workflow. When customer expectations conflict with engineering feasibility or a tight SLA, how do you align both sides without eroding trust?",
    ),
    (
        r"\b(monitor|observability|prometheus|grafana|opentelemetry|alert|retry|circuit breaker|fallback|slo|error budget)\b",
        "Observability & Resilience",
        "On observability and resilience: which exact SLI alerts would wake the on-call engineer versus auto-healing with retries or circuit breakers?",
    ),
    (
        r"\b(pytorch|tensorflow|scikit|xgboost|transformer|attention|overfit|imbalanc|precision|recall|f1|auc|roc|feature|drift)\b",
        "ML Modeling & Evaluation",
        "On the ML side you mentioned: how do you prevent target leakage during preprocessing, handle class imbalance in evaluation, and monitor feature drift post-launch?",
    ),
    (
        r"\b(spark|airflow|dbt|etl|elt|pipeline|snowflake|bigquery|warehouse|window function|backfill)\b",
        "Data Pipelines & Warehousing",
        "Regarding that data pipeline: how do you make backfills idempotent on late-arriving records and partition storage so downstream analytical queries stay cheap and fast?",
    ),
    (
        r"\b(rest|graphql|grpc|protobuf|webhook|idempoten|cors|cdn|dns|tls|nginx|load balancer)\b",
        "API & Network Architecture",
        "On the API and networking boundary you brought up: how do you handle idempotency keys on retries, schema versioning without breaking clients, and timeout budgets across hops?",
    ),
    (
        r"\b(unit test|integration test|e2e|playwright|pytest|jest|mock|ci/cd|github actions|canary|blue[- ]?green|feature flag|rollback)\b",
        "Testing & Safe Delivery",
        "Touching on testing and rollout safety: how do you isolate flaky dependencies in CI, gate releases with canary metrics, and ensure database changes stay backward-compatible on rollback?",
    ),
    (
        r"\b(thread|asyncio|mutex|lock|deadlock|race condition|memory leak|connection pool|pooling|batch|debounce|backpressure)\b",
        "Concurrency & Performance",
        "Good call on concurrency and resource tuning. How would you detect lock contention, bounded-pool exhaustion, or an async event-loop block under peak concurrency?",
    ),
    (
        r"\b(microservice|monolith|saga|outbox|two[- ]phase commit|eventual consistency|cap theorem|cqrs|event sourcing)\b",
        "Distributed Consistency",
        "For that service boundary: how do you keep database state and outgoing events consistent without distributed deadlocks — for example using the transactional outbox or saga pattern?",
    ),
    (
        r"\b(core web vitals|lcp|cls|inp|hydration|ssr|code splitting|lazy load|virtualiz|audioworklet|web worker|aria|wcag)\b",
        "Frontend & Browser Runtime",
        "Zooming in on the browser runtime side: how do you keep heavy computation or media processing off the main UI thread so INP stays under 200ms while preserving accessibility?",
    ),
    (
        r"\b(xss|csrf|csp|ssrf|sql injection|sqli|owasp|kms|hash|bcrypt|argon2|sanitize)\b",
        "Application Security",
        "On application security: how do you enforce defense-in-depth at trust boundaries so untrusted payloads or SSRF targets are blocked server-side rather than trusting client checks?",
    ),
]


def resolve_role_track(role: str, interview_type: str = "technical") -> str:
    lower = f"{role} {interview_type}".lower()
    if "engineering manager" in lower or "manager" in lower and "product" not in lower or "managerial" in lower or "tech lead" in lower or "director" in lower or "vp of engineering" in lower:
        return "engineering_manager"
    if "behavioral" in lower or "star " in lower or "leadership" in lower:
        return "behavioral"
    if "ui/ux" in lower or "ui / ux" in lower or "ux" in lower or "product design" in lower or "designer" in lower or "ui designer" in lower:
        return "ui_ux_design"
    if "qa" in lower or "sdet" in lower or "quality" in lower or "test automation" in lower:
        return "qa_automation"
    if "business analyst" in lower or "data analyst" in lower or "product analyst" in lower or "bi analyst" in lower or "analytics" in lower:
        return "business_data_analyst"
    if "security" in lower or "appsec" in lower or "cyber" in lower:
        return "security_appsec"
    if "devops" in lower or "sre" in lower or "cloud" in lower or "platform" in lower or "infrastructure" in lower:
        return "devops_sre_cloud"
    if "data scien" in lower or "data engineer" in lower:
        return "data_ml_science"
    if "frontend" in lower or "front-end" in lower or "react" in lower or "mobile" in lower or "android" in lower or "ios" in lower or "flutter" in lower:
        return "frontend_mobile"
    if "product manager" in lower or "product" in lower:
        return "ai_product"
    if "forward deployed" in lower or "deployment" in lower or "integration" in lower:
        return "forward_deployed"
    if "customer experience" in lower or "support" in lower or "cx" in lower:
        return "customer_experience"
    if "ai engineer" in lower or "machine learning" in lower or "ml" in lower or "llm" in lower:
        return "ai_engineer"
    if "system_design" in lower or "system design" in lower:
        return "system_design"
    return "fullstack_backend"


def find_matching_concept_probes(user_answer: str) -> list[tuple[str, str]]:
    """Return all (concept_label, deep_probe_question) matches present in user_answer."""
    lower = user_answer.lower()
    hits: list[tuple[str, str]] = []
    seen_labels: set[str] = set()
    for pattern, label, probe in [*EXTENDED_CONCEPT_PROBES, *CONCEPT_PROBES]:
        if re.search(pattern, lower) and label not in seen_labels:
            hits.append((label, probe))
            seen_labels.add(label)
    return hits


def extract_key_phrase(user_answer: str) -> str:
    """Pick the most informative clause/sentence from the candidate's answer."""
    cleaned = re.sub(r"\s+", " ", user_answer).strip()
    if not cleaned:
        return "your approach"
    sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", cleaned) if len(s.strip().split()) >= 4]
    chosen = sentences[-1] if len(sentences) > 1 and len(sentences[0].split()) <= 5 else (sentences[0] if sentences else cleaned)
    words = chosen.split()
    snippet = " ".join(words[:14])
    if len(words) > 14:
        snippet += "..."
    return snippet.rstrip(".?!")


MISCONCEPTION_PROBES: list[tuple[str, str]] = [
    (
        r"\b(plain ?text password|no hash|md5 password|store password directly)\b",
        "Hold on — storing or hashing passwords with weak/plaintext schemes is a major security vulnerability. Why do we use salted adaptive KDFs like Argon2id or bcrypt instead, and how would you migrate safely?",
    ),
    (
        r"\b(frontend api key|secret in client|key in react|client[- ]side auth only)\b",
        "Careful there — anything shipped to client JS or validated only in the browser can be inspected or bypassed. How would you move authorization and secrets behind server-side enforcement?",
    ),
    (
        r"\b(no index needed|skip index|select \* everywhere|n\+1 is fine)\b",
        "Watch out for that database assumption — full table scans or N+1 query loops collapse once tables hit millions of rows. How would you prove query plans stay fast using composite indexes or batched joins?",
    ),
    (
        r"\b(infinite retr|retry without backoff|no timeout)\b",
        "A risky edge case there: retrying immediately without timeouts or exponential backoff + jitter can trigger a retry storm and take down an already struggling upstream service. How would you configure circuit breakers and timeouts?",
    ),
    (
        r"\b(no test|skip test|test in prod only)\b",
        "Even under tight deadlines, skipping automated checks increases outage risk. What lightweight contract or integration test would give you confidence without slowing down shipping?",
    ),
    (
        r"\b(store session in memory|in[- ]memory dict for (?:session|rate limit)|global variable across (?:pods|workers))\b",
        "Careful with process-local state: keeping sessions or rate-limit counters in in-memory variables breaks once you scale across multiple workers or Kubernetes pods. How would you externalize that state atomically?",
    ),
    (
        r"\b(f-string sql|string concatenation sql|concatenate sql|eval\(user)\b",
        "Watch out — interpolating user input directly into SQL or dynamic eval calls opens critical injection vulnerabilities. How do parameterized queries and strict allowlists eliminate that attack surface?",
    ),
    (
        r"\b(rely on system prompt|prompt alone prevents injection|system prompt guarantees security)\b",
        "Good security instinct to check: a system prompt is soft guidance, not a hard security boundary against prompt injection. How would you enforce authorization, schemas, and tool allowlists outside the LLM?",
    ),
    (
        r"\b(float for (?:money|currency|payment)|floating point for (?:money|price)|double for currency)\b",
        "Watch out for precision drift there — IEEE-754 floating point cannot represent base-10 decimals like 0.1 + 0.2 cleanly. Why should financial ledgers use integer minor units or fixed-precision Decimal types instead?",
    ),
    (
        r"\b(accuracy alone on imbalanced|fit scaler on (?:full|entire) dataset|train on test)\b",
        "Important ML pitfall: fitting scalers/encoders on the full dataset leaks test statistics, and raw accuracy misleads on imbalanced classes. How do strict pipeline splits and PR-AUC fix both?",
    ),
]


def analyze_candidate_answer(user_answer: str) -> dict:
    """
    Deeply analyze a candidate's response across concepts, metrics, engineering dimensions,
    and risky assumptions so follow-ups react directly to what was said and what is missing.
    """
    lower = user_answer.lower()
    concepts = find_matching_concept_probes(user_answer)
    metrics = re.findall(
        r"\b(?:\d+(?:\.\d+)?\s*(?:%|ms|s|sec|seconds|rps|qps|k|m|x)|o\([^)]+\))\b",
        user_answer,
        re.IGNORECASE,
    )
    has_tradeoffs = bool(
        re.search(r"\b(trade[- ]?off|pros?|cons?|versus|vs\.?|downside|instead|alternative|overhead|cost)\b", lower)
    )
    has_failure_handling = bool(
        re.search(r"\b(fail|fallback|retry|timeout|circuit|dead[- ]letter|rollback|edge case|outage|graceful)\b", lower)
    )
    has_security = bool(
        re.search(r"\b(auth|jwt|rbac|acl|encrypt|sanitize|pii|tenant|rate limit|least privilege)\b", lower)
    )

    misconception_probe = None
    for pat, probe in MISCONCEPTION_PROBES:
        if re.search(pat, lower):
            misconception_probe = probe
            break

    missing_dimensions: list[str] = []
    if not metrics:
        missing_dimensions.append("concrete latency, scale, or complexity numbers")
    if not has_failure_handling:
        missing_dimensions.append("failure modes, retries, or rollback behavior")
    if not has_tradeoffs:
        missing_dimensions.append("architectural trade-offs or rejected alternatives")

    return {
        "phrase": extract_key_phrase(user_answer),
        "word_count": len(user_answer.split()),
        "concepts": concepts,
        "metrics": list(dict.fromkeys(metrics))[:4],
        "has_tradeoffs": has_tradeoffs,
        "has_failure_handling": has_failure_handling,
        "has_security": has_security,
        "misconception_probe": misconception_probe,
        "missing_dimensions": missing_dimensions,
    }
