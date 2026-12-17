import React, { useState } from "react";
import {
  CheckCircle2,
  ClipboardList,
  Clock,
  FileText,
  HelpCircle,
  AlertTriangle,
  Sparkles,
  Download,
  RefreshCw,
  Loader2,
  AlertCircle,
} from "lucide-react";
import { meetingApi } from "../../services/api";

export default function StructuredSummaryView({
  meetingId,
  summary,
  onRegenerate,
  isGenerating = false,
  isProcessing = false,
  processingStage = "",
  processingProgress = 0,
  hasTranscript = true,
}) {
  const [downloadingFmt, setDownloadingFmt] = useState(null);
  const [downloadError, setDownloadError] = useState("");

  const handleDownload = async (fmt) => {
    if (!meetingId || downloadingFmt) return;
    setDownloadError("");
    setDownloadingFmt(fmt);
    try {
      await meetingApi.downloadReportBlob(
        meetingId,
        fmt,
        summary?.meeting_title || "MeetMind_Report"
      );
    } catch (err) {
      setDownloadError(
        err?.message || `Failed to download ${fmt.toUpperCase()} report.`
      );
    } finally {
      setDownloadingFmt(null);
    }
  };

  if (!summary) {
    return (
      <div className="liquid-glass rounded-2xl p-8 text-center">
        <Sparkles className="mx-auto h-10 w-10 text-indigo-500" />
        <h3 className="mt-3 text-lg font-semibold text-slate-900 dark:text-white">
          {isProcessing
            ? "Transcribing & Diarizing Audio..."
            : hasTranscript
            ? "Ready for AI Summarization"
            : "Waiting for Transcript"}
        </h3>
        <p className="mx-auto mt-1 max-w-md text-sm text-slate-600 dark:text-slate-400">
          {isProcessing
            ? `${processingStage || "Processing your recording"} (${processingProgress || 10}%). AI summary will be generated automatically once transcription completes.`
            : hasTranscript
            ? "Generate a structured executive summary with action items, owners, decisions, and downloadable PDF, DOCX, and TXT reports."
            : "No transcript segments are available yet. Record or wait for uploaded audio processing to finish."}
        </p>
        <button
          type="button"
          onClick={() => onRegenerate(false)}
          disabled={isGenerating || isProcessing || !hasTranscript}
          className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-600/25 hover:bg-indigo-500 disabled:opacity-50"
        >
          <Sparkles className="h-4 w-4" />
          {isProcessing
            ? "Processing Audio..."
            : isGenerating
            ? "Generating AI Summary..."
            : "Generate Structured Summary"}
        </button>
      </div>
    );
  }

  return (
    <div className="liquid-glass space-y-6 rounded-2xl p-5 sm:p-6">
      {/* Header & Download Actions */}
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200/80 pb-5 dark:border-slate-800 lg:flex-row lg:items-start">
        <div className="min-w-0">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" />
            AI Summary Ready
          </span>
          <h2 className="mt-2 break-words text-xl font-bold text-slate-900 dark:text-white sm:text-2xl">
            {summary.meeting_title}
          </h2>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            Date: {summary.meeting_date} • Duration: {summary.meeting_duration} • Participants:{" "}
            {(summary.participants || []).join(", ")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {["pdf", "docx", "txt"].map((fmt) => {
            const isBusy = downloadingFmt === fmt;
            return (
              <button
                key={fmt}
                type="button"
                onClick={() => handleDownload(fmt)}
                disabled={Boolean(downloadingFmt)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-300/80 bg-white/80 px-3.5 py-2 text-xs font-semibold uppercase text-slate-800 transition hover:border-indigo-500 hover:bg-indigo-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200"
              >
                {isBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                {fmt}
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => onRegenerate(true)}
            disabled={isGenerating}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-300/80 bg-slate-100 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-200 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
            title="Regenerate summary"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isGenerating ? "animate-spin" : ""}`} />
            Regenerate
          </button>
        </div>
      </div>

      {downloadError && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs font-medium text-rose-700 dark:text-rose-200">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" />
          <span>{downloadError}</span>
        </div>
      )}

      {/* Overview */}
      <div className="rounded-xl border border-slate-200/80 bg-white/60 p-4 dark:border-slate-800 dark:bg-slate-950/60">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-indigo-600 dark:text-indigo-300">
          <FileText className="h-4 w-4" />
          Meeting Overview
        </h3>
        <p className="mt-2 text-sm leading-relaxed text-slate-700 dark:text-slate-200">
          {summary.meeting_overview}
        </p>
      </div>

      {/* Discussion Points & Decisions */}
      <div className="grid gap-4 md:grid-cols-2">
        <BulletCard title="Main Discussion Points" items={summary.main_discussion_points} />
        <BulletCard title="Decisions Made" items={summary.decisions_made} />
        <BulletCard title="Important Topics" items={summary.important_topics} />
        <BulletCard title="Task Assignments" items={summary.task_assignments} />
      </div>

      {/* Action Items Responsive Table */}
      <div className="rounded-xl border border-slate-200/80 bg-white/60 p-4 dark:border-slate-800 dark:bg-slate-950/60">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-indigo-600 dark:text-indigo-300">
          <ClipboardList className="h-4 w-4" />
          Action Items
        </h3>
        {summary.action_items && summary.action_items.length > 0 ? (
          <div className="w-full overflow-x-auto">
            <table className="min-w-[480px] w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="pb-2 pr-4">Task</th>
                  <th className="pb-2 pr-4">Owner</th>
                  <th className="pb-2">Deadline</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/60">
                {summary.action_items.map((item, idx) => (
                  <tr key={idx}>
                    <td className="py-2.5 pr-4 text-slate-800 dark:text-slate-200">{item.task}</td>
                    <td className="py-2.5 pr-4 font-medium text-indigo-600 dark:text-indigo-300">
                      {item.owner || "Unassigned"}
                    </td>
                    <td className="py-2.5 text-slate-600 dark:text-slate-400">
                      {item.deadline || "No deadline specified"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-xs text-slate-500">No specific action items extracted.</p>
        )}
      </div>

      {/* Deadlines, Questions, Pending Issues */}
      <div className="grid gap-4 md:grid-cols-3">
        <BulletCard title="Deadlines" items={summary.deadlines} icon={Clock} />
        <BulletCard
          title="Important Questions"
          items={summary.important_questions}
          icon={HelpCircle}
        />
        <BulletCard
          title="Pending Issues"
          items={summary.pending_issues}
          icon={AlertTriangle}
        />
      </div>

      {/* Final Summary */}
      <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/10 p-4 dark:bg-indigo-950/25">
        <h3 className="text-sm font-semibold text-indigo-700 dark:text-indigo-300">
          Final Meeting Summary
        </h3>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
          {summary.final_meeting_summary}
        </p>
      </div>
    </div>
  );
}

function BulletCard({ title, items = [], icon: Icon }) {
  return (
    <div className="rounded-xl border border-slate-200/80 bg-white/60 p-4 dark:border-slate-800 dark:bg-slate-950/60">
      <h4 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-200">
        {Icon && <Icon className="h-4 w-4 text-indigo-500" />}
        {title}
      </h4>
      {items && items.length > 0 ? (
        <ul className="mt-2.5 space-y-1.5 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
          {items.map((item, idx) => (
            <li key={idx} className="flex items-start gap-2">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-xs text-slate-500">None recorded.</p>
      )}
    </div>
  );
}