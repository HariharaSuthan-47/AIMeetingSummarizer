import React, { useEffect, useMemo, useState } from "react";
import {
  Calendar as CalendarIcon,
  Plus,
  Trash2,
  Clock,
  CheckCircle2,
  Bell,
  Video,
  Loader2,
  Search,
  AlertCircle,
  Sparkles,
  RefreshCw,
} from "lucide-react";
import { calendarService } from "../../services/calendarService";

const EVENT_TYPE_META = {
  meeting: {
    label: "Meeting",
    icon: Video,
    badge: "border-indigo-500/35 bg-indigo-500/15 text-indigo-300",
    activeBtn:
      "border-indigo-500 bg-indigo-500/20 text-white shadow-sm shadow-indigo-500/20",
    dateBox: "border-indigo-500/30 bg-indigo-500/15 text-indigo-300",
  },
  action_item: {
    label: "Action Item",
    icon: CheckCircle2,
    badge: "border-emerald-500/35 bg-emerald-500/15 text-emerald-300",
    activeBtn:
      "border-emerald-500 bg-emerald-500/20 text-white shadow-sm shadow-emerald-500/20",
    dateBox: "border-emerald-500/30 bg-emerald-500/15 text-emerald-300",
  },
  reminder: {
    label: "Reminder",
    icon: Bell,
    badge: "border-amber-500/35 bg-amber-500/15 text-amber-300",
    activeBtn:
      "border-amber-500 bg-amber-500/20 text-white shadow-sm shadow-amber-500/20",
    dateBox: "border-amber-500/30 bg-amber-500/15 text-amber-300",
  },
};

function toLocalInputValue(dateObj) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${dateObj.getFullYear()}-${pad(dateObj.getMonth() + 1)}-${pad(
    dateObj.getDate()
  )}T${pad(dateObj.getHours())}:${pad(dateObj.getMinutes())}`;
}

export default function CalendarPage() {
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [eventType, setEventType] = useState("meeting");

  const [filterType, setFilterType] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  const fetchEvents = async () => {
    try {
      setLoading(true);
      setError("");
      const res = await calendarService.listEvents();
      setEvents(res?.events || []);
    } catch (err) {
      setError(err.message || "Failed to load calendar events.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchEvents();
  }, []);

  const applyQuickTime = (mode) => {
    const now = new Date();
    if (mode === "in1h") {
      const start = new Date(now.getTime() + 60 * 60 * 1000);
      start.setMinutes(0, 0, 0);
      const end = new Date(start.getTime() + 45 * 60 * 1000);
      setStartTime(toLocalInputValue(start));
      setEndTime(toLocalInputValue(end));
    } else if (mode === "tomorrow10") {
      const start = new Date(now);
      start.setDate(start.getDate() + 1);
      start.setHours(10, 0, 0, 0);
      const end = new Date(start.getTime() + 60 * 60 * 1000);
      setStartTime(toLocalInputValue(start));
      setEndTime(toLocalInputValue(end));
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!title.trim() || !startTime) return;

    try {
      setSubmitting(true);
      setError("");
      await calendarService.createEvent({
        user_id: "default",
        title: title.trim(),
        description: description.trim() || null,
        start_time: new Date(startTime).toISOString(),
        end_time: endTime ? new Date(endTime).toISOString() : null,
        event_type: eventType,
      });
      setTitle("");
      setDescription("");
      setStartTime("");
      setEndTime("");
      setEventType("meeting");
      await fetchEvents();
    } catch (err) {
      setError(err.message || "Could not save event.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (eventId) => {
    try {
      await calendarService.deleteEvent(eventId);
      setEvents((prev) => prev.filter((item) => item.id !== eventId));
    } catch (err) {
      setError(err.message || "Failed to delete event.");
    }
  };

  const stats = useMemo(() => {
    return {
      total: events.length,
      meetings: events.filter((e) => e.event_type === "meeting").length,
      actions: events.filter((e) => e.event_type === "action_item").length,
      reminders: events.filter((e) => e.event_type === "reminder").length,
    };
  }, [events]);

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return events
      .filter((ev) => {
        if (filterType !== "ALL" && ev.event_type !== filterType) return false;
        if (q) {
          return (
            ev.title?.toLowerCase().includes(q) ||
            ev.description?.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => new Date(a.start_time) - new Date(b.start_time));
  }, [events, filterType, searchQuery]);

  const formatTimeRange = (startIso, endIso) => {
    if (!startIso) return "";
    const start = new Date(startIso);
    const datePart = start.toLocaleDateString([], {
      weekday: "short",
      month: "short",
      day: "numeric",
    });
    const startPart = start.toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
    if (!endIso) return `${datePart} • ${startPart}`;
    const endPart = new Date(endIso).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
    return `${datePart} • ${startPart} – ${endPart}`;
  };

  const getMonthDay = (isoString) => {
    if (!isoString) return { month: "TBD", day: "--" };
    const d = new Date(isoString);
    return {
      month: d.toLocaleDateString([], { month: "short" }).toUpperCase(),
      day: String(d.getDate()).padStart(2, "0"),
    };
  };

  return (
    <div className="grid w-full grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
      {/* Left Floating Console Card — Matches Sidebar Height & Floating Radius */}
      <form
        onSubmit={handleCreate}
        className="liquid-glass relative flex flex-col justify-between overflow-y-auto rounded-3xl border border-indigo-500/20 bg-[#12121C]/90 p-5 shadow-2xl shadow-black/50 backdrop-blur-2xl lg:sticky lg:top-3.5 lg:col-span-5 lg:h-[calc(100vh-3rem)]"
      >
        <div className="pointer-events-none absolute -top-20 left-1/2 h-36 w-64 -translate-x-1/2 rounded-full bg-indigo-500/20 blur-3xl" />

        <div className="relative z-10 space-y-3.5">
          {/* Top Console Header */}
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-indigo-400" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-white">
                Schedule New Event
              </h2>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => applyQuickTime("in1h")}
                className="rounded-lg border border-white/10 bg-slate-950/80 px-2 py-1 text-[10px] font-semibold text-slate-300 transition hover:border-indigo-500/40 hover:text-indigo-300"
              >
                +1 Hr
              </button>
              <button
                type="button"
                onClick={() => applyQuickTime("tomorrow10")}
                className="rounded-lg border border-white/10 bg-slate-950/80 px-2 py-1 text-[10px] font-semibold text-slate-300 transition hover:border-indigo-500/40 hover:text-indigo-300"
              >
                Tmrw 10AM
              </button>
            </div>
          </div>

          {/* Event Category Selector Pills */}
          <div>
            <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Event Category
            </label>
            <div className="grid grid-cols-3 gap-2">
              {Object.entries(EVENT_TYPE_META).map(([key, meta]) => {
                const TypeIcon = meta.icon;
                const isSelected = eventType === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setEventType(key)}
                    className={`flex flex-col items-center justify-center gap-1 rounded-2xl border px-2 py-2 text-[11px] font-bold transition ${
                      isSelected
                        ? meta.activeBtn
                        : "border-white/10 bg-slate-950/80 text-slate-400 hover:border-white/20 hover:text-slate-200"
                    }`}
                  >
                    <TypeIcon className="h-3.5 w-3.5" />
                    <span>{meta.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Event Title */}
          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Event Title *
            </label>
            <input
              type="text"
              required
              placeholder="e.g., Sprint Planning / Submit Report"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-2xl border border-white/10 bg-slate-950/90 px-3.5 py-2 text-xs text-white placeholder-slate-500 transition focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 sm:text-sm"
            />
          </div>

          {/* Start & End Date Time */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Start Date & Time *
              </label>
              <input
                type="datetime-local"
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full rounded-2xl border border-white/10 bg-slate-950/90 px-3 py-2 text-xs text-white transition focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 [color-scheme:dark]"
              />
            </div>

            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                End Time (Optional)
              </label>
              <input
                type="datetime-local"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="w-full rounded-2xl border border-white/10 bg-slate-950/90 px-3 py-2 text-xs text-white transition focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 [color-scheme:dark]"
              />
            </div>
          </div>

          {/* Compact Agenda / Notes */}
          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Agenda / Notes
            </label>
            <textarea
              rows={2}
              placeholder="Meeting link, agenda topics, or deliverable notes..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full resize-none rounded-2xl border border-white/10 bg-slate-950/90 px-3.5 py-2 text-xs text-white placeholder-slate-500 transition focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>
        </div>

        {/* Bottom Submit CTA pinned inside Floating Card */}
        <div className="relative z-10 mt-4 pt-2">
          <button
            type="submit"
            disabled={submitting}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 via-purple-600 to-indigo-600 bg-[length:200%_auto] px-5 py-2.5 text-xs font-bold text-white shadow-lg shadow-indigo-600/30 transition-all duration-300 hover:bg-right hover:shadow-indigo-500/40 disabled:opacity-60 sm:text-sm"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Plus className="h-4 w-4" />
            )}
            <span>{submitting ? "Saving Event..." : "Add to Calendar"}</span>
          </button>
        </div>
      </form>

      {/* Right Floating Timeline Card — Matches Left Console Height & Scrolls Internally */}
      <div className="liquid-glass flex flex-col rounded-3xl border border-indigo-500/20 bg-[#12121C]/90 p-5 shadow-2xl shadow-black/50 backdrop-blur-2xl lg:col-span-7 lg:h-[calc(100vh-3rem)]">
        {/* Top Header + KPI Pills */}
        <div className="flex flex-col justify-between gap-3 border-b border-white/10 pb-4 sm:flex-row sm:items-center">
          <div>
            <div className="flex items-center gap-2">
              <CalendarIcon className="h-3.5 w-3.5 text-indigo-400" />
              <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-indigo-300">
                Schedule & Deadlines
              </span>
            </div>
            <h1 className="mt-1 text-xl font-extrabold tracking-tight text-white">
              Scheduled Timeline ({filteredEvents.length})
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-xl border border-indigo-500/30 bg-indigo-500/15 px-2.5 py-1 text-[11px] font-bold text-indigo-300">
              <Video className="h-3 w-3" />
              {stats.meetings}
            </span>
            <span className="inline-flex items-center gap-1 rounded-xl border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-300">
              <CheckCircle2 className="h-3 w-3" />
              {stats.actions}
            </span>
            <span className="inline-flex items-center gap-1 rounded-xl border border-amber-500/30 bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-300">
              <Bell className="h-3 w-3" />
              {stats.reminders}
            </span>
            <button
              type="button"
              onClick={fetchEvents}
              title="Refresh schedule"
              className="inline-flex h-7 w-7 items-center justify-center rounded-xl border border-white/10 bg-slate-950/80 text-slate-300 transition hover:border-indigo-500/40 hover:text-white"
            >
              <RefreshCw
                className={`h-3 w-3 ${loading ? "animate-spin" : ""}`}
              />
            </button>
          </div>
        </div>

        {/* Filter Pills + Search */}
        <div className="mt-3.5 flex flex-col justify-between gap-2.5 sm:flex-row sm:items-center">
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: "ALL", label: "All" },
              { id: "meeting", label: "Meetings" },
              { id: "action_item", label: "Deadlines" },
              { id: "reminder", label: "Reminders" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterType(tab.id)}
                className={`rounded-xl px-2.5 py-1 text-xs font-semibold transition ${
                  filterType === tab.id
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "border border-white/10 bg-slate-950/70 text-slate-400 hover:text-white"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-48">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search schedule..."
              className="min-h-[34px] w-full rounded-xl border border-white/10 bg-slate-950/90 pl-8 pr-3 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>

        {error && (
          <div className="mt-3 flex items-center gap-2 rounded-2xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs font-medium text-rose-200">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        {/* Scrollable Events List Inside Floating Container */}
        <div className="mt-4 flex-1 overflow-y-auto pr-1">
          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-20 animate-pulse rounded-2xl border border-white/5 bg-slate-950/60"
                />
              ))}
            </div>
          ) : filteredEvents.length === 0 ? (
            <div className="flex h-full min-h-[240px] flex-col items-center justify-center rounded-2xl border border-dashed border-indigo-500/25 bg-slate-950/60 p-8 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-indigo-500/25 bg-indigo-500/10 text-indigo-300">
                <CalendarIcon className="h-6 w-6" />
              </div>
              <p className="mt-4 text-sm font-bold text-white">
                {searchQuery || filterType !== "ALL"
                  ? "No matching events found"
                  : "No calendar events scheduled yet"}
              </p>
              <p className="mt-1 max-w-xs text-xs text-slate-400">
                {searchQuery || filterType !== "ALL"
                  ? "Try switching the filter tab or clearing search."
                  : "Schedule a meeting or action-item deadline on the left floating console."}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredEvents.map((ev) => {
                const meta =
                  EVENT_TYPE_META[ev.event_type] || EVENT_TYPE_META.meeting;
                const TypeIcon = meta.icon;
                const { month, day } = getMonthDay(ev.start_time);
                const isPast =
                  ev.start_time && new Date(ev.start_time) < new Date();

                return (
                  <div
                    key={ev.id}
                    className="group flex items-start justify-between gap-3.5 rounded-2xl border border-white/10 bg-slate-950/75 p-4 transition-all hover:border-indigo-500/45 hover:bg-slate-900/90"
                  >
                    <div className="flex min-w-0 items-start gap-3.5">
                      {/* Date Badge */}
                      <div
                        className={`flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-2xl border ${meta.dateBox}`}
                      >
                        <span className="text-[9px] font-extrabold tracking-wider">
                          {month}
                        </span>
                        <span className="font-mono text-base font-extrabold leading-tight">
                          {day}
                        </span>
                      </div>

                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold ${meta.badge}`}
                          >
                            <TypeIcon className="h-3 w-3" />
                            {meta.label}
                          </span>
                          {isPast && (
                            <span className="rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] font-medium text-slate-400">
                              Past
                            </span>
                          )}
                        </div>

                        <h3 className="truncate text-sm font-bold text-white sm:text-base">
                          {ev.title}
                        </h3>

                        {ev.description && (
                          <p className="line-clamp-2 text-xs text-slate-400">
                            {ev.description}
                          </p>
                        )}

                        <div className="flex items-center gap-1.5 pt-0.5 font-mono text-[11px] text-indigo-300/90">
                          <Clock className="h-3 w-3 text-indigo-400" />
                          <span>
                            {formatTimeRange(ev.start_time, ev.end_time)}
                          </span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleDelete(ev.id)}
                      title="Delete event"
                      className="shrink-0 rounded-xl border border-transparent p-2 text-slate-500 transition hover:border-rose-500/30 hover:bg-rose-500/15 hover:text-rose-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}