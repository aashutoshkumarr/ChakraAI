from enum import Enum


class InterviewState(str, Enum):
    CREATED = "CREATED"
    INITIALIZING = "INITIALIZING"
    READY = "READY"
    AI_SPEAKING = "AI_SPEAKING"
    LISTENING = "LISTENING"
    PROCESSING = "PROCESSING"
    AI_RESPONDING = "AI_RESPONDING"
    COMPLETED = "COMPLETED"
    EVALUATING = "EVALUATING"
    REPORT_GENERATED = "REPORT_GENERATED"
    PAUSED = "PAUSED"
    INTERRUPTED = "INTERRUPTED"
    RECONNECTING = "RECONNECTING"
    FAILED = "FAILED"
    CANCELLED = "CANCELLED"


ALLOWED_TRANSITIONS: dict[InterviewState, set[InterviewState]] = {
    InterviewState.CREATED: {InterviewState.INITIALIZING, InterviewState.READY, InterviewState.CANCELLED},
    InterviewState.INITIALIZING: {InterviewState.READY, InterviewState.FAILED, InterviewState.CANCELLED},
    InterviewState.READY: {
        InterviewState.AI_SPEAKING,
        InterviewState.LISTENING,
        InterviewState.PROCESSING,
        InterviewState.PAUSED,
        InterviewState.COMPLETED,
    },
    InterviewState.AI_SPEAKING: {
        InterviewState.LISTENING,
        InterviewState.INTERRUPTED,
        InterviewState.PAUSED,
        InterviewState.COMPLETED,
    },
    InterviewState.LISTENING: {
        InterviewState.PROCESSING,
        InterviewState.AI_SPEAKING,
        InterviewState.PAUSED,
        InterviewState.RECONNECTING,
        InterviewState.COMPLETED,
    },
    InterviewState.PROCESSING: {
        InterviewState.AI_RESPONDING,
        InterviewState.INTERRUPTED,
        InterviewState.LISTENING,
        InterviewState.FAILED,
    },
    InterviewState.AI_RESPONDING: {
        InterviewState.AI_SPEAKING,
        InterviewState.LISTENING,
        InterviewState.INTERRUPTED,
        InterviewState.COMPLETED,
    },
    InterviewState.INTERRUPTED: {
        InterviewState.LISTENING,
        InterviewState.PROCESSING,
        InterviewState.PAUSED,
        InterviewState.COMPLETED,
    },
    InterviewState.PAUSED: {
        InterviewState.LISTENING,
        InterviewState.READY,
        InterviewState.COMPLETED,
        InterviewState.CANCELLED,
    },
    InterviewState.RECONNECTING: {
        InterviewState.LISTENING,
        InterviewState.READY,
        InterviewState.FAILED,
    },
    InterviewState.COMPLETED: {InterviewState.EVALUATING, InterviewState.REPORT_GENERATED},
    InterviewState.EVALUATING: {InterviewState.REPORT_GENERATED, InterviewState.FAILED},
    InterviewState.REPORT_GENERATED: set(),
    InterviewState.FAILED: {InterviewState.READY, InterviewState.RECONNECTING},
    InterviewState.CANCELLED: set(),
}


class InterviewStateMachine:
    """Server-authoritative interview state machine."""

    def __init__(self, initial: InterviewState = InterviewState.READY) -> None:
        self.state = initial
        self.previous_active_state = initial

    def transition(self, target: InterviewState, force: bool = False) -> InterviewState:
        if target == self.state:
            return self.state
        allowed = ALLOWED_TRANSITIONS.get(self.state, set())
        if not force and target not in allowed:
            raise ValueError(f"Invalid transition: {self.state.value} -> {target.value}")
        if self.state not in {InterviewState.PAUSED, InterviewState.RECONNECTING}:
            self.previous_active_state = self.state
        self.state = target
        return self.state
