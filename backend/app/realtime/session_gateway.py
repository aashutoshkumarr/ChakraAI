from dataclasses import dataclass, field

from fastapi import WebSocket

from ..core.metrics import SessionVoiceMetrics
from ..voice.interruption import InterruptionManager
from .events import AsyncEventBus
from .state_machine import InterviewState, InterviewStateMachine


@dataclass
class ActiveSessionContext:
    interview_id: str
    state_machine: InterviewStateMachine = field(default_factory=lambda: InterviewStateMachine(InterviewState.READY))
    interruption: InterruptionManager = field(default_factory=InterruptionManager)
    metrics: SessionVoiceMetrics = field(default_factory=SessionVoiceMetrics)
    sockets: list[WebSocket] = field(default_factory=list)


class SessionGateway:
    """Manages active real-time interview sessions and WebSocket connections."""

    def __init__(self) -> None:
        self.event_bus = AsyncEventBus()
        self.sessions: dict[str, ActiveSessionContext] = {}

    def get_or_create(self, interview_id: str) -> ActiveSessionContext:
        if interview_id not in self.sessions:
            self.sessions[interview_id] = ActiveSessionContext(interview_id=interview_id)
        return self.sessions[interview_id]

    async def connect(self, interview_id: str, ws: WebSocket) -> ActiveSessionContext:
        await ws.accept()
        ctx = self.get_or_create(interview_id)
        if ws not in ctx.sockets:
            ctx.sockets.append(ws)
        return ctx

    def disconnect(self, interview_id: str, ws: WebSocket) -> None:
        ctx = self.sessions.get(interview_id)
        if ctx and ws in ctx.sockets:
            ctx.sockets.remove(ws)

    async def send_json(self, interview_id: str, payload: dict) -> None:
        ctx = self.sessions.get(interview_id)
        if not ctx:
            return
        dead: list[WebSocket] = []
        for ws in ctx.sockets:
            try:
                await ws.send_json(payload)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(interview_id, ws)


gateway = SessionGateway()
