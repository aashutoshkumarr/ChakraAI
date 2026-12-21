<div align="center">

<img src="frontend/public/favicon.svg" alt="Chakra AI Logo" width="72" height="72" />

# Chakra AI — Real-Time Agentic Voice Interview & Meeting Platform

**An event-driven, voice-first AI interviewer & collaborative video platform modeled after HackerRank Chakra AI and GPT Advanced Voice.**

[![Live Demo](https://img.shields.io/badge/Live%20Demo-chakra--ai--lp4z.onrender.com-245BDB?style=for-the-badge&logo=render&logoColor=white)](https://chakra-ai-lp4z.onrender.com)
[![CI Status](https://img.shields.io/github/actions/workflow/status/aashutoshkumarr/ChakraAI/ci.yml?branch=main&style=for-the-badge&logo=githubactions&label=CI)](https://github.com/aashutoshkumarr/ChakraAI/actions)
[![FastAPI](https://img.shields.io/badge/Backend-FastAPI%20%2B%20WebSockets-009688?style=for-the-badge&logo=fastapi&logoColor=white)](backend/app/main.py)
[![React + TypeScript](https://img.shields.io/badge/Frontend-React%20%2B%20Vite%20%2B%20TS-3178C6?style=for-the-badge&logo=react&logoColor=white)](frontend/src/App.tsx)
[![Docker Ready](https://img.shields.io/badge/Docker-Multi--Stage%20Build-2496ED?style=for-the-badge&logo=docker&logoColor=white)](Dockerfile)

[Live App](https://chakra-ai-lp4z.onrender.com) · [Architecture Deep Dive](docs/ARCHITECTURE.md) · [API & WebSockets](#-api--websocket-reference) · [Local & Cloud Setup](#-quick-start--deployment)

<br />

<img src="docs/images/landing-hero.png" alt="Chakra AI Landing Hero" width="92%" />

</div>

---

## Project Description

**Chakra AI** is a full-stack, real-time **AI Voice Interviewer and Collaborative Video Platform** built to replicate the responsiveness and depth of modern agentic technical interviews (inspired by HackerRank Chakra AI and GPT Advanced Voice). Instead of a slow turn-based text box, Chakra AI listens continuously through an `AudioWorklet` voice pipeline, understands full conversational context alongside the candidate's **Resume and Job Description**, evaluates live **Code & SQL** submissions inside the interview room, allows natural **mid-sentence interruptions (barge-in)**, and generates **transparent, math-grounded evaluation scorecards** backed by exact answer evidence.

Beyond 1-on-1 AI mock and live interviews, the platform includes a **250+ seat WebRTC Video Meeting Room** with paginated participant grids, shared notes, live polls, captions, camera & 720p screen recording, and scheduled interview/meeting alarms—all backed by an async **FastAPI + WebSocket** backend and an **Arctic-themed React + TypeScript** studio that works immediately out of the box or with OpenAI / Gemini APIs.

---

## Why Chakra AI?

Most interview tools bolt speech-to-text onto a slow request/response chatbot. **Chakra AI** is engineered as a **modular, event-driven, voice-first real-time system** where audio capture, turn interruption, server-authoritative state transitions, AI reasoning, code review, and transcript-grounded evaluation operate as cleanly decoupled subsystems:

- **AudioWorklet Voice Activity Detection (`768`-sample frames):** Computes real-time RMS, peak, dBFS (`-90` to `0 dB`), zero-crossing rate (ZCR), and a `400 ms` pre-roll audio buffer inside a dedicated Web Audio thread ([vad-processor.js](frontend/public/vad-processor.js)) so speech onset is never clipped.
- **Instant Barge-In Cancellation:** Interrupting the AI mid-sentence immediately stops audio playback, invalidates stale chunks via `playback_generation_id`, fires a server `CancellationToken` ([interruption.py](backend/app/voice/interruption.py)), and routes the candidate's new speech without stale audio bleed.
- **15 Role Blueprints & Dual Interview Modes:** Switch between **Mock Coaching Mode** (adaptive nudges & hints) and **Live Assessment Mode** (strict rubric probing without hints) across AI/LLM, Full Stack, System Design, UI/UX, Analyst, Manager, SRE, QA, and Security tracks.
- **Live Voice + CodePad + Video Recording Studio:** Write and submit Python, TypeScript/JS, SQL, or System Design pseudocode inside the Voice Room for complexity & query review, toggle **Candidate Camera PiP**, **Screen Share**, and **720p30 Composite Recording**.
- **Vast Built-In Technical Knowledge + Pluggable LLMs:** Ships with an extensible LLM, RAG (BM25/RRF/reranking), LoRA/QLoRA, DPO/RLHF, KV-Cache/PagedAttention, distributed systems, and SQL knowledge engine ([domain_knowledge.py](backend/app/ai/domain_knowledge.py), [knowledge_base.py](backend/app/ai/knowledge_base.py)) that works out of the box—or connects transparently to OpenAI / Gemini when keys are configured.
- **100% Transcript-Grounded Evaluation & Custom Rubrics:** Scores every candidate response mathematically against actual concepts, metrics, and depth—never simulated—with interactive criterion sliders and score recalculation ([evaluation_engine.py](backend/app/ai/evaluation_engine.py)).
- **250+ Participant Video Meeting Room:** Built-in WebRTC signaling + WebSocket meeting hub ([meeting_hub.py](backend/app/realtime/meeting_hub.py)) supporting paginated participant grids (`200–300` seats), live captions, polls, shared notes, chat, and private *Ask Chakra* AI assistance.

---

## System Architecture

Chakra AI separates **transport**, **real-time voice/interruption**, **AI & document intelligence**, and **persistence** inside a clean modular monolith:

```mermaid
flowchart TB
    subgraph Client["Client Layer · React + Vite + TypeScript + Tailwind CSS"]
        UI["UI Modules<br/>Landing · Setup · Resume & JD · Voice Room · Meetings · Reports · Auth"]
        Audio["Web Audio Engine & AudioWorklet VAD<br/>vad-processor.js · RMS / dBFS / ZCR · 400ms Pre-Roll"]
        Media["Media Capture & Comms<br/>Camera PiP · Screen Share · 720p Recorder · WebRTC Peers"]
        Store["Independent Voice Room Store<br/>useVoiceRoomStore.ts"]
    end

    subgraph Gateway["API & Realtime Gateway · Python + FastAPI"]
        REST["REST API (/api/v1/*)<br/>auth · interviews · documents · voice · reports · meetings"]
        WS_IV["Interview WebSocket<br/>/ws/interview/{interview_id}"]
        WS_MT["Meeting Hub WebSocket<br/>/ws/meeting/{room_code} · 250+ seats"]
        SM["Authoritative State Machine<br/>InterviewStateMachine + AsyncEventBus"]
    end

    subgraph Voice["Real-Time Voice Engine"]
        Int["InterruptionManager<br/>turn_id · playback_generation_id · CancellationToken"]
        VAD_BE["PCM / WAV VAD & STT/TTS Adapters<br/>Whisper / OpenAI / Browser Speech Synthesis"]
    end

    subgraph Intelligence["8 AI & Document Intelligence Engines"]
        Orch["InterviewOrchestrator"]
        CTX["ContextEngine & MemoryEngine"]
        QFE["QuestionEngine & FollowupEngine"]
        KB["Domain & LLM/RAG Knowledge Base"]
        Eval["EvaluationEngine (Rubric Scorer)"]
        DocAI["ResumeParser · JDAnalyzer · Profiler · Advisor"]
    end

    subgraph Data["Persistence & Observability"]
        DB[("SQLite / PostgreSQL + pgvector<br/>11 Async SQLAlchemy Tables")]
        Cache[("Redis (Optional) & Prometheus /metrics")]
    end

    UI <--> REST
    UI <--> Store
    Audio --> WS_IV
    Media <--> WS_MT
    WS_IV <--> SM
    SM <--> Int
    SM <--> Orch
    Orch --> CTX & QFE & KB & Eval
    REST --> DocAI
    REST --> DB
    Orch --> DB
    SM --> Cache
```

### How Data & Control Flow Across Subsystems

1. **Audio & Speech Path:** The browser captures microphone PCM via `AudioWorklet` (`768`-sample frames) and runs dual speech capture (Web Speech API streaming interim/final captions + `400 ms` pre-roll WAV recording sent to `/api/v1/voice/transcribe` when cloud STT is enabled).
2. **Event-Driven Session Control:** Each interview room maintains an isolated `SessionContext` via `SessionGateway` pairing a `WebSocket`, an `AsyncEventBus`, a server-authoritative `InterviewStateMachine`, and an `InterruptionManager`.
3. **Orchestration Loop:** Every candidate turn updates conversational memory (`MemoryEngine`), classifies intent (`FollowupEngine`), scores the response per turn (`EvaluationEngine`), builds grounded context (`ContextEngine`), and generates the next plain-text follow-up or topic pivot via `LlmEngine`.
4. **Persistence & Observability:** Every session, turn, question, per-turn rubric evaluation, and final report persists asynchronously via SQLAlchemy (`aiosqlite` locally, `postgresql+asyncpg` in Docker/production), while session latencies (`TTFT`, `STT`, `TTS`, interruption delays) are exported via `/metrics`.

---

## Architectural Flows

### 1. Real-Time Voice Conversation & Barge-In Flow

When the candidate speaks while Chakra AI is speaking, stale audio chunks must never play after the interruption:

```mermaid
sequenceDiagram
    autonumber
    actor Candidate
    participant VAD as "AudioWorklet VAD (Browser)"
    participant WS as "FastAPI WS (/ws/interview)"
    participant IM as "InterruptionManager"
    participant SM as "InterviewStateMachine"
    participant Orch as "InterviewOrchestrator"
    participant DB as "Async SQLAlchemy DB"

    Candidate->>VAD: Speaks opening answer
    VAD->>WS: turn.submit (answer text, audio_ms)
    WS->>IM: next_turn() -> turn_id++, gen_id++
    WS->>SM: LISTENING -> PROCESSING
    SM->>Orch: process_interview_turn(cancel_token, turn_id, gen_id)
    Orch->>Orch: Intent detection + Turn scoring + Context build
    Orch->>DB: Save Message + AnswerEvaluation + InterviewQuestion
    Orch->>SM: PROCESSING -> AI_RESPONDING -> AI_SPEAKING
    WS-->>Candidate: response.completed (reply, topic, gen_id, latency_ms)

    Note over Candidate,VAD: Candidate interrupts AI mid-sentence (Barge-In)
    Candidate->>VAD: Voice onset detected (RMS > threshold)
    VAD->>VAD: Immediately halts SpeechSynthesis / Audio playback
    VAD->>WS: barge_in (interrupted_turn_id)
    WS->>IM: cancel_active() -> gen_id++, token.cancel()
    WS->>SM: AI_SPEAKING -> INTERRUPTED -> LISTENING
    WS-->>Candidate: response.interrupted (discard stale chunks != gen_id)
```

### 2. Server-Authoritative Interview State Machine

State transitions are enforced in [state_machine.py](backend/app/realtime/state_machine.py) so client and server views never drift:

```mermaid
stateDiagram-v2
    [*] --> CREATED
    CREATED --> INITIALIZING
    INITIALIZING --> READY
    READY --> AI_SPEAKING: session.start
    READY --> LISTENING
    AI_SPEAKING --> LISTENING: playback complete
    AI_SPEAKING --> INTERRUPTED: barge_in
    INTERRUPTED --> LISTENING
    INTERRUPTED --> PROCESSING
    LISTENING --> PROCESSING: turn.submit
    PROCESSING --> AI_RESPONDING
    AI_RESPONDING --> AI_SPEAKING: response.completed
    LISTENING --> PAUSED
    AI_SPEAKING --> PAUSED
    PAUSED --> LISTENING: session.resume
    LISTENING --> COMPLETED: finish_interview
    COMPLETED --> EVALUATING
    EVALUATING --> REPORT_GENERATED
    REPORT_GENERATED --> [*]
```

### 3. Resume + JD Intelligence & Evaluation Pipeline

```mermaid
flowchart LR
    Resume["Candidate Resume (.pdf / .docx / .txt)"] --> Parser["ResumeParser<br/>Skills · Projects · Experience · Certs"]
    JD["Target Job Description"] --> Analyzer["JDAnalyzer<br/>Role · Must-Have & Nice-to-Have Stack"]
    Sanitize["Prompt-Injection Filter"] -.-> Parser & Analyzer
    Parser & Analyzer --> Profiler["CandidateProfiler<br/>Matching vs Missing/Probe Skills"]
    Profiler --> Advisor["ResumeUpdateAdvisor & JobFinder"]
    Profiler --> Live["Personalized Interview Questions & Follow-ups"]
    Live --> TurnEval["Per-Turn EvaluationEngine<br/>Technical · Problem Solving · Comm · Depth"]
    TurnEval --> Criteria["Editable Criteria & Weights"] --> FinalReport["Weighted InterviewReport + Radar + Evidence"]
```

---

## Product Tour

<table>
  <tr>
    <td width="50%">
      <strong>1. Interview Setup & 15 Role Blueprints</strong><br />
      <sub>Configure Mock Coaching vs Live Assessment modes, attach a Resume & JD, preview live signal extraction, tune rubric criteria, test your mic, or schedule an interview alarm.</sub><br /><br />
      <img src="docs/images/interview-setup.png" alt="Interview Setup Studio" />
    </td>
    <td width="50%">
      <strong>2. Live Voice Room & CodePad Review</strong><br />
      <sub>60fps Voice Orb waveform, AudioWorklet sensitivity metering, camera/screen recording controls, live chat, interview notes, and inline Code/SQL review with complexity analysis.</sub><br /><br />
      <img src="docs/images/voice-room.png" alt="Live Voice Room and Code Review" />
    </td>
  </tr>
  <tr>
    <td width="50%">
      <strong>3. Resume & JD AI Interviewer Studio</strong><br />
      <sub>Parses candidate projects, qualifications, certifications, and gaps to run targeted follow-up questioning right inside the Resume & JD workspace—plus AI Resume Advisor & Job Finder.</sub><br /><br />
      <img src="docs/images/resume-jd-interviewer.png" alt="Resume and JD AI Interviewer" />
    </td>
    <td width="50%">
      <strong>4. Rubric Evaluation & Custom Weight Sliders</strong><br />
      <sub>Scores interviews directly from recorded candidate turns across weighted dimensions, displays a 5-axis radar chart, and lets you adjust presets or custom criteria live.</sub><br /><br />
      <img src="docs/images/evaluation-report.png" alt="Evaluation Report & Rubric Weights" />
    </td>
  </tr>
  <tr>
    <td width="50%">
      <strong>5. Question-by-Question Scoring Evidence</strong><br />
      <sub>Displays exact questions asked, verbatim candidate answers, detected engineering concepts, quantified metrics (e.g., p99 latency, RPS), and actionable feedback per turn.</sub><br /><br />
      <img src="docs/images/question-review.png" alt="Question-by-Question Review" />
    </td>
    <td width="50%">
      <strong>6. Split-Screen Candidate Auth Studio</strong><br />
      <sub>Dedicated Sign In & Create Account experience backed by salted bcrypt hashing & HS256 JWT tokens, plus one-click Demo and Guest sessions.</sub><br /><br />
      <img src="docs/images/auth-studio.png" alt="Auth Studio" />
    </td>
  </tr>
</table>

---

## Architecture Modules & Repository Layout

```text
ChakraAI/
├── backend/
│   ├── app/
│   │   ├── main.py                      # FastAPI entrypoint, CORS, Prometheus /metrics, SPA static mount
│   │   ├── core/                        # config.py, logging.py, metrics.py, security.py (bcrypt + HS256 JWT)
│   │   ├── api/                         # auth, health, interviews, meetings, reports, resumes, voice, deps
│   │   ├── realtime/
│   │   │   ├── state_machine.py         # Server-authoritative InterviewState & ALLOWED_TRANSITIONS
│   │   │   ├── events.py                # AsyncEventBus & VoiceEvent dispatcher
│   │   │   ├── session_gateway.py       # Isolated per-interview SessionContext manager
│   │   │   ├── websocket.py             # /ws/interview/{id} bi-directional voice & turn gateway
│   │   │   └── meeting_hub.py           # /ws/meeting/{room_code} 250+ seat WebRTC signaling + polls + AI notes
│   │   ├── voice/
│   │   │   ├── interruption.py          # InterruptionManager, turn_id, playback_generation_id, CancellationToken
│   │   │   ├── stt.py / tts.py / vad.py # Pluggable Whisper/OpenAI STT, Neural TTS, PCM RMS/VAD utilities
│   │   ├── ai/
│   │   │   ├── orchestrator.py          # Coordinates turn lifecycle, memory, scoring & plain-text cleaning
│   │   │   ├── llm.py                   # Multi-provider LLM engine (auto: OpenAI / Gemini / intelligent fallback)
│   │   │   ├── context_engine.py        # Builds grounded session + resume/JD prompt context
│   │   │   ├── memory.py                # Tracks covered topics, prior turns & continuity
│   │   │   ├── question_engine.py       # 15 role tracks, openings & code/SQL review prompts
│   │   │   ├── followup_engine.py       # Intent detection (clarify, hint, code, answer) & deep probes
│   │   │   ├── evaluation_engine.py     # Mathematical turn scoring & weighted criterion recalculation
│   │   │   ├── knowledge_base.py        # Role banks & technical answer analyzer
│   │   │   └── domain_knowledge.py      # Deep LLM/RAG/Fine-Tuning/MoE/Distributed Systems encyclopedia
│   │   ├── intelligence/                # resume_parser, jd_analyzer, candidate_profiler, resume_advisor
│   │   └── database/                    # Async SQLAlchemy engine, 11 ORM models, InterviewRepository
│   ├── tests/                           # 18 pytest specs (AI depth, API/WS, meetings, resume/JD, state machine)
│   └── requirements.txt
├── frontend/
│   ├── public/vad-processor.js          # Web Audio AudioWorklet processor (768-sample RMS/Peak/dBFS/ZCR)
│   └── src/
│       ├── modules/                     # dashboard, interview-setup, resume-manager, voice-room,
│       │                                # meeting-room, analytics, settings, auth
│       ├── components/                  # VoiceOrb, SensitivityMeter, EvaluationCriteriaBuilder,
│       │                                # ScheduleAlarmManager, AmbientBackdrop, ChakraLogo
│       ├── services/                    # audioEngine, speechEngine, mediaRecorderEngine, wsClient,
│       │                                # meetingClient, alarmService, apiClient
│       └── stores/useVoiceRoomStore.ts  # Independent reactive store for the live Voice Room
├── docs/
│   ├── ARCHITECTURE.md                  # Extended diagrams & protocol internals
│   └── images/                          # Verified screenshots of every module
├── infrastructure/
│   ├── docker/                          # Dockerfile.backend & Dockerfile.frontend
│   └── nginx/nginx.conf                 # Reverse proxy with WebSocket upgrade support
├── Dockerfile                           # Production multi-stage full-stack image
├── docker-compose.yml                   # Postgres (pgvector) + Redis + MinIO + FastAPI + Nginx
├── render.yaml                          # Render Blueprint auto-deploy manifest
└── .github/workflows/ci.yml             # Automated backend pytest + frontend TypeScript/Vite build
```

---

## API & WebSocket Reference

### REST API (`/api/v1`)

| Domain | Endpoints | Responsibility |
| :--- | :--- | :--- |
| **Health & Metrics** | `GET /api/v1/health`, `GET /metrics` | Runtime status, provider key availability, Prometheus counters/latencies |
| **Auth & Preferences** | `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `GET /api/v1/auth/me`, `PUT /api/v1/auth/preferences` | Salted `bcrypt` + `HS256` JWT auth, candidate sensitivity/mic gain/barge-in preferences |
| **Resumes & JDs** | `POST /api/v1/documents/resumes/upload`, `POST /api/v1/documents/resumes/text`, `GET /api/v1/documents/resumes`, `POST /api/v1/documents/jds`, `GET /api/v1/documents/jds` | Upload/parse resumes & job descriptions with prompt-injection sanitization |
| **Document AI Tools** | `POST /api/v1/documents/match-profile`, `POST /api/v1/documents/resume-updates`, `POST /api/v1/documents/search-jobs`, `POST /api/v1/documents/resume-interviewer/start`, `POST /api/v1/documents/resume-interviewer/turn` | Skill correlation, AI resume rewrite advisor, job matching, embedded resume Q&A |
| **Interviews & Reports** | `POST /api/v1/interviews`, `GET /api/v1/interviews`, `GET /api/v1/interviews/{id}`, `POST /api/v1/interviews/{id}/finish`, `POST /api/v1/interviews/{id}/evaluate`, `GET /api/v1/reports` | Session creation, custom rubric criteria, transcript evaluation & weight recalculation |
| **Voice Processing** | `POST /api/v1/voice/transcribe`, `POST /api/v1/voice/tts` | Server-side STT / TTS proxy keeping API keys off the client |
| **Video Meetings** | `GET /api/v1/meetings`, `POST /api/v1/meetings`, `GET /api/v1/meetings/{room_code}` | Create/inspect `200–300` seat meetings (`chk-xxx-xxx` codes) |

### WebSockets

| Socket | Client → Server Messages | Server → Client Events |
| :--- | :--- | :--- |
| **`/ws/interview/{interview_id}`** | `session.start`, `turn.submit`, `code.submit`, `barge_in`, `session.pause`, `session.resume`, `settings.update` | `session.state`, `response.completed`, `response.interrupted`, `metrics.update`, `error` |
| **`/ws/meeting/{room_code}`** | `webrtc.offer`, `webrtc.answer`, `webrtc.ice`, `media.state`, `chat.send`, `ai.ask`, `notes.update`, `poll.create`, `poll.vote` | `room.state`, `participant.joined`, `participant.left`, `chat.message`, `ai.response`, `poll.updated`, `notes.synced` |

---

## Database Schema (11 SQLAlchemy Tables)

Defined in [backend/app/database/models.py](backend/app/database/models.py):

| Table | Purpose |
| :--- | :--- |
| `users`, `user_profiles`, `user_preferences` | Accounts, target role/skills, voice sensitivity/mic gain/silence timeout/barge-in config |
| `resumes`, `job_descriptions` | Raw text and structured parsed JSON (projects, qualifications, certifications, required skills) |
| `interviews`, `interview_sessions` | Interview configuration, server-authoritative `state`, `active_turn_id`, `playback_generation_id`, latency metrics |
| `messages`, `interview_questions` | Conversation transcript turns (`user`, `assistant`, `interrupted`, `latency_ms`) & generated/follow-up questions |
| `answer_evaluations`, `interview_reports` | Per-turn 5-axis rubric scores, overall weighted score, custom `criteria_breakdown`, strengths & improvements |
| `usage_logs` | Provider (`openai`, `gemini`, `chakra-local`), operation, and execution latency logs |

---

## Quick Start & Deployment

### Option 1 — Run Locally

```bash
# 1. Install Python dependencies
pip install -r backend/requirements.txt

# 2. Build the React + TypeScript frontend
cd frontend && npm install && npm run build && cd ..

# 3. Start FastAPI (serves API, WebSockets & built React app at http://127.0.0.1:8000)
uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
```

> **Optional API keys:** Copy `.env.example` to `.env` to add `OPENAI_API_KEY` or `GEMINI_API_KEY`. Built-in deterministic interview, RAG/LLM encyclopedia, and rubric evaluation engines work out of the box even with no API keys.

### Option 2 — Single-Container Docker

```bash
docker build -t chakra-ai .
docker run -p 8000:8000 chakra-ai
```

### Option 3 — Full Stack Docker Compose (`pgvector` + `Redis` + `MinIO` + `Nginx`)

```bash
docker compose up --build
```

### Option 4 — 1-Click Cloud Deploy on Render

This repository is live on Render at **[chakra-ai-lp4z.onrender.com](https://chakra-ai-lp4z.onrender.com)** using [render.yaml](render.yaml) and the multi-stage [Dockerfile](Dockerfile) (`healthCheckPath: /api/v1/health`).

---

## Running Tests

```bash
# Backend test suite (18 tests covering AI depth, API/WebSocket lifecycle, meetings, resume/JD & state machine)
python -m pytest backend/tests -v

# Frontend TypeScript check & production Vite bundle
cd frontend && npm run build
```

All CI checks run automatically on every push to `main` via [.github/workflows/ci.yml](.github/workflows/ci.yml).
