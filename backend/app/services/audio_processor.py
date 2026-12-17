import logging
import shutil
import subprocess
from pathlib import Path
from typing import List, Tuple

import noisereduce as nr
import numpy as np
import soundfile as sf

from backend.app.config import settings

logger = logging.getLogger("meetmind.audio")

TARGET_SAMPLE_RATE = 16000


def _resolve_ffmpeg_binary() -> str:
    system_ffmpeg = shutil.which("ffmpeg")
    if system_ffmpeg:
        return system_ffmpeg
    try:
        import imageio_ffmpeg

        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        return "ffmpeg"


FFMPEG_BIN = _resolve_ffmpeg_binary()


class AudioProcessor:
    def convert_to_wav(self, input_path: Path, output_wav_path: Path) -> Path:
        """
        Extracts and decodes audio from any audio or video container into 16kHz mono 16-bit PCM WAV.
        """
        output_wav_path.parent.mkdir(parents=True, exist_ok=True)
        cmd = [
            FFMPEG_BIN,
            "-y",
            "-i",
            str(input_path),
            "-vn",
            "-ac",
            "1",
            "-ar",
            str(TARGET_SAMPLE_RATE),
            "-c:a",
            "pcm_s16le",
            str(output_wav_path),
        ]
        result = subprocess.run(cmd, capture_output=True, text=True)
        if result.returncode != 0 or not output_wav_path.exists():
            raise RuntimeError(
                f"Audio extraction/decoding failed. Ensure file contains a valid audio track. Details: {result.stderr[-300:].strip()}"
            )
        return output_wav_path

    def validate_and_get_duration(self, wav_path: Path) -> float:
        if not wav_path.exists() or wav_path.stat().st_size == 0:
            raise ValueError("Extracted WAV file is empty or missing.")
        info = sf.info(str(wav_path))
        duration = float(info.duration)
        if duration < 0.2:
            raise ValueError("Audio duration is too short (< 0.2s) to process.")
        return round(duration, 2)

    def split_wav_into_chunks(
        self,
        master_wav_path: Path,
        meeting_id: str,
        chunk_duration_sec: float = 60.0,
    ) -> List[Tuple[int, float, float, Path]]:
        """
        Splits a long uploaded recording into 60s WAV segments for fast parallel transcription.
        """
        raw_dir = settings.AUDIO_RAW_DIR / meeting_id
        raw_dir.mkdir(parents=True, exist_ok=True)

        audio_data, sr = sf.read(str(master_wav_path), dtype="float32")
        if audio_data.ndim > 1:
            audio_data = np.mean(audio_data, axis=1)

        total_samples = len(audio_data)
        chunk_samples = int(chunk_duration_sec * sr)
        chunks: List[Tuple[int, float, float, Path]] = []

        idx = 0
        for start_sample in range(0, total_samples, chunk_samples):
            end_sample = min(start_sample + chunk_samples, total_samples)
            slice_data = audio_data[start_sample:end_sample]
            if len(slice_data) < int(0.2 * sr):
                continue

            start_offset = round(start_sample / float(sr), 2)
            dur = round(len(slice_data) / float(sr), 2)
            chunk_path = raw_dir / f"chunk_{idx:04d}.wav"
            sf.write(str(chunk_path), slice_data, sr, subtype="PCM_16")
            chunks.append((idx, start_offset, dur, chunk_path))
            idx += 1

        return chunks

    def enhance_chunk(
        self,
        raw_file_path: Path,
        meeting_id: str,
        chunk_index: int,
        apply_noise_reduction: bool = True,
    ) -> Path:
        meeting_enh_dir = settings.AUDIO_ENHANCED_DIR / meeting_id
        meeting_enh_dir.mkdir(parents=True, exist_ok=True)

        enhanced_wav = meeting_enh_dir / f"chunk_{chunk_index:04d}_enhanced.wav"
        temp_wav = None

        # Skip redundant FFmpeg spawn if chunk is already a 16kHz WAV file
        if raw_file_path.suffix.lower() == ".wav":
            try:
                info = sf.info(str(raw_file_path))
                if info.samplerate == TARGET_SAMPLE_RATE:
                    read_path = raw_file_path
                else:
                    temp_wav = meeting_enh_dir / f"chunk_{chunk_index:04d}_decoded.wav"
                    read_path = self.convert_to_wav(raw_file_path, temp_wav)
            except Exception:
                temp_wav = meeting_enh_dir / f"chunk_{chunk_index:04d}_decoded.wav"
                read_path = self.convert_to_wav(raw_file_path, temp_wav)
        else:
            temp_wav = meeting_enh_dir / f"chunk_{chunk_index:04d}_decoded.wav"
            read_path = self.convert_to_wav(raw_file_path, temp_wav)

        audio_data, sr = sf.read(str(read_path), dtype="float32")
        if audio_data.ndim > 1:
            audio_data = np.mean(audio_data, axis=1)

        if len(audio_data) == 0:
            raise ValueError("Decoded audio chunk contains zero samples.")

        if apply_noise_reduction and len(audio_data) > sr // 2:
            try:
                # stationary=True with n_fft=1024 is ~8x faster on CPU than stationary=False
                audio_data = nr.reduce_noise(
                    y=audio_data,
                    sr=sr,
                    stationary=True,
                    prop_decrease=0.80,
                    n_fft=1024,
                )
            except Exception as exc:
                logger.warning(f"Noise reduction fallback on chunk {chunk_index}: {exc}")

        peak = float(np.max(np.abs(audio_data)))
        if peak > 1e-5:
            target_peak = 0.89
            audio_data = audio_data * (target_peak / peak)

        sf.write(str(enhanced_wav), audio_data, sr, subtype="PCM_16")
        if temp_wav is not None:
            temp_wav.unlink(missing_ok=True)
        return enhanced_wav

    def combine_meeting_audio(
        self, meeting_id: str, raw_chunks: List[Path], enhanced_chunks: List[Path]
    ) -> Tuple[Path | None, Path | None]:
        raw_master = None
        enh_master = None

        valid_raw = [p for p in raw_chunks if p and p.exists()]
        if valid_raw:
            raw_master = settings.AUDIO_RAW_DIR / meeting_id / "full_original.wav"
            decoded_parts = []
            for idx, r_path in enumerate(valid_raw):
                if r_path.suffix.lower() == ".wav" and sf.info(str(r_path)).samplerate == TARGET_SAMPLE_RATE:
                    data, _ = sf.read(str(r_path), dtype="float32")
                    decoded_parts.append(data)
                else:
                    tmp = settings.AUDIO_RAW_DIR / meeting_id / f"_merge_{idx:04d}.wav"
                    self.convert_to_wav(r_path, tmp)
                    data, _ = sf.read(str(tmp), dtype="float32")
                    decoded_parts.append(data)
                    tmp.unlink(missing_ok=True)
            if decoded_parts:
                merged_raw = np.concatenate(decoded_parts)
                sf.write(str(raw_master), merged_raw, TARGET_SAMPLE_RATE, subtype="PCM_16")

        valid_enh = [p for p in enhanced_chunks if p and p.exists()]
        if valid_enh:
            enh_master = settings.AUDIO_ENHANCED_DIR / meeting_id / "full_enhanced.wav"
            enh_parts = []
            for e_path in valid_enh:
                data, _ = sf.read(str(e_path), dtype="float32")
                enh_parts.append(data)
            if enh_parts:
                merged_enh = np.concatenate(enh_parts)
                sf.write(str(enh_master), merged_enh, TARGET_SAMPLE_RATE, subtype="PCM_16")

        return raw_master, enh_master


audio_processor = AudioProcessor()