import time

from ..core.metrics import SessionVoiceMetrics
from ..database.repositories import InterviewRepository
from ..realtime.events import AsyncEventBus, VoiceEvent
from ..realtime.state_machine import InterviewState, InterviewStateMachine
from ..voice.interruption import CancellationToken
from .context_engine import ContextEngine
from .evaluation_engine import EvaluationEngine
from .followup_engine import FollowupEngine
from .llm import LlmEngine, clean_plain_text
from .memory import MemoryEngine
from .question_engine import QuestionEngine


class InterviewOrchestrator:
    """
    Coordinates all 8 AI engines, server-authoritative state transitions,
    turn cancellation on barge-in, and database persistence.
    """

    def __init__(self, event_bus: AsyncEventBus) -> None:
        self.event_bus = event_bus
        self.llm = LlmEngine()
        self.context_engine = ContextEngine()
        self.memory_engine = MemoryEngine()
        self.question_engine = QuestionEngine()
        self.followup_engine = FollowupEngine()
        self.evaluation_engine = EvaluationEngine()

    async def process_interview_turn(
        self,
        *,
        repo: InterviewRepository,
        interview_dict: dict,
        user_answer: str,
        turn_id: int,
        generation_id: int,
        state_machine: InterviewStateMachine,
        metrics: SessionVoiceMetrics,
        cancel_token: CancellationToken,
        provider: str = "auto",
        api_key: str | None = None,
        model: str | None = None,
        base_url: str | None = None,
    ) -> dict:
        t0 = time.perf_counter()
        interview_id = interview_dict["id"]

        state_machine.transition(InterviewState.PROCESSING, force=True)
        await repo.update_interview_state(interview_id, state_machine.state.value)
        await self.event_bus.publish(
            VoiceEvent("transcript.final", interview_id, {"text": user_answer}, turn_id=turn_id)
        )

        mem = self.memory_engine.get(interview_id)
        if not mem.covered_topics:
            prior_questions = await repo.list_questions(interview_id)
            prior_msgs = await repo.list_messages(interview_id)
            for pm in prior_msgs:
                if pm.role == "user" and pm.content:
                    self.memory_engine.record_turn(interview_id, topic=mem.current_topic, user_answer=pm.content)
            for pq in prior_questions:
                if pq.topic and pq.topic not in mem.covered_topics:
                    mem.covered_topics.append(pq.topic)
                if pq.topic:
                    mem.current_topic = pq.topic

        intent = self.followup_engine.detect_intent(user_answer)
        mem = self.memory_engine.record_turn(
            interview_id, topic=mem.current_topic, user_answer=user_answer
        )

        await repo.add_message(
            interview_id=interview_id, turn_id=turn_id, role="user", content=user_answer, intent=intent
        )

        turn_eval = self.evaluation_engine.score_turn(
            user_answer=user_answer,
            topic=mem.current_topic,
            candidate_profile=interview_dict.get("candidate_profile") or {},
        )
        await repo.add_answer_evaluation(
            interview_id=interview_id,
            turn_id=turn_id,
            question_topic=turn_eval["question_topic"],
            technical_accuracy=turn_eval["technical_accuracy"],
            communication=turn_eval["communication"],
            problem_solving=turn_eval["problem_solving"],
            relevance=turn_eval["relevance"],
            completeness=turn_eval["completeness"],
            notes=turn_eval["notes"],
        )

        cancel_token.raise_if_cancelled()

        history_msgs = await repo.list_messages(interview_id)
        llm_history = [{"role": m.role, "content": m.content} for m in history_msgs]
        system_prompt = self.context_engine.build_system_prompt(
            interview=interview_dict,
            memory_summary=self.memory_engine.summarize(interview_id),
        )

        state_machine.transition(InterviewState.AI_RESPONDING, force=True)
        await self.event_bus.publish(
            VoiceEvent("response.started", interview_id, {}, turn_id=turn_id, generation_id=generation_id)
        )

        reply, provider_used = await self.llm.generate(
            system_prompt=system_prompt,
            messages=llm_history,
            provider=provider,
            api_key=api_key,
            model=model,
            base_url=base_url,
            cancel_token=cancel_token,
        )

        if not reply:
            next_topic, next_q = self.question_engine.next_personalized_question(
                interview_dict, mem.covered_topics
            )
            chosen_topic, reply = self.followup_engine.craft_builtin_followup(
                user_answer=user_answer,
                intent=intent,
                topic=mem.current_topic,
                role=interview_dict.get("role", "Software Engineer"),
                interview_type=interview_dict.get("interview_type", "technical"),
                mode=interview_dict.get("mode", "mock"),
                covered_topics=mem.covered_topics,
                next_question=(next_topic, next_q),
                turn_count=turn_id,
                memory_context=self.memory_engine.get_continuity_context(interview_id),
            )
            if chosen_topic and chosen_topic not in mem.covered_topics:
                mem.covered_topics.append(chosen_topic)
            mem.current_topic = chosen_topic
            provider_used = "built-in"

        reply = clean_plain_text(reply)

        cancel_token.raise_if_cancelled()

        latency_ms = round((time.perf_counter() - t0) * 1000, 1)
        metrics.record_response(latency_ms, mode=interview_dict.get("mode", "mock"), provider=provider_used)

        await repo.add_message(
            interview_id=interview_id,
            turn_id=turn_id,
            role="assistant",
            content=reply,
            latency_ms=latency_ms,
        )
        await repo.add_question(
            interview_id=interview_id,
            topic=mem.current_topic,
            question_text=reply,
            is_followup=(intent != "standard_answer"),
        )
        await repo.log_usage(
            user_id=interview_dict["user_id"],
            interview_id=interview_id,
            provider=provider_used,
            operation="interview_turn",
            latency_ms=latency_ms,
        )

        state_machine.transition(InterviewState.AI_SPEAKING, force=True)
        await repo.update_interview_state(interview_id, state_machine.state.value)
        await self.event_bus.publish(
            VoiceEvent(
                "response.completed",
                interview_id,
                {"reply": reply, "intent": intent, "topic": mem.current_topic, "latency_ms": latency_ms, "provider": provider_used},
                turn_id=turn_id,
                generation_id=generation_id,
            )
        )

        return {
            "reply": reply,
            "intent": intent,
            "topic": mem.current_topic,
            "latency_ms": latency_ms,
            "provider_used": provider_used,
            "turn_id": turn_id,
            "generation_id": generation_id,
            "state": state_machine.state.value,
            "metrics": metrics.to_dict(),
        }
