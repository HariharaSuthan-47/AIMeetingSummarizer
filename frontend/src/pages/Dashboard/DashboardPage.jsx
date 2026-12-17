import React, { useEffect, useMemo, useState } from "react";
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
  Search,
  Radio,
  ListChecks,
  Calendar,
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

  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    fetchMeetings("");
  }, [fetchMeetings]);

  const stats = useMemo(() => {
    const totalMeetings = meetingsList.length;
    const totalSeconds = meetingsList.reduce(
      (acc, m) => acc + (Number(m.duration_seconds) || 0),
      0
    );
    const summarizedCount = meetingsList.filter((m) =>
      Boolean(m.summary)
    ).length;
    const uploadedCount = meetingsList.filter(
      (m) => m.source_type === "upload"
    ).length;
    const speakerSet = new Set();
    let actionItemsCount = 0;

    meetingsList.forEach((m) => {
      (m.detected_speakers || []).forEach((s) => speakerSet.add(s));
      if (m.summary?.action_items) {
        actionItemsCount += m.summary.action_items.length;
      }
    });

    return {
      totalMeetings,
      totalSeconds,
      summarizedCount,
      uploadedCount,
      uniqueSpeakers: speakerSet.size,
      actionItemsCount,
    };
  }, [meetingsList]);

  const filteredRecentMeetings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const base = q
      ? meetingsList.filter(
          (m) =>
            m.title?.toLowerCase().includes(q) ||
            (m.detected_speakers || []).some((s) =>
              s.toLowerCase().includes(q)
            )
        )
      : meetingsList;
    return base.slice(0, 6);
  }, [meetingsList, searchQuery]);

  const recentActionItems = useMemo(() => {
    const items = [];
    for (const m of meetingsList) {
      if (m.summary?.action_items?.length) {
        for (const item of m.summary.action_items) {
          items.push({
            meetingId: m.id,
            meetingTitle: m.title,
            task: item.task,
            owner: item.owner,
            deadline: item.deadline,
          });
          if (items.length >= 4) return items;
        }
      }
    }
    return items;
  }, [meetingsList]);

  return (
    <div className="w-full space-y-6">
      {/* Studio Command Header Card */}
      <div className="liquid-glass relative overflow-hidden rounded-3xl border border-indigo-500/20 bg-[#12121C]/90 p-5 sm:p-6">
        <div className="pointer-events-none absolute -top-24 left-1/3 h-44 w-80 -translate-x-1/2 rounded-full bg-indigo-500/20 blur-3xl" />

        <div className="relative z-10 flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div>
            <div className="flex items-center gap-2">
              <span
                className={`h-2 w-2 rounded-full ${
                  activeMeeting
                    ? "bg-rose-500 animate-ping"
                    : "bg-emerald-400 shadow-[0_0_8px_#34d399]"
                }`}
              />
              <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-indigo-300">
                Workspace Command Center
              </span>
            </div>
            <h1 className="mt-1.5 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
              MeetMind AI Dashboard
            </h1>
            <p className="mt-1 text-xs text-slate-400 sm:text-sm">
              Monitor live studio sessions, uploaded media, speaker analytics, and executive summaries.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              to="/record"
              className="group inline-flex min-h-[44px] items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 via-purple-600 to-indigo-600 bg-[length:200%_auto] px-5 py-2.5 text-xs font-bold text-white shadow-lg shadow-indigo-600/30 transition-all duration-300 hover:bg-right hover:shadow-indigo-500/40 active:scale-[0.99] sm:text-sm"
            >
              {activeMeeting ? (
                <Radio className="h-4 w-4 animate-pulse text-rose-200" />
              ) : (
                <Mic className="h-4 w-4" />
              )}
              {activeMeeting ? "Resume Live Studio" : "Capture / Upload"}
            </Link>

            <Link
              to="/meetings"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-2xl border border-white/10 bg-slate-950/80 px-4 py-2.5 text-xs font-semibold text-slate-200 transition hover:border-indigo-500/40 hover:bg-slate-900 hover:text-white sm:text-sm"
            >
              <FolderOpen className="h-4 w-4 text-indigo-400" />
              All Meetings
            </Link>
          </div>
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
          accent="indigo"
        />
        <StatCard
          label="Processed Audio"
          value={formatDuration(stats.totalSeconds)}
          subtext="Cumulative studio duration"
          icon={Clock}
          accent="purple"
        />
        <StatCard
          label="AI Summaries"
          value={stats.summarizedCount}
          subtext={`${stats.actionItemsCount} action item(s) extracted`}
          icon={Sparkles}
          accent="emerald"
        />
        <StatCard
          label="Detected Speakers"
          value={stats.uniqueSpeakers}
          subtext={`Across ${stats.totalMeetings} session(s) • API ${backendStatus}`}
          icon={Users}
          accent="sky"
        />
      </div>

      {/* Main Content Split: Recent Meetings (8 cols) + Action Items & Quick Tools (4 cols) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Recent Meetings Panel */}
        <div className="liquid-glass relative overflow-hidden rounded-3xl border border-indigo-500/20 bg-[#12121C]/90 p-5 sm:p-6 lg:col-span-8">
          <div className="mb-4 flex flex-col justify-between gap-3 border-b border-white/10 pb-4 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-indigo-400" />
              <h2 className="text-sm font-bold uppercase tracking-wider text-white">
                Recent Sessions
              </h2>
            </div>

            <div className="flex items-center gap-2.5">
              <div className="relative flex-1 sm:w-52">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter title or speaker..."
                  className="min-h-[34px] w-full rounded-xl border border-white/10 bg-slate-950/90 pl-8 pr-3 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <Link
                to="/meetings"
                className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-indigo-500/25 bg-indigo-500/10 px-3 py-1.5 text-xs font-semibold text-indigo-300 transition hover:bg-indigo-500/20"
              >
                View all <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          {meetingsLoading && meetingsList.length === 0 ? (
            <div className="space-y-3 py-4">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-16 animate-pulse rounded-2xl border border-white/5 bg-slate-950/60"
                />
              ))}
            </div>
          ) : filteredRecentMeetings.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-indigo-500/25 bg-slate-950/60 p-8 text-center">
              <p className="text-sm font-semibold text-white">
                {searchQuery
                  ? "No matching sessions found"
                  : "No meetings recorded yet"}
              </p>
              <p className="mt-1 text-xs text-slate-400">
                {searchQuery
                  ? "Try clearing your search filter."
                  : "Launch Live Studio to capture audio or import an MP3, WAV, M4A, MP4, or WEBM file."}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredRecentMeetings.map((m) => (
                <Link
                  key={m.id}
                  to={`/meetings/${m.id}`}
                  className="group flex flex-col justify-between gap-3 rounded-2xl border border-white/10 bg-slate-950/70 p-3.5 transition-all hover:border-indigo-500/45 hover:bg-slate-900/90 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-bold text-white group-hover:text-indigo-200">
                        {m.title}
                      </span>
                      <span className="rounded-md border border-indigo-500/30 bg-indigo-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-indigo-300">
                        {m.status}
                      </span>
                      {m.source_type === "upload" && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-purple-400/30 bg-purple-400/10 px-2 py-0.5 text-[10px] font-medium text-purple-300">
                          <Upload className="h-3 w-3" /> Upload
                        </span>
                      )}
                      {m.summary && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                          <CheckCircle2 className="h-3 w-3" /> Summary
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-slate-400">
                      {formatDate(m.created_at)} •{" "}
                      {formatDuration(m.duration_seconds)} •{" "}
                      {(m.detected_speakers || []).length} speaker(s)
                    </p>
                  </div>

                  <span className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-indigo-400 transition-transform group-hover:translate-x-0.5 group-hover:text-indigo-300">
                    Open <ArrowRight className="h-3.5 w-3.5" />
                  </span>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Right Side: Action Items & Quick Launch */}
        <div className="flex flex-col gap-5 lg:col-span-4">
          <div className="liquid-glass flex-1 rounded-3xl border border-indigo-500/20 bg-[#12121C]/90 p-5">
            <div className="mb-3.5 flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <ListChecks className="h-4 w-4 text-emerald-400" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-white">
                  Recent Action Items
                </h2>
              </div>
              <Link
                to="/calendar"
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-300 hover:underline"
              >
                <Calendar className="h-3 w-3" /> Calendar
              </Link>
            </div>

            {recentActionItems.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-slate-950/70 p-4 text-center">
                <p className="text-xs font-medium text-slate-300">
                  No action items yet
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  Generate an AI Summary on any recorded meeting to see extracted tasks here.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {recentActionItems.map((item, idx) => (
                  <Link
                    key={idx}
                    to={`/meetings/${item.meetingId}`}
                    className="block rounded-2xl border border-white/10 bg-slate-950/75 p-3 transition hover:border-indigo-500/40"
                  >
                    <p className="line-clamp-2 text-xs font-semibold text-white">
                      {item.task}
                    </p>
                    <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-400">
                      <span className="truncate font-medium text-indigo-300">
                        {item.owner || "Unassigned"}
                      </span>
                      <span className="font-mono">{item.deadline || "TBD"}</span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function StatCard({ label, value, subtext, icon: Icon, accent = "indigo" }) {
  const accentStyles = {
    indigo: "border-indigo-500/25 bg-indigo-500/15 text-indigo-300",
    purple: "border-purple-500/25 bg-purple-500/15 text-purple-300",
    emerald: "border-emerald-500/25 bg-emerald-500/15 text-emerald-300",
    sky: "border-sky-500/25 bg-sky-500/15 text-sky-300",
  };

  return (
    <div className="liquid-glass rounded-3xl border border-indigo-500/20 bg-[#12121C]/90 p-5 transition hover:border-indigo-500/40">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
          {label}
        </span>
        <div
          className={`flex h-9 w-9 items-center justify-center rounded-xl border ${accentStyles[accent]}`}
        >
          <Icon className="h-4 w-4" />
        </div>
      </div>
      <div className="mt-3 font-mono text-2xl font-extrabold text-white">
        {value}
      </div>
      <p className="mt-1 text-xs text-slate-400">{subtext}</p>
    </div>
  );
}