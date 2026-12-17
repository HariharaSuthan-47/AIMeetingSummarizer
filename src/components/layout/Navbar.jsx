import React, { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  Mic,
  FolderOpen,
  FileText,
  Calendar,
  Settings,
  Sparkles,
  Sun,
  Moon,
  Radio,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { useMeetingContext } from "../../context/MeetingContext";
import { formatDuration } from "../../utils/formatters";
import { supabase } from "../../supabaseClient";

export default function Navbar() {
  const location = useLocation();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);

  const { preferences, updatePreferences, activeMeeting, recorder, backendStatus } =
    useMeetingContext();

  const navItems = [
    { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { to: "/record", label: "Live Studio", icon: Mic },
    { to: "/meetings", label: "Meetings", icon: FolderOpen },
    { to: "/documents", label: "Files & AI", icon: FileText },
    { to: "/calendar", label: "Calendar", icon: Calendar },
    { to: "/settings", label: "Settings", icon: Settings },
  ];

  const isActive = (to) => {
    if (to === "/dashboard") {
      return location.pathname === "/" || location.pathname.startsWith("/dashboard");
    }
    return location.pathname.startsWith(to);
  };

  const toggleTheme = () => {
    updatePreferences({ theme: preferences.theme === "dark" ? "light" : "dark" });
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    navigate("/");
  };

  const widthClass = collapsed ? "md:w-[72px]" : "md:w-56 lg:w-60";

  return (
    <>
      {/* Spacer so main content doesn't slide under the fixed sidebar */}
      <div
        aria-hidden="true"
        className={`hidden md:block md:shrink-0 md:ml-3.5 transition-all duration-300 ${widthClass}`}
      />

      {/* Frozen / Fixed Floating Desktop Left Sidebar (md and up) */}
      <aside
        className={`hidden md:flex md:flex-col md:justify-between md:fixed md:top-3.5 md:bottom-3.5 md:left-3.5 shrink-0 rounded-3xl border border-slate-200/80 bg-white/85 backdrop-blur-2xl shadow-xl shadow-slate-900/10 dark:border-indigo-500/20 dark:bg-[#12121C]/90 dark:shadow-2xl dark:shadow-black/60 transition-all duration-300 z-40 ${widthClass}`}
      >
        {/* Top: Brand + Collapse Toggle + Nav Links */}
        <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-3">
          {/* Brand Row */}
          <div className="flex items-center justify-between gap-2 px-1 pt-1">
            <Link to="/dashboard" className="flex items-center gap-2.5 overflow-hidden">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 via-purple-500 to-indigo-400 shadow-lg shadow-indigo-500/25">
                <Sparkles className="h-5 w-5 text-white" />
              </div>
              {!collapsed && (
                <div className="flex items-center truncate">
                  <span className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                    MeetMind
                  </span>
                  <span className="ml-1.5 rounded-md border border-indigo-500/35 bg-indigo-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-indigo-600 dark:text-indigo-300">
                    AI
                  </span>
                </div>
              )}
            </Link>

            <button
              type="button"
              onClick={() => setCollapsed(!collapsed)}
              title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white transition"
            >
              {collapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </button>
          </div>

          {/* Live Recording Pill (if active) */}
          {activeMeeting && (
            <Link
              to="/record"
              className={`flex items-center gap-2 rounded-2xl border border-rose-500/30 bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-600 dark:text-rose-300 ${
                collapsed ? "justify-center px-0" : ""
              }`}
              title="Return to active session"
            >
              <Radio className="h-4 w-4 shrink-0 animate-pulse" />
              {!collapsed && (
                <span className="truncate font-mono">
                  {recorder.isRecording ? "LIVE" : "SESSION"} •{" "}
                  {formatDuration(recorder.elapsedSeconds)}
                </span>
              )}
            </Link>
          )}

          {/* Navigation Links */}
          <nav className="flex flex-col gap-1">
            {!collapsed && (
              <span className="px-3 pb-1 text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500">
                Workspace
              </span>
            )}
            {navItems.map(({ to, label, icon: Icon }) => {
              const active = isActive(to);
              return (
                <Link
                  key={to}
                  to={to}
                  title={collapsed ? label : undefined}
                  className={`flex items-center gap-3 rounded-2xl px-3 py-2.5 text-sm font-medium transition-all ${
                    collapsed ? "justify-center px-0" : ""
                  } ${
                    active
                      ? "bg-gradient-to-r from-indigo-600 to-purple-600 text-white font-semibold shadow-md shadow-indigo-600/25"
                      : "text-slate-600 hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-white"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {!collapsed && <span className="truncate">{label}</span>}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Bottom: API Status, Theme Toggle & Logout */}
        <div className="flex shrink-0 flex-col gap-2 border-t border-slate-200/70 p-3 dark:border-white/10">
          {/* API Status */}
          <div
            className={`flex items-center gap-2 rounded-2xl border px-3 py-2 text-xs font-medium ${
              collapsed ? "justify-center px-0" : ""
            } ${
              backendStatus === "online"
                ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                : backendStatus === "offline"
                ? "border-rose-500/25 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                : "border-indigo-500/25 bg-indigo-500/10 text-indigo-300"
            }`}
            title={`API Status: ${backendStatus}`}
          >
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${
                backendStatus === "online"
                  ? "bg-emerald-400 shadow-[0_0_8px_#34d399]"
                  : backendStatus === "offline"
                  ? "bg-rose-500"
                  : "bg-indigo-400"
              }`}
            />
            {!collapsed && (
              <span className="truncate">
                {backendStatus === "online"
                  ? "API Ready"
                  : backendStatus === "offline"
                  ? "API Offline"
                  : "Connecting..."}
              </span>
            )}
          </div>

          {/* Theme Switcher */}
          <button
            type="button"
            onClick={toggleTheme}
            title="Toggle color theme"
            className={`flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-slate-100/80 px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-200/80 dark:border-white/10 dark:bg-slate-950/80 dark:text-slate-300 dark:hover:bg-slate-900 dark:hover:text-white ${
              collapsed ? "justify-center px-0" : ""
            }`}
          >
            {preferences.theme === "dark" ? (
              <>
                <Sun className="h-4 w-4 shrink-0 text-amber-300" />
                {!collapsed && <span>Light Mode</span>}
              </>
            ) : (
              <>
                <Moon className="h-4 w-4 shrink-0 text-indigo-600" />
                {!collapsed && <span>Dark Mode</span>}
              </>
            )}
          </button>

          {/* Logout */}
          <button
            type="button"
            onClick={handleLogout}
            title="Sign out"
            className={`flex items-center gap-3 rounded-2xl border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-600 transition hover:bg-rose-500/20 dark:text-rose-300 ${
              collapsed ? "justify-center px-0" : ""
            }`}
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Logout</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Floating Top Mini Header (< 768px) */}
      <header className="sticky top-2.5 z-40 mx-3 mt-2.5 flex items-center justify-between rounded-2xl border border-slate-200/80 bg-white/85 px-4 py-2.5 shadow-lg backdrop-blur-2xl dark:border-indigo-500/20 dark:bg-[#12121C]/90 md:hidden">
        <Link to="/dashboard" className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-purple-500">
            <Sparkles className="h-4 w-4 text-white" />
          </div>
          <span className="text-base font-bold text-slate-900 dark:text-white">
            MeetMind <span className="text-xs text-indigo-400">AI</span>
          </span>
        </Link>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-slate-100 text-slate-700 dark:border-white/10 dark:bg-slate-950 dark:text-slate-200"
          >
            {preferences.theme === "dark" ? (
              <Sun className="h-4 w-4 text-amber-300" />
            ) : (
              <Moon className="h-4 w-4" />
            )}
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-rose-500/25 bg-rose-500/10 text-rose-400"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Mobile Floating Bottom Tab Dock (< 768px) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-3 left-3 right-3 z-40 grid grid-cols-6 rounded-2xl border border-slate-200/80 bg-white/90 px-1.5 py-1.5 shadow-2xl shadow-black/40 backdrop-blur-2xl dark:border-indigo-500/20 dark:bg-[#12121C]/95 md:hidden"
      >
        {navItems.map(({ to, label, icon: Icon }) => {
          const active = isActive(to);
          return (
            <Link
              key={to}
              to={to}
              className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[11px] font-medium transition ${
                active
                  ? "bg-gradient-to-r from-indigo-600 to-purple-600 text-white font-semibold shadow-sm"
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