import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Mic,
  Pause,
  Play,
  Square,
  X,
  Bookmark,
  Wifi,
  WifiOff,
  Sliders,
  AlertCircle,
  Upload,
  FileAudio,
  FileVideo,
  Loader2,
  Sparkles,
  Radio,
  Volume2,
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

// 25-bar symmetric center-weighted acoustic spectrum
const EQUALIZER_WEIGHTS = [
  0.22, 0.32, 0.45, 0.38, 0.62, 0.78, 0.54, 0.86, 0.72, 0.94, 0.82, 0.98,
  1.0, 0.98, 0.82, 0.94, 0.72, 0.86, 0.54, 0.78, 0.62, 0.38, 0.45, 0.32, 0.22,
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
  const [isCancellingSession, setIsCancellingSession] = useState(false);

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

  const handleCancelRecording = async () => {
    if (isCancellingSession || isFinalizingSession) return;
    const confirmed = window.confirm(
      "Cancel this recording? Captured audio and live transcript will be discarded."
    );
    if (!confirmed) return;

    setIsCancellingSession(true);
    try {
      await discardActiveSession();
      setSelectedSegmentIds([]);
      setBookmarkLabel("");
    } catch (err) {
      setRecordingError(err.message || "Failed to cancel recording.");
    } finally {
      setIsCancellingSession(false);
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
  const dynamicScale = isActivelyCapturing
    ? 1 + Math.min(0.28, (recorder.audioLevel / 100) * 0.28)
    : 1;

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
          <div className="liquid-glass relative flex flex-1 flex-col justify-between overflow-hidden rounded-3xl border border-indigo-500/20 bg-[#12121C]/90 p-4 sm:p-5">
            {/* Subtle Ambient Top Glow */}
            <div className="pointer-events-none absolute -top-20 left-1/2 h-36 w-64 -translate-x-1/2 rounded-full bg-indigo-500/20 blur-3xl" />

            <div className="relative z-10 space-y-3.5">
              {/* Console Header Strip */}
              <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
                <div className="flex items-center gap-2">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      isActivelyCapturing
                        ? "bg-rose-500 animate-ping"
                        : recorder.isPaused
                        ? "bg-amber-400"
                        : "bg-emerald-400 shadow-[0_0_8px_#34d399]"
                    }`}
                  />
                  <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-indigo-300">
                    Capture Console
                  </span>
                </div>

                {activeMeeting ? (
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      wsConnected
                        ? "border border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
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
                  <span className="rounded-full border border-indigo-500/25 bg-slate-950/80 px-2.5 py-0.5 font-mono text-[10px] font-medium text-indigo-300">
                    48kHz • AI DIARIZATION
                  </span>
                )}
              </div>

              {/* Segmented Mode Pill Switcher */}
              {!activeMeeting && (
                <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-white/10 bg-slate-950/80 p-1">
                  <button
                    type="button"
                    disabled={isUploadingMedia || isProcessingUpload}
                    onClick={() => setStudioMode("live")}
                    className={`flex min-h-[36px] items-center justify-center gap-2 rounded-xl text-xs font-bold transition-all ${
                      studioMode === "live"
                        ? "bg-indigo-600 text-white shadow-md shadow-indigo-600/25"
                        : "text-slate-400 hover:text-white"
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
                        ? "bg-indigo-600 text-white shadow-md shadow-indigo-600/25"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Import Media
                  </button>
                </div>
              )}

              {/* HERO ACOUSTIC STAGE & LIVE WAVEFORM VISUALIZER */}
              {(activeMeeting || studioMode === "live") && (
                <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-b from-slate-950/95 via-slate-900/80 to-slate-950/90 px-4 py-4 text-center">
                  {/* Top Input Level Badge */}
                  <div className="mb-2 flex items-center justify-between text-[10px] font-mono">
                    <span
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-semibold ${
                        isActivelyCapturing
                          ? "bg-rose-500/15 text-rose-300"
                          : recorder.isPaused
                          ? "bg-amber-500/15 text-amber-300"
                          : "bg-white/5 text-slate-400"
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          isActivelyCapturing
                            ? "bg-rose-400 animate-ping"
                            : recorder.isPaused
                            ? "bg-amber-400"
                            : "bg-slate-500"
                        }`}
                      />
                      {isActivelyCapturing
                        ? "REC"
                        : recorder.isPaused
                        ? "PAUSED"
                        : "STANDBY"}
                    </span>

                    <span className="text-slate-400">
                      GAIN:{" "}
                      <strong className="text-indigo-300">
                        {isActivelyCapturing ? `${recorder.audioLevel}%` : "0%"}
                      </strong>
                    </span>
                  </div>

                  {/* Dynamic Audio-Reactive Mic Orb */}
                  <div className="relative my-1 flex items-center justify-center">
                    <div
                      className={`absolute h-16 w-16 rounded-full blur-xl transition-transform duration-150 ${
                        isActivelyCapturing
                          ? "bg-rose-500/40"
                          : recorder.isPaused
                          ? "bg-amber-500/20"
                          : "bg-indigo-500/20"
                      }`}
                      style={{ transform: `scale(${dynamicScale})` }}
                    />
                    <div
                      className={`relative flex h-12 w-12 items-center justify-center rounded-2xl border transition-all duration-150 ${
                        isActivelyCapturing
                          ? "border-rose-400 bg-rose-950/90 text-rose-300 shadow-[0_0_25px_rgba(244,63,94,0.4)]"
                          : recorder.isPaused
                          ? "border-amber-400/50 bg-amber-950/40 text-amber-300"
                          : "border-indigo-400/35 bg-slate-900 text-indigo-300"
                      }`}
                      style={{
                        transform: `scale(${
                          isActivelyCapturing
                            ? 1 + (recorder.audioLevel / 100) * 0.08
                            : 1
                        })`,
                      }}
                    >
                      {isActivelyCapturing ? (
                        <Radio className="h-5 w-5 animate-pulse" />
                      ) : (
                        <Mic className="h-5 w-5" />
                      )}
                    </div>
                  </div>

                  {/* Digital Studio Timer */}
                  <div className="mt-2 font-mono text-2xl font-extrabold tabular-nums tracking-wider text-white sm:text-3xl">
                    {activeMeeting
                      ? formatDuration(recorder.elapsedSeconds)
                      : "00:00"}
                  </div>

                  {/* 25-Bar Symmetric Live Acoustic Waveform */}
                  <div className="mt-3 flex h-9 items-center justify-center gap-[3px] px-2">
                    {EQUALIZER_WEIGHTS.map((weight, idx) => {
                      const rawHeight = isActivelyCapturing
                        ? Math.max(14, recorder.audioLevel * weight * 1.15)
                        : recorder.isPaused
                        ? 16
                        : 14;
                      const clampedHeight = Math.min(100, rawHeight);

                      return (
                        <span
                          key={idx}
                          className={`w-1 rounded-full transition-all duration-150 ${
                            isActivelyCapturing
                              ? "bg-gradient-to-t from-indigo-500 via-purple-400 to-rose-400 shadow-[0_0_6px_rgba(129,140,248,0.45)]"
                              : recorder.isPaused
                              ? "bg-amber-400/40"
                              : "bg-indigo-500/25"
                          }`}
                          style={{ height: `${clampedHeight}%` }}
                        />
                      );
                    })}
                  </div>

                  <p className="mt-2.5 text-[11px] font-medium text-slate-400">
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
                        ? "border-indigo-400 bg-indigo-500/10"
                        : selectedFile
                        ? "border-indigo-400/50 bg-slate-950/80"
                        : "border-white/15 bg-slate-950/60 hover:border-indigo-400/60 hover:bg-slate-950/90"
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
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-indigo-500/40 bg-indigo-950 text-indigo-300">
                          {isVideoFile ? (
                            <FileVideo className="h-5 w-5" />
                          ) : (
                            <FileAudio className="h-5 w-5" />
                          )}
                        </div>
                        <p className="max-w-full truncate text-xs font-bold text-white">
                          {selectedFile.name}
                        </p>
                        <span className="rounded-full bg-indigo-500/15 px-2.5 py-0.5 text-[10px] font-medium text-indigo-300">
                          {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB •
                          Tap to replace
                        </span>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center gap-1.5">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-300 transition group-hover:bg-indigo-500/25">
                          <Upload className="h-5 w-5" />
                        </div>
                        <p className="text-xs font-bold text-white">
                          Drop recording here or browse files
                        </p>
                        <div className="flex flex-wrap justify-center gap-1 pt-0.5">
                          {["MP3", "WAV", "M4A", "MP4", "WEBM"].map((ext) => (
                            <span
                              key={ext}
                              className="rounded-md bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-slate-400"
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
                    <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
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
                      className="mt-1 min-h-[38px] w-full rounded-xl border border-white/10 bg-slate-950/90 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>

                  {/* Language Pill Selector */}
                  <div>
                    <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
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
                                ? "border-indigo-500 bg-indigo-500/20 text-white shadow-sm"
                                : "border-white/10 bg-slate-950/70 text-slate-400 hover:border-white/25"
                            }`}
                          >
                            <span className="font-mono text-[10px] text-indigo-400">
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
                    className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition ${
                      studioForm.noiseReduction
                        ? "border-indigo-500/50 bg-indigo-500/10"
                        : "border-white/10 bg-slate-950/70 hover:border-white/20"
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <Volume2
                        className={`h-4 w-4 ${
                          studioForm.noiseReduction
                            ? "text-indigo-400"
                            : "text-slate-500"
                        }`}
                      />
                      <div>
                        <p className="text-xs font-semibold text-white">
                          AI Studio Denoise
                        </p>
                        <p className="text-[10px] text-slate-400">
                          Suppress background fan & room echo
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`font-mono text-[10px] font-bold ${
                          studioForm.noiseReduction
                            ? "text-indigo-400"
                            : "text-slate-500"
                        }`}
                      >
                        {studioForm.noiseReduction ? "ON" : "OFF"}
                      </span>
                      <div
                        className={`relative h-5 w-9 rounded-full transition-colors ${
                          studioForm.noiseReduction
                            ? "bg-indigo-600"
                            : "bg-slate-700"
                        }`}
                      >
                        <span
                          className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white transition-transform ${
                            studioForm.noiseReduction
                              ? "translate-x-4"
                              : "translate-x-0"
                          }`}
                        />
                      </div>
                    </div>
                  </button>

                  {/* Upload / Processing Progress */}
                  {(isUploadingMedia || isProcessingUpload) && (
                    <div className="space-y-1.5 rounded-xl border border-indigo-500/35 bg-indigo-950/50 p-3">
                      {isUploadingMedia ? (
                        <>
                          <div className="flex justify-between text-xs font-semibold text-indigo-300">
                            <span className="flex items-center gap-1.5">
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              Uploading media...
                            </span>
                            <span ref={uploadPctTextRef}>0%</span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-950">
                            <div
                              ref={uploadBarRef}
                              className="h-full bg-gradient-to-r from-indigo-500 to-purple-500 transition-all duration-150"
                              style={{ width: "0%" }}
                            />
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="flex items-center justify-between gap-2 text-xs font-semibold text-indigo-300">
                            <span className="flex items-center gap-1.5">
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              {processingMeeting?.processing_stage ||
                                "Diarizing & Transcribing..."}
                            </span>
                            <span>
                              {processingMeeting?.processing_progress || 15}%
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-950">
                            <div
                              className="h-full bg-gradient-to-r from-indigo-500 to-purple-500 transition-all duration-500"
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
                    <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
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
                      className="mt-1 min-h-[38px] w-full rounded-xl border border-white/10 bg-slate-950/90 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>

                  {/* Language Pill Selector */}
                  <div>
                    <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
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
                                ? "border-indigo-500 bg-indigo-500/20 text-white shadow-sm"
                                : "border-white/10 bg-slate-950/70 text-slate-400 hover:border-white/25"
                            }`}
                          >
                            <span className="font-mono text-[10px] text-indigo-400">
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
                    className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition ${
                      studioForm.noiseReduction
                        ? "border-indigo-500/50 bg-indigo-500/10"
                        : "border-white/10 bg-slate-950/70 hover:border-white/20"
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <Sliders
                        className={`h-4 w-4 ${
                          studioForm.noiseReduction
                            ? "text-indigo-400"
                            : "text-slate-500"
                        }`}
                      />
                      <div>
                        <p className="text-xs font-semibold text-white">
                          AI Studio Denoise
                        </p>
                        <p className="text-[10px] text-slate-400">
                          Real-time vocal isolation
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`font-mono text-[10px] font-bold ${
                          studioForm.noiseReduction
                            ? "text-indigo-400"
                            : "text-slate-500"
                        }`}
                      >
                        {studioForm.noiseReduction ? "ON" : "OFF"}
                      </span>
                      <div
                        className={`relative h-5 w-9 rounded-full transition-colors ${
                          studioForm.noiseReduction
                            ? "bg-indigo-600"
                            : "bg-slate-700"
                        }`}
                      >
                        <span
                          className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white transition-transform ${
                            studioForm.noiseReduction
                              ? "translate-x-4"
                              : "translate-x-0"
                          }`}
                        />
                      </div>
                    </div>
                  </button>
                </form>
              ) : (
                /* MODE 3: ACTIVE RECORDING TRANSPORT DECK */
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h1 className="truncate text-sm font-bold text-white">
                      {activeMeeting.title}
                    </h1>
                  </div>

                  {/* Transport Buttons: Pause/Resume | Stop & Save | Cancel */}
                  <div className="grid grid-cols-3 gap-2">
                    {!recorder.isRecording ? (
                      <button
                        type="button"
                        onClick={() => recorder.startRecording(activeMeeting.id)}
                        disabled={isCancellingSession || isFinalizingSession}
                        className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 px-3 py-2 text-xs font-bold text-white shadow-md shadow-indigo-600/25 hover:brightness-110 disabled:opacity-50"
                      >
                        <Mic className="h-4 w-4" />
                        Resume
                      </button>
                    ) : recorder.isPaused ? (
                      <button
                        type="button"
                        onClick={recorder.resumeRecording}
                        disabled={isCancellingSession || isFinalizingSession}
                        className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white shadow-md shadow-emerald-600/25 hover:bg-emerald-500 disabled:opacity-50"
                      >
                        <Play className="h-4 w-4" />
                        Resume
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={recorder.pauseRecording}
                        disabled={isCancellingSession || isFinalizingSession}
                        className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-2 text-xs font-bold text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
                      >
                        <Pause className="h-4 w-4" />
                        Pause
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={handleStopAndFinalize}
                      disabled={isFinalizingSession || isCancellingSession}
                      className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-3 py-2 text-xs font-bold text-white shadow-lg shadow-rose-600/25 hover:bg-rose-500 disabled:opacity-50"
                    >
                      {isFinalizingSession ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Square className="h-3.5 w-3.5 fill-current" />
                      )}
                      {isFinalizingSession ? "Saving..." : "Stop & Save"}
                    </button>

                    <button
                      type="button"
                      onClick={handleCancelRecording}
                      disabled={isFinalizingSession || isCancellingSession}
                      title="Discard recording without saving"
                      className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-slate-900/90 px-3 py-2 text-xs font-bold text-slate-300 transition hover:border-rose-500/40 hover:bg-rose-950/40 hover:text-rose-200 disabled:opacity-50"
                    >
                      {isCancellingSession ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <X className="h-4 w-4" />
                      )}
                      Cancel
                    </button>
                  </div>

                  {/* Quick Bookmark Input */}
                  <form onSubmit={handleAddBookmark} className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Tag key moment..."
                      value={bookmarkLabel}
                      onChange={(e) => setBookmarkLabel(e.target.value)}
                      className="min-h-[38px] flex-1 rounded-xl border border-white/10 bg-slate-950/90 px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-indigo-500/35 bg-indigo-500/15 px-3 py-1.5 text-xs font-bold text-indigo-300 hover:bg-indigo-500/25"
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
                          className="rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 font-mono text-[10px] text-indigo-300"
                        >
                          {formatDuration(bm.timestamp)} • {bm.label}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Bottom Primary CTA Button (High-Contrast Indigo-Purple Gradient) */}
            {!activeMeeting && (
              <div className="relative z-10 pt-3.5">
                {studioMode === "upload" ? (
                  <button
                    type="submit"
                    form="studio-upload-form"
                    disabled={
                      isUploadingMedia || !selectedFile || isProcessingUpload
                    }
                    className="group flex min-h-[46px] w-full items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-indigo-600 via-purple-600 to-indigo-600 bg-[length:200%_auto] px-5 py-3 text-sm font-bold text-white shadow-lg shadow-indigo-600/30 transition-all duration-300 hover:bg-right hover:shadow-indigo-500/40 active:scale-[0.99] disabled:opacity-45"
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
                    className="group flex min-h-[46px] w-full items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-indigo-600 via-purple-600 to-indigo-600 bg-[length:200%_auto] px-5 py-3 text-sm font-bold text-white shadow-lg shadow-indigo-600/30 transition-all duration-300 hover:bg-right hover:shadow-indigo-500/40 active:scale-[0.99] disabled:opacity-45"
                  >
                    {isCreatingSession ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/15">
                        <Mic className="h-3.5 w-3.5 text-white" />
                      </span>
                    )}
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