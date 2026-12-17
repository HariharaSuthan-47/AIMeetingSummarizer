import React, { useState } from "react";
import {
  Sun,
  Moon,
  Globe,
  Sliders,
  Server,
  CheckCircle2,
  RefreshCw,
  Settings as SettingsIcon,
  Sparkles,
  Copy,
  Check,
  AlertCircle,
  Radio,
  Cpu,
} from "lucide-react";
import { useMeetingContext } from "../../context/MeetingContext";
import { API_BASE_URL, meetingApi } from "../../services/api";

export default function SettingsPage() {
  const { preferences, updatePreferences, backendStatus } = useMeetingContext();
  const [testingApi, setTestingApi] = useState(false);
  const [apiMessage, setApiMessage] = useState("");
  const [apiOk, setApiOk] = useState(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const handleTestBackend = async () => {
    setTestingApi(true);
    setApiMessage("");
    setApiOk(null);
    try {
      const res = await meetingApi.health();
      setApiOk(true);
      setApiMessage(`Connected successfully (${res.status || "OK"})`);
    } catch (err) {
      setApiOk(false);
      setApiMessage(`Connection failed: ${err.message}`);
    } finally {
      setTestingApi(false);
    }
  };

  const handleCopyEndpoint = async () => {
    try {
      await navigator.clipboard.writeText(API_BASE_URL);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // ignore clipboard error
    }
  };

  return (
    <div className="grid w-full grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
      {/* Left Floating Console: Appearance & Recording Defaults (7 Cols) */}
      <div className="liquid-glass relative flex flex-col justify-between overflow-y-auto rounded-3xl border border-indigo-500/20 bg-[#12121C]/90 p-5 sm:p-6 shadow-2xl shadow-black/50 backdrop-blur-2xl lg:col-span-7 lg:h-[calc(100vh-3rem)]">
        <div className="pointer-events-none absolute -top-24 left-1/3 h-44 w-80 -translate-x-1/2 rounded-full bg-indigo-500/20 blur-3xl" />

        <div className="relative z-10 space-y-6">
          {/* Header */}
          <div className="border-b border-white/10 pb-4">
            <div className="flex items-center gap-2">
              <SettingsIcon className="h-3.5 w-3.5 text-indigo-400" />
              <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-indigo-300">
                Studio Configuration
              </span>
            </div>
            <h1 className="mt-1.5 text-2xl font-extrabold tracking-tight text-white">
              Workspace Settings
            </h1>
            <p className="mt-1 text-xs text-slate-400 sm:text-sm">
              Customize interface appearance, default transcription language, and audio processing pipeline.
            </p>
          </div>

          {/* Appearance Section */}
          <div className="space-y-3">
            <label className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-300">
              <Sparkles className="h-3.5 w-3.5 text-indigo-400" />
              Studio Appearance
            </label>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => updatePreferences({ theme: "dark" })}
                className={`flex items-center justify-between rounded-2xl border p-4 text-left transition-all ${
                  preferences.theme === "dark"
                    ? "border-indigo-500 bg-indigo-500/15 text-white shadow-md shadow-indigo-950/40"
                    : "border-white/10 bg-slate-950/80 text-slate-400 hover:border-white/20 hover:text-slate-200"
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-indigo-500/30 bg-indigo-500/15 text-indigo-300">
                    <Moon className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-white">Liquid Dark</p>
                    <p className="text-[11px] text-slate-400">
                      Obsidian-indigo studio
                    </p>
                  </div>
                </div>
                {preferences.theme === "dark" && (
                  <span className="h-2.5 w-2.5 rounded-full bg-indigo-400 shadow-[0_0_8px_#818cf8]" />
                )}
              </button>

              <button
                type="button"
                onClick={() => updatePreferences({ theme: "light" })}
                className={`flex items-center justify-between rounded-2xl border p-4 text-left transition-all ${
                  preferences.theme === "light"
                    ? "border-indigo-500 bg-indigo-500/15 text-white shadow-md shadow-indigo-950/40"
                    : "border-white/10 bg-slate-950/80 text-slate-400 hover:border-white/20 hover:text-slate-200"
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/15 text-amber-300">
                    <Sun className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-white">Frosted Light</p>
                    <p className="text-[11px] text-slate-400">
                      Daylight glass surface
                    </p>
                  </div>
                </div>
                {preferences.theme === "light" && (
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-400 shadow-[0_0_8px_#fbbf24]" />
                )}
              </button>
            </div>
          </div>

          {/* Recording Defaults Section */}
          <div className="space-y-4 rounded-2xl border border-white/10 bg-slate-950/75 p-4 sm:p-5">
            <div className="flex items-center gap-2">
              <Cpu className="h-4 w-4 text-purple-400" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-white">
                Default Recording Pipeline
              </h2>
            </div>

            {/* Language Quick Selector */}
            <div>
              <label className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
                <Globe className="h-3.5 w-3.5 text-indigo-400" />
                Default Transcription Language
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { value: "auto", label: "Auto Detect" },
                  { value: "en", label: "English" },
                  { value: "ta", label: "Tamil (தமிழ்)" },
                ].map((lang) => {
                  const active = preferences.defaultLanguage === lang.value;
                  return (
                    <button
                      key={lang.value}
                      type="button"
                      onClick={() =>
                        updatePreferences({ defaultLanguage: lang.value })
                      }
                      className={`min-h-[40px] rounded-xl border px-3 py-2 text-xs font-bold transition ${
                        active
                          ? "border-indigo-500 bg-indigo-600 text-white shadow-sm shadow-indigo-600/30"
                          : "border-white/10 bg-slate-900/90 text-slate-300 hover:border-white/20 hover:text-white"
                      }`}
                    >
                      {lang.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Audio Denoising Toggle Card */}
            <label className="flex min-h-[52px] cursor-pointer items-center justify-between gap-3 rounded-2xl border border-white/10 bg-slate-900/80 px-4 py-3 transition hover:border-indigo-500/40">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-indigo-500/30 bg-indigo-500/15 text-indigo-300">
                  <Sliders className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs font-bold text-white sm:text-sm">
                    Audio Denoising by Default
                  </p>
                  <p className="text-[11px] text-slate-400">
                    Automatically suppress background noise before transcription
                  </p>
                </div>
              </div>

              <input
                type="checkbox"
                checked={preferences.defaultNoiseReduction}
                onChange={(e) =>
                  updatePreferences({ defaultNoiseReduction: e.target.checked })
                }
                className="h-4 w-4 accent-indigo-600"
              />
            </label>
          </div>
        </div>

        {/* Bottom Info Strip */}
        <div className="relative z-10 mt-6 flex items-center justify-between border-t border-white/10 pt-3.5 text-[11px] text-slate-400">
          <span>Preferences sync automatically to local workspace</span>
          <span className="font-mono text-indigo-300">MeetMind Studio v2</span>
        </div>
      </div>

      {/* Right Floating Console: Backend Endpoint Diagnostics (5 Cols) */}
      <div className="liquid-glass flex flex-col justify-between rounded-3xl border border-indigo-500/20 bg-[#12121C]/90 p-5 sm:p-6 shadow-2xl shadow-black/50 backdrop-blur-2xl lg:col-span-5 lg:h-[calc(100vh-3rem)]">
        <div className="space-y-5">
          {/* Header + Live Status Pill */}
          <div className="flex items-start justify-between gap-2 border-b border-white/10 pb-4">
            <div>
              <div className="flex items-center gap-2">
                <Server className="h-3.5 w-3.5 text-indigo-400" />
                <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-indigo-300">
                  Engine Telemetry
                </span>
              </div>
              <h2 className="mt-1 text-lg font-extrabold text-white">
                FastAPI Backend
              </h2>
            </div>

            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold uppercase ${
                backendStatus === "online"
                  ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-300"
                  : "border-amber-500/35 bg-amber-500/15 text-amber-300"
              }`}
            >
              <Radio className="h-3 w-3 animate-pulse" />
              {backendStatus}
            </span>
          </div>

          {/* Endpoint Box */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Active API Base URL
              </span>
              <button
                type="button"
                onClick={handleCopyEndpoint}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-300 transition hover:text-white"
              >
                {copiedUrl ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    Copy URL
                  </>
                )}
              </button>
            </div>

            <div className="rounded-2xl border border-white/10 bg-slate-950/90 px-4 py-3 font-mono text-xs text-indigo-200 break-all">
              {API_BASE_URL}
            </div>
          </div>

          {/* Pipeline Stack Info */}
          <div className="space-y-2.5 rounded-2xl border border-white/10 bg-slate-950/75 p-4 text-xs">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Active AI Pipeline Modules
            </p>
            <div className="flex items-center justify-between border-b border-white/5 pb-2">
              <span className="text-slate-400">Speech Engine</span>
              <span className="font-mono font-semibold text-white">
                Faster-Whisper
              </span>
            </div>
            <div className="flex items-center justify-between border-b border-white/5 pb-2">
              <span className="text-slate-400">Speaker Diarization</span>
              <span className="font-mono font-semibold text-white">
                Pyannote Audio
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Summarization LLM</span>
              <span className="font-mono font-semibold text-indigo-300">
                Gemini Intelligence
              </span>
            </div>
          </div>

          {/* Test Result Feedback */}
          {apiMessage && (
            <div
              className={`flex items-center gap-2 rounded-2xl border p-3.5 text-xs font-medium ${
                apiOk
                  ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-200"
                  : "border-rose-500/35 bg-rose-500/15 text-rose-200"
              }`}
            >
              {apiOk ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
              )}
              <span>{apiMessage}</span>
            </div>
          )}
        </div>

        {/* Bottom Verify CTA */}
        <div className="pt-4">
          <button
            type="button"
            onClick={handleTestBackend}
            disabled={testingApi}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 via-purple-600 to-indigo-600 bg-[length:200%_auto] px-5 py-2.5 text-xs font-bold text-white shadow-lg shadow-indigo-600/30 transition-all duration-300 hover:bg-right disabled:opacity-50 sm:text-sm"
          >
            <RefreshCw
              className={`h-4 w-4 ${testingApi ? "animate-spin" : ""}`}
            />
            {testingApi ? "Pinging Server..." : "Verify Connection"}
          </button>
        </div>
      </div>
    </div>
  );
}