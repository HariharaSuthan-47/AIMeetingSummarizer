import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Search,
  Trash2,
  Clock,
  Users,
  ArrowRight,
  Plus,
  Calendar,
  RefreshCw,
  Upload,
  CheckCircle2,
  FolderOpen,
  Mic,
  AlertCircle,
} from "lucide-react";
import { useMeetingContext } from "../../context/MeetingContext";
import { formatDate, formatDuration } from "../../utils/formatters";

export default function MeetingsPage() {
  const {
    meetingsList,
    meetingsLoading,
    meetingsSearchQuery,
    fetchMeetings,
    deleteMeetingById,
  } = useMeetingContext();

  const [search, setSearch] = useState(meetingsSearchQuery || "");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [error, setError] = useState("");

  useEffect(() => {
    fetchMeetings(meetingsSearchQuery).catch((err) => setError(err.message));
  }, [fetchMeetings, meetingsSearchQuery]);

  const handleSearch = async (e) => {
    e.preventDefault();
    setError("");
    try {
      await fetchMeetings(search, true);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDelete = async (e, meetingId) => {
    e.preventDefault();
    e.stopPropagation();
    if (!window.confirm("Delete this meeting and its audio/reports?")) return;
    try {
      await deleteMeetingById(meetingId);
    } catch (err) {
      setError(err.message);
    }
  };

  const filteredMeetings = useMemo(() => {
    if (statusFilter === "ALL") return meetingsList;
    if (statusFilter === "SUMMARIZED") {
      return meetingsList.filter((m) => Boolean(m.summary));
    }
    if (statusFilter === "UPLOADED") {
      return meetingsList.filter((m) => m.source_type === "upload");
    }
    return meetingsList.filter(
      (m) => (m.status || "").toLowerCase() === statusFilter.toLowerCase()
    );
  }, [meetingsList, statusFilter]);

  return (
    <div className="w-full min-w-0 max-w-full space-y-6 overflow-x-hidden pb-24 lg:pb-8">
      {/* Studio Header Card */}
      <div className="liquid-glass relative overflow-hidden rounded-3xl border border-indigo-500/20 bg-[#12121C]/90 p-5 sm:p-6">
        <div className="pointer-events-none absolute -top-24 left-1/3 h-44 w-80 -translate-x-1/2 rounded-full bg-indigo-500/20 blur-3xl" />

        <div className="relative z-10 flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <FolderOpen className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
              <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-indigo-300">
                Session Archive ({meetingsList.length})
              </span>
            </div>
            <h1 className="mt-1.5 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
              Saved Meetings
            </h1>
            <p className="mt-1 text-xs text-slate-400 sm:text-sm">
              Review transcripts, rename speakers, generate AI summaries, and export executive reports.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() =>
                fetchMeetings(search, true).catch((err) => setError(err.message))
              }
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-2xl border border-white/10 bg-slate-950/80 px-4 py-2 text-xs font-semibold text-slate-200 transition hover:border-indigo-500/40 hover:bg-slate-900 hover:text-white"
              title="Refresh list"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 text-indigo-400 ${
                  meetingsLoading ? "animate-spin" : ""
                }`}
              />
              Refresh
            </button>

            <Link
              to="/record"
              className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 via-purple-600 to-indigo-600 bg-[length:200%_auto] px-5 py-2 text-xs font-bold text-white shadow-lg shadow-indigo-600/30 transition-all duration-300 hover:bg-right hover:shadow-indigo-500/40 sm:text-sm"
            >
              <Plus className="h-4 w-4 shrink-0" />
              New / Upload
            </Link>
          </div>
        </div>

        {/* Search & Filter Bar */}
        <div className="relative z-10 mt-5 flex flex-col gap-3 border-t border-white/10 pt-5 md:flex-row">
          <form onSubmit={handleSearch} className="flex min-w-0 flex-1 gap-2">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                placeholder="Search meetings by title..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="min-h-[42px] w-full rounded-2xl border border-white/10 bg-slate-950/90 py-2.5 pl-10 pr-4 text-sm text-white placeholder-slate-500 transition focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
            <button
              type="submit"
              className="min-h-[42px] shrink-0 rounded-2xl border border-indigo-500/30 bg-indigo-500/15 px-4 py-2.5 text-xs font-bold text-indigo-200 transition hover:bg-indigo-500/25 sm:text-sm"
            >
              Search
            </button>
          </form>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter meetings"
            className="min-h-[42px] shrink-0 rounded-2xl border border-white/10 bg-slate-950/90 px-4 py-2.5 text-xs font-semibold text-slate-200 transition focus:border-indigo-500 focus:outline-none sm:text-sm"
          >
            <option value="ALL">All Meetings</option>
            <option value="SUMMARIZED">Summarized</option>
            <option value="UPLOADED">Uploaded Media</option>
            <option value="Completed">Completed</option>
            <option value="Processing">Processing</option>
            <option value="Recording">Recording</option>
            <option value="Failed">Failed</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs font-medium text-rose-200">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
          <span className="min-w-0 break-words">{error}</span>
        </div>
      )}

      {/* Meetings Grid */}
      {meetingsLoading && meetingsList.length === 0 ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div
              key={n}
              className="h-52 animate-pulse rounded-3xl border border-indigo-500/15 bg-[#12121C]/80"
            />
          ))}
        </div>
      ) : filteredMeetings.length === 0 ? (
        <div className="liquid-glass rounded-3xl border border-indigo-500/20 bg-[#12121C]/90 p-10 text-center sm:p-12">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-indigo-500/25 bg-indigo-500/10 text-indigo-300">
            <Mic className="h-6 w-6" />
          </div>
          <p className="mt-4 text-base font-bold text-white">
            No matching meetings found
          </p>
          <p className="mx-auto mt-1 max-w-md text-xs text-slate-400">
            Start a live recording session, upload an audio/video file, or adjust your search filter.
          </p>
          <Link
            to="/record"
            className="mt-5 inline-flex items-center gap-2 rounded-2xl bg-indigo-600 px-5 py-2.5 text-xs font-bold text-white shadow-lg shadow-indigo-600/25 transition hover:bg-indigo-500"
          >
            <Plus className="h-4 w-4" />
            Launch Live Studio
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredMeetings.map((m) => (
            <Link
              key={m.id}
              to={`/meetings/${m.id}`}
              className="liquid-glass group relative flex min-w-0 flex-col justify-between overflow-hidden rounded-3xl border border-indigo-500/20 bg-[#12121C]/90 p-5 transition-all hover:-translate-y-0.5 hover:border-indigo-500/50 hover:shadow-xl hover:shadow-indigo-950/30"
            >
              <div className="min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <span className="rounded-md border border-indigo-500/30 bg-indigo-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-indigo-300">
                      {m.status}
                    </span>
                    {m.source_type === "upload" && (
                      <span className="inline-flex items-center gap-1 rounded-md border border-purple-500/30 bg-purple-500/15 px-2 py-0.5 text-[10px] font-semibold text-purple-300">
                        <Upload className="h-3 w-3" />
                        Upload
                      </span>
                    )}
                    {m.summary && (
                      <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                        <CheckCircle2 className="h-3 w-3" />
                        Summary
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={(e) => handleDelete(e, m.id)}
                    className="shrink-0 rounded-xl border border-transparent p-1.5 text-slate-500 transition hover:border-rose-500/30 hover:bg-rose-500/15 hover:text-rose-400"
                    title="Delete meeting"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                <h3 className="mt-3.5 line-clamp-2 break-words text-base font-bold text-white transition group-hover:text-indigo-200">
                  {m.title}
                </h3>

                <div className="mt-3.5 space-y-2 rounded-2xl border border-white/5 bg-slate-950/60 p-3 text-xs text-slate-400">
                  <div className="flex min-w-0 items-center gap-2">
                    <Calendar className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
                    <span className="truncate">{formatDate(m.created_at)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Clock className="h-3.5 w-3.5 shrink-0 text-purple-400" />
                    <span className="font-mono">
                      {formatDuration(m.duration_seconds)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Users className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                    <span>{(m.detected_speakers || []).length} speaker(s)</span>
                  </div>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3.5 text-xs font-bold text-indigo-400 transition group-hover:text-indigo-300">
                <span>
                  {m.summary ? "View Summary & Reports" : "Open Transcript"}
                </span>
                <ArrowRight className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-1" />
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}