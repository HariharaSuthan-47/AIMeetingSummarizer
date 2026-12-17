from enum import Enum
from typing import List, Optional
from pydantic import BaseModel, Field


class MeetingStatus(str, Enum):
    READY = "Ready"
    RECORDING = "Recording"
    PAUSED = "Paused"
    PROCESSING = "Processing"
    COMPLETED = "Completed"
    FAILED = "Failed"


class ChunkStatus(str, Enum):
    QUEUED = "queued"
    PROCESSING = "processing"
    COMPLETED = "completed"
    FAILED = "failed"


class TranscriptSegment(BaseModel):
    id: str
    chunk_index: int
    start_time: float
    end_time: float
    speaker: str = "Speaker 1"
    text: str
    language: str = "en"
    confidence: Optional[float] = None
    original_text: Optional[str] = None
    is_edited: bool = False
    is_important: bool = False


class AudioChunkMeta(BaseModel):
    chunk_index: int
    start_offset: float
    duration: float
    content_hash: Optional[str] = None
    status: ChunkStatus = ChunkStatus.QUEUED
    raw_path: Optional[str] = None
    enhanced_path: Optional[str] = None
    error_message: Optional[str] = None


class BookmarkNote(BaseModel):
    id: str
    timestamp: float
    label: str
    note: str = ""
    segment_type: str = "bookmark"


class StructuredSummary(BaseModel):
    meeting_title: str
    meeting_date: str
    meeting_duration: str
    participants: List[str]
    meeting_overview: str
    main_discussion_points: List[str]
    important_topics: List[str]
    decisions_made: List[str]
    action_items: List[dict]
    task_assignments: List[str]
    deadlines: List[str]
    important_questions: List[str]
    pending_issues: List[str]
    final_meeting_summary: str


class MeetingRecord(BaseModel):
    id: str
    title: str
    created_at: str
    updated_at: str
    status: MeetingStatus = MeetingStatus.READY
    duration_seconds: float = 0.0
    language: str = "auto"
    enable_noise_reduction: bool = True
    detected_speakers: List[str] = Field(default_factory=list)
    speaker_aliases: dict[str, str] = Field(default_factory=dict)
    chunks: List[AudioChunkMeta] = Field(default_factory=list)
    raw_transcript: List[TranscriptSegment] = Field(default_factory=list)
    transcript: List[TranscriptSegment] = Field(default_factory=list)
    bookmarks: List[BookmarkNote] = Field(default_factory=list)
    summary: Optional[StructuredSummary] = None
    combined_raw_audio: Optional[str] = None
    combined_enhanced_audio: Optional[str] = None
    error_message: Optional[str] = None
    processing_stage: Optional[str] = None
    processing_progress: int = 0
    source_type: str = "live"
    original_filename: Optional[str] = None


class CreateMeetingRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    language: str = "auto"
    enable_noise_reduction: bool = True


class RenameSpeakerRequest(BaseModel):
    old_name: str = Field(..., min_length=1)
    new_name: str = Field(..., min_length=1, max_length=100)


class AddBookmarkRequest(BaseModel):
    timestamp: float = Field(..., ge=0)
    label: str = Field(..., min_length=1, max_length=120)
    note: Optional[str] = ""
    segment_type: str = "bookmark"


class TrimTranscriptRequest(BaseModel):
    segment_ids_to_remove: List[str]


class EditTranscriptRequest(BaseModel):
    text: Optional[str] = None
    speaker: Optional[str] = None
    is_important: Optional[bool] = None


class DocumentSummary(BaseModel):
    short_summary: str
    detailed_summary: str
    bullet_points: List[str]


class CalendarEventType(str, Enum):
    MEETING = "meeting"
    ACTION_ITEM = "action_item"
    REMINDER = "reminder"


class CalendarEventCreate(BaseModel):
    user_id: str = "default"
    meeting_id: Optional[str] = None
    title: str = Field(..., min_length=1, max_length=200)
    description: Optional[str] = None
    start_time: str  # ISO 8601 format e.g. "2026-12-16T10:00:00Z"
    end_time: Optional[str] = None
    event_type: CalendarEventType = CalendarEventType.MEETING


class CalendarEventRecord(BaseModel):
    id: str
    user_id: str
    meeting_id: Optional[str] = None
    title: str
    description: Optional[str] = None
    start_time: str
    end_time: Optional[str] = None
    event_type: CalendarEventType = CalendarEventType.MEETING
    created_at: str


class UploadedDocumentRecord(BaseModel):
    id: str
    filename: str
    file_type: str
    file_size: int
    char_count: int
    word_count: int
    extracted_text: str
    stored_path: str
    created_at: str
    updated_at: str
    summary: Optional[DocumentSummary] = None