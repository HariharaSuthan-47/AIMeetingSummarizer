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

  // Media Upload State (Progress bar uses refs to avoid rapid re-render flicker)
  const fileInputRef = useRef(null);
  const uploadBarRef = useRef(null);
  const uploadPctTextRef = useRef(null);

  const [selectedFile, setSelectedFile] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [processingMeeting, setProcessingMeeting] = useState(null);
  const [isUploadingMedia, setIsUploadingMedia] = useState(false);

  const processingMeetingId = processingMeeting?.id;
  const processingStatus = processingMeeting?.status;

  // Poll uploaded meeting status cleanly without recreating the interval on every poll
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
            return prev; // Skip unnecessary re-render if progress hasn't changed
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
        // Keep polling on transient network blip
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
    const hasAllowedExtension = ALLOWED_MEDIA_EXTS.some((ext) => nameLower.endsWith(ext));
    const hasAllowedMimeType = ALLOWED_MEDIA_MIME_TYPES.includes(file.type.toLowerCase());
    if (!hasAllowedExtension && !hasAllowedMimeType) {
      setRecordingError(
        `Unsupported file format. Please select ${ALLOWED_MEDIA_EXTS.join(", ").toUpperCase()}.`
      );
      return;
    }
    setRecordingError("");
    setSelectedFile(file);
    if (!studioForm.title.trim()) {
      const baseTitle = file.name.replace(/\.[^/.]+$/, "").replace(/[_-]+/g, " ");
      setStudioForm((prev) => ({ ...prev, title: baseTitle }));
    }
  };

  const handleUploadMediaSubmit = async (e) => {
    e.preventDefault();
    if (!selectedFile || isUploadingMedia) {
      if (!selectedFile) setRecordingError("Please select an audio or video file first.");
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
          // Direct DOM update via refs prevents screen flicker during XHR progress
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
    [".mp4", ".webm"].some((ext) => selectedFile.name.toLowerCase().endsWith(ext));

  const isProcessingUpload = processingMeeting?.status === "Processing";

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
      {recordingError && (
        <div className="mb-5 flex items-start justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-200">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-5 w-5 shrink-0 text-rose-500" />
            <span>{recordingError}</span>
          </div>
          <button
            type="button"
            onClick={() => setRecordingError("")}
            className="text-xs font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Controls Panel */}
        <div className="space-y-6 lg:col-span-5">
          <div className="liquid-glass rounded-2xl p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                Meeting Capture Studio
              </span>
              {activeMeeting && (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                    wsConnected
                      ? "border border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                      : "border border-amber-500/30 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                  }`}
                >
                  {wsConnected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
                  {wsConnected ? "Live Sync" : "Reconnecting"}
                </span>
              )}
            </div>

            {/* Mode Switcher when no live session is active */}
            {!activeMeeting && (
              <div className="mt-3 grid grid-cols-2 gap-1.5 rounded-xl border border-slate-200/80 bg-slate-100/80 p-1 dark:border-slate-800 dark:bg-slate-950/80">
                <button
                  type="button"
                  disabled={isUploadingMedia || isProcessingUpload}
                  onClick={() => setStudioMode("live")}
                  className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition ${
                    studioMode === "live"
                      ? "bg-indigo-600 text-white shadow-sm"
                      : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                  }`}
                >
                  <Mic className="h-3.5 w-3.5" />
                  Live Microphone
                </button>
                <button
                  type="button"
                  disabled={isCreatingSession}
                  onClick={() => setStudioMode("upload")}
                  className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition ${
                    studioMode === "upload"
                      ? "bg-indigo-600 text-white shadow-sm"
                      : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                  }`}
                >
                  <Upload className="h-3.5 w-3.5" />
                  Upload Audio / Video
                </button>
              </div>
            )}

            {!activeMeeting && studioMode === "upload" ? (
              <form onSubmit={handleUploadMediaSubmit} className="mt-4 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Meeting Title
                  </label>
                  <input
                    type="text"
                    placeholder="Auto-filled from filename or enter custom title"
                    value={studioForm.title}
                    disabled={isUploadingMedia || isProcessingUpload}
                    onChange={(e) =>
                      setStudioForm((prev) => ({ ...prev, title: e.target.value }))
                    }
                    className="mt-1.5 min-h-[42px] w-full rounded-xl border border-slate-300/80 bg-white/90 px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950/90 dark:text-white dark:placeholder-slate-500"
                  />
                </div>

                {/* Drag & Drop Media Zone */}
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (!isUploadingMedia && !isProcessingUpload) setIsDragging(true);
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
                  className={`cursor-pointer rounded-xl border-2 border-dashed p-5 text-center transition ${
                    isDragging
                      ? "border-indigo-500 bg-indigo-500/10"
                      : "border-slate-300/80 bg-white/50 hover:border-indigo-400 dark:border-slate-700 dark:bg-slate-950/50"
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
                      {isVideoFile ? (
                        <FileVideo className="h-8 w-8 text-purple-500" />
                      ) : (
                        <FileAudio className="h-8 w-8 text-indigo-500" />
                      )}
                      <p className="max-w-full truncate text-sm font-semibold text-slate-900 dark:text-white">
                        {selectedFile.name}
                      </p>
                      <p className="text-xs text-slate-500">
                        {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB • Click to change
                      </p>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center gap-1.5">
                      <Upload className="h-7 w-7 text-indigo-500" />
                      <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                        Drop audio or video recording here, or click to browse
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Supports MP3, WAV, M4A, MP4, WEBM (up to 250 MB)
                      </p>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Language
                    </label>
                    <select
                      value={studioForm.language}
                      disabled={isUploadingMedia || isProcessingUpload}
                      onChange={(e) =>
                        setStudioForm((prev) => ({ ...prev, language: e.target.value }))
                      }
                      className="mt-1.5 min-h-[42px] w-full rounded-xl border border-slate-300/80 bg-white/90 px-3 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950/90 dark:text-white"
                    >
                      <option value="auto">Auto Detect</option>
                      <option value="en">English</option>
                      <option value="ta">Tamil</option>
                    </select>
                  </div>

                  <div className="flex flex-col justify-end">
                    <label className="flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl border border-slate-300/80 bg-white/90 px-3 py-2.5 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-950/90 dark:text-slate-200">
                      <input
                        type="checkbox"
                        checked={studioForm.noiseReduction}
                        disabled={isUploadingMedia || isProcessingUpload}
                        onChange={(e) =>
                          setStudioForm((prev) => ({
                            ...prev,
                            noiseReduction: e.target.checked,
                          }))
                        }
                        className="h-4 w-4 rounded border-slate-400 text-indigo-600 focus:ring-indigo-500"
                      />
                      <Sliders className="h-3.5 w-3.5 text-indigo-500" />
                      Noise Filter
                    </label>
                  </div>
                </div>

                {/* Fixed-height status container prevents layout shift / flicker */}
                {(isUploadingMedia || isProcessingUpload) && (
                  <div className="min-h-[64px] space-y-2 rounded-xl border border-indigo-500/30 bg-indigo-500/10 p-3.5">
                    {isUploadingMedia ? (
                      <>
                        <div className="flex justify-between text-xs font-medium text-indigo-700 dark:text-indigo-300">
                          <span className="flex items-center gap-1.5">
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Uploading media file...
                          </span>
                          <span ref={uploadPctTextRef}>0%</span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-300 dark:bg-slate-800">
                          <div
                            ref={uploadBarRef}
                            className="h-full bg-indigo-600 transition-all duration-150"
                            style={{ width: "0%" }}
                          />
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="flex items-center justify-between gap-2 text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                          <span className="flex items-center gap-1.5">
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            {processingMeeting?.processing_stage || "Processing audio..."}
                          </span>
                          <span>{processingMeeting?.processing_progress || 15}%</span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-300 dark:bg-slate-800">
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

                <button
                  type="submit"
                  disabled={isUploadingMedia || !selectedFile || isProcessingUpload}
                  className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-600/25 transition hover:brightness-110 disabled:opacity-50"
                >
                  {isUploadingMedia || isProcessingUpload ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Upload className="h-4 w-4" />
                  )}
                  {isUploadingMedia
                    ? "Uploading..."
                    : isProcessingUpload
                    ? "Diarizing & Transcribing..."
                    : "Process Recording"}
                </button>
              </form>
            ) : !activeMeeting ? (
              <form onSubmit={handleCreateAndStart} className="mt-4 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Meeting Title
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Sprint Planning or Client Sync"
                    value={studioForm.title}
                    onChange={(e) =>
                      setStudioForm((prev) => ({ ...prev, title: e.target.value }))
                    }
                    className="mt-1.5 min-h-[42px] w-full rounded-xl border border-slate-300/80 bg-white/90 px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950/90 dark:text-white dark:placeholder-slate-500"
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Language
                    </label>
                    <select
                      value={studioForm.language}
                      onChange={(e) =>
                        setStudioForm((prev) => ({ ...prev, language: e.target.value }))
                      }
                      className="mt-1.5 min-h-[42px] w-full rounded-xl border border-slate-300/80 bg-white/90 px-3 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950/90 dark:text-white"
                    >
                      <option value="auto">Auto Detect</option>
                      <option value="en">English</option>
                      <option value="ta">Tamil</option>
                    </select>
                  </div>

                  <div className="flex flex-col justify-end">
                    <label className="flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl border border-slate-300/80 bg-white/90 px-3 py-2.5 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-950/90 dark:text-slate-200">
                      <input
                        type="checkbox"
                        checked={studioForm.noiseReduction}
                        onChange={(e) =>
                          setStudioForm((prev) => ({
                            ...prev,
                            noiseReduction: e.target.checked,
                          }))
                        }
                        className="h-4 w-4 rounded border-slate-400 text-indigo-600 focus:ring-indigo-500"
                      />
                      <Sliders className="h-3.5 w-3.5 text-indigo-500" />
                      Noise Filter
                    </label>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isCreatingSession}
                  className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-600/25 transition hover:brightness-110 disabled:opacity-50"
                >
                  <Mic className="h-4 w-4" />
                  {isCreatingSession ? "Initializing Session..." : "Start Live Recording"}
                </button>
              </form>
            ) : (
              <div className="mt-4 space-y-5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h1 className="truncate text-xl font-bold text-slate-900 dark:text-white">
                      {activeMeeting.title}
                    </h1>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Status:{" "}
                      <span className="font-semibold text-indigo-600 dark:text-indigo-300">
                        {statusText}
                      </span>
                      {recorder.uploadingCount > 0 &&
                        ` • Syncing ${recorder.uploadingCount} chunk...`}
                    </p>
                  </div>

                  {!recorder.isRecording && (
                    <button
                      type="button"
                      onClick={discardActiveSession}
                      title="Reset Studio"
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300/80 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      New
                    </button>
                  )}
                </div>

                {/* Timer & Level Meter */}
                <div className="rounded-xl border border-slate-200/80 bg-slate-100/80 p-4 text-center dark:border-slate-800 dark:bg-slate-950/80">
                  <div className="font-mono text-3xl font-bold tabular-nums tracking-wider text-slate-900 dark:text-white sm:text-4xl">
                    {formatDuration(recorder.elapsedSeconds)}
                  </div>
                  <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-300 dark:bg-slate-800">
                    <div
                      className="h-full bg-gradient-to-r from-indigo-500 to-emerald-400 transition-all duration-150"
                      style={{
                        width: `${
                          recorder.isRecording && !recorder.isPaused
                            ? Math.max(8, recorder.audioLevel)
                            : 0
                        }%`,
                      }}
                    />
                  </div>
                </div>

                {/* Recording Transport Controls */}
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {!recorder.isRecording ? (
                    <button
                      type="button"
                      onClick={() => recorder.startRecording(activeMeeting.id)}
                      className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500"
                    >
                      <Mic className="h-4 w-4" />
                      Resume Mic
                    </button>
                  ) : recorder.isPaused ? (
                    <button
                      type="button"
                      onClick={recorder.resumeRecording}
                      className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500"
                    >
                      <Play className="h-4 w-4" />
                      Resume
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={recorder.pauseRecording}
                      className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/15 px-4 py-2.5 text-sm font-semibold text-amber-700 hover:bg-amber-500/25 dark:text-amber-200"
                    >
                      <Pause className="h-4 w-4" />
                      Pause
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleStopAndFinalize}
                    disabled={isFinalizingSession}
                    className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-rose-600/20 hover:bg-rose-500 disabled:opacity-50"
                  >
                    <Square className="h-4 w-4" />
                    {isFinalizingSession ? "Finalizing..." : "Finish & Summarize"}
                  </button>
                </div>

                {/* Quick Bookmark */}
                <form onSubmit={handleAddBookmark} className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Add key moment bookmark..."
                    value={bookmarkLabel}
                    onChange={(e) => setBookmarkLabel(e.target.value)}
                    className="min-h-[40px] flex-1 rounded-xl border border-slate-300/80 bg-white/90 px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950/90 dark:text-white dark:placeholder-slate-500"
                  />
                  <button
                    type="submit"
                    className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-slate-300/80 bg-slate-100 px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    <Bookmark className="h-3.5 w-3.5 text-indigo-500" />
                    Mark
                  </button>
                </form>

                {liveBookmarks.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Bookmarks ({liveBookmarks.length})
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {liveBookmarks.map((bm) => (
                        <span
                          key={bm.id}
                          className="rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-2 py-1 text-xs text-indigo-700 dark:text-indigo-200"
                        >
                          {formatDuration(bm.timestamp)} — {bm.label}
                        </span>
                      ))}
                    </div>
                  </div>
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

        {/* Right Live Transcript Feed */}
        <div className="lg:col-span-7">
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