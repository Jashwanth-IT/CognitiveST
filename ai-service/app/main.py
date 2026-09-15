"""CDSS AI Service — FastAPI entry point."""

from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from loguru import logger

from app.config import settings
from app.routers import analysis, prediction, summary, quality


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("CDSS AI Service starting up...")
    # Pre-warm ML model registry so artifacts are loaded before the first request.
    try:
        from app.services.fusion_service import get_registry
        get_registry()
        logger.info("ML model registry pre-warmed successfully.")
    except Exception as exc:
        logger.warning("ML model registry pre-warm failed (will retry on first request): {}", exc)
    yield
    logger.info("CDSS AI Service shutting down...")


app = FastAPI(
    title="CDSS AI Service",
    description="Clinical Decision Support System — AI/ML Quality Gate & Inference Engine",
    version="1.0.0",
    lifespan=lifespan,
    docs_url="/docs",
    redoc_url="/redoc",
)

# ── CORS Middleware
allowed_origins = [
    "http://localhost:5000",
    "http://localhost:5173",
    "http://backend:5000",
    "http://frontend:5173",
]
if settings.BACKEND_URL and settings.BACKEND_URL not in allowed_origins:
    allowed_origins.append(settings.BACKEND_URL)

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health", tags=["health"])
async def health_check():
    return {"status": "ok", "service": "cdss-ai-service"}


# ── Routers
app.include_router(quality.router, prefix="/quality", tags=["quality"])
app.include_router(analysis.router, prefix="/analyze", tags=["analysis"])
app.include_router(prediction.router, prefix="/predict", tags=["prediction"])
app.include_router(summary.router, prefix="/summarize", tags=["summary"])
