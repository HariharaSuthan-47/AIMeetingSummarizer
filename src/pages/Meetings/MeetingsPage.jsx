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
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Saved Meetings</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Review transcripts, rename speakers, generate AI summaries, and download reports.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => fetchMeetings(search, true).catch((err) => setError(err.message))}
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-slate-300/80 bg-white/80 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900/80 dark:text-slate-200 dark:hover:bg-slate-800"
            title="Refresh list"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${meetingsLoading ? "animate-spin" : ""}`} />
            Refresh
          </button>

          <Link
            to="/"
            className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-600/25 hover:bg-indigo-500"
          >
            <Plus className="h-4 w-4" />
            New / Upload
          </Link>
        </div>
      </div>

      {/* Search & Filter Controls */}
      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <form onSubmit={handleSearch} className="flex flex-1 gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search meetings by title..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-slate-300/80 bg-white/80 py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900/70 dark:text-white dark:placeholder-slate-500"
            />
          </div>
          <button
            type="submit"
            className="min-h-[42px] shrink-0 rounded-xl border border-slate-300/80 bg-slate-100 px-4 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            Search
          </button>
        </form>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter meetings"
          className="min-h-[42px] rounded-xl border border-slate-300/80 bg-white/80 px-3.5 py-2.5 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-200"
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

      {error && (
        <div className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-700 dark:text-rose-200">
          {error}
        </div>
      )}

      {meetingsLoading && meetingsList.length === 0 ? (
        <div className="mt-12 text-center text-sm text-slate-500">Loading meetings...</div>
      ) : filteredMeetings.length === 0 ? (
        <div className="liquid-glass mt-10 rounded-2xl p-10 text-center">
          <p className="text-base font-medium text-slate-700 dark:text-slate-300">
            No matching meetings found
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Start a live recording session, upload an audio/video file, or adjust your search filter.
          </p>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredMeetings.map((m) => (
            <Link
              key={m.id}
              to={`/meetings/${m.id}`}
              className="liquid-glass group flex flex-col justify-between rounded-2xl p-5 transition hover:-translate-y-0.5 hover:border-indigo-500/50"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-md border border-indigo-500/30 bg-indigo-500/15 px-2 py-0.5 text-xs font-medium text-indigo-700 dark:text-indigo-300">
                      {m.status}
                    </span>
                    {m.source_type === "upload" && (
                      <span className="inline-flex items-center gap-1 rounded-md border border-purple-500/30 bg-purple-500/15 px-2 py-0.5 text-xs font-medium text-purple-700 dark:text-purple-300">
                        <Upload className="h-3 w-3" />
                        Upload
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={(e) => handleDelete(e, m.id)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-500"
                    title="Delete meeting"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                <h3 className="mt-3 line-clamp-1 text-lg font-semibold text-slate-900 group-hover:text-indigo-600 dark:text-white dark:group-hover:text-indigo-300">
                  {m.title}
                </h3>

                <div className="mt-3 space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
                  <div className="flex items-center gap-2">
                    <Calendar className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <span className="truncate">{formatDate(m.created_at)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Clock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <span>{formatDuration(m.duration_seconds)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Users className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <span>{(m.detected_speakers || []).length} speaker(s)</span>
                  </div>
                </div>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-slate-200/70 pt-3 text-xs font-semibold text-indigo-600 dark:border-slate-800/80 dark:text-indigo-400">
                <span>{m.summary ? "View Summary & Reports" : "Open Transcript"}</span>
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}