from __future__ import annotations

from dataclasses import dataclass
import logging
from pathlib import Path
from threading import RLock
from typing import Dict, List, Optional

import librosa
import numpy as np
from sklearn.cluster import AgglomerativeClustering
import torch
from pyannote.audio import Pipeline

from backend.app.config import settings

logger = logging.getLogger("meetmind.diarization")


@dataclass
class DiarizationTurn:
    start: float
    end: float
    speaker: str


class DiarizationService:
    def __init__(self) -> None:
        self.pipeline: Optional[Pipeline] = None
        self._load_attempted: bool = False
        self._meeting_speaker_maps: Dict[str, Dict[str, str]] = {}
        self._meeting_turns: Dict[str, List[DiarizationTurn]] = {}
        self._meeting_lock = RLock()

    def load_model(self) -> None:
        if self.pipeline is not None or self._load_attempted:
            return
        self._load_attempted = True

        if not settings.ENABLE_DIARIZATION:
            logger.info("Diarization disabled via ENABLE_DIARIZATION=false.")
            return

        hf_token = (settings.HF_TOKEN or settings.HUGGINGFACE_TOKEN or "").strip()
        if not hf_token:
            logger.warning("HF_TOKEN missing; Pyannote disabled, using acoustic clustering fallback.")
            return

        try:
            self.pipeline = Pipeline.from_pretrained(
                "pyannote/speaker-diarization-3.1",
                token=hf_token,
            )
            device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
            self.pipeline.to(device)
            logger.info(f"Pyannote speaker-diarization-3.1 loaded on {device}")
        except Exception as e:
            error_text = str(e)
            if "403" in error_text or "gated repo" in error_text.lower():
                logger.warning(
                    "Pyannote model access is not granted for this Hugging Face account. "
                    "Accept the model agreements and restart the server; using acoustic clustering fallback."
                )
            else:
                logger.warning("Pyannote unavailable; using acoustic clustering fallback: %s", e)
            self.pipeline = None

    def reset_meeting(self, meeting_id: str) -> None:
        """Clear speaker-label state when a meeting is created or deleted."""
        with self._meeting_lock:
            self._meeting_speaker_maps.pop(str(meeting_id), None)
            self._meeting_turns.pop(str(meeting_id), None)

    def diarize_chunk(
        self,
        wav_path: str | Path,
        meeting_id: str,
        chunk_offset: float = 0.0,
    ) -> List[DiarizationTurn]:
        """Diarize one recording and return absolute-timestamp turns for a meeting."""
        meeting_key = str(meeting_id)
        local_turns = self.diarize(wav_path)

        with self._meeting_lock:
            speaker_map = self._meeting_speaker_maps.setdefault(meeting_key, {})

            absolute_turns: List[DiarizationTurn] = []
            for turn in local_turns:
                raw_label = str(turn.speaker)
                if raw_label not in speaker_map:
                    speaker_number = len(speaker_map)
                    speaker_map[raw_label] = f"SPEAKER_{speaker_number:02d}"

                absolute_turns.append(
                    DiarizationTurn(
                        start=round(turn.start + chunk_offset, 3),
                        end=round(turn.end + chunk_offset, 3),
                        speaker=speaker_map[raw_label],
                    )
                )

            meeting_turns = self._meeting_turns.setdefault(meeting_key, [])
            meeting_turns.extend(absolute_turns)
            meeting_turns = self._merge_adjacent_turns(meeting_turns)
            self._meeting_turns[meeting_key] = meeting_turns

            return absolute_turns

    def get_meeting_turns(self, meeting_id: str) -> List[DiarizationTurn]:
        with self._meeting_lock:
            return list(self._meeting_turns.get(str(meeting_id), []))

    def diarize(
        self,
        audio_path: str | Path,
        num_speakers: Optional[int] = None,
        min_speakers: int = 1,
        max_speakers: int = 6,
    ) -> List[DiarizationTurn]:
        if not settings.ENABLE_DIARIZATION:
            return []

        if self.pipeline is None and not self._load_attempted:
            self.load_model()

        audio_path_str = str(audio_path)

        if self.pipeline is not None:
            try:
                kwargs = {}
                if num_speakers is not None:
                    kwargs["num_speakers"] = num_speakers
                else:
                    kwargs["min_speakers"] = min_speakers
                    kwargs["max_speakers"] = max_speakers

                diarization = self.pipeline(audio_path_str, **kwargs)
                turns: List[DiarizationTurn] = []
                for turn, _, speaker in diarization.itertracks(yield_label=True):
                    turns.append(
                        DiarizationTurn(
                            start=round(float(turn.start), 3),
                            end=round(float(turn.end), 3),
                            speaker=str(speaker),
                        )
                    )
                return self._merge_adjacent_turns(turns)
            except Exception as e:
                logger.warning(f"Pyannote inference failed, using acoustic fallback: {e}")

        return self._acoustic_fallback(audio_path_str, num_speakers=num_speakers)

    def _acoustic_fallback(
        self,
        audio_path: str,
        num_speakers: Optional[int] = None,
        window_sec: float = 2.0,
    ) -> List[DiarizationTurn]:
        try:
            y, sr = librosa.load(audio_path, sr=settings.SAMPLE_RATE, mono=True)
            duration = len(y) / sr
            if duration < 0.5:
                return [DiarizationTurn(start=0.0, end=round(duration, 3), speaker="SPEAKER_00")]

            step = int(window_sec * sr)
            features = []
            timestamps = []

            for start_sample in range(0, len(y), step):
                chunk = y[start_sample : start_sample + step]
                if len(chunk) < int(0.4 * sr):
                    continue
                mfcc = librosa.feature.mfcc(y=chunk, sr=sr, n_mfcc=20)
                features.append(np.mean(mfcc, axis=1))
                t_start = start_sample / sr
                t_end = min((start_sample + len(chunk)) / sr, duration)
                timestamps.append((t_start, t_end))

            if len(features) <= 1:
                return [DiarizationTurn(start=0.0, end=round(duration, 3), speaker="SPEAKER_00")]

            X = np.array(features)
            n_clusters = num_speakers if num_speakers else min(2, len(X))
            labels = AgglomerativeClustering(n_clusters=n_clusters).fit_predict(X)

            turns = [
                DiarizationTurn(
                    start=round(t_start, 3),
                    end=round(t_end, 3),
                    speaker=f"SPEAKER_{int(label):02d}",
                )
                for (t_start, t_end), label in zip(timestamps, labels)
            ]
            return self._merge_adjacent_turns(turns)
        except Exception as e:
            logger.error(f"Acoustic diarization fallback failed: {e}")
            return []

    @staticmethod
    def _merge_adjacent_turns(turns: List[DiarizationTurn], gap_threshold: float = 0.4) -> List[DiarizationTurn]:
        if not turns:
            return []
        merged = [turns[0]]
        for current in turns[1:]:
            prev = merged[-1]
            if current.speaker == prev.speaker and (current.start - prev.end) <= gap_threshold:
                prev.end = max(prev.end, current.end)
            else:
                merged.append(current)
        return merged


diarization_service = DiarizationService()