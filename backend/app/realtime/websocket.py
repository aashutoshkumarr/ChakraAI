import asyncio
import time
from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from ..ai.orchestrator import InterviewOrchestrator
from ..core.logging import get_logger
from ..database.db import get_session_factory
from ..database.repositories import InterviewRepository
from .events import VoiceEvent
from .session_gateway import gateway
from .state_machine import InterviewState

router = APIRouter()
logger = get_logger("realtime.ws")
orchestrator = InterviewOrchestrator(gateway.event_bus)


def _interview_to_dict(interview) -> dict:
    return {
        "id": interview.id,
        "user_id": interview.user_id,
        "title": interview.title,
        "mode": interview.mode,
        "interview_type": interview.interview_type,
        "role": interview.role,
        "company": interview.company,
        "difficulty": interview.difficulty,
        "candidate_profile": interview.candidate_profile or {},
        "state": interview.state,
    }


@router.websocket("/ws/interview/{interview_id}")
async def interview_websocket(websocket: WebSocket, interview_id: str) -> None:
    ctx = await gateway.connect(interview_id, websocket)
    factory = get_session_factory()

    try:
        async with factory() as db:
            repo = InterviewRepository(db)
            interview = await repo.get_interview(interview_id)
            if not interview:
                await websocket.send_json({"type": "error", "payload": {"message": "Interview not found"}})
                await websocket.close(code=4404)
                return

            await websocket.send_json(
                {
                    "type": "session.state",
                    "payload": {
                        "state": ctx.state_machine.state.value,
                        "generation_id": ctx.interruption.playback_generation_id,
                        "turn_id": ctx.interruption.turn_id,
                        "metrics": ctx.metrics.to_dict(),
                    },
                }
            )

        while True:
            data = await websocket.receive_json()
            msg_type = data.get("type")
            payload = data.get("payload") or {}

            async with factory() as db:
                repo = InterviewRepository(db)
                interview = await repo.get_interview(interview_id)
                if not interview:
                    continue
                interview_dict = _interview_to_dict(interview)

                if msg_type == "session.start":
                    existing_msgs = await repo.list_messages(interview_id)
                    if not existing_msgs:
                        topic, opening = orchestrator.question_engine.build_opening(interview_dict)
                        orchestrator.memory_engine.get(interview_id).current_topic = topic
                        orchestrator.memory_engine.get(interview_id).covered_topics.append(topic)
                        await repo.add_message(
                            interview_id=interview_id, turn_id=0, role="assistant", content=opening
                        )
                        await repo.add_question(
                            interview_id=interview_id, topic=topic, question_text=opening
                        )
                        ctx.state_machine.transition(InterviewState.AI_SPEAKING, force=True)
                        await repo.update_interview_state(interview_id, ctx.state_machine.state.value)
                        await gateway.send_json(
                            interview_id,
                            {
                                "type": "response.completed",
                                "payload": {
                                    "reply": opening,
                                    "topic": topic,
                                    "turn_id": 0,
                                    "generation_id": ctx.interruption.playback_generation_id,
                                    "state": ctx.state_machine.state.value,
                                    "metrics": ctx.metrics.to_dict(),
                                },
                            },
                        )
                    else:
                        ctx.state_machine.transition(InterviewState.LISTENING, force=True)
                        await repo.update_interview_state(interview_id, ctx.state_machine.state.value)
                        await gateway.send_json(
                            interview_id,
                            {"type": "session.state", "payload": {"state": ctx.state_machine.state.value}},
                        )

                elif msg_type == "audio.barge_in":
                    t_barge = time.perf_counter()
                    new_gen = ctx.interruption.cancel_active()
                    ctx.state_machine.transition(InterviewState.INTERRUPTED, force=True)
                    ctx.state_machine.transition(InterviewState.LISTENING, force=True)
                    delay_ms = (time.perf_counter() - t_barge) * 1000.0
                    ctx.metrics.record_barge_in(delay_ms)
                    await repo.update_interview_state(interview_id, ctx.state_machine.state.value)
                    await gateway.event_bus.publish(
                        VoiceEvent("audio.started", interview_id, {"barge_in": True}, generation_id=new_gen)
                    )
                    await gateway.send_json(
                        interview_id,
                        {
                            "type": "response.cancelled",
                            "payload": {
                                "generation_id": new_gen,
                                "state": ctx.state_machine.state.value,
                                "metrics": ctx.metrics.to_dict(),
                            },
                        },
                    )

                elif msg_type == "ai.playback_ended":
                    gen_id = payload.get("generation_id")
                    if gen_id is None or ctx.interruption.is_generation_valid(gen_id):
                        ctx.state_machine.transition(InterviewState.LISTENING, force=True)
                        await repo.update_interview_state(interview_id, ctx.state_machine.state.value)
                        await gateway.send_json(
                            interview_id,
                            {"type": "session.state", "payload": {"state": ctx.state_machine.state.value}},
                        )

                elif msg_type == "session.pause":
                    ctx.interruption.cancel_active()
                    ctx.state_machine.transition(InterviewState.PAUSED, force=True)
                    await repo.update_interview_state(interview_id, ctx.state_machine.state.value)
                    await gateway.send_json(
                        interview_id,
                        {"type": "session.state", "payload": {"state": ctx.state_machine.state.value}},
                    )

                elif msg_type == "session.resume":
                    ctx.state_machine.transition(InterviewState.LISTENING, force=True)
                    await repo.update_interview_state(interview_id, ctx.state_machine.state.value)
                    await gateway.send_json(
                        interview_id,
                        {"type": "session.state", "payload": {"state": ctx.state_machine.state.value}},
                    )

                elif msg_type == "transcript.final":
                    user_text = str(payload.get("text") or "").strip()
                    if not user_text:
                        continue
                    turn_id, gen_id, cancel_token = ctx.interruption.next_turn()

                    async def _run_turn(
                        _text=user_text,
                        _turn_id=turn_id,
                        _gen_id=gen_id,
                        _token=cancel_token,
                        _interview_dict=interview_dict,
                    ) -> None:
                        try:
                            async with factory() as turn_db:
                                turn_repo = InterviewRepository(turn_db)
                                await gateway.send_json(
                                    interview_id,
                                    {
                                        "type": "session.state",
                                        "payload": {"state": InterviewState.PROCESSING.value, "turn_id": _turn_id},
                                    },
                                )
                                res = await orchestrator.process_interview_turn(
                                    repo=turn_repo,
                                    interview_dict=_interview_dict,
                                    user_answer=_text,
                                    turn_id=_turn_id,
                                    generation_id=_gen_id,
                                    state_machine=ctx.state_machine,
                                    metrics=ctx.metrics,
                                    cancel_token=_token,
                                    provider=payload.get("provider", "auto"),
                                    api_key=payload.get("api_key"),
                                    model=payload.get("model"),
                                    base_url=payload.get("base_url"),
                                )
                                if ctx.interruption.is_generation_valid(_gen_id):
                                    await gateway.send_json(
                                        interview_id,
                                        {"type": "response.completed", "payload": res},
                                    )
                        except asyncio.CancelledError:
                            logger.info("Cancelled stale AI turn", extra={"extra_data": {"turn_id": _turn_id}})
                        except Exception as exc:
                            await gateway.send_json(
                                interview_id,
                                {"type": "error", "payload": {"message": str(exc)}},
                            )

                    task = asyncio.create_task(_run_turn())
                    ctx.interruption.bind_task(task)

    except WebSocketDisconnect:
        gateway.disconnect(interview_id, websocket)
