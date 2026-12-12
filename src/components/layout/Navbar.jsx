import React from "react";
import { Link, useLocation } from "react-router-dom";
import {
  LayoutDashboard,
  Mic,
  FolderOpen,
  FileText,
  Settings,
  Sparkles,
  Sun,
  Moon,
  Radio,
} from "lucide-react";
import { useMeetingContext } from "../../context/MeetingContext";
import { formatDuration } from "../../utils/formatters";

export default function Navbar() {
  const location = useLocation();
  const { preferences, updatePreferences, activeMeeting, recorder, backendStatus } =
    useMeetingContext();

  const navItems = [
    { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { to: "/", label: "Live Studio", icon: Mic },
    { to: "/meetings", label: "Meetings", icon: FolderOpen },
    { to: "/documents", label: "Files & AI", icon: FileText },
    { to: "/settings", label: "Settings", icon: Settings },
  ];

  const isActive = (to) => {
    if (to === "/") {
      return location.pathname === "/" || location.pathname === "/record";
    }
    return location.pathname.startsWith(to);
  };

  const toggleTheme = () => {
    updatePreferences({ theme: preferences.theme === "dark" ? "light" : "dark" });
  };

  return (
    <>
      {/* Top Liquid Glass Header */}
      <header className="sticky top-0 z-40 border-b border-slate-200/70 bg-white/75 backdrop-blur-xl dark:border-slate-800/80 dark:bg-slate-950/75">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          {/* Brand */}
          <Link to="/" className="flex shrink-0 items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 shadow-lg shadow-indigo-500/25">
              <Sparkles className="h-5 w-5 text-white" />
            </div>
            <div className="flex items-center">
              <span className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                MeetMind
              </span>
              <span className="ml-1.5 rounded-md border border-indigo-500/30 bg-indigo-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-indigo-600 dark:text-indigo-300">
                AI
              </span>
            </div>
          </Link>

          {/* Desktop Navigation */}
          <nav className="hidden items-center gap-1.5 md:flex">
            {navItems.map(({ to, label, icon: Icon }) => {
              const active = isActive(to);
              return (
                <Link
                  key={to}
                  to={to}
                  className={`flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition-all ${
                    active
                      ? "bg-indigo-600 text-white shadow-md shadow-indigo-600/25"
                      : "text-slate-600 hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-white"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Right Status & Theme Controls */}
          <div className="flex items-center gap-2">
            {/* Active Recording Pill when browsing other pages */}
            {activeMeeting && (
              <Link
                to="/"
                className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/15 px-2.5 py-1 text-xs font-semibold text-rose-600 dark:text-rose-300"
                title="Return to active session"
              >
                <Radio className="h-3.5 w-3.5 animate-pulse" />
                <span className="hidden sm:inline">
                  {recorder.isRecording ? "Live" : "Session"}:
                </span>
                <span className="font-mono">{formatDuration(recorder.elapsedSeconds)}</span>
              </Link>
            )}

            {/* Backend Connection Indicator */}
            <span
              className={`hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium lg:inline-flex ${
                backendStatus === "online"
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                  : backendStatus === "offline"
                  ? "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                  : "border-slate-500/30 bg-slate-500/10 text-slate-600 dark:text-slate-400"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  backendStatus === "online"
                    ? "bg-emerald-500"
                    : backendStatus === "offline"
                    ? "bg-rose-500"
                    : "bg-slate-400"
                }`}
              />
              {backendStatus === "online"
                ? "API Ready"
                : backendStatus === "offline"
                ? "API Offline"
                : "Connecting"}
            </span>

            {/* Theme Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200/80 bg-white/80 text-slate-700 transition hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {preferences.theme === "dark" ? (
                <Sun className="h-4 w-4 text-amber-400" />
              ) : (
                <Moon className="h-4 w-4 text-indigo-600" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Bottom Tab Bar (320px - 767px) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-slate-200/80 bg-white/90 px-1 py-1.5 backdrop-blur-xl dark:border-slate-800/90 dark:bg-slate-950/90 md:hidden"
      >
        {navItems.map(({ to, label, icon: Icon }) => {
          const active = isActive(to);
          return (
            <Link
              key={to}
              to={to}
              className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[11px] font-medium transition ${
                active
                  ? "bg-indigo-600/15 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300"
                  : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate max-w-full">{label}</span>
            </Link>
          );
        })}
      </nav>
    </>
  );
}
