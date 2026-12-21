import asyncio
from collections import defaultdict
from dataclasses import dataclass, field
import time
from typing import Awaitable, Callable


@dataclass
class VoiceEvent:
    type: str
    session_id: str
    payload: dict = field(default_factory=dict)
    turn_id: int | None = None
    generation_id: int | None = None
    ts: float = field(default_factory=time.time)

    def to_dict(self) -> dict:
        return {
            "type": self.type,
            "session_id": self.session_id,
            "payload": self.payload,
            "turn_id": self.turn_id,
            "generation_id": self.generation_id,
            "ts": self.ts,
        }


EventHandler = Callable[[VoiceEvent], Awaitable[None]]


class AsyncEventBus:
    """In-process async event dispatcher decoupling voice, AI orchestration, and persistence."""

    def __init__(self) -> None:
        self._subscribers: dict[str, list[EventHandler]] = defaultdict(list)

    def subscribe(self, event_type: str, handler: EventHandler) -> Callable[[], None]:
        self._subscribers[event_type].append(handler)

        def unsubscribe() -> None:
            if handler in self._subscribers[event_type]:
                self._subscribers[event_type].remove(handler)

        return unsubscribe

    async def publish(self, event: VoiceEvent) -> None:
        handlers = [*self._subscribers.get(event.type, []), *self._subscribers.get("*", [])]
        if not handlers:
            return
        await asyncio.gather(*(h(event) for h in handlers), return_exceptions=True)
