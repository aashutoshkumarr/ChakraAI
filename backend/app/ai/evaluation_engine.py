import re

from .knowledge_base import analyze_candidate_answer

DEFAULT_EVALUATION_CRITERIA: list[dict] = [
    {
        "id": "technical_accuracy",
        "label": "Technical Accuracy",
        "weight": 28,
        "enabled": True,
        "description": "Correctness of system concepts, data structures, and implementation details.",
    },
    {
        "id": "problem_solving",
        "label": "Problem Solving & Trade-offs",
        "weight": 24,
        "enabled": True,
        "description": "Root-cause reasoning, edge-case handling, and architectural alternatives.",
    },
    {
        "id": "communication",
        "label": "Communication & Structure",
        "weight": 20,
        "enabled": True,
        "description": "Clear, structured step-by-step explanations.",
    },
    {
        "id": "answer_relevance",
        "label": "Answer Relevance & Focus",
        "weight": 14,
        "enabled": True,
        "description": "Direct alignment with the asked question, role, and target JD.",
    },
    {
        "id": "completeness",
        "label": "Depth, Metrics & Completeness",
        "weight": 14,
        "enabled": True,
        "description": "Real-world examples, quantified scale/latency numbers, and failure handling.",
    },
    {
        "id": "architecture_scalability",
        "label": "System Design & Scalability",
        "weight": 15,
        "enabled": False,
        "description": "Sharding, caching, queues, high availability, and throughput under peak load.",
    },
    {
        "id": "security_reliability",
        "label": "Security & Reliability",
        "weight": 15,
        "enabled": False,
        "description": "Auth/RBAC, injection defense, retries, timeouts, and fail-safe boundaries.",
    },
    {
        "id": "ai_fluency",
        "label": "AI Fluency & Evals",
        "weight": 15,
        "enabled": False,
        "description": "RAG/retrieval grounding, latency budgeting, guardrails, and offline/online evals.",
    },
    {
        "id": "ownership_impact",
        "label": "Ownership & Impact",
        "weight": 15,
        "enabled": False,
        "description": "Measurable outcomes, stakeholder alignment, and lessons learned.",
    },
]

NON_SUBSTANTIVE_RE = re.compile(
    r"^(ok|okay|yes|no|yeah|nope|sure|hi|hello|hey|idk|i don'?t know|not sure|skip|next|pass|nothing|none)\W*$",
    re.IGNORECASE,
)

CRITERIA_KEYWORD_BANK: dict[str, set[str]] = {
    "architecture_scalability": {
        "shard", "partition", "replica", "cache", "redis", "queue", "kafka", "load balancer",
        "throughput", "rps", "qps", "latency", "p99", "autoscale", "horizontal", "async",
        "batch", "ttl", "stampede", "backpressure", "failover", "canary",
    },
    "security_reliability": {
        "auth", "jwt", "oauth", "rbac", "acl", "encrypt", "kms", "hash", "argon2", "bcrypt",
        "csrf", "xss", "csp", "ssrf", "sanitize", "timeout", "retry", "backoff", "circuit",
        "idempotent", "idempotency", "dead-letter", "rollback", "isolation", "tenant",
    },
    "ai_fluency": {
        "rag", "retrieval", "embedding", "vector", "bm25", "pgvector", "prompt", "eval",
        "benchmark", "guardrail", "hallucination", "grounding", "token", "kv cache", "lora",
        "fine-tune", "streaming", "classifier", "drift", "precision", "recall", "f1",
    },
    "ownership_impact": {
        "owned", "led", "reduced", "improved", "saved", "shipped", "launched", "customer",
        "stakeholder", "incident", "postmortem", "slo", "sla", "metric", "kpi", "retention",
        "conversion", "revenue", "%",
    },
}


def normalize_evaluation_criteria(raw_criteria: list[dict] | None) -> list[dict]:
    """Normalize user-selected or preset criteria, preserving built-in descriptions and custom entries."""
    if not raw_criteria:
        return [dict(c) for c in DEFAULT_EVALUATION_CRITERIA]

    by_id = {c["id"]: c for c in DEFAULT_EVALUATION_CRITERIA}
    normalized: list[dict] = []
    seen: set[str] = set()

    for item in raw_criteria:
        cid = str(item.get("id") or "").strip()
        label = str(item.get("label") or "").strip()
        if not cid and label:
            cid = re.sub(r"[^a-z0-9]+", "_", label.lower()).strip("_") or f"custom_{len(normalized) + 1}"
        if not cid or cid in seen:
            continue
        seen.add(cid)
        base = by_id.get(cid, {})
        weight = int(max(0, min(100, float(item.get("weight", base.get("weight", 15))))))
        enabled = bool(item.get("enabled", True)) and weight > 0
        raw_keywords = item.get("keywords") or []
        if isinstance(raw_keywords, str):
            keywords = [k.strip().lower() for k in raw_keywords.split(",") if k.strip()]
        else:
            keywords = [str(k).strip().lower() for k in raw_keywords if str(k).strip()]
        normalized.append(
            {
                "id": cid,
                "label": label or base.get("label", cid.replace("_", " ").title()),
                "weight": weight if weight > 0 else base.get("weight", 15),
                "enabled": enabled,
                "description": str(item.get("description") or base.get("description") or "Custom evaluation dimension."),
                "keywords": keywords,
                "is_custom": cid not in by_id,
            }
        )

    for base in DEFAULT_EVALUATION_CRITERIA:
        if base["id"] not in seen:
            normalized.append({**base, "enabled": False, "keywords": [], "is_custom": False})

    if not any(c["enabled"] for c in normalized):
        for c in normalized[:5]:
            c["enabled"] = True

    return normalized


class EvaluationEngine:
    """
    Scores individual candidate answers strictly from transcript content and configurable
    rubric criteria; delivery pace/pitch never penalize competence.
    """

    TECHNICAL_TERMS = {
        "o(n)", "o(1)", "o(log n)", "complexity", "latency", "p99", "throughput", "rps", "qps",
        "cache", "redis", "ttl", "stampede", "postgres", "postgresql", "sql", "index", "transaction",
        "acid", "async", "asyncio", "websocket", "webrtc", "docker", "kubernetes", "terraform",
        "load balancer", "rate limit", "idempotent", "idempotency", "retry", "circuit breaker",
        "backoff", "hash", "tree", "graph", "queue", "kafka", "shard", "sharding", "partition",
        "partitioned", "replica", "test", "canary", "monitoring", "observability", "opentelemetry",
        "prometheus", "slo", "rag", "bm25", "embedding", "vector", "pgvector", "kv cache", "lora",
        "eval", "guardrail", "jwt", "oauth", "rbac", "encrypt", "argon2", "csp", "ssrf", "grpc",
        "graphql", "webhook", "hydration", "lcp", "inp", "cls", "audioworklet", "spark", "airflow",
        "dbt", "pr-auc", "drift", "decimal", "minor units", "outbox", "saga", "lock", "serializable",
    }

    def score_turn(
        self,
        *,
        user_answer: str,
        topic: str,
        question_text: str = "",
        candidate_profile: dict | None = None,
    ) -> dict:
        text = user_answer.strip()
        lower = text.lower()
        words_list = re.findall(r"[a-zA-Z0-9_/%+-]+", lower)
        words = len(words_list)

        analysis = analyze_candidate_answer(text)
        concept_labels = [lbl for lbl, _ in analysis["concepts"]]
        metrics_cited = analysis["metrics"]
        misconception = analysis["misconception_probe"]

        # Detect non-substantive / empty / "I don't know" answers honestly (never fake high baseline scores)
        is_empty_or_skip = words == 0 or bool(NON_SUBSTANTIVE_RE.match(lower))
        if is_empty_or_skip or (words < 5 and not analysis["concepts"] and not metrics_cited):
            base_low = 14 if is_empty_or_skip else max(18, min(36, 16 + words * 4))
            return {
                "question_topic": topic,
                "technical_accuracy": base_low,
                "communication": max(15, base_low + (4 if words >= 3 else 0)),
                "problem_solving": base_low,
                "answer_relevance": max(16, base_low),
                "relevance": max(16, base_low),
                "completeness": max(12, base_low - 2),
                "architecture_scalability": base_low,
                "security_reliability": base_low,
                "ai_fluency": base_low,
                "ownership_impact": base_low,
                "matched_concepts": [],
                "metrics_cited": [],
                "misconception": None,
                "verdict": "Insufficient Response",
                "notes": (
                    f"No technical explanation was shared for {topic} yet. Try walking through your approach step by step next time."
                ),
            }

        term_hits = [term for term in self.TECHNICAL_TERMS if term in lower]
        tech_hits = len(term_hits)
        has_example = bool(
            re.search(r"\b(for example|in my project|we used|we built|at work|designed|implemented|percent|%|\d+ms|\d+k|\d+x|rps|qps|tps)\b", lower)
        )
        has_structure = bool(
            re.search(r"\b(first|second|then|because|trade[- ]?off|however|therefore|finally|versus|instead|while)\b", lower)
        )

        # Compute topic & JD skill alignment
        target_tokens = {
            t
            for t in re.findall(r"[a-z0-9]{3,}", f"{topic} {question_text}".lower())
            if t not in {"what", "how", "when", "why", "walk", "explain", "describe", "would", "could", "your", "with", "that", "this", "from", "the", "and"}
        }
        profile = candidate_profile or {}
        for sk in (profile.get("matching_skills") or []) + (profile.get("missing_or_unverified_skills") or []):
            target_tokens.update(re.findall(r"[a-z0-9]{3,}", str(sk).lower()))

        answer_token_set = set(re.findall(r"[a-z0-9]{3,}", lower))
        topic_overlap = len(target_tokens & answer_token_set)

        depth_bonus = min(18, words // 3)
        metric_bonus = min(12, len(metrics_cited) * 6)
        tradeoff_bonus = 10 if analysis["has_tradeoffs"] else 0
        failure_bonus = 10 if analysis["has_failure_handling"] else 0
        misconception_penalty = 22 if misconception else 0

        technical_accuracy = min(
            98,
            max(18, 34 + tech_hits * 7 + len(concept_labels) * 6 + min(12, words // 4) - misconception_penalty),
        )
        communication = min(
            97,
            max(22, 38 + (16 if has_structure else 0) + min(20, words // 2) + (6 if "." in text or "," in text else 0)),
        )
        problem_solving = min(
            98,
            max(18, 32 + tech_hits * 5 + len(concept_labels) * 6 + tradeoff_bonus + failure_bonus + (6 if words >= 18 else 0) - misconception_penalty // 2),
        )
        relevance = min(
            98,
            max(22, 40 + topic_overlap * 9 + len(concept_labels) * 6 + min(14, words // 3)),
        )
        completeness = min(
            98,
            max(16, 28 + (14 if has_example else 0) + metric_bonus + failure_bonus + min(22, words // 2)),
        )

        # Optional Chakra AI specialized dimensions derived directly from response signals
        def _domain_score(key: str) -> int:
            kws = CRITERIA_KEYWORD_BANK[key]
            hits = sum(1 for kw in kws if kw in lower)
            pen = misconception_penalty if key == "security_reliability" else 0
            return min(98, max(20, 32 + hits * 11 + min(14, words // 3) - pen))

        arch_score = _domain_score("architecture_scalability")
        sec_score = _domain_score("security_reliability")
        ai_score = _domain_score("ai_fluency")
        own_score = _domain_score("ownership_impact")

        verdict = (
            "Risky Assumption Flagged"
            if misconception
            else "Strong Evidence"
            if technical_accuracy >= 78 and completeness >= 72
            else "Solid Response"
            if technical_accuracy >= 60
            else "Needs More Depth"
        )

        note_parts: list[str] = []
        if misconception:
            note_parts.append("Worth revisiting a risky technical assumption mentioned in this answer.")
        if concept_labels and metrics_cited:
            note_parts.append(
                f"Good explanation covering {', '.join(concept_labels[:3])}, backed by real numbers ({', '.join(metrics_cited[:3])})."
            )
        elif concept_labels:
            note_parts.append(f"Good coverage of {', '.join(concept_labels[:3])}.")
        elif metrics_cited:
            note_parts.append(f"Nice use of concrete numbers ({', '.join(metrics_cited[:3])}).")
        elif has_structure:
            note_parts.append("Clear, well-structured explanation.")
        if analysis["missing_dimensions"]:
            note_parts.append(f"To push this further, talk through {analysis['missing_dimensions'][0]}.")

        return {
            "question_topic": topic,
            "technical_accuracy": technical_accuracy,
            "communication": communication,
            "problem_solving": problem_solving,
            "answer_relevance": relevance,
            "relevance": relevance,
            "completeness": completeness,
            "architecture_scalability": arch_score,
            "security_reliability": sec_score,
            "ai_fluency": ai_score,
            "ownership_impact": own_score,
            "matched_concepts": concept_labels,
            "metrics_cited": metrics_cited,
            "misconception": misconception,
            "verdict": verdict,
            "notes": " ".join(note_parts) or "Clear answer aligned with the discussion topic.",
        }

    def _score_custom_criterion(self, *, criterion: dict, user_texts: list[str], base_avg: int) -> int:
        kws = [k.lower() for k in (criterion.get("keywords") or []) if k]
        if not kws:
            kws = [
                w
                for w in re.findall(r"[a-z0-9]{3,}", str(criterion.get("label") or "").lower())
                if w not in {"and", "the", "for", "with"}
            ]
        joined = " ".join(user_texts).lower()
        hits = sum(1 for kw in kws if kw in joined)
        if not user_texts:
            return 0
        if not kws:
            return base_avg
        return min(98, max(20, round(base_avg * 0.45 + 22 + hits * 14)))

    def compile_final_report(
        self,
        *,
        interview: dict,
        turn_evals: list[dict],
        messages: list[dict],
        criteria_override: list[dict] | None = None,
    ) -> dict:
        profile = interview.get("candidate_profile") or {}
        criteria_list = normalize_evaluation_criteria(
            criteria_override if criteria_override is not None else profile.get("evaluation_criteria")
        )

        # Pair every actual user answer with its preceding interviewer question from transcript
        qa_pairs: list[tuple[str, str]] = []
        last_question = f"Opening discussion on {interview.get('role', 'Engineering')}"
        for m in messages:
            role_m = m.get("role", "")
            content_m = str(m.get("content") or "").strip()
            if not content_m:
                continue
            if role_m == "assistant":
                last_question = content_m
            elif role_m == "user":
                qa_pairs.append((last_question, content_m))

        user_texts = [ans for _, ans in qa_pairs]

        if not qa_pairs:
            zero_criteria = [
                {
                    "id": c["id"],
                    "label": c["label"],
                    "weight": c["weight"],
                    "enabled": c["enabled"],
                    "score": 0,
                    "weighted_contribution": 0.0,
                    "is_custom": c.get("is_custom", False),
                }
                for c in criteria_list
                if c["enabled"]
            ]
            return {
                "overall_score": 0,
                "technical_accuracy": 0,
                "communication": 0,
                "problem_solving": 0,
                "answer_relevance": 0,
                "completeness": 0,
                "confidence_notes": "No candidate responses recorded; submit at least 1 spoken or typed answer before evaluating.",
                "strengths": ["Session initialized cleanly, awaiting candidate responses."],
                "improvements": ["Answer at least 2–3 interview questions with concrete reasoning so Chakra can score your responses."],
                "summary": "No candidate answers were recorded before ending the session, so calculated score is 0/100.",
                "criteria_breakdown": {
                    "criteria": zero_criteria,
                    "all_criteria": criteria_list,
                    "turn_evidence": [],
                    "total_weight": sum(c["weight"] for c in criteria_list if c["enabled"]),
                },
            }

        # Re-score every real answer cleanly so report always matches actual transcript + active criteria
        turn_evidence: list[dict] = []
        scored_turns: list[dict] = []
        for idx, (question, ans) in enumerate(qa_pairs, start=1):
            raw_topic = turn_evals[idx - 1].get("question_topic") if idx - 1 < len(turn_evals) else None
            topic = raw_topic or (f"Turn {idx}")
            scored = self.score_turn(
                user_answer=ans,
                topic=topic,
                question_text=question,
                candidate_profile=profile,
            )
            scored_turns.append(scored)
            turn_avg = round(
                (
                    scored["technical_accuracy"]
                    + scored["problem_solving"]
                    + scored["communication"]
                    + scored["answer_relevance"]
                    + scored["completeness"]
                )
                / 5
            )
            excerpt = ans if len(ans) <= 220 else ans[:217].rstrip() + "..."
            q_excerpt = question if len(question) <= 180 else question[:177].rstrip() + "..."
            turn_evidence.append(
                {
                    "turn_id": idx,
                    "topic": topic,
                    "question": q_excerpt,
                    "candidate_answer": excerpt,
                    "word_count": len(ans.split()),
                    "turn_score": turn_avg,
                    "technical_accuracy": scored["technical_accuracy"],
                    "communication": scored["communication"],
                    "problem_solving": scored["problem_solving"],
                    "answer_relevance": scored["answer_relevance"],
                    "completeness": scored["completeness"],
                    "matched_concepts": scored["matched_concepts"],
                    "metrics_cited": scored["metrics_cited"],
                    "misconception": scored["misconception"],
                    "verdict": scored["verdict"],
                    "note": scored["notes"],
                }
            )

        def avg_key(key: str) -> int:
            return round(sum(t[key] for t in scored_turns) / len(scored_turns))

        tech = avg_key("technical_accuracy")
        comm = avg_key("communication")
        ps = avg_key("problem_solving")
        rel = avg_key("answer_relevance")
        comp = avg_key("completeness")
        base_avg = round((tech + comm + ps + rel + comp) / 5)

        axis_scores: dict[str, int] = {
            "technical_accuracy": tech,
            "problem_solving": ps,
            "communication": comm,
            "answer_relevance": rel,
            "completeness": comp,
            "architecture_scalability": avg_key("architecture_scalability"),
            "security_reliability": avg_key("security_reliability"),
            "ai_fluency": avg_key("ai_fluency"),
            "ownership_impact": avg_key("ownership_impact"),
        }

        enabled_criteria = [c for c in criteria_list if c["enabled"]]
        if not enabled_criteria:
            enabled_criteria = criteria_list[:5]
        total_weight = sum(max(1, c["weight"]) for c in enabled_criteria)

        criteria_results: list[dict] = []
        weighted_sum = 0.0
        for c in enabled_criteria:
            cid = c["id"]
            score_val = (
                axis_scores[cid]
                if cid in axis_scores
                else self._score_custom_criterion(criterion=c, user_texts=user_texts, base_avg=base_avg)
            )
            norm_pct = round((c["weight"] / total_weight) * 100, 1)
            contrib = round(score_val * (c["weight"] / total_weight), 1)
            weighted_sum += score_val * (c["weight"] / total_weight)
            criteria_results.append(
                {
                    "id": cid,
                    "label": c["label"],
                    "weight": c["weight"],
                    "normalized_pct": norm_pct,
                    "enabled": True,
                    "score": score_val,
                    "weighted_contribution": contrib,
                    "description": c.get("description", ""),
                    "keywords": c.get("keywords", []),
                    "is_custom": c.get("is_custom", False),
                }
            )

        overall = max(0, min(100, round(weighted_sum)))

        # Grounded strengths & improvements extracted strictly from actual candidate answers
        all_concepts = list(dict.fromkeys(c for t in scored_turns for c in t["matched_concepts"]))
        all_metrics = list(dict.fromkeys(m for t in scored_turns for m in t["metrics_cited"]))
        all_misconceptions = [t["misconception"] for t in scored_turns if t["misconception"]]

        strengths: list[str] = []
        improvements: list[str] = []

        if all_concepts:
            strengths.append(f"Demonstrated concrete working knowledge across: {', '.join(all_concepts[:5])}.")
        if all_metrics:
            strengths.append(f"Quantified design decisions using real numbers ({', '.join(all_metrics[:4])}).")
        if comm >= 75:
            strengths.append("Structured multi-turn explanations clearly with explicit trade-off reasoning.")
        if tech >= 75 and not strengths:
            strengths.append("Accurate technical terminology and consistent alignment with questions asked.")

        if all_misconceptions:
            improvements.append(f"Address critical technical gap flagged mid-interview: {all_misconceptions[0]}")
        if not all_metrics:
            improvements.append("Quantify answers with concrete latency (ms), throughput (RPS/QPS), or complexity bounds.")
        if comp < 65 or any(t["verdict"] == "Insufficient Response" for t in scored_turns):
            improvements.append("Avoid brief one-line answers — walk through architecture, edge cases, and failure handling.")
        if ps < 70:
            improvements.append("Explicitly discuss trade-offs, bottlenecks, and fallback/retry strategies for each answer.")

        missing_jd = profile.get("missing_or_unverified_skills", [])
        if missing_jd:
            improvements.append(f"Review unverified JD skills before your next round: {', '.join(missing_jd[:4])}.")

        if not strengths:
            strengths.append(f"Completed {len(qa_pairs)} response turn(s); focus on adding deeper technical specifics.")
        if not improvements:
            improvements.append("Maintain this depth and continue practicing adversarial scale & failure scenarios.")

        total_words = sum(t["word_count"] for t in turn_evidence)
        criteria_summary = ", ".join(f"{c['label']} ({c['normalized_pct']}%)" for c in criteria_results[:4])
        if len(criteria_results) > 4:
            criteria_summary += f" +{len(criteria_results) - 4} more"

        return {
            "overall_score": overall,
            "technical_accuracy": tech,
            "communication": comm,
            "problem_solving": ps,
            "answer_relevance": rel,
            "completeness": comp,
            "confidence_notes": (
                f"Based on {len(qa_pairs)} interview {'response' if len(qa_pairs) == 1 else 'responses'} "
                f"across {len(criteria_results)} rubric criteria — evaluated solely on content, not speech speed or accent."
            ),
            "strengths": strengths,
            "improvements": improvements,
            "summary": (
                f"Scored {overall}/100 across {len(qa_pairs)} interview {'response' if len(qa_pairs) == 1 else 'responses'}, weighted by {criteria_summary}."
            ),
            "criteria_breakdown": {
                "criteria": criteria_results,
                "all_criteria": criteria_list,
                "turn_evidence": turn_evidence,
                "total_weight": total_weight,
            },
        }
