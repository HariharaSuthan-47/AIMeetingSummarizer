import React, { useEffect, useRef, useState } from "react";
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
} from "lucide-react";
import { meetingApi } from "../../services/api";
import { useMeetingContext } from "../../context/MeetingContext";
import LiveTranscriptFeed from "../../components/recording/LiveTranscriptFeed";
import StructuredSummaryView from "../../components/summary/StructuredSummaryView";
import { formatDate, formatDuration, getSpeakerBadgeClass } from "../../utils/formatters";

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
  const autoSummarizedRef = useRef({});
  const isProcessing = meeting?.status === "Processing";
  const hasTranscript = (meeting?.transcript?.length || 0) > 0;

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
            if (mounted) setError(err.message);
          });
        }
      })
      .catch((err) => {
        if (mounted) {
          setError(err.message);
          setLoading(false);
        }
      });

    return () => {
      mounted = false;
    };
  }, [meetingId, fetchMeetingDetail, fetchSpeakerAnalytics, generateMeetingSummary]);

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
              if (mounted) setError(err.message);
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
  }, [meetingId, isProcessing, fetchMeetingDetail, fetchSpeakerAnalytics, generateMeetingSummary]);

  const handleGenerateSummary = async (force = false) => {
    setError("");
    try {
      await generateMeetingSummary(meetingId, force);
      setActiveTab("summary");
    } catch (err) {
      setError(err.message);
    }
  };

  const handleRenameSpeaker = async (oldName, newName) => {
    try {
      await renameMeetingSpeaker(meetingId, oldName, newName);
      await fetchSpeakerAnalytics(meetingId, true);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleEditSegment = async (segmentId, patch) => {
    try {
      await editMeetingSegment(meetingId, segmentId, patch);
      if (patch.speaker !== undefined) {
        await fetchSpeakerAnalytics(meetingId, true);
      }
    } catch (err) {
      setError(err.message);
    }
  };

  const handleTrimSegments = async (ids) => {
    try {
      await trimMeetingTranscript(meetingId, ids);
      await fetchSpeakerAnalytics(meetingId, true);
    } catch (err) {
      setError(err.message);
    }
  };

  if (loading) {
    return (
      <div className="p-10 text-center text-sm text-slate-500">
        Loading meeting details...
      </div>
    );
  }

  if (!meeting) {
    return (
      <div className="p-10 text-center">
        <p className="text-rose-500">{error || "Meeting not found."}</p>
        <Link to="/meetings" className="mt-4 inline-block text-sm text-indigo-500 underline">
          Back to Meetings
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="min-w-0">
          <Link
            to="/meetings"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            All Meetings
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <h1 className="truncate text-2xl font-bold text-slate-900 dark:text-white">
              {meeting.title}
            </h1>
            <span className="rounded-md border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 text-[11px] font-semibold uppercase text-indigo-600 dark:text-indigo-300">
              {meeting.source_type === "upload" ? "Uploaded Media" : "Live Recording"}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {formatDate(meeting.created_at)} • Duration: {formatDuration(meeting.duration_seconds)}
            {meeting.original_filename ? ` • File: ${meeting.original_filename}` : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={meetingApi.getOriginalAudioUrl(meeting.id)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300/80 bg-white/80 px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Download className="h-3.5 w-3.5 text-indigo-500" />
            Original WAV
          </a>

          {meeting.combined_enhanced_audio && (
            <a
              href={meetingApi.getEnhancedAudioUrl(meeting.id)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
            >
              <Volume2 className="h-3.5 w-3.5" />
              Enhanced WAV
            </a>
          )}

          {meeting.summary && (
            <button
              type="button"
              onClick={() => setShowPreviewModal(true)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300/80 bg-white/80 px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Eye className="h-3.5 w-3.5 text-indigo-500" />
              Preview Report
            </button>
          )}

          {!meeting.summary && (
            <button
              type="button"
              onClick={() => handleGenerateSummary(false)}
              disabled={isGenerating || isProcessing || !hasTranscript}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {isProcessing
                ? "Processing Audio..."
                : isGenerating
                ? "Summarizing..."
                : "Generate AI Summary"}
            </button>
          )}
        </div>
      </div>

      {isProcessing && (
        <div className="mb-5 rounded-xl border border-indigo-500/30 bg-indigo-500/10 p-3.5 text-sm text-indigo-700 dark:text-indigo-200">
          <div className="flex items-center justify-between gap-2 font-medium">
            <span>{meeting.processing_stage || "Transcribing & diarizing audio..."}</span>
            <span>{meeting.processing_progress || 10}%</span>
          </div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-300 dark:bg-slate-800">
            <div
              className="h-full bg-indigo-600 transition-all duration-300"
              style={{ width: `${meeting.processing_progress || 10}%` }}
            />
          </div>
        </div>
      )}

      {error && (
        <div className="mb-5 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-700 dark:text-rose-200">
          {error}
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

      {activeTab === "summary" ? (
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
                  {meeting.summary.meeting_title} • {meeting.summary.meeting_date}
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
                <strong>Duration:</strong> {meeting.summary.meeting_duration} &nbsp;|&nbsp;{" "}
                <strong>Participants:</strong>{" "}
                {(meeting.summary.participants || []).join(", ")}
              </div>
              <div>
                <h3 className="font-bold text-slate-900 dark:text-white">1. Meeting Overview</h3>
                <p className="mt-1 leading-relaxed">{meeting.summary.meeting_overview}</p>
              </div>
              <div>
                <h3 className="font-bold text-slate-900 dark:text-white">2. Decisions Made</h3>
                <ul className="mt-1 list-disc space-y-1 pl-5">
                  {(meeting.summary.decisions_made || []).map((d, i) => (
                    <li key={i}>{d}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="font-bold text-slate-900 dark:text-white">3. Action Items</h3>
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
                <p className="mt-1 leading-relaxed">{meeting.summary.final_meeting_summary}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200/80 px-5 py-3.5 dark:border-slate-800">
              {["pdf", "docx", "txt"].map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() =>
                    meetingApi.downloadReportBlob(meeting.id, fmt, meeting.title)
                  }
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
              Non-overlapping merged speaking time across {analytics.speakers.length} speaker(s)
            </p>
          </div>
          <span className="rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-3 py-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-300">
            Total Active Speech: {formatDuration(analytics.total_detected_speaking_seconds)}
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
                  {formatDuration(spk.total_duration_seconds)} ({spk.total_duration_minutes} min) •{" "}
                  <span className="text-indigo-600 dark:text-indigo-400">
                    {spk.percentage_of_speaking_time}%
                  </span>
                </div>
              </div>

              <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-purple-500 transition-all"
                  style={{ width: `${Math.min(100, spk.percentage_of_speaking_time)}%` }}
                />
              </div>

              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                <span>Segments: {spk.segment_count}</span>
                <span>
                  First spoke: {formatDuration(spk.first_appearance)} • Last spoke:{" "}
                  {formatDuration(spk.last_appearance)}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}