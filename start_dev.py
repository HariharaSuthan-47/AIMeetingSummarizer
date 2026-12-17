"""
One-command runner to verify environment and start the FastAPI backend server.
Run: python start_dev.py
"""
import os
import shutil
import subprocess
import sys
from pathlib import Path


def main() -> None:
    root = Path(__file__).resolve().parent
    env_file = root / ".env"
    env_example = root / ".env.example"
    if not env_file.exists() and env_example.exists():
        shutil.copy2(env_example, env_file)
        print("[MeetMind AI] Created .env from .env.example — add your GEMINI_API_KEY inside .env")

    port = os.getenv("PORT", "8000")
    print(f"[MeetMind AI] Starting FastAPI backend at http://localhost:{port} (Docs: http://localhost:{port}/docs)")
    subprocess.run(
        [sys.executable, "-m", "uvicorn", "backend.app.main:app", "--host", "0.0.0.0", "--port", str(port), "--reload"],
        cwd=str(root),
        check=True,
    )


if __name__ == "__main__":
    main()
