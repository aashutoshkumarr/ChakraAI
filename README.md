# Chakra AI — Real-Time Voice Interview Platform

An event-driven, voice-first AI interview platform modeled after GPT Advanced Voice & HackerRank Chakra AI.

## Architecture

- **Frontend (`frontend/`)**: React + Vite + TypeScript + Tailwind CSS
  - **Dashboard**, **Interview Setup** (Mock Coaching vs Live Assessment), **Resume & JD Manager**, **Voice Room** (independent state store, 60fps reactive Voice Orb, AudioWorklet VAD + 400ms pre-roll WAV capture, instant barge-in, Candidate Camera PiP + Screen Share + 720p30 Composite Recording), **Evaluation Reports** (6-axis scorecard), and **Settings**.
- **Backend (`backend/`)**: Modular Python + FastAPI + WebSockets + Async SQLAlchemy
  - **Realtime Layer (`backend/app/realtime/`)**: Async `EventBus`, server-authoritative `InterviewStateMachine`, WebSocket gateway (`/ws/interview/{id}`).
  - **Voice Intelligence (`backend/app/voice/`)**: `InterruptionManager` (turn IDs, playback generation IDs, `CancellationToken`), pluggable STT/TTS, PCM VAD helpers.
  - **8 AI & Document Engines (`backend/app/ai/`, `backend/app/intelligence/`)**: `LlmEngine`, `ContextEngine`, `MemoryEngine`, `QuestionEngine`, `FollowupEngine`, `EvaluationEngine`, `resume_parser`, `jd_analyzer`, `candidate_profiler`.
- **Infrastructure (`infrastructure/`, `docker-compose.yml`)**: PostgreSQL (`pgvector`), Redis, MinIO (S3), Nginx reverse proxy, Prometheus `/metrics`.

## Local Quick Start

1. Build frontend (already built into `frontend/dist` or run `cd frontend && npm run build`).
2. Start the FastAPI server (serves both API/WebSockets and the built React frontend):
   ```bash
   uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
   ```
3. Open [http://127.0.0.1:8000](http://127.0.0.1:8000) in Chrome or Edge.

## Running Tests

```bash
python -m pytest backend/tests -v
```

## Production & Cloud Deployment

This repository includes a full-stack multi-stage [Dockerfile](Dockerfile) (building `frontend/dist` and serving both REST/WebSockets and static assets from FastAPI on `$PORT`), a [render.yaml](render.yaml) Blueprint, and [docker-compose.yml](docker-compose.yml) (with PostgreSQL `pgvector`, Redis, MinIO, and Nginx).

### Deploy on Render / Railway / Cloud Run

1. Connect the `ChakraAI` GitHub repository to Render (**New -> Blueprint**) or Railway (**Deploy from GitHub repo**).
2. `render.yaml` / `Dockerfile` builds the Vite frontend + FastAPI backend automatically and exposes health check `/api/v1/health`.
3. Optionally configure `OPENAI_API_KEY` or `GEMINI_API_KEY` in environment variables (built-in deterministic AI interview, evaluation, and RAG/LLM engines work out of the box even with no API key).

### Run with Docker

```bash
docker build -t chakra-ai .
docker run -p 8000:8000 chakra-ai
```
