import asyncio
import hashlib
import logging
import secrets
import shutil
import threading
import time
from pathlib import Path
from typing import Optional

from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    File,
    Form,
    Header,
    HTTPException,
    Query,
    UploadFile,
    WebSocket,
    WebSocketDisconnect,
)
from fastapi.responses import FileResponse

from backend.app.api.schemas import (
    AddBookmarkRequest,
    CalendarEventCreate,
    ChunkStatus,
    CreateMeetingRequest,
    EditTranscriptRequest,
    MeetingStatus,
    RenameSpeakerRequest,
    TrimTranscriptRequest,
)
from backend.app.config import settings
from backend.app.services.analytics_service import analytics_service
from backend.app.services.audio_processor import audio_processor
from backend.app.services.diarization_service import diarization_service
from backend.app.services.document_service import document_service
from backend.app.services.gemini_service import gemini_service
from backend.app.services.pipeline_service import pipeline_service
from backend.app.services.report_service import report_service
from backend.app.services.session_manager import session_manager
from backend.app.services.supabase_service import storage_service
from backend.app.services.whisper_service import whisper_service

logger = logging.getLogger("meetmind.api.routes")
router = APIRouter(prefix="/api/v1", tags=["Meetings, Audio & Reports"])

# Matroska/WebM Cluster element ID (0x1F43B675) marks where media data begins after the EBML/Tracks header
_WEBM_CLUSTER_MAGIC = b"\x1f\x43\xb6\x75"
ALLOWED_MEDIA_EXTENSIONS = {".mp3", ".wav", ".m4a", ".mp4", ".webm"}
ALLOWED_DOC_EXTENSIONS = {".pdf", ".docx", ".txt"}

# =====================================================================
# JWT Verification Caching (Eliminates Per-Chunk Network Timeouts)
# =====================================================================

_TOKEN_CACHE_TTL_SECONDS = 300  # 5 minutes fallback cache
_token_cache: dict[str, tuple[str, float]] = {}
_token_cache_lock = threading.Lock()
_jwks_client = None
_jwks_init_failed = False


def _get_jwks_client():
    """Lazily initialize cached PyJWKClient for Supabase ES256 JWT verification."""
    global _jwks_client, _jwks_init_failed
    if _jwks_client is not None:
        return _jwks_client
    if _jwks_init_failed:
        return None

    supabase_url = (settings.SUPABASE_URL or "").rstrip("/")
    if not supabase_url:
        _jwks_init_failed = True
        return None

    try:
        from jwt import PyJWKClient

        jwks_url = f"{supabase_url}/auth/v1/.well-known/jwks.json"
        _jwks_client = PyJWKClient(jwks_url, cache_keys=True, lifespan=3600, timeout=10)
        return _jwks_client
    except Exception as exc:
        logger.warning(f"PyJWKClient initialization failed, using cached API fallback: {exc}")
        _jwks_init_failed = True
        return None


def _token_cache_key(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _get_cached_user_id(token: str) -> Optional[str]:
    key = _token_cache_key(token)
    now = time.monotonic()
    with _token_cache_lock:
        entry = _token_cache.get(key)
        if not entry:
            return None
        user_id, expires_at = entry
        if now < expires_at:
            return user_id
        _token_cache.pop(key, None)
        return None


def _set_cached_user_id(token: str, user_id: str, ttl: float = _TOKEN_CACHE_TTL_SECONDS) -> None:
    key = _token_cache_key(token)
    with _token_cache_lock:
        if len(_token_cache) > 512:
            now = time.monotonic()
            expired = [k for k, (_, exp) in _token_cache.items() if now >= exp]
            for k in expired:
                _token_cache.pop(k, None)
        _token_cache[key] = (user_id, time.monotonic() + ttl)


# =====================================================================
# Authentication & Ownership Helpers
# =====================================================================


def _verify_supabase_token(token: str) -> str:
    """Verify a Supabase JWT access token locally via cached JWKS (with TTL fallback)."""
    # 1. Fast in-memory cache hit (prevents repeated checks during rapid chunk uploads)
    cached_user_id = _get_cached_user_id(token)
    if cached_user_id:
        return cached_user_id

    # 2. Preferred path: local ES256/RS256 signature verification via cached Supabase JWKS
    jwks_client = _get_jwks_client()
    if jwks_client is not None:
        try:
            import jwt
            from jwt import PyJWTError

            signing_key = jwks_client.get_signing_key_from_jwt(token)
            payload = jwt.decode(
                token,
                signing_key.key,
                algorithms=["ES256", "RS256"],
                audience="authenticated",
            )
            user_id = payload.get("sub")
            if not user_id:
                raise HTTPException(status_code=401, detail="Invalid access token: missing subject.")

            exp = payload.get("exp")
            ttl = _TOKEN_CACHE_TTL_SECONDS
            if isinstance(exp, (int, float)):
                remaining = exp - time.time()
                if remaining <= 0:
                    raise HTTPException(status_code=401, detail="Access token has expired.")
                ttl = min(_TOKEN_CACHE_TTL_SECONDS, max(1.0, remaining))

            user_id_str = str(user_id)
            _set_cached_user_id(token, user_id_str, ttl=ttl)
            return user_id_str
        except HTTPException:
            raise
        except jwt.ExpiredSignatureError:
            raise HTTPException(status_code=401, detail="Access token has expired.")
        except PyJWTError as exc:
            logger.warning(f"Local JWT verification failed: {exc}")
            raise HTTPException(status_code=401, detail="Unauthorized: invalid or expired session.")
        except Exception as exc:
            logger.warning(f"JWKS fetch failed, falling back to Supabase API: {exc}")

    # 3. Fallback path: Supabase auth.get_user(token)
    client = getattr(storage_service, "client", None) or getattr(storage_service, "supabase", None)
    if client is None:
        from supabase import create_client

        if not settings.SUPABASE_URL or not settings.SUPABASE_KEY:
            raise HTTPException(status_code=503, detail="Authentication service is not configured.")
        client = create_client(settings.SUPABASE_URL, settings.SUPABASE_KEY)

    try:
        user_resp = client.auth.get_user(token)
        user = getattr(user_resp, "user", None)
        if not user or not getattr(user, "id", None):
            raise HTTPException(status_code=401, detail="Invalid or expired access token.")
        user_id_str = str(user.id)
        _set_cached_user_id(token, user_id_str, ttl=_TOKEN_CACHE_TTL_SECONDS)
        return user_id_str
    except HTTPException:
        raise
    except Exception as exc:
        err_msg = str(exc).lower()
        logger.warning(f"Token verification failed: {exc}")
        if "timed out" in err_msg or "timeout" in err_msg or "connection" in err_msg:
            raise HTTPException(
                status_code=503,
                detail="Authentication service temporarily timed out. Please retry.",
            )
        raise HTTPException(status_code=401, detail="Unauthorized: invalid or expired session.")


async def get_current_user(
    authorization: Optional[str] = Header(default=None),
    token: Optional[str] = Query(default=None),
) -> str:
    """Enforce Bearer token authentication via Authorization header or ?token= query param."""
    jwt_token: Optional[str] = None

    if authorization:
        parts = authorization.strip().split(" ", 1)
        if len(parts) == 2 and parts[0].lower() == "bearer" and parts[1].strip():
            jwt_token = parts[1].strip()

    if not jwt_token and token and token.strip():
        jwt_token = token.strip()

    if not jwt_token:
        raise HTTPException(status_code=401, detail="Missing or invalid Authorization header.")

    return await asyncio.to_thread(_verify_supabase_token, jwt_token)


def _assert_meeting_owner(meeting_obj, current_user_id: str) -> None:
    """Block cross-user access when a meeting belongs to a different user."""
    owner_id = getattr(meeting_obj, "user_id", None)
    if owner_id is None and isinstance(meeting_obj, dict):
        owner_id = meeting_obj.get("user_id")
    if owner_id and str(owner_id) != str(current_user_id):
        raise HTTPException(status_code=403, detail="You do not have permission to access this meeting.")


def _get_owned_meeting(meeting_id: str, current_user_id: str, load_into_memory: bool = False):
    """Fetch a meeting from memory or storage and verify ownership."""
    session = session_manager.get_session(meeting_id)
    if session:
        _assert_meeting_owner(session, current_user_id)
        return session

    stored = storage_service.get_meeting(meeting_id)
    if not stored:
        raise HTTPException(status_code=404, detail="Meeting not found.")
    _assert_meeting_owner(stored, current_user_id)

    if load_into_memory:
        return session_manager.load_session(stored)
    return stored


def _assert_doc_owner(doc, current_user_id: str) -> None:
    """Block cross-user access when a document has an assigned owner."""
    owner_id = getattr(doc, "user_id", None)
    if owner_id is None and isinstance(doc, dict):
        owner_id = doc.get("user_id")
    if owner_id and str(owner_id) != str(current_user_id):
        raise HTTPException(status_code=403, detail="You do not have permission to access this document.")


def _ensure_decodable_webm_chunk(raw_dir: Path, chunk_index: int, content: bytes, raw_path: Path) -> Path:
    """
    Browser MediaRecorder(timeslice) writes the WebM EBML header only in chunk 0.
    Chunks 1+ are headerless Matroska clusters; prepending chunk 0's header makes each chunk
    independently decodable by FFmpeg while also maintaining a continuous stream file.
    """
    stream_path = raw_dir / "live_stream.webm"
    header_path = raw_dir / "_webm_header.bin"

    with stream_path.open("ab") as sf_out:
        sf_out.write(content)

    if chunk_index == 0:
        cluster_pos = content.find(_WEBM_CLUSTER_MAGIC)
        if cluster_pos > 0:
            header_path.write_bytes(content[:cluster_pos])
        raw_path.write_bytes(content)
        return raw_path

    if header_path.exists() and not content.startswith(b"\x1a\x45\xdf\xa3"):
        raw_path.write_bytes(header_path.read_bytes() + content)
    else:
        raw_path.write_bytes(content)
    return raw_path


def _run_chunk_pipeline(
    meeting_id: str,
    chunk_index: int,
    raw_path: Path,
    start_offset: float,
    apply_noise_reduction: bool,
    language: str,
) -> None:
    try:
        enhanced_path = audio_processor.enhance_chunk(
            raw_file_path=raw_path,
            meeting_id=meeting_id,
            chunk_index=chunk_index,
            apply_noise_reduction=apply_noise_reduction,
        )

        segments = whisper_service.transcribe_and_align(
            wav_path=enhanced_path,
            chunk_index=chunk_index,
            chunk_offset=start_offset,
            diarization_turns=[],
            language=language,
        )

        updated_session = session_manager.run_sync(
            session_manager.complete_chunk(
                meeting_id=meeting_id,
                chunk_index=chunk_index,
                enhanced_path=str(enhanced_path),
                new_segments=segments,
            )
        )
        if updated_session and (chunk_index % 4 == 0):
            owner_id = getattr(updated_session, "user_id", None)
            storage_service.save_meeting(updated_session, user_id=owner_id)

    except Exception as exc:
        logger.exception(f"Pipeline failed for meeting {meeting_id} chunk {chunk_index}")
        session_manager.run_sync(
            session_manager.fail_chunk(meeting_id, chunk_index, str(exc))
        )


# =====================================================================
# Public Health & WebSocket Endpoints
# =====================================================================


@router.get("/health")
async def health_check():
    return {"status": "healthy", "service": settings.APP_NAME, "version": settings.APP_VERSION}


@router.post("/auth/guest")
async def create_guest_session():
    """Create a real Supabase auth session without requiring anonymous auth."""
    client = storage_service.client
    if client is None:
        raise HTTPException(status_code=503, detail="Supabase authentication is not configured.")

    guest_id = secrets.token_hex(12)
    email = f"guest-{guest_id}@meetmind.local"
    password = secrets.token_urlsafe(32)

    try:
        client.auth.admin.create_user(
            {
                "email": email,
                "password": password,
                "email_confirm": True,
                "user_metadata": {"is_guest": True},
            }
        )
        auth_response = client.auth.sign_in_with_password(
            {"email": email, "password": password}
        )
        session = getattr(auth_response, "session", None)
        if session is None:
            raise RuntimeError("Supabase did not return a guest session.")
        return {
            "access_token": session.access_token,
            "refresh_token": session.refresh_token,
            "expires_in": session.expires_in,
            "user": {"id": session.user.id},
        }
    except Exception as exc:
        logger.exception("Guest Supabase session creation failed")
        raise HTTPException(
            status_code=502,
            detail="Could not create a guest Supabase session. Please retry.",
        ) from exc


@router.websocket("/ws/meetings/{meeting_id}")
async def meeting_websocket(websocket: WebSocket, meeting_id: str, token: Optional[str] = None):
    if not token:
        await websocket.close(code=4401)
        return
    try:
        user_id = await asyncio.to_thread(_verify_supabase_token, token)
        _get_owned_meeting(meeting_id, user_id)
    except HTTPException:
        await websocket.close(code=4403)
        return

    session_manager.bind_loop(asyncio.get_running_loop())
    await session_manager.register_ws(meeting_id, websocket)
    try:
        while True:
            data = await websocket.receive_text()
            if data == "ping":
                await websocket.send_json({"type": "pong"})
    except WebSocketDisconnect:
        session_manager.unregister_ws(meeting_id, websocket)


# =====================================================================
# Meetings Endpoints (Authenticated + Owner-Scoped)
# =====================================================================


@router.post("/meetings")
async def create_meeting(
    req: CreateMeetingRequest,
    current_user_id: str = Depends(get_current_user),
):
    session = session_manager.create_session(
        title=req.title,
        language=req.language,
        enable_noise_reduction=req.enable_noise_reduction,
    )
    if hasattr(session, "user_id"):
        session.user_id = current_user_id
    diarization_service.reset_meeting(session.id)
    storage_service.save_meeting(session, user_id=current_user_id)
    return session


@router.get("/meetings")
async def list_meetings(
    search: Optional[str] = None,
    current_user_id: str = Depends(get_current_user),
):
    meetings = storage_service.list_meetings(search=search, user_id=current_user_id)
    return {"meetings": meetings}


@router.get("/meetings/{meeting_id}")
async def get_meeting(
    meeting_id: str,
    current_user_id: str = Depends(get_current_user),
):
    return _get_owned_meeting(meeting_id, current_user_id, load_into_memory=True)


@router.post("/meetings/upload-media")
async def upload_media_file(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    title: str = Form(""),
    language: str = Form("auto"),
    enable_noise_reduction: bool = Form(True),
    current_user_id: str = Depends(get_current_user),
):
    filename = file.filename or "recording"
    suffix = Path(filename).suffix.lower()
    if suffix not in ALLOWED_MEDIA_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail="Unsupported file format. Please select .MP3, .WAV, .M4A, .MP4, or .WEBM.",
        )

    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="The selected media file is empty.")

    max_bytes = settings.MAX_UPLOAD_MB * 1024 * 1024
    if len(content) > max_bytes:
        raise HTTPException(
            status_code=413,
            detail=f"File exceeds maximum allowed size of {settings.MAX_UPLOAD_MB} MB.",
        )

    session = session_manager.create_session(
        title=title.strip() or Path(filename).stem or "Uploaded Recording",
        language=language or "auto",
        enable_noise_reduction=enable_noise_reduction,
        source_type="upload",
        original_filename=filename,
    )
    if hasattr(session, "user_id"):
        session.user_id = current_user_id
    storage_service.save_meeting(session, user_id=current_user_id)

    upload_dir = settings.STORAGE_DIR / "uploads" / session.id
    upload_dir.mkdir(parents=True, exist_ok=True)
    uploaded_path = upload_dir / f"original{suffix}"
    uploaded_path.write_bytes(content)

    is_video = suffix in {".mp4", ".webm"}
    background_tasks.add_task(
        pipeline_service.process_uploaded_file,
        session.id,
        uploaded_path,
        is_video,
        enable_noise_reduction,
        language or "auto",
    )
    return session


@router.post("/meetings/{meeting_id}/status")
async def set_meeting_status(
    meeting_id: str,
    status: MeetingStatus,
    current_user_id: str = Depends(get_current_user),
):
    _get_owned_meeting(meeting_id, current_user_id, load_into_memory=True)
    updated = await session_manager.update_status(meeting_id, status)
    if updated:
        storage_service.save_meeting(updated, user_id=current_user_id)
    return updated


@router.post("/audio/{meeting_id}/chunk")
async def upload_audio_chunk(
    meeting_id: str,
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    chunk_index: int = Form(...),
    start_offset: float = Form(...),
    duration: float = Form(5.0),
    current_user_id: str = Depends(get_current_user),
):
    session = _get_owned_meeting(meeting_id, current_user_id, load_into_memory=True)

    raw_dir = settings.AUDIO_RAW_DIR / meeting_id
    raw_dir.mkdir(parents=True, exist_ok=True)
    ext = Path(file.filename or "chunk.webm").suffix or ".webm"
    raw_path = raw_dir / f"chunk_{chunk_index:04d}{ext}"

    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Empty audio chunk received.")

    if len(content) > 15 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Audio chunk exceeds 15 MB limit.")

    if ext.lower() == ".webm":
        _ensure_decodable_webm_chunk(raw_dir, chunk_index, content, raw_path)
    else:
        raw_path.write_bytes(content)

    registered = await session_manager.register_chunk(
        meeting_id=meeting_id,
        chunk_index=chunk_index,
        start_offset=start_offset,
        duration=duration,
        raw_path=str(raw_path),
    )

    if registered is None:
        return {"status": "duplicate_ignored", "chunk_index": chunk_index}

    background_tasks.add_task(
        _run_chunk_pipeline,
        meeting_id,
        chunk_index,
        raw_path,
        start_offset,
        session.enable_noise_reduction,
        session.language,
    )

    return {
        "status": "accepted",
        "chunk_index": chunk_index,
        "message": "Chunk queued for fast live transcription.",
    }


@router.post("/audio/{meeting_id}/chunks/{chunk_index}/retry")
async def retry_failed_chunk(
    meeting_id: str,
    chunk_index: int,
    background_tasks: BackgroundTasks,
    current_user_id: str = Depends(get_current_user),
):
    session = _get_owned_meeting(meeting_id, current_user_id, load_into_memory=True)

    chunk = next((c for c in session.chunks if c.chunk_index == chunk_index), None)
    if not chunk or not chunk.raw_path:
        raise HTTPException(status_code=404, detail="Chunk raw audio not found.")

    raw_path = Path(chunk.raw_path)
    if not raw_path.exists():
        raise HTTPException(status_code=404, detail="Raw audio file missing from disk.")

    chunk.status = ChunkStatus.PROCESSING
    chunk.error_message = None

    background_tasks.add_task(
        _run_chunk_pipeline,
        meeting_id,
        chunk_index,
        raw_path,
        chunk.start_offset,
        session.enable_noise_reduction,
        session.language,
    )
    return {"status": "retrying", "chunk_index": chunk_index}


@router.get("/audio/{meeting_id}/original")
async def download_original_audio(
    meeting_id: str,
    current_user_id: str = Depends(get_current_user),
):
    session = _get_owned_meeting(meeting_id, current_user_id, load_into_memory=False)

    if session.combined_raw_audio and Path(session.combined_raw_audio).exists():
        return FileResponse(
            path=session.combined_raw_audio,
            media_type="audio/wav",
            filename=f"{session.title.replace(' ', '_')}_original.wav",
        )

    raw_paths = [Path(c.raw_path) for c in session.chunks if c.raw_path]
    if not raw_paths:
        raise HTTPException(status_code=404, detail="No recorded audio available yet.")

    combined_raw, _ = audio_processor.combine_meeting_audio(meeting_id, raw_paths, [])
    if not combined_raw or not combined_raw.exists():
        raise HTTPException(status_code=500, detail="Failed to assemble original audio.")

    session.combined_raw_audio = str(combined_raw)
    storage_service.save_meeting(session, user_id=current_user_id)

    return FileResponse(
        path=str(combined_raw),
        media_type="audio/wav",
        filename=f"{session.title.replace(' ', '_')}_original.wav",
    )


@router.get("/audio/{meeting_id}/enhanced")
async def download_enhanced_audio(
    meeting_id: str,
    current_user_id: str = Depends(get_current_user),
):
    session = _get_owned_meeting(meeting_id, current_user_id, load_into_memory=False)

    if session.combined_enhanced_audio and Path(session.combined_enhanced_audio).exists():
        return FileResponse(
            path=session.combined_enhanced_audio,
            media_type="audio/wav",
            filename=f"{session.title.replace(' ', '_')}_enhanced.wav",
        )

    enhanced_paths = [Path(c.enhanced_path) for c in session.chunks if c.enhanced_path]
    if not enhanced_paths:
        raise HTTPException(status_code=404, detail="Enhanced audio is not available yet.")

    combined_enhanced = enhanced_paths[0]
    if len(enhanced_paths) > 1:
        _, combined_enhanced = await asyncio.to_thread(
            audio_processor.combine_meeting_audio,
            meeting_id,
            [Path(c.raw_path) for c in session.chunks if c.raw_path],
            enhanced_paths,
        )

    if not combined_enhanced or not combined_enhanced.exists():
        raise HTTPException(status_code=404, detail="Enhanced audio is not available yet.")

    session.combined_enhanced_audio = str(combined_enhanced)
    storage_service.save_meeting(session, user_id=current_user_id)
    return FileResponse(
        path=str(combined_enhanced),
        media_type="audio/wav",
        filename=f"{session.title.replace(' ', '_')}_enhanced.wav",
    )


@router.post("/meetings/{meeting_id}/stop")
async def stop_and_finalize_meeting(
    meeting_id: str,
    current_user_id: str = Depends(get_current_user),
):
    session = _get_owned_meeting(meeting_id, current_user_id, load_into_memory=True)

    await session_manager.update_status(
        meeting_id,
        MeetingStatus.PROCESSING,
        processing_stage="Finalizing live recording...",
        processing_progress=40,
    )

    for _ in range(30):
        pending = [c for c in session.chunks if c.status == ChunkStatus.PROCESSING]
        if not pending:
            break
        await asyncio.sleep(0.5)

    await session_manager.update_status(
        meeting_id,
        MeetingStatus.PROCESSING,
        processing_stage="Merging recorded audio...",
        processing_progress=80,
    )

    raw_dir = settings.AUDIO_RAW_DIR / meeting_id
    stream_webm = raw_dir / "live_stream.webm"
    raw_paths = [Path(c.raw_path) for c in session.chunks if c.raw_path and Path(c.raw_path).exists()]
    enh_paths = [Path(c.enhanced_path) for c in session.chunks if c.enhanced_path and Path(c.enhanced_path).exists()]

    try:
        if stream_webm.exists() and stream_webm.stat().st_size > 0:
            comb_raw = raw_dir / "full_original.wav"
            await asyncio.to_thread(audio_processor.convert_to_wav, stream_webm, comb_raw)
            session.combined_raw_audio = str(comb_raw)
            if enh_paths:
                _, comb_enh = await asyncio.to_thread(
                    audio_processor.combine_meeting_audio, meeting_id, [], enh_paths
                )
                if comb_enh:
                    session.combined_enhanced_audio = str(comb_enh)
        elif raw_paths:
            comb_raw, comb_enh = await asyncio.to_thread(
                audio_processor.combine_meeting_audio, meeting_id, raw_paths, enh_paths
            )
            if comb_raw:
                session.combined_raw_audio = str(comb_raw)
            if comb_enh:
                session.combined_enhanced_audio = str(comb_enh)
    except Exception as e:
        logger.error(f"Audio merge warning for {meeting_id}: {e}")

    await session_manager.update_status(
        meeting_id,
        MeetingStatus.COMPLETED,
        processing_stage="Completed",
        processing_progress=100,
    )
    storage_service.save_meeting(session, user_id=current_user_id)
    return session


@router.post("/meetings/{meeting_id}/speakers/rename")
async def rename_speaker(
    meeting_id: str,
    req: RenameSpeakerRequest,
    current_user_id: str = Depends(get_current_user),
):
    _get_owned_meeting(meeting_id, current_user_id, load_into_memory=True)
    updated = await session_manager.rename_speaker(meeting_id, req.old_name, req.new_name.strip())
    if updated:
        storage_service.save_meeting(updated, user_id=current_user_id)
    return updated


@router.post("/meetings/{meeting_id}/bookmarks")
async def add_bookmark(
    meeting_id: str,
    req: AddBookmarkRequest,
    current_user_id: str = Depends(get_current_user),
):
    session = _get_owned_meeting(meeting_id, current_user_id, load_into_memory=True)
    bm = await session_manager.add_bookmark(
        meeting_id=meeting_id,
        timestamp=req.timestamp,
        label=req.label,
        note=req.note or "",
        segment_type=req.segment_type,
    )
    storage_service.save_meeting(session, user_id=current_user_id)
    return bm


@router.patch("/meetings/{meeting_id}/transcript/{segment_id}")
async def edit_transcript_segment(
    meeting_id: str,
    segment_id: str,
    req: EditTranscriptRequest,
    current_user_id: str = Depends(get_current_user),
):
    _get_owned_meeting(meeting_id, current_user_id, load_into_memory=True)
    updated = await session_manager.edit_segment(
        meeting_id=meeting_id,
        segment_id=segment_id,
        text=req.text,
        speaker=req.speaker,
        is_important=req.is_important,
    )
    if not updated:
        raise HTTPException(status_code=404, detail="Transcript segment not found.")
    storage_service.save_meeting(updated, user_id=current_user_id)
    return updated


@router.post("/meetings/{meeting_id}/transcript/trim")
async def trim_transcript(
    meeting_id: str,
    req: TrimTranscriptRequest,
    current_user_id: str = Depends(get_current_user),
):
    _get_owned_meeting(meeting_id, current_user_id, load_into_memory=True)
    updated = await session_manager.trim_transcript(meeting_id, req.segment_ids_to_remove)
    if updated:
        storage_service.save_meeting(updated, user_id=current_user_id)
    return updated


@router.post("/meetings/{meeting_id}/summarize")
async def generate_meeting_summary(
    meeting_id: str,
    force_regenerate: bool = False,
    current_user_id: str = Depends(get_current_user),
):
    session = _get_owned_meeting(meeting_id, current_user_id, load_into_memory=True)

    if session.summary and not force_regenerate:
        return {"summary": session.summary, "cached": True}

    if not session.transcript:
        if session.status == MeetingStatus.PROCESSING:
            stage = session.processing_stage or "Processing audio"
            pct = session.processing_progress or 0
            raise HTTPException(
                status_code=409,
                detail=f"Audio is still being processed ({pct}% - {stage}). Please wait until transcription finishes.",
            )
        raise HTTPException(
            status_code=400, detail="Transcript is empty. Record or upload audio first."
        )

    try:
        summary = await asyncio.wait_for(
            asyncio.to_thread(gemini_service.generate_structured_summary, session),
            timeout=150,
        )
        updated = await session_manager.set_summary(meeting_id, summary)
        storage_service.save_meeting(updated or session, user_id=current_user_id)
        return {"summary": summary, "cached": False}
    except asyncio.TimeoutError:
        raise HTTPException(
            status_code=504,
            detail="AI summarization timed out. Please retry.",
        )
    except Exception as exc:
        logger.exception("Gemini summarization failed")
        raise HTTPException(status_code=502, detail=f"AI Summarization failed: {str(exc)}")


@router.get("/meetings/{meeting_id}/speaker-analytics")
async def get_speaker_analytics(
    meeting_id: str,
    current_user_id: str = Depends(get_current_user),
):
    session = _get_owned_meeting(meeting_id, current_user_id, load_into_memory=False)
    transcript = [segment.model_dump() for segment in session.transcript]
    return analytics_service.compute_speaker_analytics(
        transcript,
        total_meeting_duration=session.duration_seconds,
    )


@router.get("/meetings/{meeting_id}/reports/preview")
async def preview_meeting_report(
    meeting_id: str,
    current_user_id: str = Depends(get_current_user),
):
    session = _get_owned_meeting(meeting_id, current_user_id, load_into_memory=False)
    try:
        return report_service.build_preview_payload(session)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.get("/meetings/{meeting_id}/reports/{fmt}")
async def download_meeting_report(
    meeting_id: str,
    fmt: str,
    current_user_id: str = Depends(get_current_user),
):
    fmt_clean = fmt.lower().strip()
    if fmt_clean not in ("pdf", "docx", "txt"):
        raise HTTPException(status_code=400, detail="Unsupported report format. Use pdf, docx, or txt.")

    session = _get_owned_meeting(meeting_id, current_user_id, load_into_memory=False)

    if not session.summary:
        raise HTTPException(
            status_code=400,
            detail="Generate the AI summary before downloading reports.",
        )

    safe_title = "".join(c if c.isalnum() or c in ("-", "_") else "_" for c in session.title)

    try:
        if fmt_clean == "pdf":
            file_path = await asyncio.to_thread(report_service.generate_pdf, session)
            media_type = "application/pdf"
        elif fmt_clean == "docx":
            file_path = await asyncio.to_thread(report_service.generate_docx, session)
            media_type = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        else:
            file_path = await asyncio.to_thread(report_service.generate_txt, session)
            media_type = "text/plain; charset=utf-8"

        return FileResponse(
            path=str(file_path),
            media_type=media_type,
            filename=f"{safe_title}_MeetMind_Report.{fmt_clean}",
        )
    except Exception as exc:
        logger.exception(f"Report generation failed for {fmt_clean}")
        raise HTTPException(
            status_code=500,
            detail=f"Failed to generate {fmt_clean.upper()} report: {str(exc)}",
        )


@router.delete("/meetings/{meeting_id}")
async def delete_meeting(
    meeting_id: str,
    current_user_id: str = Depends(get_current_user),
):
    _get_owned_meeting(meeting_id, current_user_id, load_into_memory=False)

    deleted = storage_service.delete_meeting(meeting_id)
    session_manager.delete_session(meeting_id)
    diarization_service.reset_meeting(meeting_id)

    shutil.rmtree(settings.AUDIO_RAW_DIR / meeting_id, ignore_errors=True)
    shutil.rmtree(settings.AUDIO_ENHANCED_DIR / meeting_id, ignore_errors=True)
    for ext in ("pdf", "docx", "txt"):
        (settings.REPORTS_DIR / f"{meeting_id}_report.{ext}").unlink(missing_ok=True)

    if not deleted:
        raise HTTPException(status_code=404, detail="Meeting not found.")
    return {"status": "deleted", "meeting_id": meeting_id}


# =====================================================================
# Document Library & AI Summary Endpoints (PDF, DOCX, TXT)
# =====================================================================


def _serialize_doc_meta(doc) -> dict:
    return {
        "id": doc.id,
        "filename": doc.filename,
        "file_type": doc.file_type,
        "file_size": doc.file_size,
        "char_count": doc.char_count,
        "word_count": doc.word_count,
        "created_at": doc.created_at,
        "updated_at": doc.updated_at,
        "summary": doc.summary.model_dump() if doc.summary else None,
        "preview_text": doc.extracted_text[:400],
    }


@router.post("/documents/upload")
async def upload_document_file(
    file: UploadFile = File(...),
    current_user_id: str = Depends(get_current_user),
):
    filename = file.filename or "document.txt"
    suffix = Path(filename).suffix.lower()
    if suffix not in ALLOWED_DOC_EXTENSIONS:
        raise HTTPException(status_code=400, detail="Unsupported document type. Use PDF, DOCX, or TXT.")

    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded document is empty.")

    max_bytes = settings.MAX_UPLOAD_MB * 1024 * 1024
    if len(content) > max_bytes:
        raise HTTPException(
            status_code=413,
            detail=f"Document exceeds maximum allowed size of {settings.MAX_UPLOAD_MB} MB.",
        )

    try:
        record = await asyncio.to_thread(
            document_service.save_uploaded_file,
            filename,
            content,
        )
        if hasattr(record, "user_id"):
            record.user_id = current_user_id
        return {"document": _serialize_doc_meta(record)}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        logger.exception("Document upload failed")
        raise HTTPException(status_code=500, detail=f"Failed to process uploaded file: {exc}")


@router.get("/documents")
async def list_uploaded_documents(
    search: Optional[str] = None,
    current_user_id: str = Depends(get_current_user),
):
    docs = await asyncio.to_thread(document_service.list_documents, search)
    scoped_docs = [
        d for d in docs
        if not getattr(d, "user_id", None) or str(getattr(d, "user_id")) == str(current_user_id)
    ]
    return {"documents": [_serialize_doc_meta(d) for d in scoped_docs]}


@router.get("/documents/{doc_id}")
async def get_uploaded_document(
    doc_id: str,
    current_user_id: str = Depends(get_current_user),
):
    doc = await asyncio.to_thread(document_service.get_document, doc_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")
    _assert_doc_owner(doc, current_user_id)
    data = _serialize_doc_meta(doc)
    data["extracted_text"] = doc.extracted_text
    return {"document": data}


@router.post("/documents/{doc_id}/summarize")
async def summarize_uploaded_document(
    doc_id: str,
    force_regenerate: bool = False,
    current_user_id: str = Depends(get_current_user),
):
    doc = await asyncio.to_thread(document_service.get_document, doc_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")
    _assert_doc_owner(doc, current_user_id)

    if doc.summary and not force_regenerate:
        return {
            "document": _serialize_doc_meta(doc),
            "summary": doc.summary.model_dump(),
            "cached": True,
        }

    try:
        summary = await asyncio.wait_for(
            asyncio.to_thread(gemini_service.generate_document_summary, doc),
            timeout=150,
        )
        updated = await asyncio.to_thread(document_service.save_summary, doc_id, summary)
        return {
            "document": _serialize_doc_meta(updated or doc),
            "summary": summary.model_dump(),
            "cached": False,
        }
    except asyncio.TimeoutError:
        raise HTTPException(
            status_code=504,
            detail="AI summarization timed out. Please retry.",
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        logger.exception("Document summarization failed")
        raise HTTPException(status_code=502, detail=f"AI Summarization failed: {exc}")


@router.delete("/documents/{doc_id}")
async def delete_uploaded_document(
    doc_id: str,
    current_user_id: str = Depends(get_current_user),
):
    doc = await asyncio.to_thread(document_service.get_document, doc_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")
    _assert_doc_owner(doc, current_user_id)

    deleted = await asyncio.to_thread(document_service.delete_document, doc_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Document not found.")
    return {"status": "deleted", "document_id": doc_id}


# =====================================================================
# Calendar Events Endpoints (Authenticated + Owner-Scoped)
# =====================================================================


@router.get("/calendar/events")
async def list_calendar_events(
    current_user_id: str = Depends(get_current_user),
):
    events = await asyncio.to_thread(storage_service.list_calendar_events, current_user_id)
    return {"events": events}


@router.post("/calendar/events")
async def create_calendar_event(
    req: CalendarEventCreate,
    current_user_id: str = Depends(get_current_user),
):
    if hasattr(req, "user_id"):
        req.user_id = current_user_id
    created = await asyncio.to_thread(storage_service.create_calendar_event, req)
    if not created:
        raise HTTPException(status_code=400, detail="Failed to create calendar event.")
    return {"message": "Event created", "event": created}


@router.delete("/calendar/events/{event_id}")
async def delete_calendar_event(
    event_id: str,
    current_user_id: str = Depends(get_current_user),
):
    events = await asyncio.to_thread(storage_service.list_calendar_events, current_user_id)
    if not any(str(e.get("id")) == str(event_id) for e in (events or [])):
        raise HTTPException(status_code=404, detail="Calendar event not found.")

    deleted = await asyncio.to_thread(storage_service.delete_calendar_event, event_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Calendar event not found.")
    return {"status": "deleted", "event_id": event_id}