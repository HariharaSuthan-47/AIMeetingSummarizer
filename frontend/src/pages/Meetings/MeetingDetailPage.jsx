import React, { useEffect, useRef, useState, useCallback } from "react";
import { useParams, Link } from "react-router-dom";
import {
  ArrowLeft,
  Download,
  Sparkles,
  FileText,
  ListChecks,
  BarChart3,
  Eye,
  X,
  Volume2,
  Loader2,
  CheckCircle2,
  Radio,
  Users,
  Wand2,
  AlertCircle,
  Play,
  Pause,
  Mic,
  RefreshCw,
  Clock,
  Globe,
  ShieldCheck,
} from "lucide-react";
import { meetingApi } from "../../services/api";
import { useMeetingContext } from "../../context/MeetingContext";
import LiveTranscriptFeed from "../../components/recording/LiveTranscriptFeed";
import StructuredSummaryView from "../../components/summary/StructuredSummaryView";
import {
  formatDate,
  formatDuration,
  getSpeakerBadgeClass,
} from "../../utils/formatters";

const PIPELINE_STEPS = [
  {
    id: "transcribe",
    label: "Speech Transcription",
    sub: "Extracting spoken words & timestamps",
    icon: Radio,
  },
  {
    id: "diarize",
    label: "Speaker Diarization",
    sub: "Identifying & separating speakers",
    icon: Users,
  },
  {
    id: "summarize",
    label: "AI Executive Summary",
    sub: "Structuring decisions & action items",
    icon: Wand2,
  },
];

export default function MeetingDetailPage() {
  const { meetingId } = useParams();
  const {
    meetingDetailsCache,
    fetchMeetingDetail,
    speakerAnalyticsCache,
    fetchSpeakerAnalytics,
    summarizingIds,
    generateMeetingSummary,
    renameMeetingSpeaker,
    editMeetingSegment,
    trimMeetingTranscript,
  } = useMeetingContext();

  const meeting = meetingDetailsCache[meetingId] || null;
  const analytics = speakerAnalyticsCache[meetingId] || null;
  const isGenerating = Boolean(summarizingIds[meetingId]);

  const [activeTab, setActiveTab] = useState("summary");
  const [loading, setLoading] = useState(!meeting);
  const [error, setError] = useState("");
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const autoSummarizedRef = useRef({});

  // Inline Studio Audio Player State
  const audioRef = useRef(null);
  const pendingSeekRef = useRef(null);
  const pendingPlayRef = useRef(false);
  const blobUrlRef = useRef("");
  const [audioTrack, setAudioTrack] = useState("enhanced"); // "enhanced" | "original"
  const [resolvedAudioUrl, setResolvedAudioUrl] = useState("");
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);

  const isProcessing = meeting?.status === "Processing";
  const isBusy = isProcessing || isGenerating;
  const hasTranscript = (meeting?.transcript?.length || 0) > 0;
  const hasEnhancedAudio = Boolean(meeting?.combined_enhanced_audio);

  useEffect(() => {
    setAudioTrack(hasEnhancedAudio ? "enhanced" : "original");
    setCurrentTime(0);
    setIsPlaying(false);
    pendingSeekRef.current = null;
    pendingPlayRef.current = false;
  }, [hasEnhancedAudio, meetingId]);

  // Fetch audio with Authorization: Bearer header as a local blob URL
  useEffect(() => {
    if (!meeting?.id) return undefined;
    let cancelled = false;

    const loadAudio = async () => {
      try {
        const trackToLoad =
          audioTrack === "enhanced" && hasEnhancedAudio ? "enhanced" : "original";
        const url = await meetingApi.fetchAuthenticatedAudioBlobUrl(
          meeting.id,
          trackToLoad
        );
        if (cancelled) {
          window.URL.revokeObjectURL(url);
          return;
        }
        if (blobUrlRef.current) {
          window.URL.revokeObjectURL(blobUrlRef.current);
        }
        blobUrlRef.current = url;
        setResolvedAudioUrl(url);
        setError("");
      } catch (err) {
        if (cancelled) return;
        if (audioTrack === "enhanced") {
          setAudioTrack("original");
        } else {
          setError(
            err?.message ||
              "Audio file could not be loaded. Check the backend audio endpoint."
          );
        }
      }
    };

    loadAudio();

    return () => {
      cancelled = true;
    };
  }, [meeting?.id, audioTrack, hasEnhancedAudio]);

  // Revoke blob URL on unmount
  useEffect(() => {
    return () => {
      if (blobUrlRef.current) {
        window.URL.revokeObjectURL(blobUrlRef.current);
      }
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    if (!meetingDetailsCache[meetingId]) {
      setLoading(true);
    }
    setError("");

    fetchMeetingDetail(meetingId, false)
      .then((data) => {
        if (!mounted) return;
        setLoading(false);
        fetchSpeakerAnalytics(meetingId, false).catch(() => {});
        if (
          data &&
          !data.summary &&
          data.status !== "Processing" &&
          data.transcript?.length > 0 &&
          !autoSummarizedRef.current[meetingId]
        ) {
          autoSummarizedRef.current[meetingId] = true;
          generateMeetingSummary(meetingId, false).catch((err) => {
            if (mounted) setError(err?.message || "Failed to generate summary.");
          });
        }
      })
      .catch((err) => {
        if (mounted) {
          setError(err?.message || "Failed to load meeting details.");
          setLoading(false);
        }
      });

    return () => {
      mounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meetingId]);

  useEffect(() => {
    if (!isProcessing) return undefined;
    let mounted = true;

    const timer = setInterval(async () => {
      try {
        const fresh = await fetchMeetingDetail(meetingId, true);
        if (!mounted || !fresh) return;
        if (fresh.status !== "Processing") {
          clearInterval(timer);
          fetchSpeakerAnalytics(meetingId, true).catch(() => {});
          if (
            !fresh.summary &&
            fresh.transcript?.length > 0 &&
            !autoSummarizedRef.current[meetingId]
          ) {
            autoSummarizedRef.current[meetingId] = true;
            generateMeetingSummary(meetingId, false).catch((err) => {
              if (mounted) setError(err?.message || "Failed to generate summary.");
            });
          }
        }
      } catch {
        // Keep polling while processing
      }
    }, 2000);

    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, [
    meetingId,
    isProcessing,
    fetchMeetingDetail,
    fetchSpeakerAnalytics,
    generateMeetingSummary,
  ]);

  const toggleAudioPlay = useCallback(() => {
    const el = audioRef.current;
    if (!el || !resolvedAudioUrl) return;
    if (el.paused) {
      setError("");
      el.play().catch((err) => {
        setError(err?.message || "Unable to play audio track.");
      });
    } else {
      el.pause();
    }
  }, [resolvedAudioUrl]);

  const handleTrackSwitch = useCallback(
    (track) => {
      if (track === audioTrack) return;
      const el = audioRef.current;
      pendingSeekRef.current = el ? el.currentTime : currentTime;
      pendingPlayRef.current = Boolean(el && !el.paused);
      setError("");
      setAudioTrack(track);
    },
    [audioTrack, currentTime]
  );

  const handleAudioLoadedMetadata = useCallback((e) => {
    const el = e.currentTarget;
    setAudioDuration(el.duration || 0);
    if (pendingSeekRef.current !== null) {
      const targetTime = Math.min(
        pendingSeekRef.current,
        el.duration || pendingSeekRef.current
      );
      el.currentTime = targetTime;
      setCurrentTime(targetTime);
      pendingSeekRef.current = null;
    }
    if (pendingPlayRef.current) {
      pendingPlayRef.current = false;
      el.play().catch(() => {});
    }
  }, []);

  const handleAudioError = useCallback(() => {
    if (audioTrack === "enhanced") {
      setAudioTrack("original");
    } else {
      setIsPlaying(false);
      setError(
        "Audio file could not be played. Check the backend audio endpoint."
      );
    }
  }, [audioTrack]);

  const handleRefreshSession = async () => {
    setIsRefreshing(true);
    setError("");
    try {
      const fresh = await fetchMeetingDetail(meetingId, true);
      await fetchSpeakerAnalytics(meetingId, true).catch(() => {});
      if (fresh && !fresh.summary && fresh.transcript?.length > 0) {
        await generateMeetingSummary(meetingId, false);
      }
    } catch (err) {
      setError(err?.message || "Failed to refresh session.");
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleGenerateSummary = async (force = false) => {
    const shouldForce = typeof force === "boolean" ? force : true;
    setError("");
    try {
      await generateMeetingSummary(meetingId, shouldForce);
      await fetchMeetingDetail(meetingId, true).catch(() => {});
      setActiveTab("summary");
    } catch (err) {
      setError(err?.message || "Failed to generate summary.");
    }
  };

  const handleRenameSpeaker = async (oldName, newName) => {
    setError("");
    try {
      await renameMeetingSpeaker(meetingId, oldName, newName);
      await fetchSpeakerAnalytics(meetingId, true);
    } catch (err) {
      setError(err?.message || "Failed to rename speaker.");
    }
  };

  const handleEditSegment = async (segmentId, patch) => {
    setError("");
    try {
      await editMeetingSegment(meetingId, segmentId, patch);
      if (patch.speaker !== undefined) {
        await fetchSpeakerAnalytics(meetingId, true);
      }
    } catch (err) {
      setError(err?.message || "Failed to edit transcript segment.");
    }
  };

  const handleTrimSegments = async (ids) => {
    setError("");
    try {
      await trimMeetingTranscript(meetingId, ids);
      await fetchSpeakerAnalytics(meetingId, true);
    } catch (err) {
      setError(err?.message || "Failed to trim transcript.");
    }
  };

  const handleDownloadReport = async (fmt) => {
    setError("");
    try {
      await meetingApi.downloadReportBlob(meeting.id, fmt, meeting.title);
    } catch (err) {
      setError(err?.message || `Failed to download ${fmt.toUpperCase()} report.`);
    }
  };

  // Compute clean pipeline progress & active step index
  const rawProgress = Number(meeting?.processing_progress || 0);
  const displayProgress = isGenerating
    ? 88
    : isProcessing
    ? Math.max(12, Math.min(95, rawProgress || 20))
    : 100;

  const activeStepIndex = isGenerating ? 2 : displayProgress >= 60 ? 1 : 0;

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <div className="space-y-3">
          <div className="h-4 w-28 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
          <div className="h-8 w-72 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />
          <div className="h-4 w-48 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
        </div>
        <div className="h-20 animate-pulse rounded-2xl bg-slate-200/70 dark:bg-slate-800/70" />
        <div className="flex gap-2 border-b border-slate-200/80 pb-3 dark:border-slate-800">
          <div className="h-10 w-44 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />
          <div className="h-10 w-44 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />
          <div className="h-10 w-44 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />
        </div>
        <div className="h-64 animate-pulse rounded-3xl border border-slate-200/60 bg-slate-100/60 dark:border-slate-800 dark:bg-slate-900/60" />
      </div>
    );
  }

  if (!meeting) {
    return (
      <div className="p-10 text-center">
        <p className="text-rose-500">{error || "Meeting not found."}</p>
        <Link
          to="/meetings"
          className="mt-4 inline-block text-sm text-indigo-500 underline"
        >
          Back to Meetings
        </Link>
      </div>
    );
  }

  const effectiveDuration =
    audioDuration > 0 ? audioDuration : Number(meeting.duration_seconds || 0);
  const progressPercent =
    effectiveDuration > 0
      ? Math.min(100, (currentTime / effectiveDuration) * 100)
      : 0;

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
      {/* Top Header */}
      <div className="mb-5 flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        <div className="min-w-0 flex-1">
          <Link
            to="/meetings"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            All Meetings
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            <h1
              title={meeting.title}
              className="max-w-full truncate text-xl font-bold text-slate-900 dark:text-white sm:text-2xl"
            >
              {meeting.title}
            </h1>
            <span className="shrink-0 rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-indigo-600 dark:text-indigo-300">
              {meeting.source_type === "upload"
                ? "Uploaded Media"
                : "Live Recording"}
            </span>
            {isBusy && (
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-amber-600 dark:text-amber-300">
                <Loader2 className="h-3 w-3 animate-spin" />
                {isGenerating ? "Summarizing" : "Processing"}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {formatDate(meeting.created_at)}
            {meeting.original_filename
              ? ` • File: ${meeting.original_filename}`
              : ""}
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <a
            href={meetingApi.getOriginalAudioUrl(meeting.id)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300/80 bg-white/80 px-3.5 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Download className="h-3.5 w-3.5 text-indigo-500" />
            Original WAV
          </a>

          {hasEnhancedAudio && (
            <a
              href={meetingApi.getEnhancedAudioUrl(meeting.id)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-500/20 dark:text-emerald-300"
            >
              <Volume2 className="h-3.5 w-3.5" />
              Enhanced WAV
            </a>
          )}

          {meeting.summary && (
            <button
              type="button"
              onClick={() => setShowPreviewModal(true)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300/80 bg-white/80 px-3.5 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Eye className="h-3.5 w-3.5 text-indigo-500" />
              Preview Report
            </button>
          )}

          {!meeting.summary && hasTranscript && (
            <button
              type="button"
              onClick={() => handleGenerateSummary(false)}
              disabled={isGenerating || isProcessing}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm shadow-indigo-600/25 transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              {isGenerating ? "Generating Summary..." : "Generate AI Summary"}
            </button>
          )}
        </div>
      </div>

      {/* Inline Studio Audio Player & Compact Metadata Strip */}
      <div className="mb-6 rounded-2xl border border-slate-200/80 bg-white/75 p-4 shadow-sm backdrop-blur-xl dark:border-slate-800/90 dark:bg-slate-900/75">
        <audio
          key={resolvedAudioUrl || "empty"}
          ref={audioRef}
          src={resolvedAudioUrl || undefined}
          preload="metadata"
          onPlay={() => {
            setIsPlaying(true);
            setError("");
          }}
          onPause={() => setIsPlaying(false)}
          onEnded={() => setIsPlaying(false)}
          onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
          onLoadedMetadata={handleAudioLoadedMetadata}
          onError={handleAudioError}
        />

        <div className="flex flex-col gap-3.5 lg:flex-row lg:items-center lg:justify-between">
          {/* Play/Pause + Interactive Scrubber */}
          <div className="flex flex-1 items-center gap-3">
            <button
              type="button"
              onClick={toggleAudioPlay}
              disabled={!resolvedAudioUrl}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-md shadow-indigo-600/25 transition hover:bg-indigo-500 active:scale-95 disabled:opacity-50"
              title={isPlaying ? "Pause audio" : "Play recording"}
            >
              {isPlaying ? (
                <Pause className="h-4 w-4 fill-current" />
              ) : (
                <Play className="ml-0.5 h-4 w-4 fill-current" />
              )}
            </button>

            <div className="flex flex-1 flex-col gap-1">
              <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400">
                <span>{formatDuration(currentTime)}</span>
                <span className="font-sans text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  {audioTrack === "enhanced" && hasEnhancedAudio
                    ? "AI Denoised Master Track"
                    : "Original Captured Track"}
                </span>
                <span>{formatDuration(effectiveDuration)}</span>
              </div>

              <input
                type="range"
                min={0}
                max={effectiveDuration || 1}
                step={0.1}
                value={currentTime}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  setCurrentTime(next);
                  if (audioRef.current) {
                    audioRef.current.currentTime = next;
                  }
                }}
                style={{
                  background: `linear-gradient(to right, #6366f1 ${progressPercent}%, rgba(148,163,184,0.25) ${progressPercent}%)`,
                }}
                className="h-1.5 w-full cursor-pointer appearance-none rounded-full accent-indigo-500"
              />
            </div>
          </div>

          {/* Track Toggle + Quick Metadata Pills */}
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-200/70 pt-3 dark:border-slate-800 lg:border-t-0 lg:pt-0">
            {hasEnhancedAudio && (
              <div className="inline-flex rounded-xl border border-slate-200/80 bg-slate-100/80 p-0.5 dark:border-slate-800 dark:bg-slate-950/80">
                <button
                  type="button"
                  onClick={() => handleTrackSwitch("enhanced")}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                    audioTrack === "enhanced"
                      ? "bg-emerald-600 text-white shadow-sm"
                      : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white"
                  }`}
                >
                  Enhanced
                </button>
                <button
                  type="button"
                  onClick={() => handleTrackSwitch("original")}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                    audioTrack === "original"
                      ? "bg-indigo-600 text-white shadow-sm"
                      : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white"
                  }`}
                >
                  Original
                </button>
              </div>
            )}

            <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200/80 bg-slate-100/60 px-2.5 py-1 text-[11px] font-medium text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
              <Clock className="h-3 w-3 text-indigo-400" />
              {formatDuration(meeting.duration_seconds)}
            </span>

            <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200/80 bg-slate-100/60 px-2.5 py-1 text-[11px] font-medium uppercase text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
              <Globe className="h-3 w-3 text-indigo-400" />
              {meeting.language || "auto"}
            </span>

            {hasEnhancedAudio && (
              <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                <ShieldCheck className="h-3 w-3" />
                Denoised
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Clean Unified AI Processing Pipeline Card */}
      {isBusy && (
        <div className="relative mb-6 overflow-hidden rounded-3xl border border-indigo-500/30 bg-gradient-to-br from-indigo-950/70 via-slate-900/90 to-slate-950 p-5 shadow-xl shadow-indigo-950/20 sm:p-6">
          <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-indigo-500/15 blur-3xl" />

          <div className="relative z-10 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-indigo-400/30 bg-indigo-500/15 text-indigo-300">
                <Loader2 className="h-5 w-5 animate-spin" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-white sm:text-base">
                  {isGenerating
                    ? "Synthesizing AI Executive Summary..."
                    : meeting.processing_stage ||
                      "Processing Recording & Transcript..."}
                </h2>
                <p className="text-xs text-slate-400">
                  Please wait a moment — your structured notes will appear
                  automatically.
                </p>
              </div>
            </div>

            <span className="self-start rounded-full border border-indigo-500/35 bg-indigo-500/15 px-3 py-1 font-mono text-xs font-bold text-indigo-300 sm:self-center">
              {displayProgress}%
            </span>
          </div>

          {/* Smooth Progress Bar */}
          <div className="relative z-10 mt-4 h-2 w-full overflow-hidden rounded-full bg-slate-800/90">
            <div
              className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-purple-500 to-indigo-400 transition-all duration-500"
              style={{ width: `${displayProgress}%` }}
            />
          </div>

          {/* 3-Step Visual Pipeline */}
          <div className="relative z-10 mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {PIPELINE_STEPS.map((step, index) => {
              const StepIcon = step.icon;
              const isCompleted = index < activeStepIndex;
              const isCurrent = index === activeStepIndex;

              return (
                <div
                  key={step.id}
                  className={`flex items-center gap-3 rounded-2xl border px-3.5 py-2.5 transition-all ${
                    isCurrent
                      ? "border-indigo-400/50 bg-indigo-500/15 text-white"
                      : isCompleted
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                      : "border-white/5 bg-slate-950/50 text-slate-500"
                  }`}
                >
                  <div
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl ${
                      isCurrent
                        ? "bg-indigo-500/25 text-indigo-300"
                        : isCompleted
                        ? "bg-emerald-500/20 text-emerald-300"
                        : "bg-slate-900 text-slate-600"
                    }`}
                  >
                    {isCompleted ? (
                      <CheckCircle2 className="h-4 w-4" />
                    ) : isCurrent ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <StepIcon className="h-3.5 w-3.5" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold">
                      {step.label}
                    </p>
                    <p className="truncate text-[10px] opacity-75">
                      {isCompleted
                        ? "Completed"
                        : isCurrent
                        ? "In progress..."
                        : step.sub}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {error && (
        <div className="mb-5 flex items-center gap-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs font-medium text-rose-700 dark:text-rose-200">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" />
          <span>{error}</span>
        </div>
      )}

      {/* Responsive Tabs */}
      <div className="mb-6 flex flex-wrap gap-2 border-b border-slate-200/80 pb-3 dark:border-slate-800">
        <button
          type="button"
          onClick={() => setActiveTab("summary")}
          className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition ${
            activeTab === "summary"
              ? "bg-indigo-600 text-white shadow-sm"
              : "text-slate-600 hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          }`}
        >
          <ListChecks className="h-4 w-4" />
          AI Summary & Reports
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("transcript")}
          className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition ${
            activeTab === "transcript"
              ? "bg-indigo-600 text-white shadow-sm"
              : "text-slate-600 hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          }`}
        >
          <FileText className="h-4 w-4" />
          Speaker Transcript ({meeting.transcript?.length || 0})
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab("analytics");
            fetchSpeakerAnalytics(meetingId, true).catch(() => {});
          }}
          className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition ${
            activeTab === "analytics"
              ? "bg-indigo-600 text-white shadow-sm"
              : "text-slate-600 hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          }`}
        >
          <BarChart3 className="h-4 w-4" />
          Speaker Analytics ({meeting.detected_speakers?.length || 0})
        </button>
      </div>

      {/* Tab Content */}
      {activeTab === "summary" ? (
        isBusy && !meeting.summary ? (
          /* Clean Skeleton Shimmer while Processing/Summarizing */
          <div className="space-y-4">
            <div className="rounded-3xl border border-slate-200/60 bg-white/50 p-6 dark:border-slate-800 dark:bg-slate-900/50">
              <div className="h-5 w-44 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
              <div className="mt-4 space-y-2.5">
                <div className="h-3.5 w-full animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                <div className="h-3.5 w-11/12 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                <div className="h-3.5 w-4/5 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="h-40 animate-pulse rounded-3xl border border-slate-200/60 bg-white/50 dark:border-slate-800 dark:bg-slate-900/50" />
              <div className="h-40 animate-pulse rounded-3xl border border-slate-200/60 bg-white/50 dark:border-slate-800 dark:bg-slate-900/50" />
            </div>
          </div>
        ) : !meeting.summary && !hasTranscript ? (
          /* Smart Empty-State Recovery Card when 0 speech segments were captured */
          <div className="relative overflow-hidden rounded-3xl border border-indigo-500/20 bg-gradient-to-b from-slate-900/80 to-slate-950/90 p-8 text-center shadow-lg">
            <div className="pointer-events-none absolute left-1/2 top-0 h-32 w-64 -translate-x-1/2 rounded-full bg-indigo-500/15 blur-3xl" />

            <div className="relative z-10 mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-indigo-400/30 bg-indigo-500/15 text-indigo-300">
              <Sparkles className="h-6 w-6" />
            </div>

            <h2 className="relative z-10 mt-4 text-lg font-bold text-white">
              No Spoken Speech Detected in Recording
            </h2>
            <p className="relative z-10 mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-400">
              This recording ({formatDuration(meeting.duration_seconds)}) did
              not contain detectable speech segments, or the microphone input was
              muted. Use the player above to verify the audio track.
            </p>

            <div className="relative z-10 mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleRefreshSession}
                disabled={isRefreshing}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-white/15 bg-slate-800/90 px-4 py-2 text-xs font-semibold text-slate-200 transition hover:bg-slate-700 disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`}
                />
                {isRefreshing ? "Checking..." : "Refresh Transcript"}
              </button>

              <Link
                to="/record"
                className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-md shadow-indigo-600/25 transition hover:bg-indigo-500"
              >
                <Mic className="h-3.5 w-3.5" />
                Record New Session
              </Link>
            </div>
          </div>
        ) : (
          <StructuredSummaryView
            meetingId={meeting.id}
            summary={meeting.summary}
            onRegenerate={handleGenerateSummary}
            isGenerating={isGenerating}
            isProcessing={isProcessing}
            processingStage={meeting.processing_stage}
            processingProgress={meeting.processing_progress}
            hasTranscript={hasTranscript}
          />
        )
      ) : activeTab === "transcript" ? (
        <LiveTranscriptFeed
          transcript={meeting.transcript || []}
          detectedSpeakers={meeting.detected_speakers || []}
          onRenameSpeaker={handleRenameSpeaker}
          onEditSegment={handleEditSegment}
          onTrimSegments={handleTrimSegments}
          editable={true}
          autoScroll={false}
        />
      ) : (
        <SpeakerAnalyticsPanel
          analytics={analytics}
          detectedSpeakers={meeting.detected_speakers || []}
        />
      )}

      {/* Report Preview Modal */}
      {showPreviewModal && meeting.summary && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
          <div className="liquid-glass flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200/80 px-5 py-4 dark:border-slate-800">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Executive Report Preview
                </h2>
                <p className="text-xs text-slate-500">
                  {meeting.summary.meeting_title} •{" "}
                  {meeting.summary.meeting_date}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPreviewModal(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4 overflow-y-auto p-5 text-sm text-slate-700 dark:text-slate-200">
              <div className="rounded-xl bg-slate-100/80 p-3 text-xs dark:bg-slate-950/80">
                <strong>Duration:</strong> {meeting.summary.meeting_duration}{" "}
                &nbsp;|&nbsp; <strong>Participants:</strong>{" "}
                {(meeting.summary.participants || []).join(", ")}
              </div>
              <div>
                <h3 className="font-bold text-slate-900 dark:text-white">
                  1. Meeting Overview
                </h3>
                <p className="mt-1 leading-relaxed">
                  {meeting.summary.meeting_overview}
                </p>
              </div>
              <div>
                <h3 className="font-bold text-slate-900 dark:text-white">
                  2. Decisions Made
                </h3>
                <ul className="mt-1 list-disc space-y-1 pl-5">
                  {(meeting.summary.decisions_made || []).map((d, i) => (
                    <li key={i}>{d}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="font-bold text-slate-900 dark:text-white">
                  3. Action Items
                </h3>
                <ul className="mt-1 list-disc space-y-1 pl-5">
                  {(meeting.summary.action_items || []).map((a, i) => (
                    <li key={i}>
                      <strong>{a.task}</strong> — Owner: {a.owner} ({a.deadline})
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="font-bold text-slate-900 dark:text-white">
                  4. Final Meeting Summary
                </h3>
                <p className="mt-1 leading-relaxed">
                  {meeting.summary.final_meeting_summary}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200/80 px-5 py-3.5 dark:border-slate-800">
              {["pdf", "docx", "txt"].map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => handleDownloadReport(fmt)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold uppercase text-white hover:bg-indigo-500"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download {fmt}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SpeakerAnalyticsPanel({ analytics, detectedSpeakers }) {
  if (!analytics || !analytics.speakers?.length) {
    return (
      <div className="liquid-glass rounded-2xl p-8 text-center text-sm text-slate-500">
        No speaker timing intervals available yet.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="liquid-glass rounded-2xl p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Speaker Speaking Duration Breakdown
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Non-overlapping merged speaking time across{" "}
              {analytics.speakers.length} speaker(s)
            </p>
          </div>
          <span className="rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-3 py-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-300">
            Total Active Speech:{" "}
            {formatDuration(analytics.total_detected_speaking_seconds)}
          </span>
        </div>

        <div className="space-y-4">
          {analytics.speakers.map((spk) => (
            <div
              key={spk.speaker}
              className="rounded-xl border border-slate-200/80 bg-white/60 p-4 dark:border-slate-800 dark:bg-slate-950/60"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className={`rounded-md border px-2.5 py-0.5 text-xs font-semibold ${getSpeakerBadgeClass(
                    spk.speaker,
                    detectedSpeakers
                  )}`}
                >
                  {spk.speaker}
                </span>
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  {formatDuration(spk.total_duration_seconds)} (
                  {spk.total_duration_minutes} min) •{" "}
                  <span className="text-indigo-600 dark:text-indigo-400">
                    {spk.percentage_of_speaking_time}%
                  </span>
                </div>
              </div>

              <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-purple-500 transition-all"
                  style={{
                    width: `${Math.min(100, spk.percentage_of_speaking_time)}%`,
                  }}
                />
              </div>

              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                <span>Segments: {spk.segment_count}</span>
                <span>
                  First spoke: {formatDuration(spk.first_appearance)} • Last
                  spoke: {formatDuration(spk.last_appearance)}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}