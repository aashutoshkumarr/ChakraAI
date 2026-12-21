import re

from .domain_knowledge import analyze_code_submission
from .knowledge_base import (
    ROLE_QUESTION_BANKS,
    analyze_candidate_answer,
    find_matching_concept_probes,
    lookup_knowledge_entry,
    resolve_role_track,
)


class FollowupEngine:
    """Detects candidate intent and crafts knowledgeable, answer-grounded follow-ups."""

    def detect_intent(self, user_answer: str) -> str:
        lower = user_answer.lower().strip()
        if re.search(r"^(hi|hello|hey|good morning|good afternoon|good evening|namaste)\b", lower) and len(lower.split()) <= 6:
            return "greeting"
        if re.search(r"\b(yes,? i'?m ready|ready|let'?s start|start|begin|sure|okay|ok)\b", lower) and len(lower.split()) <= 6:
            return "ready_signal"
        if re.search(r"\b(next question|move on|skip|ask another|different question|switch topic)\b", lower):
            return "topic_switch"
        if re.search(r"\b(hint|stuck|clue|help me|not sure|don't know|no idea)\b", lower):
            return "hint_request"
        if lower.startswith("[code submission") or re.search(
            r"\b(def |async def |function |select\s+(?:\*|[a-z0-9_., ]+)\s+from\b|create table\b|=>\s*\{)", lower
        ):
            return "code_submission"
        if re.search(r"\b(repeat|say that again|rephrase|pardon|didn'?t catch)\b", lower) and len(lower.split()) <= 12:
            return "repeat_request"
        if re.search(r"\b(clarify|constraint|can i assume|should i assume|input size|how many users|what scale|budget|expected qps|expected latency)\b", lower):
            return "clarification_request"
        if (
            re.search(r"\b(what is|what are|explain|how does|how do|difference between|compare|why use|when should|tell me about)\b", lower)
            or lower.endswith("?")
        ) and lookup_knowledge_entry(user_answer) is not None and len(lower.split()) <= 22:
            return "technical_question"
        if lower.endswith("?") and len(lower.split()) <= 16:
            return "clarification_request"
        if find_matching_concept_probes(user_answer) or len(lower.split()) >= 14:
            return "deep_technical_answer"
        if len(lower.split()) <= 7:
            return "brief_answer"
        return "standard_answer"

    def craft_builtin_followup(
        self,
        *,
        user_answer: str,
        intent: str,
        topic: str,
        role: str,
        interview_type: str,
        mode: str = "mock",
        covered_topics: list[str],
        next_question: tuple[str, str],
        turn_count: int,
        memory_context: dict | None = None,
    ) -> tuple[str, str]:
        next_topic, next_q = next_question
        track = resolve_role_track(role, interview_type)
        mem_ctx = memory_context or {}
        prior_concepts: list[str] = mem_ctx.get("mentioned_concepts") or []
        prior_summaries: list[str] = mem_ctx.get("prior_summaries") or []

        if intent in ("greeting", "ready_signal"):
            return (
                next_topic,
                f"Great to have you here! Let's jump right in on {next_topic}. {next_q}",
            )

        if intent == "topic_switch":
            return (
                next_topic,
                f"Sure, let's move on to {next_topic}. {next_q}",
            )

        if intent == "hint_request":
            if mode == "live":
                return (
                    topic,
                    f"In this Live Assessment interview, I can't provide mid-interview hints on {topic}. Walk me through the assumptions and first-principles approach you would try, or let me know if you'd like to move to the next question.",
                )
            if track == "ai_product":
                nudge = (
                    f"Here's a structured hint for {topic}: start with the core user pain point, "
                    "define one primary success metric plus a guardrail metric (like latency or accuracy), "
                    "and outline the smallest testable slice. How would you frame that MVP?"
                )
            elif track in ("forward_deployed", "customer_experience"):
                nudge = (
                    f"Here's a practical nudge for {topic}: break it into three steps — reproduce and isolate "
                    "the failure boundary first, stabilize the customer workflow with a safe fallback, and then "
                    "fix the root cause with monitoring. Where would you inspect first?"
                )
            else:
                nudge = (
                    f"Here is a quick hint for {topic}: start from a simple baseline architecture or brute-force flow, "
                    "spot the slowest bottleneck or state mutation, and pick the data structure, cache, or queue that eliminates it. "
                    "How would you revise your first step?"
                )
            return topic, nudge

        if intent == "code_submission":
            review = analyze_code_submission(user_answer)
            return topic, review

        if intent == "technical_question":
            kb_entry = lookup_knowledge_entry(user_answer)
            if mode == "live":
                return (
                    topic,
                    f"In this Live Assessment interview, I cannot walk through theory hints on {topic}, so explain your own reasoning or trade-offs first and I will continue from there.",
                )
            if kb_entry:
                return (
                    topic,
                    f"Here is the core idea behind {kb_entry['title']}: {kb_entry['explanation']} Connecting that right back to our {topic} discussion: {kb_entry['probe']}",
                )
            return (
                topic,
                f"Good technical check on {topic}. Think about the latency, correctness, and failure boundaries at each step of that pipeline — how would you apply that trade-off to our current problem?",
            )

        if intent == "repeat_request":
            return (
                topic,
                f"Of course — we are exploring {topic}. In plain terms: walk me through how you design it, which bottlenecks or edge cases you watch for, and what trade-offs you'd make in production.",
            )

        if intent == "clarification_request":
            q_lower = user_answer.lower()
            if any(w in q_lower for w in ("cost", "budget", "price", "token")):
                return (
                    topic,
                    f"Good question on cost — assume a tight infrastructure budget where we want strong reliability without over-provisioning idle nodes or wasting LLM tokens on uncached calls. How would that constrain your {topic} design?",
                )
            if any(w in q_lower for w in ("security", "auth", "pii", "compliance", "tenant")):
                return (
                    topic,
                    f"Great security check — assume multi-tenant enterprise data with strict server-side authorization, encrypted storage, and full auditability. How do you bake that into {topic}?",
                )
            if track == "ai_product":
                return (
                    topic,
                    "Great clarifying question — assume roughly 100k monthly active users, a strict latency budget under 1.5 seconds, and high sensitivity to wrong outputs. With those constraints, what trade-off would you make first?",
                )
            if track in ("forward_deployed", "customer_experience"):
                return (
                    topic,
                    "Good clarification — assume an enterprise customer with a strict SLA, partial API documentation, and noisy real-world production data. How does that change your rollout plan?",
                )
            if track == "data_ml_science":
                return (
                    topic,
                    "Great clarification — assume 50 million historical rows, under 2% positive class prevalence, and a weekly retraining cadence with strict p99 inference latency under 80ms. How would you proceed?",
                )
            if track == "frontend_mobile":
                return (
                    topic,
                    "Good clarifying check — assume a mid-tier mobile device on a spotty 4G connection, real-time updates flowing in, and an INP budget under 200ms. How does that shape your UI architecture?",
                )
            return (
                topic,
                "Good clarifying question — assume bursty production traffic around 10,000 requests per second, p99 latency under 100 milliseconds, and zero tolerance for silent data loss. How does that shape your design?",
            )

        analysis = analyze_candidate_answer(user_answer)
        phrase = analysis["phrase"]
        metrics = analysis["metrics"]
        missing_dims = analysis["missing_dimensions"]
        covered_lower = {t.lower() for t in covered_topics}

        # 1. Challenge risky misconceptions immediately if spotted
        if analysis["misconception_probe"]:
            return topic, analysis["misconception_probe"]

        # 2. Expand brief answers with a targeted nudge without echoing filler words like "idk"
        if intent == "brief_answer":
            gap = missing_dims[0] if missing_dims else "trade-offs and edge cases"
            is_uncertain = bool(
                re.match(
                    r"^(ok|okay|yes|no|yeah|nope|idk|i don'?t know|not sure|skip|next|pass|nothing|none)\W*$",
                    user_answer.strip().lower(),
                )
            )
            if is_uncertain or analysis["word_count"] <= 3:
                return (
                    topic,
                    f"No problem — let's break {topic} down step by step. Where would you begin from first principles, especially considering {gap}?",
                )
            return (
                topic,
                f"On {phrase}, could you walk me through how that works end to end for {topic}, specifically covering {gap}?",
            )

        # 3. Probe an unasked technical/product concept mentioned directly in the candidate's answer
        for label, probe in analysis["concepts"]:
            if label.lower() not in covered_lower:
                metric_prefix = f"Solid point backing that up with {', '.join(metrics[:2])}. " if metrics else ""
                return label, f"{metric_prefix}{probe}"

        # 4. If candidate gave strong metrics or depth, acknowledge specifics and probe the missing angle
        metric_ack = f" (especially grounding it with {', '.join(metrics[:2])})" if metrics else ""
        if analysis["word_count"] >= 12 and turn_count % 2 == 1 and missing_dims:
            return (
                topic,
                f"Strong reasoning around \"{phrase}\"{metric_ack}. One angle to push further: how would your design account for {missing_dims[0]} under real production load?",
            )

        bank = ROLE_QUESTION_BANKS.get(track, [])
        continuity_anchor = next(
            (c for c in reversed(prior_concepts) if c.lower() != topic.lower()),
            prior_summaries[-1] if prior_summaries else "",
        )
        bridge_prefix = (
            f"Building on your earlier point on {continuity_anchor}, let's"
            if continuity_anchor
            else "Let's"
        )

        if bank and next_topic == "Engineering Trade-offs":
            for t, q in bank:
                if t.lower() not in covered_lower:
                    return t, f"Makes sense on \"{phrase}\"{metric_ack}. {bridge_prefix} explore {t}: {q}"

        return (
            next_topic,
            f"Good breakdown on \"{phrase}\"{metric_ack}. {bridge_prefix} continue smoothly into {next_topic}: {next_q}",
        )
