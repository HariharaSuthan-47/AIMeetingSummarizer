from __future__ import annotations

import os
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BASE_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "MeetMind AI"
    APP_VERSION: str = "1.0.0"
    APP_ENV: str = "development"
    ENVIRONMENT: str = ""
    HOST: str = "0.0.0.0"
    PORT: int = 8000

    # CORS
    ALLOWED_ORIGINS: str = ""
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    # Storage paths
    STORAGE_DIR: Path = BASE_DIR / "storage"
    AUDIO_DIR: Path = BASE_DIR / "storage" / "audio"
    AUDIO_RAW_DIR: Path = BASE_DIR / "storage" / "audio_raw"
    AUDIO_ENHANCED_DIR: Path = BASE_DIR / "storage" / "audio_enhanced"
    REPORTS_DIR: Path = BASE_DIR / "storage" / "reports"
    DOCUMENTS_DIR: Path = BASE_DIR / "storage" / "documents"
    CHROMA_DIR: Path = BASE_DIR / "storage" / "chroma"
    MEETINGS_DB_PATH: Path = BASE_DIR / "storage" / "meetings_db.json"

    # Upload & Audio Settings
    MAX_UPLOAD_MB: int = 250
    SAMPLE_RATE: int = 16000
    ENABLE_NOISE_REDUCTION: bool = True
    DEFAULT_LANGUAGE: str = "auto"

    # Whisper & Diarization
    WHISPER_MODEL_SIZE: str = "base"
    WHISPER_DEVICE: str = "cpu"
    WHISPER_COMPUTE_TYPE: str = "int8"
    HF_TOKEN: str = ""
    HUGGINGFACE_TOKEN: str = ""
    ENABLE_DIARIZATION: bool = False

    # Gemini AI
    GEMINI_API_KEY: str = ""
    GEMINI_API_KEYS: str = ""
    GEMINI_MODEL: str = "gemini-3.5-flash"
    GEMINI_FALLBACK_MODEL: str = "gemini-3.5-flash-lite"

    # Optional Supabase persistence
    SUPABASE_URL: str = ""
    SUPABASE_KEY: str = ""
    SUPABASE_ANON_KEY: str = ""
    SUPABASE_SERVICE_ROLE_KEY: str = ""
    SUPABASE_STORAGE_BUCKET: str = "meeting-audio"

    # Optional Unicode / Tamil PDF Font override
    TAMIL_FONT_PATH: str = ""

    def model_post_init(self, __context) -> None:
        if self.ENVIRONMENT.strip() and self.APP_ENV == "development":
            self.APP_ENV = self.ENVIRONMENT.strip()
        if not self.ENVIRONMENT.strip():
            self.ENVIRONMENT = self.APP_ENV

        if not self.HF_TOKEN and self.HUGGINGFACE_TOKEN:
            self.HF_TOKEN = self.HUGGINGFACE_TOKEN
        elif not self.HUGGINGFACE_TOKEN and self.HF_TOKEN:
            self.HUGGINGFACE_TOKEN = self.HF_TOKEN

        self.GEMINI_API_KEY = self.GEMINI_API_KEY.strip()
        if not self.GEMINI_API_KEY and self.GEMINI_API_KEYS.strip():
            keys = [k.strip() for k in self.GEMINI_API_KEYS.split(",") if k.strip()]
            if keys:
                self.GEMINI_API_KEY = keys[0]

        self.SUPABASE_URL = self.SUPABASE_URL.strip()
        self.SUPABASE_KEY = (
            self.SUPABASE_KEY.strip()
            or self.SUPABASE_SERVICE_ROLE_KEY.strip()
            or self.SUPABASE_ANON_KEY.strip()
        )

    @property
    def gemini_api_keys_list(self) -> list[str]:
        keys = [k.strip() for k in self.GEMINI_API_KEYS.split(",") if k.strip()]
        if self.GEMINI_API_KEY and self.GEMINI_API_KEY not in keys:
            keys.insert(0, self.GEMINI_API_KEY)
        return keys

    @property
    def cors_origins_list(self) -> list[str]:
        import json

        value = (self.ALLOWED_ORIGINS or self.CORS_ORIGINS).strip()
        if value == "*":
            origins = ["*"]
        elif value.startswith("["):
            try:
                parsed = json.loads(value)
                origins = (
                    [str(origin).strip().strip('"') for origin in parsed if str(origin).strip()]
                    if isinstance(parsed, list)
                    else []
                )
            except json.JSONDecodeError:
                origins = []
        else:
            origins = [origin.strip().strip('"') for origin in value.split(",") if origin.strip().strip('"')]

        production_origin = "https://ai-meeting-summarizer-sb27.vercel.app"
        if self.APP_ENV.strip().lower() == "production" and production_origin not in origins:
            origins.append(production_origin)
        return origins

    def ensure_directories(self) -> None:
        for path_str in (
            self.STORAGE_DIR,
            self.AUDIO_DIR,
            self.AUDIO_RAW_DIR,
            self.AUDIO_ENHANCED_DIR,
            self.REPORTS_DIR,
            self.DOCUMENTS_DIR,
            self.CHROMA_DIR,
        ):
            os.makedirs(path_str, exist_ok=True)

    @property
    def STORAGE_PATH(self) -> Path:
        return self.STORAGE_DIR

    @property
    def AUDIO_RAW_PATH(self) -> Path:
        return self.AUDIO_RAW_DIR

    @property
    def AUDIO_ENHANCED_PATH(self) -> Path:
        return self.AUDIO_ENHANCED_DIR

    @property
    def REPORTS_PATH(self) -> Path:
        return self.REPORTS_DIR

    @property
    def DOCUMENTS_PATH(self) -> Path:
        return self.DOCUMENTS_DIR

    @property
    def LOCAL_DB_FILE(self) -> Path:
        return self.MEETINGS_DB_PATH

    @property
    def MEETINGS_DB_FILE(self) -> Path:
        return self.MEETINGS_DB_PATH

    @property
    def DOCUMENTS_DB_FILE(self) -> Path:
        return self.STORAGE_DIR / "documents_db.json"


settings = Settings()
settings.ensure_directories()