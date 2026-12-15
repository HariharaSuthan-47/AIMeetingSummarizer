import json
import logging
import os
from faster_whisper import WhisperModel
from google.genai import types
from app.services.gemini_client import generate_with_team_fallback

logger = logging.getLogger("meetmind.whisper")

MODEL_SIZE = os.getenv("WHISPER_MODEL_SIZE", "small")
DEVICE = os.getenv("WHISPER_DEVICE", "cpu")
COMPUTE_TYPE = os.getenv("WHISPER_COMPUTE_TYPE", "int8")
ENABLE_GEMINI_FALLBACK = os.getenv("ENABLE_GEMINI_TRANSCRIPTION_FALLBACK", "true").lower() == "true"

# Load local model once at startup
try:
    whisper_model = WhisperModel(
        MODEL_SIZE,
        device=DEVICE,
        compute_type=COMPUTE_TYPE,
        cpu_threads=os.cpu_count() or 4,
    )
    logger.info(f"Local faster-whisper '{MODEL_SIZE}' loaded on {DEVICE}.")
except Exception as e:
    whisper_model = None
    logger.warning(f"Local faster-whisper failed to initialize: {e}")


def transcribe_local_whisper(audio_path: str) -> list[dict]:
    if whisper_model is None:
        raise RuntimeError("Local Whisper model not initialized.")

    segments, _ = whisper_model.transcribe(
        audio_path,
        language=None,
        task="transcribe",
        beam_size=5,
        temperature=[0.0, 0.2, 0.4],
        condition_on_previous_text=False,
        initial_prompt=(
            "Bilingual Tamil and English (Tanglish) workplace meeting. "
            "Speakers switch naturally between தமிழ் and English technical terms."
        ),
        vad_filter=True,
        vad_parameters={
            "threshold": 0.45,
            "min_speech_duration_ms": 250,
            "min_silence_duration_ms": 600,
            "speech_pad_ms": 300,
        },
    )

    results = []
    for seg in segments:
        text = seg.text.strip()
        if text:
            results.append({
                "start": round(seg.start, 2),
                "end": round(seg.end, 2),
                "text": text,
            })
    return results


def transcribe_gemini_fallback(audio_path: str) -> list[dict]:
    with open(audio_path, "rb") as f:
        audio_bytes = f.read()

    prompt = (
        "Transcribe this meeting audio accurately in Tamil and English (Tanglish). "
        "Return ONLY a JSON array of objects with keys: 'start' (float), 'end' (float), 'text' (string). "
        "If silent, return []."
    )

    response = generate_with_team_fallback(
        contents=[
            types.Part.from_bytes(data=audio_bytes, mime_type="audio/wav"),
            prompt,
        ],
        config=types.GenerateContentConfig(response_mime_type="application/json"),
    )
    return json.loads(response.text or "[]")


def transcribe_audio(audio_path: str) -> list[dict]:
    """Main entry point: Local Faster-Whisper first, Gemini 3-key fallback second."""
    try:
        segments = transcribe_local_whisper(audio_path)
        logger.info(f"Local Whisper transcribed {len(segments)} segments.")
        return segments
    except Exception as local_err:
        logger.warning(f"Local Whisper error: {local_err}")
        if not ENABLE_GEMINI_FALLBACK:
            raise
        logger.info("Switching to Gemini 3-member fallback for transcription...")
        return transcribe_gemini_fallback(audio_path)