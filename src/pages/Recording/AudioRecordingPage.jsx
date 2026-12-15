import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Mic,
  Pause,
  Play,
  Square,
  Bookmark,
  Wifi,
  WifiOff,
  Sliders,
  AlertCircle,
  RotateCcw,
  Upload,
  FileAudio,
  FileVideo,
  Loader2,
  Sparkles,
  Radio,
  Volume2,
  Check,
} from "lucide-react";
import { useMeetingContext } from "../../context/MeetingContext";
import { meetingApi } from "../../services/api";
import LiveTranscriptFeed from "../../components/recording/LiveTranscriptFeed";
import SegmentManager from "../../components/recording/SegmentManager";
import { formatDuration } from "../../utils/formatters";

const ALLOWED_MEDIA_EXTS = [".mp3", ".wav", ".m4a", ".mp4", ".webm"];
const ALLOWED_MEDIA_MIME_TYPES = [
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/x-wav",
  "audio/mp4",
  "video/mp4",
  "video/webm",
  "audio/webm",
];

const LANGUAGE_OPTIONS = [
  { id: "auto", label: "Auto Detect", badge: "AI" },
  { id: "en", label: "English", badge: "EN" },
  { id: "ta", label: "Tamil", badge: "TA" },
];

const EQUALIZER_WEIGHTS = [
  0.35, 0.65, 0.9, 0.5, 1.0, 0.75, 0.45, 0.85, 0.95, 0.6, 0.4, 0.8, 0.7, 0.55,
  0.35,
];

export default function AudioRecordingPage() {
  const navigate = useNavigate();
  const {
    studioForm,
    setStudioForm,
    activeMeeting,
    liveTranscript,
    liveSpeakers,
    liveBookmarks,
    liveChunks,
    statusText,
    wsConnected,
    recordingError,
    setRecordingError,
    isCreatingSession,
    isFinalizingSession,
    recorder,
    createAndStartSession,
    stopAndFinalizeSession,
    discardActiveSession,
    addLiveBookmark,
    retryLiveChunk,
    renameMeetingSpeaker,
    editMeetingSegment,
    trimMeetingTranscript,
    registerUploadedMeeting,
  } = useMeetingContext();

  const [studioMode, setStudioMode] = useState("live"); // "live" | "upload"
  const [bookmarkLabel, setBookmarkLabel] = useState("");
  const [selectedSegmentIds, setSelectedSegmentIds] = useState([]);

  const fileInputRef = useRef(null);
  const uploadBarRef = useRef(null);
  const uploadPctTextRef = useRef(null);

  const [selectedFile, setSelectedFile] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [processingMeeting, setProcessingMeeting] = useState(null);
  const [isUploadingMedia, setIsUploadingMedia] = useState(false);

  const processingMeetingId = processingMeeting?.id;
  const processingStatus = processingMeeting?.status;

  useEffect(() => {
    if (!processingMeetingId) return;
    if (processingStatus === "Completed" || processingStatus === "Failed") {
      return;
    }

    let cancelled = false;
    const timer = setInterval(async () => {
      try {
        const fresh = await meetingApi.getMeeting(processingMeetingId);
        if (cancelled) return;

        setProcessingMeeting((prev) => {
          if (
            prev &&
            prev.status === fresh.status &&
            prev.processing_stage === fresh.processing_stage &&
            prev.processing_progress === fresh.processing_progress
          ) {
            return prev;
          }
          return fresh;
        });

        if (fresh.status === "Completed") {
          registerUploadedMeeting(fresh);
          clearInterval(timer);
          navigate(`/meetings/${fresh.id}`);
        } else if (fresh.status === "Failed") {
          setRecordingError(fresh.error_message || "Media processing failed.");
          clearInterval(timer);
        }
      } catch {
        // Keep polling
      }
    }, 1500);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [
    processingMeetingId,
    processingStatus,
    navigate,
    registerUploadedMeeting,
    setRecordingError,
  ]);

  const handleCreateAndStart = async (e) => {
    e.preventDefault();
    await createAndStartSession();
  };

  const handleStopAndFinalize = async () => {
    const finalized = await stopAndFinalizeSession();
    if (finalized) {
      navigate(`/meetings/${finalized.id}`);
    }
  };

  const handleAddBookmark = async (e) => {
    e.preventDefault();
    if (!activeMeeting?.id || !bookmarkLabel.trim()) return;
    await addLiveBookmark({
      timestamp: recorder.elapsedSeconds,
      label: bookmarkLabel.trim(),
      segmentType: "bookmark",
    });
    setBookmarkLabel("");
  };

  const handleRenameSpeaker = async (oldName, newName) => {
    if (!activeMeeting?.id) return;
    try {
      await renameMeetingSpeaker(activeMeeting.id, oldName, newName);
    } catch (err) {
      setRecordingError(err.message);
    }
  };

  const handleEditSegment = async (segmentId, patch) => {
    if (!activeMeeting?.id) return;
    try {
      await editMeetingSegment(activeMeeting.id, segmentId, patch);
    } catch (err) {
      setRecordingError(err.message);
    }
  };

  const handleTrimSegments = async (ids) => {
    if (!activeMeeting?.id) return;
    try {
      await trimMeetingTranscript(activeMeeting.id, ids);
      setSelectedSegmentIds([]);
    } catch (err) {
      setRecordingError(err.message);
    }
  };

  const handlePickMediaFile = (file) => {
    if (!file) return;
    const nameLower = file.name.toLowerCase();
    const hasAllowedExtension = ALLOWED_MEDIA_EXTS.some((ext) =>
      nameLower.endsWith(ext)
    );
    const hasAllowedMimeType = ALLOWED_MEDIA_MIME_TYPES.includes(
      file.type.toLowerCase()
    );
    if (!hasAllowedExtension && !hasAllowedMimeType) {
      setRecordingError(
        `Unsupported format. Use ${ALLOWED_MEDIA_EXTS.join(", ").toUpperCase()}.`
      );
      return;
    }
    setRecordingError("");
    setSelectedFile(file);
    if (!studioForm.title.trim()) {
      const baseTitle = file.name
        .replace(/\.[^/.]+$/, "")
        .replace(/[_-]+/g, " ");
      setStudioForm((prev) => ({ ...prev, title: baseTitle }));
    }
  };

  const handleUploadMediaSubmit = async (e) => {
    e.preventDefault();
    if (!selectedFile || isUploadingMedia) {
      if (!selectedFile)
        setRecordingError("Please select an audio or video file first.");
      return;
    }
    setRecordingError("");
    setIsUploadingMedia(true);

    try {
      const created = await meetingApi.uploadMediaFile(
        selectedFile,
        {
          title: studioForm.title,
          language: studioForm.language,
          enableNoiseReduction: studioForm.noiseReduction,
        },
        (pct) => {
          if (uploadBarRef.current) {
            uploadBarRef.current.style.width = `${pct}%`;
          }
          if (uploadPctTextRef.current) {
            uploadPctTextRef.current.textContent = `${pct}%`;
          }
        }
      );

      if (created?.status === "Completed") {
        registerUploadedMeeting(created);
        navigate(`/meetings/${created.id}`);
        return;
      }

      setProcessingMeeting(created);
      setSelectedFile(null);
      setStudioForm((prev) => ({ ...prev, title: "" }));
    } catch (err) {
      setRecordingError(err.message);
    } finally {
      setIsUploadingMedia(false);
    }
  };

  const isVideoFile =
    selectedFile &&
    [".mp4", ".webm"].some((ext) =>
      selectedFile.name.toLowerCase().endsWith(ext)
    );

  const isProcessingUpload = processingMeeting?.status === "Processing";
  const isActivelyCapturing = recorder.isRecording && !recorder.isPaused;

  return (
    <div className="flex w-full flex-1 flex-col lg:h-[calc(100vh-48px)]">
      {recordingError && (
        <div className="mb-3 flex items-start justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-200">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" />
            <span>{recordingError}</span>
          </div>
          <button
            type="button"
            onClick={() => setRecordingError("")}
            className="font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Wider Balanced Split: Left Console (5 cols) + Right Transcript (7 cols) */}
      <div className="grid flex-1 grid-cols-1 gap-5 lg:min-h-0 lg:grid-cols-12 lg:gap-6">
        {/* LEFT: Studio Hardware Console */}
        <div className="flex flex-col gap-4 lg:col-span-5 xl:col-span-5 lg:h-full lg:overflow-y-auto">
          <div className="liquid-glass relative flex flex-1 flex-col justify-between overflow-hidden rounded-3xl p-4 sm:p-5">
            {/* Subtle Ambient Top Glow */}
            <div className="pointer-events-none absolute -top-20 left-1/2 h-36 w-64 -translate-x-1/2 rounded-full bg-toxic-300/15 blur-3xl" />

            <div className="relative z-10 space-y-3.5">
              {/* Console Header Strip */}
              <div className="flex items-center justify-between gap-2 border-b border-lavender-500/15 pb-3">
                <div className="flex items-center gap-2">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      isActivelyCapturing
                        ? "bg-rose-500 animate-ping"
                        : "bg-toxic-300 shadow-[0_0_8px_#C5E66B]"
                    }`}
                  />
                  <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-toxic-300">
                    Capture Console
                  </span>
                </div>

                {activeMeeting ? (
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      wsConnected
                        ? "border border-toxic-500/40 bg-toxic-950/90 text-toxic-300"
                        : "border border-amber-500/30 bg-amber-500/15 text-amber-300"
                    }`}
                  >
                    {wsConnected ? (
                      <Wifi className="h-3 w-3" />
                    ) : (
                      <WifiOff className="h-3 w-3" />
                    )}
                    {wsConnected ? "LIVE STREAM" : "SYNCING"}
                  </span>
                ) : (
                  <span className="rounded-full border border-lavender-500/20 bg-midnight-950/70 px-2.5 py-0.5 font-mono text-[10px] font-medium text-lavender-300">
                    48kHz • AI DIARIZATION
                  </span>
                )}
              </div>

              {/* Segmented Mode Pill Switcher */}
              {!activeMeeting && (
                <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-lavender-500/20 bg-midnight-950/80 p-1">
                  <button
                    type="button"
                    disabled={isUploadingMedia || isProcessingUpload}
                    onClick={() => setStudioMode("live")}
                    className={`flex min-h-[36px] items-center justify-center gap-2 rounded-xl text-xs font-bold transition-all ${
                      studioMode === "live"
                        ? "bg-lavender-500 text-midnight-950 shadow-md shadow-lavender-500/25"
                        : "text-lavender-200/70 hover:text-lavender-50"
                    }`}
                  >
                    <Mic className="h-3.5 w-3.5" />
                    Live Studio
                  </button>
                  <button
                    type="button"
                    disabled={isCreatingSession}
                    onClick={() => setStudioMode("upload")}
                    className={`flex min-h-[36px] items-center justify-center gap-2 rounded-xl text-xs font-bold transition-all ${
                      studioMode === "upload"
                        ? "bg-lavender-500 text-midnight-950 shadow-md shadow-lavender-500/25"
                        : "text-lavender-200/70 hover:text-lavender-50"
                    }`}
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Import Media
                  </button>
                </div>
              )}

              {/* COMPACT HERO ACOUSTIC STAGE */}
              {(activeMeeting || studioMode === "live") && (
                <div className="relative flex flex-col items-center justify-center rounded-2xl border border-lavender-500/15 bg-gradient-to-b from-midnight-950/90 to-midnight-900/70 px-4 py-4 text-center">
                  {/* Pulsing Mic Orb */}
                  <div className="relative flex items-center justify-center">
                    <div
                      className={`absolute h-16 w-16 rounded-full blur-xl transition-all duration-300 ${
                        isActivelyCapturing
                          ? "bg-toxic-300/35 scale-125"
                          : "bg-lavender-500/20"
                      }`}
                    />
                    <div
                      className={`relative flex h-12 w-12 items-center justify-center rounded-2xl border transition-all duration-300 ${
                        isActivelyCapturing
                          ? "border-toxic-300 bg-toxic-950 text-toxic-300 shadow-[0_0_25px_rgba(197,230,107,0.35)]"
                          : "border-lavender-400/35 bg-midnight-800/90 text-lavender-300"
                      }`}
                    >
                      {isActivelyCapturing ? (
                        <Radio className="h-5 w-5 animate-pulse" />
                      ) : (
                        <Mic className="h-5 w-5" />
                      )}
                    </div>
                  </div>

                  {/* Digital Studio Timer */}
                  <div className="mt-2.5 font-mono text-2xl font-extrabold tabular-nums tracking-wider text-lavender-50 sm:text-3xl">
                    {activeMeeting
                      ? formatDuration(recorder.elapsedSeconds)
                      : "00:00"}
                  </div>

                  {/* 15-Bar Animated Audio Equalizer */}
                  <div className="mt-2.5 flex h-5 items-center justify-center gap-1">
                    {EQUALIZER_WEIGHTS.map((weight, idx) => {
                      const level = isActivelyCapturing
                        ? Math.max(18, recorder.audioLevel * weight)
                        : 18;
                      return (
                        <span
                          key={idx}
                          className={`w-1.5 rounded-full transition-all duration-150 ${
                            isActivelyCapturing
                              ? "bg-gradient-to-t from-lavender-500 via-toxic-500 to-toxic-300"
                              : "bg-lavender-500/25"
                          }`}
                          style={{ height: `${Math.min(100, level)}%` }}
                        />
                      );
                    })}
                  </div>

                  <p className="mt-2 text-[11px] font-medium text-lavender-200/65">
                    {activeMeeting
                      ? `${statusText}${
                          recorder.uploadingCount > 0
                            ? ` • Syncing ${recorder.uploadingCount} chunk`
                            : ""
                        }`
                      : "Acoustic engine armed • Click start below"}
                  </p>
                </div>
              )}

              {/* MODE 1: UPLOAD MEDIA DROPZONE */}
              {!activeMeeting && studioMode === "upload" ? (
                <form
                  id="studio-upload-form"
                  onSubmit={handleUploadMediaSubmit}
                  className="space-y-3"
                >
                  {/* Custom Interactive Dropzone */}
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (!isUploadingMedia && !isProcessingUpload)
                        setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDragging(false);
                      if (!isUploadingMedia && !isProcessingUpload) {
                        handlePickMediaFile(e.dataTransfer.files?.[0]);
                      }
                    }}
                    onClick={() => {
                      if (!isUploadingMedia && !isProcessingUpload) {
                        fileInputRef.current?.click();
                      }
                    }}
                    className={`group cursor-pointer rounded-2xl border-2 border-dashed p-4 text-center transition-all ${
                      isDragging
                        ? "border-toxic-300 bg-toxic-300/10"
                        : selectedFile
                        ? "border-lavender-400/50 bg-midnight-950/80"
                        : "border-lavender-500/25 bg-midnight-950/60 hover:border-toxic-300/60 hover:bg-midnight-950/90"
                    }`}
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".mp3,.wav,.m4a,.mp4,.webm,audio/*,video/*"
                      className="hidden"
                      onChange={(e) => handlePickMediaFile(e.target.files?.[0])}
                    />
                    {selectedFile ? (
                      <div className="flex flex-col items-center gap-1.5">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-toxic-950 border border-toxic-500/40 text-toxic-300">
                          {isVideoFile ? (
                            <FileVideo className="h-5 w-5" />
                          ) : (
                            <FileAudio className="h-5 w-5" />
                          )}
                        </div>
                        <p className="max-w-full truncate text-xs font-bold text-lavender-50">
                          {selectedFile.name}
                        </p>
                        <span className="rounded-full bg-lavender-500/15 px-2.5 py-0.5 text-[10px] font-medium text-lavender-300">
                          {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB •
                          Tap to replace
                        </span>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center gap-1.5">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-lavender-500/15 text-lavender-300 transition group-hover:bg-toxic-300/20 group-hover:text-toxic-300">
                          <Upload className="h-5 w-5" />
                        </div>
                        <p className="text-xs font-bold text-lavender-50">
                          Drop recording here or browse files
                        </p>
                        <div className="flex flex-wrap justify-center gap-1 pt-0.5">
                          {["MP3", "WAV", "M4A", "MP4", "WEBM"].map((ext) => (
                            <span
                              key={ext}
                              className="rounded-md bg-midnight-800 px-1.5 py-0.5 font-mono text-[10px] text-lavender-200/70"
                            >
                              {ext}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Session Title Input */}
                  <div>
                    <label className="block text-[10px] font-semibold uppercase tracking-wider text-lavender-200/75">
                      Session Title
                    </label>
                    <input
                      type="text"
                      placeholder="Auto-named from file or type custom title..."
                      value={studioForm.title}
                      disabled={isUploadingMedia || isProcessingUpload}
                      onChange={(e) =>
                        setStudioForm((prev) => ({
                          ...prev,
                          title: e.target.value,
                        }))
                      }
                      className="mt-1 min-h-[38px] w-full rounded-xl border border-lavender-500/20 bg-midnight-950/90 px-3 py-2 text-xs text-lavender-50 placeholder-lavender-200/35 focus:border-toxic-300 focus:outline-none"
                    />
                  </div>

                  {/* Language Pill Selector */}
                  <div>
                    <label className="block text-[10px] font-semibold uppercase tracking-wider text-lavender-200/75">
                      Spoken Language
                    </label>
                    <div className="mt-1 grid grid-cols-3 gap-2">
                      {LANGUAGE_OPTIONS.map((lang) => {
                        const selected = studioForm.language === lang.id;
                        return (
                          <button
                            key={lang.id}
                            type="button"
                            disabled={isUploadingMedia || isProcessingUpload}
                            onClick={() =>
                              setStudioForm((prev) => ({
                                ...prev,
                                language: lang.id,
                              }))
                            }
                            className={`flex flex-col items-center justify-center rounded-xl border py-1.5 px-2 text-xs font-semibold transition ${
                              selected
                                ? "border-lavender-400 bg-lavender-500/20 text-lavender-50 shadow-sm"
                                : "border-lavender-500/15 bg-midnight-950/70 text-lavender-200/65 hover:border-lavender-500/35"
                            }`}
                          >
                            <span className="text-[10px] font-mono text-toxic-300">
                              {lang.badge}
                            </span>
                            <span className="truncate">{lang.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Noise Filter Toggle Card */}
                  <button
                    type="button"
                    disabled={isUploadingMedia || isProcessingUpload}
                    onClick={() =>
                      setStudioForm((prev) => ({
                        ...prev,
                        noiseReduction: !prev.noiseReduction,
                      }))
                    }
                    className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left transition ${
                      studioForm.noiseReduction
                        ? "border-toxic-500/40 bg-toxic-950/60"
                        : "border-lavender-500/15 bg-midnight-950/70"
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <Volume2
                        className={`h-4 w-4 ${
                          studioForm.noiseReduction
                            ? "text-toxic-300"
                            : "text-lavender-200/50"
                        }`}
                      />
                      <div>
                        <p className="text-xs font-semibold text-lavender-50">
                          AI Studio Denoise
                        </p>
                        <p className="text-[10px] text-lavender-200/60">
                          Suppress background fan & room echo
                        </p>
                      </div>
                    </div>
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                        studioForm.noiseReduction
                          ? "bg-toxic-300 text-toxic-950"
                          : "bg-midnight-800 text-lavender-200/60"
                      }`}
                    >
                      {studioForm.noiseReduction ? "ON" : "OFF"}
                    </span>
                  </button>

                  {/* Upload / Processing Progress */}
                  {(isUploadingMedia || isProcessingUpload) && (
                    <div className="space-y-1.5 rounded-xl border border-toxic-500/35 bg-toxic-950/70 p-3">
                      {isUploadingMedia ? (
                        <>
                          <div className="flex justify-between text-xs font-semibold text-toxic-300">
                            <span className="flex items-center gap-1.5">
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              Uploading media...
                            </span>
                            <span ref={uploadPctTextRef}>0%</span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-midnight-950">
                            <div
                              ref={uploadBarRef}
                              className="h-full bg-gradient-to-r from-lavender-500 to-toxic-300 transition-all duration-150"
                              style={{ width: "0%" }}
                            />
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="flex items-center justify-between gap-2 text-xs font-semibold text-toxic-300">
                            <span className="flex items-center gap-1.5">
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              {processingMeeting?.processing_stage ||
                                "Diarizing & Transcribing..."}
                            </span>
                            <span>
                              {processingMeeting?.processing_progress || 15}%
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-midnight-950">
                            <div
                              className="h-full bg-gradient-to-r from-lavender-500 to-toxic-300 transition-all duration-500"
                              style={{
                                width: `${Math.max(
                                  10,
                                  processingMeeting?.processing_progress || 15
                                )}%`,
                              }}
                            />
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </form>
              ) : !activeMeeting ? (
                /* MODE 2: LIVE MIC SETUP FORM */
                <form
                  id="studio-live-form"
                  onSubmit={handleCreateAndStart}
                  className="space-y-3"
                >
                  <div>
                    <label className="block text-[10px] font-semibold uppercase tracking-wider text-lavender-200/75">
                      Session Title
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Sprint Planning or Client Sync"
                      value={studioForm.title}
                      onChange={(e) =>
                        setStudioForm((prev) => ({
                          ...prev,
                          title: e.target.value,
                        }))
                      }
                      className="mt-1 min-h-[38px] w-full rounded-xl border border-lavender-500/20 bg-midnight-950/90 px-3 py-2 text-xs text-lavender-50 placeholder-lavender-200/35 focus:border-toxic-300 focus:outline-none"
                    />
                  </div>

                  {/* Language Pill Selector */}
                  <div>
                    <label className="block text-[10px] font-semibold uppercase tracking-wider text-lavender-200/75">
                      Spoken Language
                    </label>
                    <div className="mt-1 grid grid-cols-3 gap-2">
                      {LANGUAGE_OPTIONS.map((lang) => {
                        const selected = studioForm.language === lang.id;
                        return (
                          <button
                            key={lang.id}
                            type="button"
                            onClick={() =>
                              setStudioForm((prev) => ({
                                ...prev,
                                language: lang.id,
                              }))
                            }
                            className={`flex flex-col items-center justify-center rounded-xl border py-1.5 px-2 text-xs font-semibold transition ${
                              selected
                                ? "border-lavender-400 bg-lavender-500/20 text-lavender-50 shadow-sm"
                                : "border-lavender-500/15 bg-midnight-950/70 text-lavender-200/65 hover:border-lavender-500/35"
                            }`}
                          >
                            <span className="text-[10px] font-mono text-toxic-300">
                              {lang.badge}
                            </span>
                            <span className="truncate">{lang.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Noise Filter Toggle Card */}
                  <button
                    type="button"
                    onClick={() =>
                      setStudioForm((prev) => ({
                        ...prev,
                        noiseReduction: !prev.noiseReduction,
                      }))
                    }
                    className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left transition ${
                      studioForm.noiseReduction
                        ? "border-toxic-500/40 bg-toxic-950/60"
                        : "border-lavender-500/15 bg-midnight-950/70"
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <Sliders
                        className={`h-4 w-4 ${
                          studioForm.noiseReduction
                            ? "text-toxic-300"
                            : "text-lavender-200/50"
                        }`}
                      />
                      <div>
                        <p className="text-xs font-semibold text-lavender-50">
                          AI Studio Denoise
                        </p>
                        <p className="text-[10px] text-lavender-200/60">
                          Real-time vocal isolation
                        </p>
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                        studioForm.noiseReduction
                          ? "bg-toxic-300 text-toxic-950"
                          : "bg-midnight-800 text-lavender-200/60"
                      }`}
                    >
                      {studioForm.noiseReduction && (
                        <Check className="h-2.5 w-2.5" />
                      )}
                      {studioForm.noiseReduction ? "ON" : "OFF"}
                    </span>
                  </button>
                </form>
              ) : (
                /* MODE 3: ACTIVE RECORDING TRANSPORT DECK */
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h1 className="truncate text-sm font-bold text-lavender-50">
                      {activeMeeting.title}
                    </h1>
                    {!recorder.isRecording && (
                      <button
                        type="button"
                        onClick={discardActiveSession}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-lavender-500/25 bg-midnight-900 px-2.5 py-1 text-xs font-medium text-lavender-200 hover:bg-midnight-800"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Reset
                      </button>
                    )}
                  </div>

                  {/* Transport Buttons */}
                  <div className="grid grid-cols-2 gap-2.5">
                    {!recorder.isRecording ? (
                      <button
                        type="button"
                        onClick={() => recorder.startRecording(activeMeeting.id)}
                        className="flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-lavender-500 px-4 py-2 text-xs font-bold text-midnight-950 hover:bg-lavender-400"
                      >
                        <Mic className="h-4 w-4" />
                        Resume Mic
                      </button>
                    ) : recorder.isPaused ? (
                      <button
                        type="button"
                        onClick={recorder.resumeRecording}
                        className="flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-toxic-300 px-4 py-2 text-xs font-bold text-toxic-950 hover:brightness-105"
                      >
                        <Play className="h-4 w-4" />
                        Resume
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={recorder.pauseRecording}
                        className="flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-amber-400/40 bg-amber-500/15 px-4 py-2 text-xs font-bold text-amber-200 hover:bg-amber-500/25"
                      >
                        <Pause className="h-4 w-4" />
                        Pause
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={handleStopAndFinalize}
                      disabled={isFinalizingSession}
                      className="flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-rose-600/25 hover:bg-rose-500 disabled:opacity-50"
                    >
                      <Square className="h-4 w-4" />
                      {isFinalizingSession ? "Summarizing..." : "Finish"}
                    </button>
                  </div>

                  {/* Quick Bookmark Input */}
                  <form onSubmit={handleAddBookmark} className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Tag key moment..."
                      value={bookmarkLabel}
                      onChange={(e) => setBookmarkLabel(e.target.value)}
                      className="min-h-[38px] flex-1 rounded-xl border border-lavender-500/20 bg-midnight-950/90 px-3 py-1.5 text-xs text-lavender-50 placeholder-lavender-200/40 focus:border-toxic-300 focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-toxic-500/35 bg-toxic-950/80 px-3 py-1.5 text-xs font-bold text-toxic-300 hover:bg-toxic-900"
                    >
                      <Bookmark className="h-3.5 w-3.5" />
                      Pin
                    </button>
                  </form>

                  {liveBookmarks.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {liveBookmarks.map((bm) => (
                        <span
                          key={bm.id}
                          className="rounded-lg border border-toxic-500/30 bg-toxic-950/70 px-2 py-0.5 font-mono text-[10px] text-toxic-300"
                        >
                          {formatDuration(bm.timestamp)} • {bm.label}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Bottom Electric Lime CTA Button (Always visible on screen) */}
            {!activeMeeting && (
              <div className="relative z-10 pt-3.5">
                {studioMode === "upload" ? (
                  <button
                    type="submit"
                    form="studio-upload-form"
                    disabled={
                      isUploadingMedia || !selectedFile || isProcessingUpload
                    }
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-toxic-300 to-toxic-500 px-5 py-2.5 text-sm font-extrabold text-toxic-950 shadow-lg shadow-toxic-300/20 transition hover:brightness-105 active:scale-[0.99] disabled:opacity-45"
                  >
                    {isUploadingMedia || isProcessingUpload ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Sparkles className="h-4 w-4" />
                    )}
                    {isUploadingMedia
                      ? "Uploading Media..."
                      : isProcessingUpload
                      ? "Processing Audio..."
                      : "Process & Summarize"}
                  </button>
                ) : (
                  <button
                    type="submit"
                    form="studio-live-form"
                    disabled={isCreatingSession}
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-toxic-300 to-toxic-500 px-5 py-2.5 text-sm font-extrabold text-toxic-950 shadow-lg shadow-toxic-300/20 transition hover:brightness-105 active:scale-[0.99] disabled:opacity-45"
                  >
                    <Mic className="h-4 w-4" />
                    {isCreatingSession
                      ? "Arming Studio..."
                      : "Start Live Recording"}
                  </button>
                )}
              </div>
            )}
          </div>

          {activeMeeting && (
            <SegmentManager
              elapsedSeconds={recorder.elapsedSeconds}
              chunks={liveChunks}
              bookmarks={liveBookmarks}
              selectedSegmentIds={selectedSegmentIds}
              onAddBookmark={addLiveBookmark}
              onRetryChunk={retryLiveChunk}
              onConfirmTrim={handleTrimSegments}
              onClearSelection={() => setSelectedSegmentIds([])}
            />
          )}
        </div>

        {/* RIGHT: Full-Height Live Transcript Feed */}
        <div className="flex min-h-[420px] flex-col lg:col-span-7 xl:col-span-7 lg:h-full lg:min-h-0 [&>*]:flex-1 [&>*]:h-full">
          <LiveTranscriptFeed
            transcript={liveTranscript}
            detectedSpeakers={liveSpeakers}
            onRenameSpeaker={handleRenameSpeaker}
            onEditSegment={handleEditSegment}
            onTrimSegments={handleTrimSegments}
            editable={Boolean(activeMeeting)}
          />
        </div>
      </div>
    </div>
  );
}