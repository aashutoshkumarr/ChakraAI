# Chakra AI — Architecture & Design Deep Dive

This document complements the [README](../README.md) with deeper engineering notes on Chakra AI's real-time voice pipeline, barge-in cancellation guarantees, AI orchestration engines, and multi-participant WebRTC meeting hub.

---

## 1. Core Architectural Principles

1. **Voice-First Lifecycle, Not a Bolted-On Chatbot:** Microphone capture, voice activity detection (VAD), barge-in cancellation tokens, and server-authoritative session state live at the core of the platform.
2. **Strict Separation of Media vs Control Paths:** Live audio frames and WebRTC peer tracks stay on the browser media / `AudioWorklet` path, while turn orchestration, state transitions, code submissions, and transcripts flow over structured JSON events on `/ws/interview/{interview_id}` and `/ws/meeting/{room_code}`.
3. **Pluggable AI & Voice Providers:** `LlmEngine`, `stt.py`, and `tts.py` sit behind clean abstractions so you can switch between built-in deterministic technical engines, OpenAI, or Gemini without rewriting orchestration, evaluation, or UI code.
4. **Authoritative Server State:** Clients never self-declare interview completion or turn ordering. Every state transition passes through `InterviewStateMachine` (`backend/app/realtime/state_machine.py`).

---

## 2. AudioWorklet VAD & Pre-Roll Capture

Traditional `MediaRecorder` setups clip the first syllable of a candidate's sentence because recording starts *after* VAD fires. Chakra AI avoids this in the browser:

- [vad-processor.js](../frontend/public/vad-processor.js) processes audio in `768`-sample blocks inside a dedicated `AudioWorkletGlobalScope` thread.
- For each frame it calculates:
  - **RMS & Peak amplitude**
  - **dBFS** (`20 * log10(rms)`, clamped to `[-90, 0]`)
  - **Zero-Crossing Rate (`ZCR`)** to help separate voiced speech from stationary broadband fan noise
- Transfers a copy of the `Float32Array` buffer via transferable ownership (`[pcmCopy.buffer]`) to [audioEngine.ts](../frontend/src/services/audioEngine.ts), which maintains a continuous `400 ms` circular pre-roll ring buffer so the encoded WAV capture sent on speech end preserves the exact word onset.

---

## 3. Turn Cancellation & Barge-In Mechanics

When a candidate speaks while Chakra AI is speaking or generating a response:

1. Browser VAD halts active `SpeechSynthesis` / HTMLAudio playback immediately and transmits `barge_in` on `/ws/interview/{id}`.
2. Server calls `InterruptionManager.cancel_active()` ([interruption.py](../backend/app/voice/interruption.py)):
   - Increments `playback_generation_id`.
   - Fires `CancellationToken.cancel()` on any running LLM coroutine and cancels the bound `asyncio.Task`.
   - Publishes a `VoiceEvent("response.interrupted", ...)` with the new `generation_id`.
3. Any in-flight chunk checks `token.raise_if_cancelled()` and `is_generation_valid(gen_id)` so stale responses from prior turns are discarded both server-side and client-side.

---

## 4. Meeting Hub (250+ Seat WebRTC Signaling + AI Co-Host)

```mermaid
sequenceDiagram
    participant Host
    participant Peer as "Participant (1..250+)"
    participant Hub as "MeetingHub (/ws/meeting/{room_code})"
    participant AI as "Meeting LLM & Knowledge Engine"

    Host->>Hub: POST /api/v1/meetings (capacity: 250) -> room_code (chk-xxx-xxx)
    Peer->>Hub: WS connect + join (name, role)
    Hub-->>Peer: room.state (participants, active_polls, chat_history, notes)
    Hub-->>Host: participant.joined
    Peer->>Hub: webrtc.offer / answer / ice (target_id)
    Hub->>Host: relayed WebRTC SDP / ICE candidate
    Peer->>Hub: ai.ask ("Ask Chakra privately")
    Hub->>AI: Lookup technical / meeting context
    AI-->>Peer: Private plain-text ai.response (not broadcast to room)
    Host->>Hub: poll.create / notes.update
    Hub-->>Peer: poll.updated / notes.synced
```

- Handles `DEFAULT_MAX_PARTICIPANTS = 250` up to `HARD_MAX_PARTICIPANTS = 300` per room ([meeting_hub.py](../backend/app/realtime/meeting_hub.py)).
- Supports paginated grids on the frontend ([MeetingRoomView.tsx](../frontend/src/modules/meeting-room/MeetingRoomView.tsx)) so rendering stays smooth even in large town halls.
- Includes synchronized meeting chat, shared Markdown-free clean AI meeting summaries, live polls, hand-raising, host mute controls, and private *Ask Chakra* queries.
