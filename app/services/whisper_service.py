import logging
import uuid
from pathlib import Path
from typing import List, Optional

import librosa
import numpy as np
import soundfile as sf
from faster_whisper import WhisperModel

from app.api.schemas import TranscriptSegment
from app.config import settings
from app.services.diarization_service import DiarizationTurn

logger = logging.getLogger("meetmind.whisper")


class WhisperService:
    def __init__(self):
        self._model: Optional[WhisperModel] = None

    def _get_model(self) -> WhisperModel:
        if self._model is None:
            logger.info(
                f"Loading Faster-Whisper model '{settings.WHISPER_MODEL_SIZE}' on {settings.WHISPER_DEVICE}..."
            )
            self._model = WhisperModel(
                settings.WHISPER_MODEL_SIZE,
                device=settings.WHISPER_DEVICE,
                compute_type=settings.WHISPER_COMPUTE_TYPE,
            )
        return self._model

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

    def transcribe_and_align(
        self,
        wav_path: Path,
        chunk_index: int,
        chunk_offset: float,
        diarization_turns: List[DiarizationTurn],
        language: str = "auto",
    ) -> List[TranscriptSegment]:
        model = self._get_model()
        lang_arg = None if language in ("auto", "", None) else language

        # Load WAV as float32 ndarray so faster-whisper skips PyAV decode_audio (av.open metadata_errors incompatibility)
        audio, sr = sf.read(str(wav_path), dtype="float32")
        if audio.ndim > 1:
            audio = np.mean(audio, axis=1)
        if len(audio) == 0:
            return []
        if sr != 16000:
            audio = librosa.resample(audio, orig_sr=sr, target_sr=16000)
        audio = np.ascontiguousarray(audio, dtype=np.float32)

        segments_gen, info = model.transcribe(
            audio,
            language=lang_arg,
            beam_size=5,
            vad_filter=True,
            vad_parameters={"min_silence_duration_ms": 400},
            condition_on_previous_text=False,
        )

        detected_lang = getattr(info, "language", lang_arg or "en")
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