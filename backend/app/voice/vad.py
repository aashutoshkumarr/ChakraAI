import math
import struct


def pcm16_rms_dbfs(pcm_bytes: bytes) -> float:
    """Compute dBFS of mono 16-bit little-endian PCM bytes."""
    count = len(pcm_bytes) // 2
    if count == 0:
        return -90.0
    samples = struct.unpack(f"<{count}h", pcm_bytes[: count * 2])
    sum_sq = sum((s / 32768.0) ** 2 for s in samples)
    rms = math.sqrt(sum_sq / count)
    if rms <= 1e-5:
        return -90.0
    return max(-90.0, min(0.0, 20.0 * math.log10(rms)))
