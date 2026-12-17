import json
import logging
import os
import threading
from typing import Any, List, Optional

from backend.app.api.schemas import (
    CalendarEventCreate,
    MeetingRecord,
    MeetingStatus,
    StructuredSummary,
    TranscriptSegment,
)
from backend.app.config import settings

logger = logging.getLogger("meetmind.storage")


class StorageService:
    def __init__(self):
        self._file_lock = threading.Lock()
        self.supabase = None
        self._ensured_users: set[str] = set()
        self._default_user_id: Optional[str] = os.getenv("SUPABASE_DEFAULT_USER_ID") or None
        if settings.SUPABASE_URL.strip() and settings.SUPABASE_KEY.strip():
            try:
                from supabase import create_client

                self.supabase = create_client(
                    settings.SUPABASE_URL.strip(), settings.SUPABASE_KEY.strip()
                )
                logger.info("Connected to Supabase persistence.")
            except Exception as e:
                logger.warning(f"Supabase init failed, using local JSON fallback: {e}")

        if not settings.LOCAL_DB_FILE.exists():
            settings.LOCAL_DB_FILE.write_text("{}", encoding="utf-8")

    @property
    def client(self):
        return self.supabase

    def _ensure_public_user(self, user_id: str) -> None:
        """Ensures a matching row exists in public.users to satisfy meetings_user_id_fkey."""
        if not self.supabase or not user_id or user_id in self._ensured_users:
            return
        try:
            existing = (
                self.supabase.table("users")
                .select("id")
                .eq("id", user_id)
                .limit(1)
                .execute()
            )
            if existing.data:
                self._ensured_users.add(user_id)
                return

            email = f"{user_id[:8]}@meetmind.local"
            full_name = "MeetMind User"
            try:
                auth_res = self.supabase.auth.admin.get_user_by_id(user_id)
                auth_user = getattr(auth_res, "user", None)
                if auth_user:
                    email = getattr(auth_user, "email", None) or email
                    meta = getattr(auth_user, "user_metadata", None) or {}
                    full_name = (
                        meta.get("full_name")
                        or meta.get("name")
                        or email.split("@")[0]
                    )
            except Exception:
                pass

            self.supabase.table("users").upsert(
                {"id": user_id, "email": email, "full_name": full_name}
            ).execute()
            self._ensured_users.add(user_id)
        except Exception as e:
            logger.debug(f"Could not auto-provision public.users row for {user_id}: {e}")

    def _resolve_user_id(self, user_id: Optional[str] = None) -> Optional[str]:
        if user_id and user_id not in ("default", "anonymous", ""):
            return user_id
        if self._default_user_id:
            return self._default_user_id
        if not self.supabase:
            return None
        try:
            users = self.supabase.auth.admin.list_users()
            if users:
                self._default_user_id = str(users[0].id)
                return self._default_user_id
        except Exception as e:
            logger.debug(f"Could not resolve default Supabase auth user: {e}")
        return None

    def _read_local(self) -> dict:
        try:
            return json.loads(settings.LOCAL_DB_FILE.read_text(encoding="utf-8"))
        except Exception:
            return {}

    def _write_local(self, data: dict) -> None:
        settings.LOCAL_DB_FILE.write_text(
            json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8"
        )

    @staticmethod
    def _record_from_supabase_row(row: dict[str, Any]) -> Optional[MeetingRecord]:
        analytics = row.get("analytics")
        if isinstance(analytics, dict) and isinstance(analytics.get("meeting_record"), dict):
            rec = MeetingRecord(**analytics["meeting_record"])
            if row.get("user_id") and not getattr(rec, "user_id", None):
                try:
                    rec.user_id = str(row["user_id"])
                except Exception:
                    pass
            return rec

        if not row.get("id") or not row.get("title"):
            return None

        raw_status = str(row.get("status") or MeetingStatus.READY.value)
        status_map = {s.value.lower(): s for s in MeetingStatus}
        status = status_map.get(raw_status.lower(), MeetingStatus.READY)

        summary = None
        if row.get("short_summary") or row.get("detailed_summary"):
            key_points = row.get("key_points") if isinstance(row.get("key_points"), list) else []
            summary = StructuredSummary(
                meeting_title=row["title"],
                meeting_date=str(row.get("created_at") or "")[:10],
                meeting_duration=f"{int(round(float(row.get('duration_seconds') or 0)))}s",
                participants=[],
                meeting_overview=row.get("short_summary") or "",
                main_discussion_points=[str(p) for p in key_points],
                important_topics=[],
                decisions_made=[],
                action_items=[],
                task_assignments=[],
                deadlines=[],
                important_questions=[],
                pending_issues=[],
                final_meeting_summary=row.get("detailed_summary") or "",
            )

        created_at = str(row.get("created_at") or "")
        return MeetingRecord(
            id=str(row["id"]),
            user_id=str(row["user_id"]) if row.get("user_id") else None,
            title=str(row["title"]),
            created_at=created_at,
            updated_at=created_at,
            status=status,
            duration_seconds=float(row.get("duration_seconds") or 0.0),
            language=str(row.get("language") or "auto"),
            enable_noise_reduction=bool(
                True if row.get("audio_enhanced") is None else row.get("audio_enhanced")
            ),
            combined_raw_audio=row.get("audio_storage_path"),
            summary=summary,
        )

    def _sync_transcript_segments(self, meeting: MeetingRecord, user_id: str) -> None:
        if not self.supabase:
            return
        try:
            self.supabase.table("transcript_segments").delete().eq(
                "meeting_id", meeting.id
            ).execute()
            if not meeting.transcript:
                return
            rows = [
                {
                    "id": seg.id,
                    "meeting_id": meeting.id,
                    "user_id": user_id,
                    "speaker_label": seg.speaker,
                    "speaker_name": seg.speaker,
                    "start_time": seg.start_time,
                    "end_time": seg.end_time,
                    "text": seg.text,
                    "language": seg.language,
                }
                for seg in meeting.transcript
            ]
            self.supabase.table("transcript_segments").insert(rows).execute()
        except Exception as e:
            logger.warning(f"Supabase transcript_segments sync skipped: {e}")

    def save_meeting(
        self, meeting: MeetingRecord, user_id: Optional[str] = None
    ) -> MeetingRecord:
        resolved_user = self._resolve_user_id(
            user_id or getattr(meeting, "user_id", None)
        )
        payload = meeting.model_dump()
        if resolved_user:
            payload["user_id"] = resolved_user

        with self._file_lock:
            db = self._read_local()
            existing_owner = (db.get(meeting.id) or {}).get("user_id")
            if existing_owner and not user_id:
                resolved_user = existing_owner
                payload["user_id"] = existing_owner
            db[meeting.id] = payload
            self._write_local(db)

        if self.supabase:
            if not resolved_user:
                logger.warning("Supabase meeting sync skipped: no auth user available for user_id FK.")
                return meeting
            try:
                self._ensure_public_user(resolved_user)
                row = {
                    "id": meeting.id,
                    "user_id": resolved_user,
                    "title": meeting.title,
                    "language": meeting.language,
                    "duration_seconds": meeting.duration_seconds,
                    "audio_storage_path": meeting.combined_raw_audio,
                    "audio_enhanced": bool(
                        meeting.combined_enhanced_audio or meeting.enable_noise_reduction
                    ),
                    "status": meeting.status.value,
                    "short_summary": meeting.summary.meeting_overview if meeting.summary else None,
                    "detailed_summary": (
                        meeting.summary.final_meeting_summary if meeting.summary else None
                    ),
                    "key_points": (
                        meeting.summary.main_discussion_points if meeting.summary else None
                    ),
                    "analytics": {"meeting_record": payload},
                    "created_at": meeting.created_at,
                }
                self.supabase.table("meetings").upsert(row).execute()
                if meeting.status in (MeetingStatus.COMPLETED, MeetingStatus.FAILED) or meeting.transcript:
                    self._sync_transcript_segments(meeting, resolved_user)
            except Exception as e:
                logger.warning(f"Supabase upsert failed (saved locally): {e}")

        return meeting

    def list_meetings(
        self, search: Optional[str] = None, user_id: Optional[str] = None
    ) -> List[MeetingRecord]:
        records_by_id: dict[str, MeetingRecord] = {}
        filter_uid = user_id if (user_id and user_id not in ("default", "anonymous", "")) else None

        with self._file_lock:
            db = self._read_local()
        for item in db.values():
            if filter_uid and str(item.get("user_id") or "") != str(filter_uid):
                continue
            try:
                rec = MeetingRecord(**item)
                records_by_id[rec.id] = rec
            except Exception as e:
                logger.warning(f"Skipped malformed local meeting entry: {e}")

        if self.supabase:
            try:
                query = (
                    self.supabase.table("meetings")
                    .select(
                        "id, user_id, title, language, duration_seconds, audio_storage_path, "
                        "audio_enhanced, status, short_summary, detailed_summary, "
                        "key_points, analytics, created_at"
                    )
                    .order("created_at", desc=True)
                )
                if filter_uid:
                    query = query.eq("user_id", filter_uid)
                res = query.execute()
                for row in res.data or []:
                    try:
                        rec = self._record_from_supabase_row(row)
                        if rec:
                            records_by_id.setdefault(rec.id, rec)
                    except Exception as e:
                        logger.warning(f"Skipped malformed Supabase meeting entry: {e}")
            except Exception as e:
                logger.warning(f"Supabase list fallback to local: {e}")

        records = list(records_by_id.values())
        records.sort(key=lambda m: m.created_at, reverse=True)

        if search:
            q = search.strip().lower()
            records = [m for m in records if q in m.title.lower()]

        return records

    def get_meeting(self, meeting_id: str) -> Optional[MeetingRecord]:
        if self.supabase:
            try:
                res = (
                    self.supabase.table("meetings")
                    .select(
                        "id, user_id, title, language, duration_seconds, audio_storage_path, "
                        "audio_enhanced, status, short_summary, detailed_summary, "
                        "key_points, analytics, created_at"
                    )
                    .eq("id", meeting_id)
                    .limit(1)
                    .execute()
                )
                if res.data:
                    rec = self._record_from_supabase_row(res.data[0])
                    if rec:
                        if not rec.transcript:
                            seg_res = (
                                self.supabase.table("transcript_segments")
                                .select("*")
                                .eq("meeting_id", meeting_id)
                                .order("start_time")
                                .execute()
                            )
                            if seg_res.data:
                                rec.transcript = [
                                    TranscriptSegment(
                                        id=str(s["id"]),
                                        chunk_index=0,
                                        start_time=float(s.get("start_time") or 0.0),
                                        end_time=float(s.get("end_time") or 0.0),
                                        speaker=s.get("speaker_name")
                                        or s.get("speaker_label")
                                        or "Speaker 1",
                                        text=s.get("text") or "",
                                        language=s.get("language") or "en",
                                    )
                                    for s in seg_res.data
                                ]
                        return rec
            except Exception as e:
                logger.warning(f"Supabase get fallback to local: {e}")

        with self._file_lock:
            db = self._read_local()
        if meeting_id in db:
            return MeetingRecord(**db[meeting_id])
        return None

    def delete_meeting(self, meeting_id: str) -> bool:
        with self._file_lock:
            db = self._read_local()
            existed = meeting_id in db
            if existed:
                del db[meeting_id]
                self._write_local(db)

        if self.supabase:
            try:
                for child_table in (
                    "audio_chunks",
                    "transcript_segments",
                    "action_items",
                    "meeting_summaries",
                    "summaries",
                    "reports",
                ):
                    try:
                        self.supabase.table(child_table).delete().eq(
                            "meeting_id", meeting_id
                        ).execute()
                    except Exception:
                        pass
                res = (
                    self.supabase.table("meetings")
                    .delete()
                    .eq("id", meeting_id)
                    .execute()
                )
                if res.data:
                    existed = True
            except Exception as e:
                logger.warning(f"Supabase delete failed: {e}")

        return existed

    def list_calendar_events(self, user_id: Optional[str] = None) -> List[dict[str, Any]]:
        if not self.supabase:
            return []
        try:
            query = self.supabase.table("calendar_events").select("*").order("start_time", desc=False)
            if user_id and user_id != "default":
                query = query.eq("user_id", user_id)
            res = query.execute()
            return res.data or []
        except Exception as e:
            logger.warning(f"Supabase list_calendar_events failed: {e}")
            return []

    def create_calendar_event(self, event: CalendarEventCreate) -> Optional[dict[str, Any]]:
        if not self.supabase:
            return None
        resolved_user = event.user_id if (event.user_id and event.user_id != "default") else self._resolve_user_id()
        if not resolved_user:
            logger.warning("Cannot create calendar event: no valid user_id resolved.")
            return None
        try:
            self._ensure_public_user(resolved_user)
            row = {
                "user_id": resolved_user,
                "meeting_id": event.meeting_id,
                "title": event.title,
                "description": event.description,
                "start_time": event.start_time,
                "end_time": event.end_time,
                "event_type": event.event_type.value,
            }
            res = self.supabase.table("calendar_events").insert(row).execute()
            return res.data[0] if res.data else None
        except Exception as e:
            logger.warning(f"Supabase create_calendar_event failed: {e}")
            return None

    def delete_calendar_event(self, event_id: str) -> bool:
        if not self.supabase:
            return False
        try:
            res = self.supabase.table("calendar_events").delete().eq("id", event_id).execute()
            return bool(res.data)
        except Exception as e:
            logger.warning(f"Supabase delete_calendar_event failed: {e}")
            return False


storage_service = StorageService()
supabase_store = storage_service