import React, { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Upload, FileAudio, CheckCircle2, AlertCircle, Loader2 } from "lucide-react";
import { useMeetingContext } from "../../context/MeetingContext";
import { meetingApi } from "../../services/api";

export default function MediaUploadPanel() {
  const navigate = useNavigate();
  const { studioForm, registerUploadedMeeting } = useMeetingContext();

  const [selectedFile, setSelectedFile] = useState(null);
  const [uploadStage, setUploadStage] = useState("idle"); // "idle" | "uploading" | "processing" | "done" | "error"
  const [errorMessage, setErrorMessage] = useState("");

  const fileInputRef = useRef(null);
  const progressBarRef = useRef(null);
  const progressTextRef = useRef(null);
  const abortControllerRef = useRef(null);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSelectedFile(file);
    setErrorMessage("");
    setUploadStage("idle");
  };

  const handleUploadSubmit = async (e) => {
    e.preventDefault();
    if (!selectedFile || uploadStage === "uploading" || uploadStage === "processing") return;

    setErrorMessage("");
    setUploadStage("uploading");

    const controller = new AbortController();
    abortControllerRef.current = controller;

    const minDisplayFloor = new Promise((r) => setTimeout(r, 500));

    try {
      const uploadPromise = meetingApi.uploadMediaFile(
        selectedFile,
        {
          title: studioForm.title.trim() || selectedFile.name.replace(/\.[^/.]+$/, ""),
          language: studioForm.language || "auto",
          enableNoiseReduction: Boolean(studioForm.noiseReduction),
        },
        (percent) => {
          // Direct DOM update via refs = ZERO React re-renders = NO FLICKER
          if (progressBarRef.current) {
            progressBarRef.current.style.width = `${percent}%`;
          }
          if (progressTextRef.current) {
            progressTextRef.current.textContent =
              percent >= 99
                ? "Enhancing audio, diarizing speakers & transcribing..."
                : `Uploading media... ${percent}%`;
          }
          if (percent >= 99) {
            setUploadStage((prev) => (prev === "uploading" ? "processing" : prev));
          }
        },
        controller.signal
      );

      const [result] = await Promise.all([uploadPromise, minDisplayFloor]);
      const meeting = result?.meeting || result;

      if (meeting?.id) {
        registerUploadedMeeting(meeting);
        setUploadStage("done");
        setTimeout(() => {
          navigate(`/meetings/${meeting.id}`);
        }, 300);
      } else {
        setUploadStage("done");
      }
    } catch (err) {
      if (err.name === "AbortError") return;
      setUploadStage("error");
      setErrorMessage(err.message || "Media upload failed.");
    } finally {
      abortControllerRef.current = null;
    }
  };

  const isBusy = uploadStage === "uploading" || uploadStage === "processing";

  return (
    <form
      onSubmit={handleUploadSubmit}
      className="flex min-h-[240px] flex-col justify-between rounded-2xl border border-slate-200/80 bg-white/60 p-5 dark:border-slate-800 dark:bg-slate-900/50"
    >
      <div>
        <div
          onClick={() => !isBusy && fileInputRef.current?.click()}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-6 text-center transition-colors ${
            isBusy
              ? "cursor-not-allowed border-indigo-500/40 bg-indigo-500/5"
              : "border-slate-300 hover:border-indigo-500 dark:border-slate-700 dark:hover:border-indigo-400"
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*,video/*"
            onChange={handleFileChange}
            disabled={isBusy}
            className="hidden"
          />
          {selectedFile ? (
            <div className="flex items-center gap-2.5 text-sm font-medium text-slate-900 dark:text-white">
              <FileAudio className="h-5 w-5 text-indigo-500" />
              <span className="max-w-xs truncate">{selectedFile.name}</span>
              <span className="text-xs text-slate-500">
                ({(selectedFile.size / (1024 * 1024)).toFixed(2)} MB)
              </span>
            </div>
          ) : (
            <>
              <Upload className="h-7 w-7 text-indigo-500" />
              <p className="mt-2 text-sm font-medium text-slate-800 dark:text-slate-200">
                Click to select an audio or video file
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Supports MP3, WAV, M4A, WEBM, OGG, MP4
              </p>
            </>
          )}
        </div>

        <div className="mt-4 min-h-[44px]">
          {isBusy && (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs font-medium text-indigo-600 dark:text-indigo-400">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span ref={progressTextRef}>Uploading media... 0%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                <div
                  ref={progressBarRef}
                  style={{ width: "0%" }}
                  className="h-full rounded-full bg-gradient-to-r from-indigo-600 to-purple-600 transition-all duration-150 ease-out"
                />
              </div>
            </div>
          )}

          {uploadStage === "done" && (
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-4 w-4" />
              <span>Upload & transcription complete! Opening meeting...</span>
            </div>
          )}

          {uploadStage === "error" && (
            <div className="flex items-center gap-2 text-xs font-medium text-rose-600 dark:text-rose-400">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}
        </div>
      </div>

      <button
        type="submit"
        disabled={!selectedFile || isBusy}
        className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-600/20 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isBusy ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Processing Media...
          </>
        ) : (
          <>
            <Upload className="h-4 w-4" />
            Upload & Transcribe
          </>
        )}
      </button>
    </form>
  );
}