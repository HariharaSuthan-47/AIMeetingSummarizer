import React, { useState } from "react";
import { Sun, Moon, Globe, Sliders, Server, CheckCircle2, RefreshCw } from "lucide-react";
import { useMeetingContext } from "../../context/MeetingContext";
import { API_BASE_URL, meetingApi } from "../../services/api";

export default function SettingsPage() {
  const { preferences, updatePreferences, backendStatus } = useMeetingContext();
  const [testingApi, setTestingApi] = useState(false);
  const [apiMessage, setApiMessage] = useState("");

  const handleTestBackend = async () => {
    setTestingApi(true);
    setApiMessage("");
    try {
      const res = await meetingApi.health();
      setApiMessage(`Connected successfully (${res.status || "OK"})`);
    } catch (err) {
      setApiMessage(`Connection failed: ${err.message}`);
    } finally {
      setTestingApi(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Workspace Settings</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Configure appearance, default transcription preferences, and backend connectivity.
        </p>
      </div>

      {/* Appearance */}
      <div className="liquid-glass space-y-4 rounded-2xl p-5 sm:p-6">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">Appearance</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => updatePreferences({ theme: "dark" })}
            className={`flex min-h-[48px] items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold transition ${
              preferences.theme === "dark"
                ? "border-indigo-500 bg-indigo-600 text-white"
                : "border-slate-300/80 bg-white/70 text-slate-700 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-300"
            }`}
          >
            <Moon className="h-4 w-4" />
            Liquid Dark
          </button>

          <button
            type="button"
            onClick={() => updatePreferences({ theme: "light" })}
            className={`flex min-h-[48px] items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold transition ${
              preferences.theme === "light"
                ? "border-indigo-500 bg-indigo-600 text-white"
                : "border-slate-300/80 bg-white/70 text-slate-700 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-300"
            }`}
          >
            <Sun className="h-4 w-4" />
            Frosted Light
          </button>
        </div>
      </div>

      {/* Recording Defaults */}
      <div className="liquid-glass space-y-4 rounded-2xl p-5 sm:p-6">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
          Default Recording Pipeline
        </h2>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
              <Globe className="h-3.5 w-3.5 text-indigo-500" />
              Default Transcription Language
            </label>
            <select
              value={preferences.defaultLanguage}
              onChange={(e) => updatePreferences({ defaultLanguage: e.target.value })}
              className="mt-1.5 min-h-[42px] w-full rounded-xl border border-slate-300/80 bg-white/90 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950/90 dark:text-white"
            >
              <option value="auto">Auto Detect</option>
              <option value="en">English</option>
              <option value="ta">Tamil</option>
            </select>
          </div>

          <div className="flex flex-col justify-end">
            <label className="flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl border border-slate-300/80 bg-white/90 px-3.5 py-2 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-950/90 dark:text-slate-200">
              <input
                type="checkbox"
                checked={preferences.defaultNoiseReduction}
                onChange={(e) =>
                  updatePreferences({ defaultNoiseReduction: e.target.checked })
                }
                className="h-4 w-4 rounded border-slate-400 text-indigo-600"
              />
              <Sliders className="h-3.5 w-3.5 text-indigo-500" />
              Enable Audio Denoising by Default
            </label>
          </div>
        </div>
      </div>

      {/* Backend Endpoint Diagnostics */}
      <div className="liquid-glass space-y-4 rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Server className="h-4 w-4 text-indigo-500" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              FastAPI Backend Integration
            </h2>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
            <CheckCircle2
              className={`h-3.5 w-3.5 ${
                backendStatus === "online" ? "text-emerald-500" : "text-amber-500"
              }`}
            />
            Status: {backendStatus}
          </span>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-slate-100/70 px-3.5 py-2.5 font-mono text-xs text-slate-700 break-all dark:border-slate-800 dark:bg-slate-950/70 dark:text-slate-300">
          {API_BASE_URL}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleTestBackend}
            disabled={testingApi}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${testingApi ? "animate-spin" : ""}`} />
            Verify Connection
          </button>

          {apiMessage && (
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              {apiMessage}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
