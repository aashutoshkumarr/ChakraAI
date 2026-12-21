from dataclasses import dataclass, field
from prometheus_client import Counter, Histogram

INTERVIEW_TURNS_TOTAL = Counter(
    "chakra_interview_turns_total",
    "Total candidate turns processed",
    ["mode", "provider"],
)
BARGE_INS_TOTAL = Counter(
    "chakra_barge_ins_total",
    "Total candidate interruptions handled",
)
TTFT_HISTOGRAM = Histogram(
    "chakra_time_to_first_transcript_ms",
    "Time to first transcript in milliseconds",
)
TTFR_HISTOGRAM = Histogram(
    "chakra_time_to_first_response_ms",
    "Time to first AI response in milliseconds",
)


@dataclass
class SessionVoiceMetrics:
    turns: int = 0
    barge_ins: int = 0
    reconnects: int = 0
    avg_response_ms: float = 0.0
    last_ttfr_ms: float = 0.0
    last_interruption_delay_ms: float = 0.0
    history_latencies: list[float] = field(default_factory=list)

    def record_response(self, latency_ms: float, mode: str = "mock", provider: str = "built-in") -> None:
        self.turns += 1
        self.last_ttfr_ms = round(latency_ms, 1)
        self.history_latencies.append(self.last_ttfr_ms)
        self.avg_response_ms = round(sum(self.history_latencies) / len(self.history_latencies), 1)
        INTERVIEW_TURNS_TOTAL.labels(mode=mode, provider=provider).inc()
        TTFR_HISTOGRAM.observe(latency_ms)

    def record_barge_in(self, delay_ms: float = 0.0) -> None:
        self.barge_ins += 1
        self.last_interruption_delay_ms = round(delay_ms, 1)
        BARGE_INS_TOTAL.inc()

    def to_dict(self) -> dict:
        return {
            "turns": self.turns,
            "barge_ins": self.barge_ins,
            "reconnects": self.reconnects,
            "avg_response_ms": self.avg_response_ms,
            "last_ttfr_ms": self.last_ttfr_ms,
            "last_interruption_delay_ms": self.last_interruption_delay_ms,
        }
