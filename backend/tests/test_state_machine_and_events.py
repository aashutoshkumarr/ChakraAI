import asyncio
import pytest

from backend.app.realtime.events import AsyncEventBus, VoiceEvent
from backend.app.realtime.state_machine import InterviewState, InterviewStateMachine
from backend.app.voice.interruption import InterruptionManager


def test_state_machine_valid_and_invalid_transitions():
    sm = InterviewStateMachine(InterviewState.READY)
    assert sm.transition(InterviewState.LISTENING) == InterviewState.LISTENING
    assert sm.transition(InterviewState.PROCESSING) == InterviewState.PROCESSING
    assert sm.transition(InterviewState.AI_RESPONDING) == InterviewState.AI_RESPONDING
    assert sm.transition(InterviewState.AI_SPEAKING) == InterviewState.AI_SPEAKING

    with pytest.raises(ValueError):
        sm.transition(InterviewState.REPORT_GENERATED)


def test_interruption_manager_cancels_token_and_bumps_generation():
    mgr = InterruptionManager()
    turn1, gen1, tok1 = mgr.next_turn()
    assert turn1 == 1
    assert mgr.is_generation_valid(gen1)

    new_gen = mgr.cancel_active()
    assert tok1.cancelled is True
    assert not mgr.is_generation_valid(gen1)
    assert mgr.is_generation_valid(new_gen)


@pytest.mark.asyncio
async def test_async_event_bus_dispatches_to_subscribers():
    bus = AsyncEventBus()
    received = []

    async def handler(ev: VoiceEvent):
        received.append((ev.type, ev.payload))

    unsub = bus.subscribe("transcript.final", handler)
    await bus.publish(VoiceEvent("transcript.final", "s1", {"text": "hello"}))
    assert received == [("transcript.final", {"text": "hello"})]

    unsub()
    await bus.publish(VoiceEvent("transcript.final", "s1", {"text": "ignored"}))
    assert len(received) == 1
