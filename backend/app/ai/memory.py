from dataclasses import dataclass, field

from .knowledge_base import analyze_candidate_answer


@dataclass
class InterviewMemory:
    covered_topics: list[str] = field(default_factory=list)
    verified_signals: list[str] = field(default_factory=list)
    gap_signals: list[str] = field(default_factory=list)
    mentioned_concepts: list[str] = field(default_factory=list)
    answer_history: list[str] = field(default_factory=list)
    last_user_summary: str = ""
    current_topic: str = "Warmup & Background"
    turns_on_current_topic: int = 0


class MemoryEngine:
    """Maintains structured per-session candidate memory and multi-turn continuity across interview turns."""

    def __init__(self) -> None:
        self._sessions: dict[str, InterviewMemory] = {}

    def get(self, interview_id: str) -> InterviewMemory:
        if interview_id not in self._sessions:
            self._sessions[interview_id] = InterviewMemory()
        return self._sessions[interview_id]

    def record_turn(self, interview_id: str, *, topic: str, user_answer: str) -> InterviewMemory:
        mem = self.get(interview_id)
        effective_topic = topic or mem.current_topic
        if effective_topic and effective_topic not in mem.covered_topics:
            mem.covered_topics.append(effective_topic)
        if effective_topic == mem.current_topic:
            mem.turns_on_current_topic += 1
        else:
            mem.current_topic = effective_topic
            mem.turns_on_current_topic = 1

        analysis = analyze_candidate_answer(user_answer)
        for lbl, _ in analysis["concepts"]:
            if lbl not in mem.mentioned_concepts:
                mem.mentioned_concepts.append(lbl)
        if analysis["phrase"]:
            mem.last_user_summary = analysis["phrase"]
            mem.answer_history.append(analysis["phrase"])
            if len(mem.answer_history) > 8:
                mem.answer_history = mem.answer_history[-8:]

        words = len(user_answer.split())
        if words >= 18:
            mem.verified_signals.append(f"Detailed response on {mem.current_topic}")
        elif words < 8:
            mem.gap_signals.append(f"Brief response on {mem.current_topic}")
        return mem

    def get_continuity_context(self, interview_id: str) -> dict:
        mem = self.get(interview_id)
        return {
            "current_topic": mem.current_topic,
            "covered_topics": list(mem.covered_topics),
            "mentioned_concepts": list(mem.mentioned_concepts),
            "last_user_summary": mem.last_user_summary,
            "prior_summaries": list(mem.answer_history[:-1]),
            "turns_on_current_topic": mem.turns_on_current_topic,
        }

    def summarize(self, interview_id: str) -> str:
        mem = self.get(interview_id)
        parts: list[str] = []
        if mem.covered_topics:
            parts.append(f"Topics covered so far: {', '.join(mem.covered_topics[-5:])}.")
        parts.append(f"Current active topic: {mem.current_topic}.")
        if mem.mentioned_concepts:
            parts.append(f"Concepts candidate discussed: {', '.join(mem.mentioned_concepts[-6:])}.")
        if mem.last_user_summary:
            parts.append(f"Previous candidate point: {mem.last_user_summary}.")
        return " ".join(parts)
