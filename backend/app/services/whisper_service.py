import io
import json
import logging
import threading
import time
import uuid
from pathlib import Path
from typing import Dict, List, Optional

import librosa
import numpy as np
import soundfile as sf
from faster_whisper import WhisperModel
from google.genai import types
from pydantic import BaseModel

from backend.app.api.schemas import TranscriptSegment
from backend.app.config import settings
from backend.app.services.diarization_service import DiarizationTurn
from backend.app.services.gemini_service import gemini_service

logger = logging.getLogger("meetmind.whisper")


class _AudioTurnSchema(BaseModel):
    start_sec: float
    end_sec: float
    speaker: str
    text: str
    language: str = "ta-en"


class _AudioTranscriptSchema(BaseModel):
    segments: List[_AudioTurnSchema]


class WhisperService:
    def __init__(self):
        self._model: Optional[WhisperModel] = None
        self._model_lock = threading.Lock()
        self._cooldown_lock = threading.Lock()
        # model_name -> unix timestamp until which we skip Gemini audio calls
        self._model_cooldowns: Dict[str, float] = {}

    def _get_model(self) -> WhisperModel:
        if self._model is None:
            with self._model_lock:
                # Double-checked locking prevents loading duplicate models on parallel chunks
                if self._model is None:
                    logger.info(
                        f"Loading Faster-Whisper model '{settings.WHISPER_MODEL_SIZE}' on {settings.WHISPER_DEVICE}..."
                    )
                    self._model = WhisperModel(
                        settings.WHISPER_MODEL_SIZE,
                        device=settings.WHISPER_DEVICE,
                        compute_type=settings.WHISPER_COMPUTE_TYPE,
                        cpu_threads=4,
                    )
        return self._model

    def _is_model_cooled_down(self, model_name: str) -> bool:
        with self._cooldown_lock:
            until = self._model_cooldowns.get(model_name, 0.0)
            return time.time() < until

    def _mark_model_cooldown(self, model_name: str, seconds: int = 300) -> None:
        with self._cooldown_lock:
            self._model_cooldowns[model_name] = time.time() + seconds

    @staticmethod
    def _align_speaker(
        seg_start: float, seg_end: float, turns: List[DiarizationTurn]
    ) -> str:
        if not turns:
            return "Speaker 1"

        best_speaker = turns[0].speaker
        max_overlap = -1.0

        for turn in turns:
            overlap_start = max(seg_start, turn.start)
            overlap_end = min(seg_end, turn.end)
            overlap = max(0.0, overlap_end - overlap_start)
            if overlap > max_overlap:
                max_overlap = overlap
                best_speaker = turn.speaker

        return best_speaker

    @staticmethod
    def _prepare_clean_audio(wav_path: Path) -> tuple[np.ndarray, int, float, bytes]:
        """Normalizes audio to 16kHz mono float32, skips pure silence, and returns compact FLAC bytes."""
        audio, sr = sf.read(str(wav_path), dtype="float32")
        if audio.ndim > 1:
            audio = np.mean(audio, axis=1)
        if len(audio) == 0:
            return audio, 16000, 0.0, b""

        if sr != 16000:
            audio = librosa.resample(audio, orig_sr=sr, target_sr=16000)
            sr = 16000

        # Fast Silence Gate: skip API/Whisper calls completely on silent 5s chunks
        rms = float(np.sqrt(np.mean(np.square(audio))))
        peak = float(np.max(np.abs(audio)))
        if peak < 0.005 or rms < 0.0015:
            return np.array([], dtype=np.float32), 16000, 0.0, b""

        # Peak-normalize quiet mic recordings so soft Tamil syllables aren't dropped
        if 1e-4 < peak < 0.85:
            audio = audio * (0.9 / peak)

        audio = np.ascontiguousarray(audio, dtype=np.float32)
        duration_sec = round(len(audio) / float(sr), 2)

        buf = io.BytesIO()
        sf.write(buf, audio, sr, format="FLAC")
        return audio, sr, duration_sec, buf.getvalue()

    @staticmethod
    def _build_diarization_hint(
        chunk_offset: float, duration_sec: float, turns: List[DiarizationTurn]
    ) -> str:
        if not turns:
            return "Label distinct voices as Speaker 1, Speaker 2, etc."

        chunk_end = chunk_offset + duration_sec
        relevant = [
            t for t in turns if t.end > chunk_offset and t.start < chunk_end
        ]
        if not relevant:
            return "Label distinct voices as Speaker 1, Speaker 2, etc."

        lines = [
            f"{max(0.0, round(t.start - chunk_offset, 2))}-{min(duration_sec, round(t.end - chunk_offset, 2))}s: {t.speaker}"
            for t in relevant[:25]
        ]
        return "Reference speakers: " + "; ".join(lines)

    @staticmethod
    def _build_gen_config(model_name: str) -> types.GenerateContentConfig:
        config_kwargs = dict(
            response_mime_type="application/json",
            response_schema=_AudioTranscriptSchema,
            automatic_function_calling=types.AutomaticFunctionCallingConfig(
                disable=True
            ),
            temperature=0.1,
        )
        # Only attach thinking_config on non-lite Flash models (flash-lite returns 400 INVALID_ARGUMENT)
        if "lite" not in model_name.lower():
            try:
                config_kwargs["thinking_config"] = types.ThinkingConfig(
                    thinking_budget=0
                )
            except Exception:
                pass
        return types.GenerateContentConfig(**config_kwargs)

    def _transcribe_with_gemini_audio(
        self,
        flac_bytes: bytes,
        duration_sec: float,
        chunk_index: int,
        chunk_offset: float,
        diarization_turns: List[DiarizationTurn],
        language: str,
    ) -> Optional[List[TranscriptSegment]]:
        if not flac_bytes or duration_sec <= 0:
            return []

        try:
            clients = gemini_service._get_clients()
            models = gemini_service._get_models()

            normalized_lang = (language or "").strip().lower()
            if normalized_lang in ("", "auto", "all", "tanglish"):
                lang_hint = "Languages: Tamil, English, Tanglish (write Tamil in Tamil script/clean Tanglish, keep English technical words in English)."
            else:
                lang_hint = f"Primary language: '{normalized_lang}'."

            diarization_hint = self._build_diarization_hint(
                chunk_offset, duration_sec, diarization_turns
            )

            prompt = (
                f"Transcribe this {duration_sec:.2f}s audio clip verbatim into timestamped speaker turns. "
                f"{lang_hint} {diarization_hint} "
                f"If silent/noise only, return []. Keep timestamps within 0.0-{duration_sec:.2f}s. No repeated syllables."
            )

            for model_name in models:
                if self._is_model_cooled_down(model_name):
                    continue

                gen_config = self._build_gen_config(model_name)
                all_rate_limited = True

                for client in clients:
                    try:
                        response = client.models.generate_content(
                            model=model_name,
                            contents=[
                                types.Part.from_bytes(
                                    data=flac_bytes, mime_type="audio/flac"
                                ),
                                prompt,
                            ],
                            config=gen_config,
                        )
                        all_rate_limited = False
                        if not response.text:
                            continue

                        parsed = json.loads(response.text)
                        raw_segments = parsed.get("segments", [])
                        results: List[TranscriptSegment] = []
                        prev_txt = ""

                        for item in raw_segments:
                            txt = (item.get("text") or "").strip()
                            if not txt or txt == prev_txt:
                                continue
                            prev_txt = txt

                            rel_start = max(
                                0.0, min(duration_sec, float(item.get("start_sec", 0.0)))
                            )
                            rel_end = max(
                                rel_start + 0.1,
                                min(
                                    duration_sec,
                                    float(item.get("end_sec", rel_start + 0.5)),
                                ),
                            )

                            abs_start = round(chunk_offset + rel_start, 2)
                            abs_end = round(chunk_offset + rel_end, 2)

                            raw_spk = (item.get("speaker") or "").strip()
                            spk = (
                                raw_spk
                                if raw_spk
                                else self._align_speaker(
                                    abs_start, abs_end, diarization_turns
                                )
                            )

                            results.append(
                                TranscriptSegment(
                                    id=str(uuid.uuid4()),
                                    chunk_index=chunk_index,
                                    start_time=abs_start,
                                    end_time=abs_end,
                                    speaker=spk,
                                    text=txt,
                                    original_text=txt,
                                    language=(item.get("language") or "auto").strip(),
                                    confidence=0.96,
                                )
                            )

                        logger.info(
                            "Gemini multimodal audio transcription succeeded on chunk %d (%d segments).",
                            chunk_index,
                            len(results),
                        )
                        return results
                    except Exception as exc:
                        err_str = str(exc)
                        logger.warning(
                            "Gemini audio transcription failed on '%s': %s",
                            model_name,
                            exc,
                        )
                        if "400" in err_str or "INVALID_ARGUMENT" in err_str:
                            # Don't waste more calls on a model rejecting the payload shape
                            all_rate_limited = False
                            self._mark_model_cooldown(model_name, seconds=600)
                            break
                        if "429" not in err_str and "RESOURCE_EXHAUSTED" not in err_str:
                            all_rate_limited = False

                if all_rate_limited:
                    logger.warning(
                        "All Gemini keys hit 429 on '%s'; cooling down audio calls for 5 min.",
                        model_name,
                    )
                    self._mark_model_cooldown(model_name, seconds=300)
        except Exception as exc:
            logger.warning(
                "Gemini audio pipeline unavailable, falling back to Whisper: %s", exc
            )
        return None

    def transcribe_and_align(
        self,
        wav_path: Path,
        chunk_index: int,
        chunk_offset: float,
        diarization_turns: List[DiarizationTurn],
        language: str = "auto",
    ) -> List[TranscriptSegment]:
        audio, sr, duration_sec, flac_bytes = self._prepare_clean_audio(wav_path)
        if len(audio) == 0:
            return []

        # 1. Primary: Native Gemini multimodal FLAC audio transcription + speaker alignment
        gemini_segments = self._transcribe_with_gemini_audio(
            flac_bytes=flac_bytes,
            duration_sec=duration_sec,
            chunk_index=chunk_index,
            chunk_offset=chunk_offset,
            diarization_turns=diarization_turns,
            language=language,
        )
        if gemini_segments is not None:
            return gemini_segments

        # 2. Offline Fallback: Local Faster-Whisper (fast beam_size=1 + 4 CPU threads)
        model = self._get_model()
        normalized = (language or "").strip().lower()
        lang_arg = (
            None if normalized in ("", "auto", "all", "tanglish") else normalized
        )

        segments_gen, info = model.transcribe(
            audio,
            language=lang_arg,
            task="transcribe",
            beam_size=1,
            vad_filter=True,
            vad_parameters={"min_silence_duration_ms": 350},
            condition_on_previous_text=False,
            compression_ratio_threshold=2.2,
            no_speech_threshold=0.6,
            initial_prompt=None,
        )

        detected_lang = getattr(info, "language", lang_arg or "auto")
        aligned_segments: List[TranscriptSegment] = []
        prev_text = ""

        for seg in segments_gen:
            cleaned_text = seg.text.strip()
            if not cleaned_text or cleaned_text == prev_text:
                continue
            prev_text = cleaned_text

            abs_start = round(chunk_offset + seg.start, 2)
            abs_end = round(chunk_offset + seg.end, 2)
            speaker_label = self._align_speaker(abs_start, abs_end, diarization_turns)

            aligned_segments.append(
                TranscriptSegment(
                    id=str(uuid.uuid4()),
                    chunk_index=chunk_index,
                    start_time=abs_start,
                    end_time=abs_end,
                    speaker=speaker_label,
                    text=cleaned_text,
                    original_text=cleaned_text,
                    language=detected_lang,
                    confidence=round(float(getattr(seg, "avg_logprob", -0.2)), 3),
                )
            )

        return aligned_segments


whisper_service = WhisperService()