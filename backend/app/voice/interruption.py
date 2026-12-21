import asyncio
from dataclasses import dataclass, field


@dataclass
class CancellationToken:
    cancelled: bool = False
    _event: asyncio.Event = field(default_factory=asyncio.Event)

    def cancel(self) -> None:
        self.cancelled = True
        self._event.set()

    def raise_if_cancelled(self) -> None:
        if self.cancelled:
            raise asyncio.CancelledError("Turn cancelled due to candidate barge-in")


class InterruptionManager:
    """
    Coordinates barge-in cancellation using turn IDs, playback generation IDs,
    and active cancellation tokens so stale AI chunks never play after interruption.
    """

    def __init__(self) -> None:
        self.turn_id: int = 0
        self.playback_generation_id: int = 0
        self._active_token: CancellationToken | None = None
        self._active_task: asyncio.Task | None = None

    def next_turn(self) -> tuple[int, int, CancellationToken]:
        self.cancel_active()
        self.turn_id += 1
        self.playback_generation_id += 1
        token = CancellationToken()
        self._active_token = token
        return self.turn_id, self.playback_generation_id, token

    def bind_task(self, task: asyncio.Task) -> None:
        self._active_task = task

    def cancel_active(self) -> int:
        """Invalidate current playback generation and cancel any in-flight AI generation."""
        self.playback_generation_id += 1
        if self._active_token:
            self._active_token.cancel()
        if self._active_task and not self._active_task.done():
            self._active_task.cancel()
        return self.playback_generation_id

    def is_generation_valid(self, generation_id: int) -> bool:
        return generation_id == self.playback_generation_id
