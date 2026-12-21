from contextlib import asynccontextmanager
from fastapi import FastAPI, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from prometheus_client import CONTENT_TYPE_LATEST, generate_latest

from .api import auth, health, interviews, meetings, reports, resumes, voice
from .core.config import get_settings
from .core.logging import get_logger
from .database.db import init_db
from .realtime.meeting_hub import router as meeting_ws_router
from .realtime.websocket import router as ws_router

logger = get_logger("app.main")


@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_db()
    logger.info("Chakra AI Interview Platform initialized")
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title=settings.app_name, version="2.0.0", lifespan=lifespan)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=[
            "http://127.0.0.1:5173",
            "http://localhost:5173",
            "http://127.0.0.1:8000",
            "http://localhost:8000",
        ],
        allow_origin_regex=r"^https?://.+$",
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.middleware("http")
    async def static_assets_cors_headers(request, call_next):
        response = await call_next(request)
        path = request.url.path
        if path.startswith("/assets/") or path in {"/favicon.svg", "/vad-processor.js"}:
            response.headers.setdefault("Access-Control-Allow-Origin", "*")
        return response

    app.include_router(health.router)
    app.include_router(auth.router)
    app.include_router(resumes.router)
    app.include_router(interviews.router)
    app.include_router(reports.router)
    app.include_router(voice.router)
    app.include_router(meetings.router)
    app.include_router(ws_router)
    app.include_router(meeting_ws_router)

    @app.get("/metrics")
    async def prometheus_metrics():
        return Response(content=generate_latest(), media_type=CONTENT_TYPE_LATEST)

    dist_dir = settings.frontend_dist_dir
    if dist_dir.exists():
        index_html = dist_dir / "index.html"

        if index_html.exists():
            @app.get("/", include_in_schema=False)
            async def serve_spa_index():
                return FileResponse(
                    index_html,
                    headers={
                        "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
                        "Pragma": "no-cache",
                    },
                )

        app.mount("/", StaticFiles(directory=str(dist_dir), html=True), name="frontend")

    return app


app = create_app()
