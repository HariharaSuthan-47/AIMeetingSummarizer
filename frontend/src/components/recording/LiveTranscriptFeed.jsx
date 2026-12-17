import React, { useEffect, useRef, useState } from "react";
import {
  Edit2,
  Check,
  X,
  Trash2,
  Users,
  Star,
  RotateCcw,
  CheckSquare,
  Square,
} from "lucide-react";
import { formatDuration, getSpeakerBadgeClass } from "../../utils/formatters";

export default function LiveTranscriptFeed({
  transcript = [],
  detectedSpeakers = [],
  onRenameSpeaker,
  onEditSegment,
  onTrimSegments,
  editable = true,
  autoScroll = true,
}) {
  const [editingSpeaker, setEditingSpeaker] = useState(null);
  const [newSpeakerName, setNewSpeakerName] = useState("");
  const [selectedIds, setSelectedIds] = useState([]);

  // Inline segment edit state
  const [editingSegId, setEditingSegId] = useState(null);
  const [draftText, setDraftText] = useState("");
  const [draftSpeaker, setDraftSpeaker] = useState("");
  const [savingSeg, setSavingSeg] = useState(false);

  const bottomRef = useRef(null);

  useEffect(() => {
    if (autoScroll) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [transcript.length, autoScroll]);

  const startRename = (speaker) => {
    setEditingSpeaker(speaker);
    setNewSpeakerName(speaker);
  };

  const submitRename = async () => {
    if (!editingSpeaker || !newSpeakerName.trim() || newSpeakerName.trim() === editingSpeaker) {
      setEditingSpeaker(null);
      return;
    }
    await onRenameSpeaker(editingSpeaker, newSpeakerName.trim());
    setEditingSpeaker(null);
  };

  const toggleSelect = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleTrimSelected = async () => {
    if (selectedIds.length === 0 || !onTrimSegments) return;
    await onTrimSegments(selectedIds);
    setSelectedIds([]);
  };

  const startEditSegment = (seg) => {
    setEditingSegId(seg.id);
    setDraftText(seg.text || "");
    setDraftSpeaker(seg.speaker || "Speaker 1");
  };

  const cancelEditSegment = () => {
    setEditingSegId(null);
    setDraftText("");
    setDraftSpeaker("");
  };

  const saveEditSegment = async (seg) => {
    if (!onEditSegment || !draftText.trim()) return;
    setSavingSeg(true);
    try {
      await onEditSegment(seg.id, {
        text: draftText.trim(),
        speaker: draftSpeaker.trim() || seg.speaker,
      });
      setEditingSegId(null);
    } finally {
      setSavingSeg(false);
    }
  };

  const handleRestoreOriginal = async (seg) => {
    if (!onEditSegment || !seg.original_text) return;
    setSavingSeg(true);
    try {
      await onEditSegment(seg.id, { text: seg.original_text });
      if (editingSegId === seg.id) {
        setDraftText(seg.original_text);
      }
    } finally {
      setSavingSeg(false);
    }
  };

  const handleToggleImportant = async (seg) => {
    if (!onEditSegment) return;
    await onEditSegment(seg.id, { isImportant: !seg.is_important });
  };

  return (
    <div className="liquid-glass flex h-full flex-col rounded-2xl">
      {/* Speaker Management Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 px-4 py-3 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <Users className="h-3.5 w-3.5 text-indigo-500" />
            Speakers ({detectedSpeakers.length}):
          </span>

          {detectedSpeakers.length === 0 && (
            <span className="text-xs text-slate-500">Waiting for speech...</span>
          )}

          {detectedSpeakers.map((spk) => (
            <div key={spk} className="flex items-center">
              {editingSpeaker === spk ? (
                <div className="flex items-center gap-1 rounded-lg border border-indigo-500 bg-white px-2 py-0.5 dark:bg-slate-950">
                  <input
                    type="text"
                    value={newSpeakerName}
                    onChange={(e) => setNewSpeakerName(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && submitRename()}
                    className="w-24 bg-transparent text-xs text-slate-900 focus:outline-none dark:text-white sm:w-28"
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={submitRename}
                    className="p-0.5 text-emerald-500 hover:text-emerald-400"
                    title="Save speaker name"
                  >
                    <Check className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingSpeaker(null)}
                    className="p-0.5 text-slate-400 hover:text-slate-200"
                    title="Cancel"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => editable && onRenameSpeaker && startRename(spk)}
                  title={editable ? "Click to rename speaker globally" : spk}
                  className={`flex min-h-[30px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition hover:brightness-110 ${getSpeakerBadgeClass(
                    spk,
                    detectedSpeakers
                  )}`}
                >
                  <span>{spk}</span>
                  {editable && onRenameSpeaker && <Edit2 className="h-3 w-3 opacity-70" />}
                </button>
              )}
            </div>
          ))}
        </div>

        {editable && selectedIds.length > 0 && (
          <button
            type="button"
            onClick={handleTrimSelected}
            className="flex min-h-[32px] items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-500/25 dark:text-rose-300"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Remove {selectedIds.length} selected
          </button>
        )}
      </div>

      {/* Transcript Stream */}
      <div className="max-h-[560px] flex-1 space-y-3 overflow-y-auto p-4">
        {transcript.length === 0 ? (
          <div className="flex h-64 flex-col items-center justify-center text-center text-slate-500">
            <p className="text-sm font-medium text-slate-600 dark:text-slate-400">
              No transcript segments yet
            </p>
            <p className="mt-1 max-w-sm text-xs">
              Start recording or upload an audio/video file. Speech is enhanced,
              diarized by speaker, and transcribed automatically.
            </p>
          </div>
        ) : (
          transcript.map((seg) => {
            const isSelected = selectedIds.includes(seg.id);
            const isEditing = editingSegId === seg.id;

            return (
              <div
                key={seg.id}
                className={`group rounded-xl border p-3.5 transition ${
                  isSelected
                    ? "border-rose-500/50 bg-rose-500/10"
                    : seg.is_important
                    ? "border-amber-500/50 bg-amber-500/5"
                    : "border-slate-200/80 bg-white/60 hover:border-slate-300 dark:border-slate-800/80 dark:bg-slate-950/50 dark:hover:border-slate-700"
                }`}
              >
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {editable && onTrimSegments && (
                      <button
                        type="button"
                        onClick={() => toggleSelect(seg.id)}
                        title={isSelected ? "Deselect segment" : "Select segment to trim"}
                        className="text-slate-400 hover:text-rose-500"
                      >
                        {isSelected ? (
                          <CheckSquare className="h-4 w-4 text-rose-500" />
                        ) : (
                          <Square className="h-4 w-4" />
                        )}
                      </button>
                    )}

                    {isEditing ? (
                      <select
                        value={draftSpeaker}
                        onChange={(e) => setDraftSpeaker(e.target.value)}
                        className="rounded-md border border-indigo-500/50 bg-white px-2 py-0.5 text-xs font-semibold text-slate-900 dark:bg-slate-900 dark:text-white"
                      >
                        {Array.from(new Set([...detectedSpeakers, seg.speaker])).map((spk) => (
                          <option key={spk} value={spk}>
                            {spk}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span
                        className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${getSpeakerBadgeClass(
                          seg.speaker,
                          detectedSpeakers
                        )}`}
                      >
                        {seg.speaker}
                      </span>
                    )}

                    {seg.is_edited && (
                      <span className="rounded-md border border-indigo-500/30 bg-indigo-500/10 px-1.5 py-0.5 text-[10px] font-medium text-indigo-600 dark:text-indigo-300">
                        Edited
                      </span>
                    )}

                    {seg.is_important && (
                      <span className="rounded-md border border-amber-500/30 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                        Key Point
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-slate-500">
                      {formatDuration(seg.start_time)} – {formatDuration(seg.end_time)}
                    </span>

                    {editable && onEditSegment && !isEditing && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleToggleImportant(seg)}
                          title={seg.is_important ? "Unmark important" : "Mark as important"}
                          className={`rounded p-1 transition ${
                            seg.is_important
                              ? "text-amber-500 hover:bg-amber-500/10"
                              : "text-slate-400 hover:bg-slate-200/60 hover:text-amber-500 dark:hover:bg-slate-800"
                          }`}
                        >
                          <Star
                            className="h-3.5 w-3.5"
                            fill={seg.is_important ? "currentColor" : "none"}
                          />
                        </button>

                        <button
                          type="button"
                          onClick={() => startEditSegment(seg)}
                          title="Edit transcript text or speaker"
                          className="rounded p-1 text-slate-400 transition hover:bg-slate-200/60 hover:text-indigo-500 dark:hover:bg-slate-800"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {isEditing ? (
                  <div className="space-y-2.5">
                    <textarea
                      rows={3}
                      value={draftText}
                      onChange={(e) => setDraftText(e.target.value)}
                      className="w-full rounded-xl border border-indigo-500/60 bg-white p-2.5 text-sm leading-relaxed text-slate-900 focus:outline-none dark:bg-slate-900 dark:text-white"
                      autoFocus
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {seg.is_edited && seg.original_text ? (
                        <button
                          type="button"
                          onClick={() => handleRestoreOriginal(seg)}
                          disabled={savingSeg}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Restore Original
                        </button>
                      ) : (
                        <span />
                      )}

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={cancelEditSegment}
                          disabled={savingSeg}
                          className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => saveEditSegment(seg)}
                          disabled={savingSeg || !draftText.trim()}
                          className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                        >
                          <Check className="h-3.5 w-3.5" />
                          {savingSeg ? "Saving..." : "Save"}
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="break-words text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                    {seg.text}
                  </p>
                )}
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>
    </div>
  );
}