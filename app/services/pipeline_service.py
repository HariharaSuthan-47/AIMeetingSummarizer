import logging
from pathlib import Path

from app.api.schemas import MeetingStatus
from app.config import settings
from app.services.audio_processor import audio_processor
from app.services.diarization_service import diarization_service
from app.services.session_manager import session_manager
from app.services.supabase_service import storage_service
from app.services.whisper_service import whisper_service

logger = logging.getLogger(__name__)


class UploadPipelineService:
    def process_uploaded_file(
        self,
        meeting_id: str,
        uploaded_path: Path,
        is_video: bool,
        apply_noise_reduction: bool,
        language: str,
        cleanup_upload: bool = True,
    ) -> None:
        """
        Unified processing pipeline for uploaded audio or video files:
        Extract/Decode WAV -> Validate -> Full-File Diarize -> Enhance & Transcribe Chunks -> Save.
        """
        try:
            diarization_service.reset_meeting(meeting_id)

            stage_label = (
                "Extracting audio from video"
                if is_video
                else "Decoding & validating audio"
            )
            session_manager.run_sync(
                session_manager.update_status(
                    meeting_id,
                    MeetingStatus.PROCESSING,
                    processing_stage=stage_label,
                    processing_progress=10,
                )
            )

            raw_dir = settings.AUDIO_RAW_DIR / meeting_id
            raw_dir.mkdir(parents=True, exist_ok=True)
            master_raw_wav = raw_dir / "full_original.wav"

            audio_processor.convert_to_wav(uploaded_path, master_raw_wav)
            total_duration = audio_processor.validate_and_get_duration(master_raw_wav)
            if total_duration <= 0.1:
                raise ValueError("Uploaded file contains no valid audio track.")

            session = session_manager.get_session(meeting_id)
            if session:
                session.duration_seconds = total_duration
                session.combined_raw_audio = str(master_raw_wav)
                storage_service.save_meeting(session)

            session_manager.run_sync(
                session_manager.update_status(
                    meeting_id,
                    MeetingStatus.PROCESSING,
                    processing_stage="Running speaker diarization across recording",
                    processing_progress=20,
                )
            )

            # Diarize the full recording at once so Speaker 1 / Speaker 2 labels stay consistent
            full_turns = diarization_service.diarize_chunk(
                wav_path=master_raw_wav,
                meeting_id=meeting_id,
                chunk_offset=0.0,
            )

            chunks = audio_processor.split_wav_into_chunks(
                master_wav_path=master_raw_wav,
                meeting_id=meeting_id,
                chunk_duration_sec=30.0,
            )
            if not chunks:
                raise ValueError(
                    "No processable speech segments detected in uploaded file."
                )

            total_chunks = len(chunks)
            enh_paths: list[Path] = []

            for idx, start_offset, dur, chunk_path in chunks:
                pct = 25 + int(((idx + 1) / total_chunks) * 65)
                session_manager.run_sync(
                    session_manager.update_status(
                        meeting_id,
                        MeetingStatus.PROCESSING,
                        processing_stage=f"Enhancing & transcribing segment {idx + 1}/{total_chunks}",
                        processing_progress=pct,
                    )
                )

                session_manager.run_sync(
                    session_manager.register_chunk(
                        meeting_id=meeting_id,
                        chunk_index=idx,
                        start_offset=start_offset,
                        duration=dur,
                        raw_path=str(chunk_path),
                    )
                )

                enhanced_path = audio_processor.enhance_chunk(
                    raw_file_path=chunk_path,
                    meeting_id=meeting_id,
                    chunk_index=idx,
                    apply_noise_reduction=apply_noise_reduction,
                )
                enh_paths.append(enhanced_path)

                chunk_end = start_offset + dur
                chunk_turns = [
                    t
                    for t in full_turns
                    if t.end > start_offset and t.start < chunk_end
                ]

                segments = whisper_service.transcribe_and_align(
                    wav_path=enhanced_path,
                    chunk_index=idx,
                    chunk_offset=start_offset,
                    diarization_turns=chunk_turns,
                    language=language,
                )

                updated = session_manager.run_sync(
                    session_manager.complete_chunk(
                        meeting_id=meeting_id,
                        chunk_index=idx,
                        enhanced_path=str(enhanced_path),
                        new_segments=segments,
                    )
                )
                if updated:
                    storage_service.save_meeting(updated)

            _, comb_enh = audio_processor.combine_meeting_audio(
                meeting_id, [], enh_paths
            )
            session = session_manager.get_session(meeting_id)
            if session and comb_enh:
                session.combined_enhanced_audio = str(comb_enh)

            final_session = session_manager.run_sync(
                session_manager.update_status(
                    meeting_id,
                    MeetingStatus.COMPLETED,
                    processing_stage="Completed",
                    processing_progress=100,
                )
            )
            if final_session:
                storage_service.save_meeting(final_session)

        except Exception as exc:
            logger.exception("Uploaded file pipeline failed for %s", meeting_id)
            try:
                failed_session = session_manager.run_sync(
                    session_manager.update_status(
                        meeting_id,
                        MeetingStatus.FAILED,
                        error_message=str(exc),
                        processing_stage="Failed",
                    )
                )
                if failed_session:
                    storage_service.save_meeting(failed_session)
            except Exception:
                logger.exception(
                    "Failed to persist FAILED status for meeting %s", meeting_id
                )
        finally:
            if cleanup_upload and uploaded_path.exists():
                try:
                    uploaded_path.unlink()
                except OSError:
                    logger.warning(
                        "Could not remove temporary upload %s", uploaded_path
                    )


pipeline_service = UploadPipelineService()
