from pathlib import Path
import sys
import types


BACKEND_ROOT = Path(__file__).resolve().parents[1]
backend_package = types.ModuleType("backend")
backend_package.__path__ = [str(BACKEND_ROOT)]
sys.modules.setdefault("backend", backend_package)

from backend.app.main import app


__all__ = ["app"]
