import React, { memo } from "react";
import {
  Mic,
  MicOff,
  MonitorSpeaker,
  Pause,
  Play,
  Square,
  RotateCcw,
  Download,
  Radio,
  Loader2,
} from "lucide-react";
import { audioService } from "../../services/audioService";

function formatClock(sec) {
  const safeSec = Number.isFinite(sec) ? Math.max(0, Math.floor(sec)) : 0;
  const h = Math.floor(safeSec / 3600);
  const m = Math.floor((safeSec % 3600) / 60);
  const s = safeSec % 60;
  return [h, m, s].map((v) => String(v).padStart(2, "0")).join(":");
}

function VoiceRecorder({
  meetingId,
  status,
  micStatus,
  elapsedSeconds,
  pendingUploads,
  captureMode = "mic",
  onModeChange,
  onStart,
  onPause,
  onResume,
  onStop,
  onRestart,
}) {
  const isRecording = status === "Recording";
  const isPaused = status === "Paused";
  const isCompleted = status === "Completed";
  const isProcessing = status === "Processing";
  const isReady = status === "Ready" || status === "Failed";

  return (
    <div className="liquid-glass rounded-2xl p-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/80 pb-4 dark:border-slate-800">
        <div className="flex items-center gap-3">
          <div
            className={`flex h-11 w-11 items-center justify-center rounded-full transition-colors duration-200 ${
              isRecording
                ? "bg-rose-500/15 text-rose-500"
                : isPaused
                ? "bg-amber-500/15 text-amber-500"
                : "bg-slate-200/70 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
            }`}
          >
            {micStatus === "denied" ? (
              <MicOff size={22} />
            ) : captureMode === "meet" ? (
              <MonitorSpeaker size={22} />
            ) : (
              <Mic size={22} />
            )}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Status: {status}
              </span>
              {isRecording && (
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2.5 py-0.5 text-xs font-medium text-rose-500">
                  <Radio size={12} /> LIVE
                </span>
              )}
            </div>
            <p className="font-mono text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
              {formatClock(elapsedSeconds)}
            </p>
          </div>
        </div>

        <div className="flex flex-col items-start gap-2 sm:items-end">
          {isReady && onModeChange && (
            <div className="inline-flex rounded-xl bg-slate-200/70 p-1 text-xs font-semibold dark:bg-slate-800">
              <button
                type="button"
                onClick={() => onModeChange("mic")}
                className={`rounded-lg px-3 py-1.5 transition ${
                  captureMode === "mic"
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                }`}
              >
                Mic Only
              </button>
              <button
                type="button"
                onClick={() => onModeChange("meet")}
                className={`rounded-lg px-3 py-1.5 transition ${
                  captureMode === "meet"
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                }`}
              >
                Google Meet + Mic
              </button>
            </div>
          )}

          <div className="text-left text-xs text-slate-500 sm:text-right">
            <div>
              Source:{" "}
              <strong className="uppercase">
                {captureMode === "meet" ? "Meet Tab + Mic" : micStatus || "idle"}
              </strong>
            </div>
            <div>
              Upload Queue:{" "}
              <strong className="tabular-nums">
                {pendingUploads > 0
                  ? `${pendingUploads} chunk(s) syncing...`
                  : "All synced"}
              </strong>
            </div>
          </div>
        </div>
      </div>

      {/* Fixed min-h-[42px] prevents layout collapse/flicker when switching to Processing */}
      <div className="mt-5 flex min-h-[42px] flex-wrap items-center gap-3">
        {isReady && (
          <button
            type="button"
            onClick={() => onStart(captureMode)}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500"
          >
            <Play size={16} />
            {captureMode === "meet" ? "Record Google Meet" : "Start Meeting"}
          </button>
        )}

        {isRecording && (
          <button
            type="button"
            onClick={onPause}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-amber-600"
          >
            <Pause size={16} /> Pause Recording
          </button>
        )}

        {isPaused && (
          <button
            type="button"
            onClick={onResume}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500"
          >
            <Play size={16} /> Resume Recording
          </button>
        )}

        {(isRecording || isPaused) && (
          <>
            <button
              type="button"
              onClick={onStop}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-rose-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-rose-500"
            >
              <Square size={16} /> Stop Meeting
            </button>

            <button
              type="button"
              onClick={onRestart}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-slate-300/80 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <RotateCcw size={16} /> Restart
            </button>
          </>
        )}

        {isProcessing && (
          <div className="inline-flex min-h-[42px] items-center gap-2 text-sm font-medium text-indigo-500">
            <Loader2 size={16} className="animate-spin" />
            <span>Finalizing audio tracks and aligning remaining segments...</span>
          </div>
        )}

        {isCompleted && meetingId && (
          <a
            href={audioService.getOriginalAudioDownloadUrl(meetingId)}
            download
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-slate-300/80 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Download size={16} /> Download Original Audio
          </a>
        )}
      </div>
    </div>
  );
}

export default memo(VoiceRecorder);