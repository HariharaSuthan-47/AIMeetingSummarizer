import json
import logging
from typing import List, Optional

from google import genai
from google.genai import types
from pydantic import BaseModel

from backend.app.api.schemas import (
    DocumentSummary,
    MeetingRecord,
    StructuredSummary,
    UploadedDocumentRecord,
)
from backend.app.config import settings

logger = logging.getLogger("meetmind.gemini")

MAX_DOCUMENT_CHARS = 32000
GEMINI_TIMEOUT_MS = 12_000  # 12s fast timeout so a slow endpoint never blocks transcription


class _ActionItemSchema(BaseModel):
    task: str
    owner: str = "Unassigned"
    deadline: str = "No deadline specified"


class _StructuredSummarySchema(BaseModel):
    meeting_title: str
    meeting_date: str
    meeting_duration: str
    participants: List[str]
    meeting_overview: str
    main_discussion_points: List[str]
    important_topics: List[str]
    decisions_made: List[str]
    action_items: List[_ActionItemSchema]
    task_assignments: List[str]
    deadlines: List[str]
    important_questions: List[str]
    pending_issues: List[str]
    final_meeting_summary: str


class _CleanedSegmentsSchema(BaseModel):
    texts: List[str]


def _format_duration(seconds: float) -> str:
    total = int(round(seconds))
    hrs, rem = divmod(total, 3600)
    mins, secs = divmod(rem, 60)
    if hrs > 0:
        return f"{hrs}h {mins}m {secs}s"
    return f"{mins}m {secs}s"


def _format_timestamp(seconds: float) -> str:
    total = int(round(seconds))
    mins, secs = divmod(total, 60)
    hrs, mins = divmod(mins, 60)
    return f"{hrs:02d}:{mins:02d}:{secs:02d}"


def _compact_text_for_tokens(text: str, max_chars: int = MAX_DOCUMENT_CHARS) -> str:
    cleaned = "\n".join(line.strip() for line in text.splitlines() if line.strip())
    if len(cleaned) <= max_chars:
        return cleaned
    head = int(max_chars * 0.7)
    tail = max_chars - head
    return f"{cleaned[:head]}\n\n[... middle content omitted for token efficiency ...]\n\n{cleaned[-tail:]}"


class GeminiService:
    def __init__(self):
        self._clients_cache: dict[str, genai.Client] = {}
        self._preferred_model: Optional[str] = "gemini-3.5-flash-lite"
        self.client: Optional[genai.Client] = None
        keys = settings.gemini_api_keys_list
        if keys:
            self.client = self._build_client(keys[0])
            self._clients_cache[keys[0]] = self.client

    def _build_client(self, api_key: str) -> genai.Client:
        return genai.Client(
            api_key=api_key,
            http_options=types.HttpOptions(timeout=GEMINI_TIMEOUT_MS),
        )

    def _get_clients(self) -> list[genai.Client]:
        keys = settings.gemini_api_keys_list
        if not keys:
            raise RuntimeError(
                "GEMINI_API_KEY is not configured in environment variables."
            )
        clients: list[genai.Client] = []
        for key in keys:
            if key not in self._clients_cache:
                self._clients_cache[key] = self._build_client(key)
            clients.append(self._clients_cache[key])
        self.client = clients[0]
        return clients

    def _get_models(self) -> list[str]:
        models: list[str] = []
        # Prioritize gemini-3.5-flash-lite first to avoid wasting retries on exhausted flash quotas
        for candidate in (
            self._preferred_model or "",
            "gemini-3.5-flash-lite",
            getattr(settings, "GEMINI_FALLBACK_MODEL", "").strip(),
            settings.GEMINI_MODEL.strip(),
            "gemini-3.5-flash",
        ):
            if not candidate or candidate == "gemini-3.8-flash":
                continue
            if candidate not in models:
                models.append(candidate)
        return models or ["gemini-3.5-flash-lite", "gemini-3.5-flash"]

    def _generate_json_with_fallback(self, prompt: str, schema: type[BaseModel]) -> dict:
        clients = self._get_clients()
        models = self._get_models()
        last_exc: Optional[Exception] = None

        for model_name in models:
            for idx, client in enumerate(clients):
                try:
                    logger.info(
                        "Calling Gemini model '%s' (key #%d)...", model_name, idx + 1
                    )
                    response = client.models.generate_content(
                        model=model_name,
                        contents=prompt,
                        config=types.GenerateContentConfig(
                            response_mime_type="application/json",
                            response_schema=schema,
                            automatic_function_calling=types.AutomaticFunctionCallingConfig(
                                disable=True
                            ),
                            temperature=0.2,
                        ),
                    )
                    if not response.text:
                        raise RuntimeError(
                            f"Empty response from Gemini model {model_name}."
                        )
                    self._preferred_model = model_name
                    logger.info("Gemini model '%s' succeeded.", model_name)
                    return json.loads(response.text)
                except Exception as exc:
                    last_exc = exc
                    logger.warning(
                        "Gemini request failed on model '%s' (key #%d): %s",
                        model_name,
                        idx + 1,
                        exc,
                    )

        if last_exc:
            raise last_exc
        raise RuntimeError("No Gemini models or API keys configured.")

    def generate_structured_summary(self, meeting: MeetingRecord) -> StructuredSummary:
        if not meeting.transcript:
            raise ValueError("Cannot generate summary from an empty transcript.")

        nl = chr(10)
        formatted_date = meeting.created_at[:10]
        formatted_duration = _format_duration(meeting.duration_seconds)
        participants = sorted(list({seg.speaker for seg in meeting.transcript}))

        # Detect language from meeting record (adjust field name if different, e.g., detected_language)
        lang_code = (getattr(meeting, "language", None) or "en").lower()
        is_tamil = lang_code in ("ta", "tamil")

        if is_tamil:
            language_instruction = (
                "8. OUTPUT LANGUAGE: Write ALL summary fields (meeting_overview, "
                "main_discussion_points, important_topics, decisions_made, action_items tasks, "
                "task_assignments, deadlines, important_questions, pending_issues, and "
                "final_meeting_summary) strictly in clear, natural TAMIL (தமிழ்). "
                "Keep technical terms, product names, and speaker names in English where appropriate."
            )
        else:
            language_instruction = (
                "8. OUTPUT LANGUAGE: Write all summary fields clearly in English, "
                "preserving Tamil or English terms accurately where spoken."
            )

        transcript_lines = [
            f"[{_format_timestamp(seg.start_time)} - {_format_timestamp(seg.end_time)}] {seg.speaker}"
            f"{' [IMPORTANT]' if getattr(seg, 'is_important', False) else ''}: {seg.text}"
            for seg in meeting.transcript
        ]
        transcript_block = nl.join(transcript_lines)

        bookmarks_block = ""
        if meeting.bookmarks:
            bm_lines = [
                f"- [{_format_timestamp(b.timestamp)}] ({b.segment_type.upper()}) {b.label}: {b.note}"
                for b in meeting.bookmarks
            ]
            bookmarks_block = f"{nl}{nl}USER BOOKMARKS & NOTES:{nl}" + nl.join(bm_lines)

        prompt = f"""
You are an expert executive meeting analyst. Analyze the following meeting transcript and produce an accurate, grounded, structured summary.

STRICT RULES:
1. Base every single point ONLY on the provided transcript and user notes. Do NOT invent or assume facts.
2. Preserve speaker names accurately.
3. Separate concrete decisions made from general discussion topics.
4. For action_items (list of objects with keys "task", "owner", "deadline"), explicitly identify the responsible speaker and deadline ONLY if mentioned in the transcript; otherwise write "Unassigned" or "No deadline specified".
5. Also populate task_assignments (human-readable strings summarizing who owns which task) and deadlines (explicitly mentioned due dates or "No specific deadlines mentioned" if none).
6. Avoid repeating the exact same sentence across multiple sections.
7. Return strictly valid JSON matching the required schema.
{language_instruction}

MEETING METADATA:
- Meeting Title: {meeting.title}
- Meeting Date: {formatted_date}
- Meeting Duration: {formatted_duration}
- Detected Participants: {", ".join(participants)}
{bookmarks_block}

TRANSCRIPT:
{transcript_block}
"""

        parsed = self._generate_json_with_fallback(prompt, _StructuredSummarySchema)
        parsed["meeting_title"] = meeting.title
        parsed["meeting_date"] = formatted_date
        parsed["meeting_duration"] = formatted_duration
        if not parsed.get("participants"):
            parsed["participants"] = participants

        return StructuredSummary(**parsed)

    def generate_document_summary(self, doc: UploadedDocumentRecord) -> DocumentSummary:
        if not doc.extracted_text or not doc.extracted_text.strip():
            raise ValueError("Cannot generate summary from an empty document.")

        compact_content = _compact_text_for_tokens(doc.extracted_text)

        prompt = f"""Analyze the following document ({doc.filename}) and return strictly valid JSON with three grounded views:
1. "short_summary": A crisp 2-3 sentence executive summary capturing the core purpose and main takeaway.
2. "detailed_summary": A thorough, well-structured multi-paragraph summary covering key context, sections, findings, and conclusions (3-5 concise paragraphs separated by double newlines).
3. "bullet_points": A list of 5-10 clear, factual key takeaways and action/decision points directly supported by the text.

STRICT RULES:
- Rely ONLY on facts explicitly present in the document. Never invent details.
- Keep language clear, direct, and faithful to the source terminology (English or Tamil).

DOCUMENT CONTENT:
{compact_content}
"""

        parsed = self._generate_json_with_fallback(prompt, DocumentSummary)
        return DocumentSummary(**parsed)

    def refine_multilingual_transcript(self, segments: list) -> list:
        if not segments:
            return segments

        raw_lines = [f"{i}: {seg.text}" for i, seg in enumerate(segments)]
        prompt = f"""You are a native Tamil, English, and Tanglish (Tamil-English code-switched) transcription editor.
Fix phonetic Whisper ASR errors, broken Tamil syllable repetitions, and misheard English/Tamil words in these segments while strictly preserving the exact original meaning and segment count ({len(segments)} items).
- Restore natural Tamil or Tanglish phrasing where spoken.
- Never invent new sentences or merge/split segments.
- Return a JSON object with "texts": a list of exactly {len(segments)} cleaned strings in the same order.

SEGMENTS:
{chr(10).join(raw_lines)}
"""
        try:
            parsed = self._generate_json_with_fallback(prompt, _CleanedSegmentsSchema)
            cleaned_texts = parsed.get("texts", [])
            if len(cleaned_texts) == len(segments):
                for seg, fixed_text in zip(segments, cleaned_texts):
                    if fixed_text and fixed_text.strip():
                        seg.text = fixed_text.strip()
        except Exception as exc:
            logger.warning("Transcript refinement skipped: %s", exc)

        return segments


gemini_service = GeminiService()