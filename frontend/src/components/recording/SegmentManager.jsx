import React, { useState } from "react";
import {
  Bookmark,
  Scissors,
  RefreshCw,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Clock,
} from "lucide-react";

export default function SegmentManager({
  elapsedSeconds,
  chunks = [],
  bookmarks = [],
  selectedSegmentIds = [],
  onAddBookmark,
  onRetryChunk,
  onConfirmTrim,
  onClearSelection,
}) {
  const [noteText, setNoteText] = useState("");
  const [showTrimReview, setShowTrimReview] = useState(false);

  const handleBookmark = (type, defaultLabel) => {
    onAddBookmark({
      timestamp: elapsedSeconds,
      label: noteText.trim() || defaultLabel,
      note: noteText.trim(),
      segmentType: type,
    });
    setNoteText("");
  };

  return (
    <div className="liquid-glass space-y-4 rounded-2xl p-5">
      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
        Chunk Pipeline & Segment Controls
      </h3>

      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          type="text"
          value={noteText}
          onChange={(e) => setNoteText(e.target.value)}
          placeholder="Topic label at current timestamp..."
          className="min-h-[38px] flex-1 rounded-xl border border-slate-300/80 bg-white/90 px-3 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950/90 dark:text-white"
        />
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => handleBookmark("bookmark", "Important Moment")}
            className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-500/15 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-500/25 dark:text-indigo-300 sm:flex-none"
          >
            <Bookmark size={13} /> Mark
          </button>
          <button
            type="button"
            onClick={() => handleBookmark("split", "Topic Segment Split")}
            className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-200/70 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 sm:flex-none"
          >
            <Scissors size={13} /> Split
          </button>
        </div>
      </div>

      {bookmarks.length > 0 && (
        <div>
          <p className="mb-1.5 text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
            Marked Segments ({bookmarks.length})
          </p>
          <div className="flex flex-wrap gap-1.5">
            {bookmarks.map((bm) => (
              <span
                key={bm.id}
                className="inline-flex items-center gap-1 rounded-md border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 text-[11px] text-indigo-700 dark:text-indigo-200"
              >
                <Clock size={11} /> {Math.floor(bm.timestamp)}s — {bm.label}
              </span>
            ))}
          </div>
        </div>
      )}

      <div>
        <p className="mb-1.5 text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
          Audio Chunk Pipeline ({chunks.length} chunks)
        </p>
        {chunks.length === 0 ? (
          <p className="text-xs text-slate-500">
            Chunks appear automatically every 5 seconds during active recording.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {chunks.map((chunk) => (
              <div
                key={chunk.chunk_index}
                className="flex items-center justify-between rounded-lg border border-slate-200/80 bg-white/50 px-2.5 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-950/50"
              >
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  #{chunk.chunk_index + 1} ({Math.round(chunk.start_offset || 0)}s)
                </span>
                {chunk.status === "completed" && (
                  <CheckCircle2 size={14} className="text-emerald-500" />
                )}
                {chunk.status === "processing" && (
                  <RefreshCw size={14} className="animate-spin text-indigo-500" />
                )}
                {chunk.status === "failed" && (
                  <button
                    type="button"
                    onClick={() => onRetryChunk(chunk.chunk_index)}
                    title={chunk.error_message || "Retry failed chunk"}
                    className="inline-flex items-center gap-1 font-semibold text-rose-500 hover:underline"
                  >
                    <AlertTriangle size={14} /> Retry
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {selectedSegmentIds.length > 0 && (
        <div className="rounded-xl border border-amber-400/50 bg-amber-500/10 p-3">
          {!showTrimReview ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-amber-800 dark:text-amber-200">
                {selectedSegmentIds.length} segment(s) selected for removal.
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={onClearSelection}
                  className="text-xs text-slate-600 underline dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => setShowTrimReview(true)}
                  className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-1 text-xs font-semibold text-white"
                >
                  <Trash2 size={12} /> Review Trim
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-amber-800 dark:text-amber-200">
                Confirm Removal: Removes {selectedSegmentIds.length} segment(s) while keeping original audio intact.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onConfirmTrim(selectedSegmentIds);
                    setShowTrimReview(false);
                  }}
                  className="rounded-lg bg-rose-600 px-3 py-1 text-xs font-semibold text-white"
                >
                  Confirm & Remove
                </button>
                <button
                  type="button"
                  onClick={() => setShowTrimReview(false)}
                  className="rounded-lg border border-slate-300 px-3 py-1 text-xs dark:border-slate-700"
                >
                  Back
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
