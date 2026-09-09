"""Application settings loaded from environment variables."""
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    AI_SERVICE_PORT: int = 8000
    BACKEND_URL: str = "http://backend:5000"
    AI_MODEL_PATH: str = "/app/models"


settings = Settings()
