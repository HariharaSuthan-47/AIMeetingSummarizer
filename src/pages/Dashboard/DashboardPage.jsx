import React, { useEffect, useMemo } from "react";
import { Link } from "react-router-dom";
import {
  Mic,
  Upload,
  FolderOpen,
  Clock,
  Users,
  Sparkles,
  ArrowRight,
  CheckCircle2,
  Activity,
} from "lucide-react";
import { useMeetingContext } from "../../context/MeetingContext";
import { formatDate, formatDuration } from "../../utils/formatters";

export default function DashboardPage() {
  const {
    meetingsList,
    meetingsLoading,
    fetchMeetings,
    activeMeeting,
    backendStatus,
  } = useMeetingContext();

  useEffect(() => {
    fetchMeetings("");
  }, [fetchMeetings]);

  const stats = useMemo(() => {
    const totalMeetings = meetingsList.length;
    const totalSeconds = meetingsList.reduce(
      (acc, m) => acc + (Number(m.duration_seconds) || 0),
      0
    );
    const summarizedCount = meetingsList.filter((m) => Boolean(m.summary)).length;
    const uploadedCount = meetingsList.filter((m) => m.source_type === "upload").length;
    const speakerSet = new Set();
    meetingsList.forEach((m) =>
      (m.detected_speakers || []).forEach((s) => speakerSet.add(s))
    );

    return {
      totalMeetings,
      totalSeconds,
      summarizedCount,
      uploadedCount,
      uniqueSpeakers: speakerSet.size,
    };
  }, [meetingsList]);

  const recentMeetings = useMemo(() => meetingsList.slice(0, 5), [meetingsList]);

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
            Workspace Overview
          </span>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
            MeetMind AI Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Monitor live sessions, uploaded recordings, speaker analytics, and executive summaries.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            to="/"
            className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-600/25 transition hover:brightness-110"
          >
            <Mic className="h-4 w-4" />
            {activeMeeting ? "Resume Live Studio" : "Capture / Upload"}
          </Link>
          <Link
            to="/meetings"
            className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-slate-300/80 bg-white/80 px-4 py-2.5 text-sm font-medium text-slate-800 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900/80 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <FolderOpen className="h-4 w-4" />
            All Meetings
          </Link>
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Total Meetings"
          value={stats.totalMeetings}
          subtext={`${stats.uploadedCount} uploaded • ${
            stats.totalMeetings - stats.uploadedCount
          } live`}
          icon={FolderOpen}
        />
        <StatCard
          label="Processed Audio"
          value={formatDuration(stats.totalSeconds)}
          subtext="Cumulative duration"
          icon={Clock}
        />
        <StatCard
          label="AI Summaries"
          value={stats.summarizedCount}
          subtext="Structured reports ready"
          icon={Sparkles}
        />
        <StatCard
          label="Detected Speakers"
          value={stats.uniqueSpeakers}
          subtext={`Backend: ${backendStatus}`}
          icon={Users}
        />
      </div>

      {/* Recent Meetings Panel */}
      <div className="liquid-glass rounded-2xl p-5 sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-indigo-500" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Recent Meetings
            </h2>
          </div>
          <Link
            to="/meetings"
            className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
          >
            View all <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {meetingsLoading && meetingsList.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">
            Loading workspace activity...
          </div>
        ) : recentMeetings.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300/80 p-8 text-center dark:border-slate-800">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              No meetings recorded yet
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Launch Studio to record live audio or upload an MP3, WAV, M4A, MP4, or WEBM file.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200/70 dark:divide-slate-800/80">
            {recentMeetings.map((m) => (
              <Link
                key={m.id}
                to={`/meetings/${m.id}`}
                className="flex flex-col justify-between gap-3 py-3.5 transition hover:bg-slate-100/50 dark:hover:bg-slate-800/40 sm:flex-row sm:items-center sm:rounded-xl sm:px-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                      {m.title}
                    </span>
                    <span className="rounded-md border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 text-[11px] font-medium text-indigo-600 dark:text-indigo-300">
                      {m.status}
                    </span>
                    {m.source_type === "upload" && (
                      <span className="inline-flex items-center gap-1 rounded-md border border-purple-500/30 bg-purple-500/10 px-2 py-0.5 text-[11px] font-medium text-purple-600 dark:text-purple-300">
                        <Upload className="h-3 w-3" /> Upload
                      </span>
                    )}
                    {m.summary && (
                      <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                        <CheckCircle2 className="h-3 w-3" /> Summary
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {formatDate(m.created_at)} • {formatDuration(m.duration_seconds)} •{" "}
                    {(m.detected_speakers || []).length} speaker(s)
                  </p>
                </div>

                <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                  Open <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function StatCard({ label, value, subtext, icon: Icon }) {
  return (
    <div className="liquid-glass rounded-2xl p-5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          {label}
        </span>
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
          <Icon className="h-4 w-4" />
        </div>
      </div>
      <div className="mt-3 text-2xl font-bold text-slate-900 dark:text-white">{value}</div>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{subtext}</p>
    </div>
  );
}