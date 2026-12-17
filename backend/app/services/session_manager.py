import asyncio
import copy
import logging
import uuid
from datetime import datetime, timezone
from typing import Dict, List, Optional, Set
from fastapi import WebSocket

from backend.app.api.schemas import (
    AudioChunkMeta,
    BookmarkNote,
    ChunkStatus,
    MeetingRecord,
    MeetingStatus,
    StructuredSummary,
    TranscriptSegment,
)

logger = logging.getLogger("meetmind.session")


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class SessionManager:
    def __init__(self):
        self._sessions: Dict[str, MeetingRecord] = {}
        self._locks: Dict[str, asyncio.Lock] = {}
        self._connections: Dict[str, Set[WebSocket]] = {}
        self._loop: Optional[asyncio.AbstractEventLoop] = None

    def bind_loop(self, loop: asyncio.AbstractEventLoop) -> None:
        self._loop = loop

    def run_sync(self, coro):
        if self._loop and self._loop.is_running():
            try:
                running = asyncio.get_running_loop()
            except RuntimeError:
                running = None
            if running is not self._loop:
                future = asyncio.run_coroutine_threadsafe(coro, self._loop)
                return future.result()
        return asyncio.run(coro)

    def _get_lock(self, meeting_id: str) -> asyncio.Lock:
        if meeting_id not in self._locks:
            self._locks[meeting_id] = asyncio.Lock()
        return self._locks[meeting_id]

    def create_session(
        self,
        title: str,
        language: str = "auto",
        enable_noise_reduction: bool = True,
        source_type: str = "live",
        original_filename: Optional[str] = None,
    ) -> MeetingRecord:
        meeting_id = str(uuid.uuid4())
        now = utc_now_iso()
        record = MeetingRecord(
            id=meeting_id,
            title=title.strip(),
            created_at=now,
            updated_at=now,
            source_type=source_type,
            original_filename=original_filename,
            status=MeetingStatus.READY,
            language=language,
            enable_noise_reduction=enable_noise_reduction,
        )
        self._sessions[meeting_id] = record
        return record

    def load_session(self, record: MeetingRecord) -> MeetingRecord:
        self._sessions[record.id] = record
        return record

    def get_session(self, meeting_id: str) -> Optional[MeetingRecord]:
        return self._sessions.get(meeting_id)

    def delete_session(self, meeting_id: str) -> None:
        self._sessions.pop(meeting_id, None)
        self._locks.pop(meeting_id, None)
        self._connections.pop(meeting_id, None)

    async def register_ws(self, meeting_id: str, websocket: WebSocket) -> None:
        await websocket.accept()
        self._connections.setdefault(meeting_id, set()).add(websocket)
        session = self.get_session(meeting_id)
        if session:
            await websocket.send_json(
                {"type": "state_sync", "meeting": session.model_dump()}
            )

    def unregister_ws(self, meeting_id: str, websocket: WebSocket) -> None:
        if meeting_id in self._connections:
            self._connections[meeting_id].discard(websocket)

    async def broadcast(self, meeting_id: str, event: dict) -> None:
        sockets = list(self._connections.get(meeting_id, set()))
        stale: List[WebSocket] = []
        for ws in sockets:
            try:
                await ws.send_json(event)
            except Exception:
                stale.append(ws)
        for ws in stale:
            self.unregister_ws(meeting_id, ws)

    async def update_status(
        self,
        meeting_id: str,
        status: MeetingStatus,
        error_message: Optional[str] = None,
        processing_stage: Optional[str] = None,
        processing_progress: Optional[int] = None,
    ) -> Optional[MeetingRecord]:
        async with self._get_lock(meeting_id):
            session = self._sessions.get(meeting_id)
            if not session:
                return None
            session.status = status
            session.error_message = error_message
            if processing_stage is not None:
                session.processing_stage = processing_stage
            if processing_progress is not None:
                session.processing_progress = processing_progress
            session.updated_at = utc_now_iso()
        await self.broadcast(
            meeting_id,
            {
                "type": "status_update",
                "status": status.value,
                "error_message": error_message,
                "processing_stage": session.processing_stage,
                "processing_progress": session.processing_progress,
            },
        )
        return session

    async def register_chunk(
        self,
        meeting_id: str,
        chunk_index: int,
        start_offset: float,
        duration: float,
        raw_path: str,
        content_hash: Optional[str] = None,
    ) -> Optional[AudioChunkMeta]:
        async with self._get_lock(meeting_id):
            session = self._sessions.get(meeting_id)
            if not session:
                return None
            existing = next(
                (c for c in session.chunks if c.chunk_index == chunk_index), None
            )
            if existing and existing.status in (ChunkStatus.PROCESSING, ChunkStatus.COMPLETED):
                logger.info(f"Ignoring duplicate chunk {chunk_index} for {meeting_id}")
                return None

            chunk_meta = AudioChunkMeta(
                chunk_index=chunk_index,
                start_offset=start_offset,
                duration=duration,
                content_hash=content_hash,
                status=ChunkStatus.PROCESSING,
                raw_path=raw_path,
            )
            if existing:
                idx = session.chunks.index(existing)
                session.chunks[idx] = chunk_meta
            else:
                session.chunks.append(chunk_meta)
                session.chunks.sort(key=lambda c: c.chunk_index)

            session.duration_seconds = max(
                session.duration_seconds, round(start_offset + duration, 2)
            )
            session.updated_at = utc_now_iso()

        await self.broadcast(
            meeting_id,
            {"type": "chunk_update", "chunk": chunk_meta.model_dump()},
        )
        return chunk_meta

    async def complete_chunk(
        self,
        meeting_id: str,
        chunk_index: int,
        enhanced_path: str,
        new_segments: List[TranscriptSegment],
    ) -> Optional[MeetingRecord]:
        async with self._get_lock(meeting_id):
            session = self._sessions.get(meeting_id)
            if not session:
                return None

            for c in session.chunks:
                if c.chunk_index == chunk_index:
                    c.status = ChunkStatus.COMPLETED
                    c.enhanced_path = enhanced_path
                    c.error_message = None

            raw_copies: List[TranscriptSegment] = []
            for seg in new_segments:
                if not seg.original_text:
                    seg.original_text = seg.text
                raw_copies.append(copy.deepcopy(seg))
                seg.speaker = session.speaker_aliases.get(seg.speaker, seg.speaker)
                if seg.speaker not in session.detected_speakers:
                    session.detected_speakers.append(seg.speaker)

            session.raw_transcript = [
                s for s in session.raw_transcript if s.chunk_index != chunk_index
            ] + raw_copies
            session.raw_transcript.sort(key=lambda s: s.start_time)

            session.transcript = [
                s for s in session.transcript if s.chunk_index != chunk_index
            ] + new_segments
            session.transcript.sort(key=lambda s: s.start_time)
            session.updated_at = utc_now_iso()

        await self.broadcast(
            meeting_id,
            {
                "type": "transcript_update",
                "chunk_index": chunk_index,
                "segments": [s.model_dump() for s in new_segments],
                "detected_speakers": session.detected_speakers,
                "duration_seconds": session.duration_seconds,
            },
        )
        return session

    async def fail_chunk(
        self, meeting_id: str, chunk_index: int, error_message: str
    ) -> None:
        async with self._get_lock(meeting_id):
            session = self._sessions.get(meeting_id)
            if not session:
                return
            for c in session.chunks:
                if c.chunk_index == chunk_index:
                    c.status = ChunkStatus.FAILED
                    c.error_message = error_message
            session.updated_at = utc_now_iso()

        await self.broadcast(
            meeting_id,
            {
                "type": "chunk_failed",
                "chunk_index": chunk_index,
                "error_message": error_message,
            },
        )

    async def rename_speaker(
        self, meeting_id: str, old_name: str, new_name: str
    ) -> Optional[MeetingRecord]:
        async with self._get_lock(meeting_id):
            session = self._sessions.get(meeting_id)
            if not session:
                return None

            for raw_label, mapped in list(session.speaker_aliases.items()):
                if mapped == old_name:
                    session.speaker_aliases[raw_label] = new_name
            session.speaker_aliases[old_name] = new_name

            session.detected_speakers = [
                new_name if s == old_name else s for s in session.detected_speakers
            ]
            session.detected_speakers = list(dict.fromkeys(session.detected_speakers))

            for seg in session.transcript:
                if seg.speaker == old_name:
                    seg.speaker = new_name

            session.updated_at = utc_now_iso()

        await self.broadcast(
            meeting_id,
            {
                "type": "speakers_updated",
                "detected_speakers": session.detected_speakers,
                "transcript": [s.model_dump() for s in session.transcript],
            },
        )
        return session

    async def edit_segment(
        self,
        meeting_id: str,
        segment_id: str,
        text: Optional[str] = None,
        speaker: Optional[str] = None,
        is_important: Optional[bool] = None,
    ) -> Optional[MeetingRecord]:
        async with self._get_lock(meeting_id):
            session = self._sessions.get(meeting_id)
            if not session:
                return None

            target = next((s for s in session.transcript if s.id == segment_id), None)
            if not target:
                return None

            if text is not None:
                cleaned = text.strip()
                if cleaned:
                    if not target.original_text:
                        target.original_text = target.text
                    target.text = cleaned
                    target.is_edited = target.text != target.original_text

            if speaker is not None and speaker.strip():
                clean_spk = speaker.strip()
                target.speaker = clean_spk
                if clean_spk not in session.detected_speakers:
                    session.detected_speakers.append(clean_spk)

            if is_important is not None:
                target.is_important = is_important

            session.updated_at = utc_now_iso()

        await self.broadcast(
            meeting_id,
            {
                "type": "segment_edited",
                "segment": target.model_dump(),
                "detected_speakers": session.detected_speakers,
            },
        )
        return session

    async def add_bookmark(
        self,
        meeting_id: str,
        timestamp: float,
        label: str,
        note: str = "",
        segment_type: str = "bookmark",
    ) -> Optional[BookmarkNote]:
        async with self._get_lock(meeting_id):
            session = self._sessions.get(meeting_id)
            if not session:
                return None
            bm = BookmarkNote(
                id=str(uuid.uuid4()),
                timestamp=round(timestamp, 2),
                label=label.strip(),
                note=note.strip(),
                segment_type=segment_type,
            )
            session.bookmarks.append(bm)
            session.bookmarks.sort(key=lambda b: b.timestamp)
            session.updated_at = utc_now_iso()

        await self.broadcast(
            meeting_id,
            {"type": "bookmark_added", "bookmark": bm.model_dump()},
        )
        return bm

    async def trim_transcript(
        self, meeting_id: str, segment_ids: List[str]
    ) -> Optional[MeetingRecord]:
        remove_set = set(segment_ids)
        async with self._get_lock(meeting_id):
            session = self._sessions.get(meeting_id)
            if not session:
                return None
            session.transcript = [
                s for s in session.transcript if s.id not in remove_set
            ]
            session.updated_at = utc_now_iso()

        await self.broadcast(
            meeting_id,
            {
                "type": "transcript_trimmed",
                "transcript": [s.model_dump() for s in session.transcript],
            },
        )
        return session

    async def set_summary(
        self, meeting_id: str, summary: StructuredSummary
    ) -> Optional[MeetingRecord]:
        async with self._get_lock(meeting_id):
            session = self._sessions.get(meeting_id)
            if not session:
                return None
            session.summary = summary
            session.status = MeetingStatus.COMPLETED
            session.processing_stage = "Completed"
            session.processing_progress = 100
            session.updated_at = utc_now_iso()

        await self.broadcast(
            meeting_id,
            {
                "type": "summary_ready",
                "summary": summary.model_dump(),
                "status": session.status.value,
            },
        )
        return session


session_manager = SessionManager()