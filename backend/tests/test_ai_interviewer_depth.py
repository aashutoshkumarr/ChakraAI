from backend.app.ai.context_engine import ContextEngine
from backend.app.ai.followup_engine import FollowupEngine
from backend.app.ai.question_engine import QuestionEngine


def test_role_specific_domain_questions_and_non_repeating_progression():
    qe = QuestionEngine()

    roles = [
        ("AI Engineer", "technical"),
        ("Forward Deployed Engineer", "mixed"),
        ("Customer Experience Engineer", "technical"),
        ("AI Product Manager", "behavioral"),
    ]
    openings = []
    for role, itype in roles:
        topic, msg = qe.build_opening({"role": role, "company": "Chakra", "interview_type": itype})
        openings.append((topic, msg))
        assert len(msg) > 40

    # Different roles get genuinely distinct domain questions
    assert len({t for t, _ in openings}) >= 3

    # Multi-turn progression should never repeat already-covered topics
    covered = [openings[0][0]]
    ai_iv = {"role": "AI Engineer", "company": "Chakra", "interview_type": "technical"}
    for _ in range(4):
        topic, q = qe.next_personalized_question(ai_iv, covered)
        assert topic not in covered
        assert len(q) > 30
        covered.append(topic)


def test_followup_engine_adapts_directly_to_candidate_answer_concepts():
    fe = FollowupEngine()
    qe = QuestionEngine()
    iv = {"role": "AI Engineer", "company": "Chakra", "interview_type": "technical"}

    # Candidate gives an answer mentioning RAG + vector embeddings + Redis cache
    ans1 = "I would use hybrid RAG with vector embeddings in pgvector plus Redis caching for frequent queries."
    intent1 = fe.detect_intent(ans1)
    assert intent1 == "deep_technical_answer"

    topic1, reply1 = fe.craft_builtin_followup(
        user_answer=ans1,
        intent=intent1,
        topic="RAG & Hybrid Retrieval",
        role="AI Engineer",
        interview_type="technical",
        covered_topics=["Warmup & Background"],
        next_question=qe.next_personalized_question(iv, ["Warmup & Background"]),
        turn_count=1,
    )
    assert "RAG" in topic1 or "retrieval" in reply1.lower() or "bm25" in reply1.lower()

    # Candidate greets
    greet_intent = fe.detect_intent("Hello Chakra")
    assert greet_intent == "greeting"
    _, greet_reply = fe.craft_builtin_followup(
        user_answer="Hello Chakra",
        intent=greet_intent,
        topic="Warmup & Background",
        role="AI Engineer",
        interview_type="technical",
        covered_topics=[],
        next_question=("RAG & Hybrid Retrieval", "How would you architect chunking and retrieval?"),
        turn_count=1,
    )
    assert "chunking" in greet_reply.lower()

    # ContextEngine injects role pillars and answer-reactive rules for external LLMs too
    prompt = ContextEngine().build_system_prompt(interview=iv, memory_summary="Topics covered: RAG")
    assert "react directly" in prompt.lower()
    assert "rag" in prompt.lower()


def test_mock_coaching_gives_hints_while_live_assessment_withholds_hints():
    fe = FollowupEngine()
    hint_intent = fe.detect_intent("Can you give me a small hint?")
    assert hint_intent == "hint_request"

    _, mock_reply = fe.craft_builtin_followup(
        user_answer="Can you give me a small hint?",
        intent=hint_intent,
        topic="Distributed Rate Limiter",
        role="Backend Engineer",
        interview_type="system_design",
        mode="mock",
        covered_topics=[],
        next_question=("Caching", "How do you avoid cache stampedes?"),
        turn_count=1,
    )
    assert "hint" in mock_reply.lower() or "nudge" in mock_reply.lower()
    assert "can't provide" not in mock_reply.lower()

    _, live_reply = fe.craft_builtin_followup(
        user_answer="Can you give me a small hint?",
        intent=hint_intent,
        topic="Distributed Rate Limiter",
        role="Backend Engineer",
        interview_type="system_design",
        mode="live",
        covered_topics=[],
        next_question=("Caching", "How do you avoid cache stampedes?"),
        turn_count=1,
    )
    assert "live assessment" in live_reply.lower()
    assert "can't provide" in live_reply.lower()


def test_answer_analyzer_flags_misconceptions_and_recognizes_metrics():
    fe = FollowupEngine()

    # Risky assumption / misconception gets caught directly
    bad_ans = "For speed we can skip authentication checks and just put the secret in client frontend code."
    _, sec_reply = fe.craft_builtin_followup(
        user_answer=bad_ans,
        intent="deep_technical_answer",
        topic="API Security",
        role="Full Stack Engineer",
        interview_type="technical",
        mode="mock",
        covered_topics=[],
        next_question=("Caching", "How does Redis TTL work?"),
        turn_count=1,
    )
    assert "client" in sec_reply.lower() or "bypassed" in sec_reply.lower()

    # Strong metric-backed answer gets acknowledged specifically
    good_ans = "We partitioned the ingestion stream across worker queues keeping p99 latency under 35ms at 10k rps."
    _, good_reply = fe.craft_builtin_followup(
        user_answer=good_ans,
        intent="deep_technical_answer",
        topic="Ingestion",
        role="Backend Engineer",
        interview_type="technical",
        mode="mock",
        covered_topics=["Async Queues & Reliability"],
        next_question=("Caching", "How do you prevent cache stampedes?"),
        turn_count=1,
    )
    assert "35ms" in good_reply or "10k" in good_reply or "failure" in good_reply.lower()


def test_vast_domain_knowledge_clarifications_and_extra_misconceptions():
    from backend.app.ai.knowledge_base import resolve_role_track

    assert resolve_role_track("Senior Data Scientist", "technical") == "data_ml_science"
    assert resolve_role_track("DevOps SRE Lead", "technical") == "devops_sre_cloud"
    assert resolve_role_track("DevOps SRE Lead", "system_design") == "devops_sre_cloud"
    assert resolve_role_track("Full Stack Engineer", "system_design") == "system_design"
    assert resolve_role_track("AppSec Security Engineer", "technical") == "security_appsec"
    assert resolve_role_track("Frontend React Architect", "technical") == "frontend_mobile"

    fe = FollowupEngine()
    assert fe.detect_intent("Could you repeat that please?") == "repeat_request"
    _, repeat_reply = fe.craft_builtin_followup(
        user_answer="Could you repeat that please?",
        intent="repeat_request",
        topic="Kubernetes Scaling",
        role="DevOps SRE Lead",
        interview_type="technical",
        mode="mock",
        covered_topics=[],
        next_question=("IaC", "How do you manage Terraform state?"),
        turn_count=1,
    )
    assert "Kubernetes Scaling" in repeat_reply

    _, money_reply = fe.craft_builtin_followup(
        user_answer="We used float for money calculations in the ledger service.",
        intent="deep_technical_answer",
        topic="Payment Ledger",
        role="Backend Engineer",
        interview_type="technical",
        mode="mock",
        covered_topics=[],
        next_question=("Caching", "How does TTL work?"),
        turn_count=1,
    )
    assert "integer minor units" in money_reply.lower() or "decimal" in money_reply.lower()


def test_deep_llm_rag_finetuning_knowledge_and_continuity():
    from backend.app.ai.memory import MemoryEngine

    fe = FollowupEngine()

    # 1. Accurate technical answer when candidate asks about QLoRA vs LoRA in mock mode
    intent = fe.detect_intent("How does QLoRA differ from LoRA?")
    assert intent == "technical_question"
    topic, reply = fe.craft_builtin_followup(
        user_answer="How does QLoRA differ from LoRA?",
        intent=intent,
        topic="Fine-Tuning, LoRA & Alignment",
        role="AI Engineer",
        interview_type="technical",
        mode="mock",
        covered_topics=[],
        next_question=("KV Cache & Inference Latency", "How does PagedAttention work?"),
        turn_count=1,
    )
    assert topic == "Fine-Tuning, LoRA & Alignment"
    assert "4-bit" in reply or "nf4" in reply.lower()
    assert "**" not in reply and "##" not in reply

    # 2. Live mode stays strictly assessment-focused rather than giving theory explanations
    _, live_reply = fe.craft_builtin_followup(
        user_answer="What is QLoRA?",
        intent="technical_question",
        topic="Fine-Tuning, LoRA & Alignment",
        role="AI Engineer",
        interview_type="technical",
        mode="live",
        covered_topics=[],
        next_question=("KV Cache", "Explain KV caching."),
        turn_count=1,
    )
    assert "live assessment" in live_reply.lower()

    # 3. Deep RAG/KV-Cache probe & multi-turn continuity bridge
    mem = MemoryEngine()
    mem.record_turn("iv-cont", topic="RAG & Hybrid Retrieval", user_answer="We use BM25 sparse search fused with dense embeddings via RRF and cross-encoder reranking.")
    mem.record_turn("iv-cont", topic="RAG & Hybrid Retrieval", user_answer="PagedAttention in vLLM cuts TTFT below 250ms with prefix KV caching.")
    ctx = mem.get_continuity_context("iv-cont")
    assert "Retrieval Fusion & Reranking" in ctx["mentioned_concepts"]
    assert "LLM Inference & Serving" in ctx["mentioned_concepts"]

    next_topic, bridge_reply = fe.craft_builtin_followup(
        user_answer="We use prefix KV caching with continuous batching keeping TTFT under 250ms across 128 GPUs.",
        intent="deep_technical_answer",
        topic="LLM Inference & Serving",
        role="AI Engineer",
        interview_type="technical",
        mode="mock",
        covered_topics=["Retrieval Fusion & Reranking", "LLM Inference & Serving", "RAG & Hybrid Retrieval"],
        next_question=("LLM Evals & Guardrails", "How do you measure faithfulness?"),
        turn_count=4,
        memory_context=ctx,
    )
    assert next_topic == "LLM Evals & Guardrails"
    assert "building on your earlier point" in bridge_reply.lower()
    assert "**" not in bridge_reply and "##" not in bridge_reply


def test_expanded_role_tracks_ui_ux_analyst_manager_qa():
    from backend.app.ai.knowledge_base import ROLE_QUESTION_BANKS, resolve_role_track

    assert resolve_role_track("UI / UX Designer", "mixed") == "ui_ux_design"
    assert resolve_role_track("Business & Data Analyst", "technical") == "business_data_analyst"
    assert resolve_role_track("Engineering Manager", "behavioral") == "engineering_manager"
    assert resolve_role_track("QA / SDET Lead", "technical") == "qa_automation"
    assert resolve_role_track("Behavioral & STAR Coach", "behavioral") == "behavioral"

    for track in ("ui_ux_design", "business_data_analyst", "engineering_manager", "qa_automation"):
        assert len(ROLE_QUESTION_BANKS[track]) >= 3

    fe = FollowupEngine()
    concept_topic, concept_reply = fe.craft_builtin_followup(
        user_answer="We audited our onboarding funnel and segmented retention cohorts before redesigning the Figma prototype.",
        intent="deep_technical_answer",
        topic="Funnel Diagnosis",
        role="UI / UX Designer",
        interview_type="mixed",
        mode="mock",
        covered_topics=[],
        next_question=("Design Systems", "How do tokens scale?"),
        turn_count=1,
    )
    assert concept_topic in ("UI/UX & Design Systems", "Product & Business Analytics")
    assert "**" not in concept_reply and "##" not in concept_reply


def test_code_submission_review_analyzes_complexity_and_sql():
    fe = FollowupEngine()

    nested = "[Code Submission - Python]\ndef pairs(nums):\n  for i in nums:\n    for j in nums:\n      pass"
    assert fe.detect_intent(nested) == "code_submission"
    _, review = fe.craft_builtin_followup(
        user_answer=nested,
        intent="code_submission",
        topic="Algorithms",
        role="Full Stack Engineer",
        interview_type="technical",
        mode="mock",
        covered_topics=[],
        next_question=("Caching", "How does TTL work?"),
        turn_count=1,
    )
    assert "O(n^2)" in review or "O(n)" in review

    sql = "[Code Submission - SQL]\nSELECT * FROM users WHERE active = true;"
    assert fe.detect_intent(sql) == "code_submission"
    _, sql_review = fe.craft_builtin_followup(
        user_answer=sql,
        intent="code_submission",
        topic="Databases",
        role="Backend Engineer",
        interview_type="technical",
        mode="mock",
        covered_topics=[],
        next_question=("Caching", "How does TTL work?"),
        turn_count=2,
    )
    assert "SELECT *" in sql_review or "EXPLAIN ANALYZE" in sql_review

    # Verify expanded AI & system encyclopedia entries resolve accurately
    from backend.app.ai.knowledge_base import lookup_knowledge_entry

    moe = lookup_knowledge_entry("How does Mixture of Experts sparse routing work?")
    assert moe is not None and moe["id"] == "moe_sparse_routing"
    fsm = lookup_knowledge_entry("What is constrained decoding for structured JSON outputs?")
    assert fsm is not None and fsm["id"] == "constrained_structured_outputs"
    rl = lookup_knowledge_entry("Explain distributed rate limiting and CAP theorem")
    assert rl is not None and rl["id"] == "rate_limiting_cap_theorem"
