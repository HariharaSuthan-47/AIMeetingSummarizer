import logging
import os
from dotenv import load_dotenv
from google import genai
from google.genai import types

load_dotenv()
logger = logging.getLogger("meetmind.gemini")


def get_team_api_keys() -> list[str]:
    raw_keys = os.getenv("GEMINI_API_KEYS", "") or os.getenv("GEMINI_API_KEY", "")
    keys = [k.strip() for k in raw_keys.split(",") if k.strip()]
    return list(dict.fromkeys(keys))


def generate_with_team_fallback(contents, config=None):
    """
    Tries gemini-3.5-flash across all 3 team keys first,
    then falls back to gemini-3.5-flash-lite across all 3 keys.
    """
    api_keys = get_team_api_keys()
    if not api_keys:
        raise RuntimeError("No Gemini API keys found in GEMINI_API_KEYS.")

    models = ["gemini-3.5-flash", "gemini-3.5-flash-lite"]
    last_error = None

    for model_name in models:
        for member_idx, api_key in enumerate(api_keys, start=1):
            client = genai.Client(
                api_key=api_key,
                http_options=types.HttpOptions(timeout=60000),  # 60s timeout
            )
            try:
                response = client.models.generate_content(
                    model=model_name,
                    contents=contents,
                    config=config,
                )
                logger.info(f"Success: Member #{member_idx} on '{model_name}'.")
                return response
            except Exception as err:
                last_error = err
                logger.warning(f"Member #{member_idx} failed on '{model_name}': {err}")
            finally:
                client.close()

    raise RuntimeError(f"All {len(api_keys)} team keys & models failed. Last error: {last_error}")
    