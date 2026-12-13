import logging
import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List

import librosa
import numpy as np
import soundfile as sf

from app.config import settings

logger = logging.getLogger("meetmind.diarization")


@dataclass
class DiarizationTurn:
    start: float
    end: float
    speaker: str


class DiarizationService:
    def __init__(self):
        self._pyannote_pipeline = None
        self._pyannote_initialized = False
        self._init_lock = threading.Lock()
        self._meeting_centroids: Dict[str, List[np.ndarray]] = {}
        self._meeting_pyannote_map: Dict[str, Dict[str, str]] = {}

    def _ensure_pyannote(self) -> None:
        if self._pyannote_initialized:
            return
        with self._init_lock:
            if self._pyannote_initialized:
                return
            self._pyannote_initialized = True
            self._init_pyannote()

    def _init_pyannote(self) -> None:
        if not getattr(settings, "ENABLE_DIARIZATION", False):
            logger.info("Pyannote diarization disabled; using acoustic speaker embedding tracker.")
            return
        token = (settings.HF_TOKEN or "").strip()
        if not token:
            logger.info("HF_TOKEN not set; using acoustic speaker embedding tracker.")
            return
        try:
            from pyannote.audio import Pipeline

            try:
                self._pyannote_pipeline = Pipeline.from_pretrained(
                    "pyannote/speaker-diarization-3.1",
                    token=token,
                )
            except TypeError:
                self._pyannote_pipeline = Pipeline.from_pretrained(
                    "pyannote/speaker-diarization-3.1",
                    use_auth_token=token,
                )
            logger.info("Loaded pyannote/speaker-diarization-3.1 pipeline.")
        except Exception as exc:
            logger.warning(f"Pyannote unavailable, falling back to acoustic clustering: {exc}")
            self._pyannote_pipeline = None

    def reset_meeting(self, meeting_id: str) -> None:
        self._meeting_centroids.pop(meeting_id, None)
        self._meeting_pyannote_map.pop(meeting_id, None)

    def _extract_voice_embedding(self, seg_audio: np.ndarray, sr: int) -> np.ndarray:
        # Peak-normalize segment so volume differences don't distort timbre
        peak = np.max(np.abs(seg_audio))
        if peak > 1e-6:
            seg_audio = seg_audio / peak

        # Skip MFCC[0] (overall loudness) so it doesn't dominate cosine similarity
        mfcc = librosa.feature.mfcc(y=seg_audio, sr=sr, n_mfcc=20)[1:]
        mfcc_delta = librosa.feature.delta(mfcc)

        # Fundamental frequency (pitch) & brightness distinguish male/female/different speakers
        f0 = librosa.yin(seg_audio, fmin=65, fmax=400, sr=sr)
        voiced_f0 = f0[(f0 > 70) & (f0 < 380)]
        pitch_mean = float(np.median(voiced_f0)) / 100.0 if len(voiced_f0) > 0 else 1.5
        pitch_std = float(np.std(voiced_f0)) / 50.0 if len(voiced_f0) > 0 else 0.5

        centroid = librosa.feature.spectral_centroid(y=seg_audio, sr=sr)[0]
        cent_mean = float(np.mean(centroid)) / 2000.0

        features = np.concatenate(
            [
                np.mean(mfcc, axis=1) / 20.0,
                np.std(mfcc, axis=1) / 15.0,
                np.mean(mfcc_delta, axis=1) / 5.0,
                np.array([pitch_mean * 3.0, pitch_std, cent_mean * 2.0], dtype=np.float32),
            ]
        )
        return features.astype(np.float32)

    def _match_or_register_speaker(self, meeting_id: str, embedding: np.ndarray) -> str:
        centroids = self._meeting_centroids.setdefault(meeting_id, [])
        norm = np.linalg.norm(embedding)
        if norm > 0:
            embedding = embedding / norm

        if not centroids:
            centroids.append(embedding)
            return "Speaker 1"

        similarities = [float(np.dot(embedding, c)) for c in centroids]
        best_idx = int(np.argmax(similarities))
        best_sim = similarities[best_idx]

        # 0.78 threshold cleanly separates distinct speakers without over-splitting
        if best_sim >= 0.78 or len(centroids) >= 6:
            centroids[best_idx] = 0.8 * centroids[best_idx] + 0.2 * embedding
            centroids[best_idx] /= np.linalg.norm(centroids[best_idx]) + 1e-8
            return f"Speaker {best_idx + 1}"

        centroids.append(embedding)
        return f"Speaker {len(centroids)}"

    def diarize_chunk(
        self, wav_path: Path, meeting_id: str, chunk_offset: float
    ) -> List[DiarizationTurn]:
        self._ensure_pyannote()
        if self._pyannote_pipeline is not None:
            try:
                diarization = self._pyannote_pipeline(str(wav_path))
                annotation = getattr(diarization, "speaker_diarization", diarization)
                turns: List[DiarizationTurn] = []
                label_map = self._meeting_pyannote_map.setdefault(meeting_id, {})
                for turn, _, raw_speaker in annotation.itertracks(yield_label=True):
                    if raw_speaker not in label_map:
                        label_map[raw_speaker] = f"Speaker {len(label_map) + 1}"
                    turns.append(
                        DiarizationTurn(
                            start=round(chunk_offset + turn.start, 2),
                            end=round(chunk_offset + turn.end, 2),
                            speaker=label_map[raw_speaker],
                        )
                    )
                if turns:
                    return turns
            except Exception as exc:
                logger.warning(f"Pyannote chunk inference failed, using fallback: {exc}")

        audio, sr = sf.read(str(wav_path), dtype="float32")
        if audio.ndim > 1:
            audio = np.mean(audio, axis=1)

        total_dur = len(audio) / float(sr)
        if total_dur < 0.2:
            return []

        intervals = librosa.effects.split(audio, top_db=26)
        if len(intervals) == 0:
            return [
                DiarizationTurn(
                    start=round(chunk_offset, 2),
                    end=round(chunk_offset + total_dur, 2),
                    speaker="Speaker 1",
                )
            ]

        turns: List[DiarizationTurn] = []
        for start_sample, end_sample in intervals:
            seg_audio = audio[start_sample:end_sample]
            # Ignore tiny breaths/clicks (< 0.6s) so they don't create false speakers
            if len(seg_audio) < int(0.6 * sr):
                continue

            embedding = self._extract_voice_embedding(seg_audio, sr)
            speaker_label = self._match_or_register_speaker(meeting_id, embedding)

            seg_start = round(chunk_offset + (start_sample / float(sr)), 2)
            seg_end = round(chunk_offset + (end_sample / float(sr)), 2)

            if turns and turns[-1].speaker == speaker_label and (seg_start - turns[-1].end) < 0.8:
                turns[-1].end = seg_end
            else:
                turns.append(DiarizationTurn(start=seg_start, end=seg_end, speaker=speaker_label))

        return turns or [
            DiarizationTurn(
                start=round(chunk_offset, 2),
                end=round(chunk_offset + total_dur, 2),
                speaker="Speaker 1",
            )
        ]


diarization_service = DiarizationService()