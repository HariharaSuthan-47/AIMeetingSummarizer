import React, { useEffect, useState } from "react";
import {
  Calendar as CalendarIcon,
  Plus,
  Trash2,
  Clock,
  Tag,
  CheckCircle2,
  Bell,
  Video,
  Loader2,
} from "lucide-react";
import { calendarService } from "../../services/calendarService";

const EVENT_TYPE_META = {
  meeting: {
    label: "Meeting",
    icon: Video,
    badge:
      "border-indigo-500/30 bg-indigo-500/15 text-indigo-600 dark:text-indigo-300",
  },
  action_item: {
    label: "Action Item",
    icon: CheckCircle2,
    badge:
      "border-emerald-500/30 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300",
  },
  reminder: {
    label: "Reminder",
    icon: Bell,
    badge:
      "border-amber-500/30 bg-amber-500/15 text-amber-600 dark:text-amber-300",
  },
};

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

  const formatDateTime = (isoString) => {
    if (!isoString) return "";
    return new Date(isoString).toLocaleString([], {
      dateStyle: "medium",
      timeStyle: "short",
    });
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 pb-24 sm:px-6 md:pb-10">
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            <CalendarIcon className="h-6 w-6 text-indigo-500" />
            <span>Meeting Calendar & Deadlines</span>
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Schedule upcoming meetings, track action-item deadlines, and manage reminders.
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Left: Add Event Form */}
        <form
          onSubmit={handleCreate}
          className="h-fit space-y-4 rounded-2xl border border-slate-200/80 bg-white/80 p-5 shadow-sm backdrop-blur-xl dark:border-slate-800 dark:bg-slate-900/75"
        >
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
            <Plus className="h-4 w-4 text-indigo-500" />
            <span>Schedule New Event</span>
          </h2>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Event Title *
            </label>
            <input
              type="text"
              required
              placeholder="e.g., Sprint Planning / Submit Report"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Event Type
            </label>
            <select
              value={eventType}
              onChange={(e) => setEventType(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              <option value="meeting">Meeting</option>
              <option value="action_item">Action Item Deadline</option>
              <option value="reminder">Reminder</option>
            </select>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Start Date & Time *
              </label>
              <input
                type="datetime-local"
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                End Date & Time (Optional)
              </label>
              <input
                type="datetime-local"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Notes / Description
            </label>
            <textarea
              rows={3}
              placeholder="Agenda, meeting link, or task details..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-indigo-600/25 transition hover:bg-indigo-500 disabled:opacity-60"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Plus className="h-4 w-4" />
            )}
            <span>{submitting ? "Saving..." : "Add to Calendar"}</span>
          </button>
        </form>

        {/* Right: Upcoming Events List */}
        <div className="space-y-4 lg:col-span-2">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Scheduled Events ({events.length})
            </h2>
          </div>

          {loading ? (
            <div className="flex items-center justify-center rounded-2xl border border-slate-200/80 bg-white/60 p-12 dark:border-slate-800 dark:bg-slate-900/50">
              <Loader2 className="h-6 w-6 animate-spin text-indigo-500" />
            </div>
          ) : events.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white/50 p-10 text-center dark:border-slate-800 dark:bg-slate-900/40">
              <CalendarIcon className="mx-auto h-10 w-10 text-slate-400" />
              <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-300">
                No calendar events scheduled yet
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Add a meeting or deadline on the left to sync with Supabase.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {events.map((ev) => {
                const meta = EVENT_TYPE_META[ev.event_type] || EVENT_TYPE_META.meeting;
                const TypeIcon = meta.icon;
                return (
                  <div
                    key={ev.id}
                    className="flex items-start justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white/80 p-4 shadow-sm backdrop-blur-xl transition hover:border-indigo-500/40 dark:border-slate-800 dark:bg-slate-900/75"
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${meta.badge}`}
                        >
                          <TypeIcon className="h-3 w-3" />
                          {meta.label}
                        </span>
                        <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                          {ev.title}
                        </h3>
                      </div>

                      {ev.description && (
                        <p className="text-sm text-slate-600 dark:text-slate-400">
                          {ev.description}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-slate-500 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 text-indigo-500" />
                          {formatDateTime(ev.start_time)}
                          {ev.end_time ? ` — ${formatDateTime(ev.end_time)}` : ""}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleDelete(ev.id)}
                      title="Delete event"
                      className="rounded-xl p-2 text-slate-400 transition hover:bg-rose-500/10 hover:text-rose-500"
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