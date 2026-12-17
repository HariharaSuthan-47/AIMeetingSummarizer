"""Unified configuration re-export.

All backend modules should use `backend.app.config.settings`. This module
re-exports the canonical settings instance for backwards compatibility.
"""

from backend.app.config import BASE_DIR, Settings, settings

__all__ = ["BASE_DIR", "Settings", "settings"]
