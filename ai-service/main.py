"""Root entry point alias allowing both `uvicorn main:app` and `uvicorn app.main:app`."""

from app.main import app

__all__ = ["app"]
