import json
import logging
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import List, Optional

import pymupdf
from docx import Document as DocxDocument

from backend.app.api.schemas import DocumentSummary, UploadedDocumentRecord
from backend.app.config import settings

logger = logging.getLogger("meetmind.documents")

ALLOWED_EXTENSIONS = {".pdf", ".docx", ".txt"}
MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024  # 20 MB


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class DocumentService:
    def __init__(self):
        self._file_lock = threading.Lock()
        if not settings.DOCUMENTS_DB_FILE.exists():
            settings.DOCUMENTS_DB_FILE.write_text("{}", encoding="utf-8")

    def _read_db(self) -> dict:
        try:
            with self._file_lock:
                return json.loads(settings.DOCUMENTS_DB_FILE.read_text(encoding="utf-8"))
        except Exception:
            return {}

    def _write_db(self, data: dict) -> None:
        with self._file_lock:
            settings.DOCUMENTS_DB_FILE.write_text(
                json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8"
            )

    def extract_text(self, file_path: Path, ext: str) -> str:
        ext_lower = ext.lower()
        if ext_lower == ".txt":
            raw_bytes = file_path.read_bytes()
            for enc in ("utf-8", "utf-8-sig", "utf-16", "latin-1"):
                try:
                    return raw_bytes.decode(enc).strip()
                except UnicodeDecodeError:
                    continue
            return raw_bytes.decode("utf-8", errors="replace").strip()

        if ext_lower == ".pdf":
            chunks: List[str] = []
            with pymupdf.open(str(file_path)) as doc:
                for page in doc:
                    page_text = page.get_text("text")
                    if page_text:
                        chunks.append(page_text.strip())
            return "\n\n".join(chunks).strip()

        if ext_lower == ".docx":
            doc = DocxDocument(str(file_path))
            parts: List[str] = []
            for p in doc.paragraphs:
                if p.text and p.text.strip():
                    parts.append(p.text.strip())
            for table in doc.tables:
                for row in table.rows:
                    row_cells = [c.text.strip() for c in row.cells if c.text and c.text.strip()]
                    if row_cells:
                        parts.append(" | ".join(row_cells))
            return "\n".join(parts).strip()

        raise ValueError(f"Unsupported file format: {ext}")

    def save_uploaded_file(self, filename: str, content: bytes) -> UploadedDocumentRecord:
        if not content:
            raise ValueError("Uploaded file is empty.")
        if len(content) > MAX_FILE_SIZE_BYTES:
            raise ValueError("File exceeds maximum allowed size of 20 MB.")

        original_name = Path(filename or "document.txt").name
        ext = Path(original_name).suffix.lower()
        if ext not in ALLOWED_EXTENSIONS:
            raise ValueError("Unsupported file type. Allowed formats: PDF, DOCX, TXT.")

        doc_id = str(uuid.uuid4())
        safe_stem = "".join(
            c if c.isalnum() or c in ("-", "_", " ") else "_" for c in Path(original_name).stem
        ).strip() or "document"
        stored_filename = f"{doc_id}_{safe_stem}{ext}"
        stored_path = settings.DOCUMENTS_DIR / stored_filename
        stored_path.write_bytes(content)

        try:
            extracted_text = self.extract_text(stored_path, ext)
        except Exception as exc:
            stored_path.unlink(missing_ok=True)
            raise ValueError(f"Failed to parse {ext.upper()} file: {exc}") from exc

        if not extracted_text or len(extracted_text.strip()) < 10:
            stored_path.unlink(missing_ok=True)
            raise ValueError(
                "No readable text could be extracted from this file. Scanned image-only PDFs are not supported."
            )

        now = utc_now_iso()
        record = UploadedDocumentRecord(
            id=doc_id,
            filename=original_name,
            file_type=ext.lstrip(".").upper(),
            file_size=len(content),
            char_count=len(extracted_text),
            word_count=len(extracted_text.split()),
            extracted_text=extracted_text,
            stored_path=str(stored_path),
            created_at=now,
            updated_at=now,
            summary=None,
        )

        db = self._read_db()
        db[doc_id] = record.model_dump()
        self._write_db(db)
        return record

    def list_documents(self, search: Optional[str] = None) -> List[UploadedDocumentRecord]:
        db = self._read_db()
        records = [UploadedDocumentRecord(**item) for item in db.values()]
        records.sort(key=lambda d: d.created_at, reverse=True)
        if search and search.strip():
            q = search.strip().lower()
            records = [d for d in records if q in d.filename.lower()]
        return records

    def get_document(self, doc_id: str) -> Optional[UploadedDocumentRecord]:
        db = self._read_db()
        item = db.get(doc_id)
        if not item:
            return None
        return UploadedDocumentRecord(**item)

    def save_summary(self, doc_id: str, summary: DocumentSummary) -> Optional[UploadedDocumentRecord]:
        db = self._read_db()
        item = db.get(doc_id)
        if not item:
            return None
        record = UploadedDocumentRecord(**item)
        record.summary = summary
        record.updated_at = utc_now_iso()
        db[doc_id] = record.model_dump()
        self._write_db(db)
        return record

    def delete_document(self, doc_id: str) -> bool:
        db = self._read_db()
        item = db.pop(doc_id, None)
        if not item:
            return False
        self._write_db(db)
        stored_path = item.get("stored_path")
        if stored_path:
            Path(stored_path).unlink(missing_ok=True)
        return True


document_service = DocumentService()
