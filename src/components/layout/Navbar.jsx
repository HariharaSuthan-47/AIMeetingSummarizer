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
    { to: "/", label: "Live Studio", icon: Mic },
    { to: "/meetings", label: "Meetings", icon: FolderOpen },
    { to: "/documents", label: "Files & AI", icon: FileText },
    { to: "/calendar", label: "Calendar", icon: Calendar },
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

  const handleLogout = async () => {
    await supabase.auth.signOut();
    navigate("/");
  };

  return (
    <>
      {/* Desktop Left Sidebar (md and up) */}
      <aside
        className={`hidden md:flex md:flex-col md:justify-between md:sticky md:top-0 md:h-screen shrink-0 border-r border-lavender-500/20 bg-lavender-50/85 backdrop-blur-xl dark:border-lavender-500/15 dark:bg-midnight-950/90 transition-all duration-300 z-40 ${
          collapsed ? "w-[78px]" : "w-64"
        }`}
      >
        {/* Top: Brand + Collapse Toggle + Nav Links */}
        <div className="flex flex-col gap-6 p-3.5">
          {/* Brand Row */}
          <div className="flex items-center justify-between gap-2 px-1 pt-1">
            <Link to="/" className="flex items-center gap-2.5 overflow-hidden">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-lavender-500 to-lavender-300 shadow-lg shadow-lavender-500/25">
                <Sparkles className="h-5 w-5 text-midnight-950" />
              </div>
              {!collapsed && (
                <div className="flex items-center truncate">
                  <span className="text-lg font-bold tracking-tight text-midnight-950 dark:text-lavender-50">
                    MeetMind
                  </span>
                  <span className="ml-1.5 rounded-md border border-lavender-500/35 bg-lavender-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-midnight-900 dark:text-lavender-300">
                    AI
                  </span>
                </div>
              )}
            </Link>

            <button
              type="button"
              onClick={() => setCollapsed(!collapsed)}
              title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-midnight-900/60 hover:bg-lavender-200/60 hover:text-midnight-950 dark:text-lavender-200/60 dark:hover:bg-midnight-800 dark:hover:text-lavender-50 transition"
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
              to="/"
              className={`flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-600 dark:text-rose-300 ${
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
          <nav className="flex flex-col gap-1.5">
            {!collapsed && (
              <span className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-widest text-midnight-900/45 dark:text-lavender-200/45">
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
                  className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all ${
                    collapsed ? "justify-center px-0" : ""
                  } ${
                    active
                      ? "bg-lavender-500 text-midnight-950 font-semibold shadow-md shadow-lavender-500/25"
                      : "text-midnight-900/75 hover:bg-lavender-200/50 hover:text-midnight-950 dark:text-lavender-200/80 dark:hover:bg-midnight-800 dark:hover:text-lavender-50"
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
        <div className="flex flex-col gap-2 border-t border-lavender-500/15 p-3.5">
          {/* API Status */}
          <div
            className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${
              collapsed ? "justify-center px-0" : ""
            } ${
              backendStatus === "online"
                ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                : backendStatus === "offline"
                ? "border-rose-500/25 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                : "border-lavender-500/25 bg-lavender-500/10 text-lavender-300"
            }`}
            title={`API Status: ${backendStatus}`}
          >
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${
                backendStatus === "online"
                  ? "bg-emerald-500 animate-pulse"
                  : backendStatus === "offline"
                  ? "bg-rose-500"
                  : "bg-lavender-400"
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
            className={`flex items-center gap-3 rounded-xl border border-lavender-500/20 bg-lavender-100/70 px-3 py-2 text-xs font-medium text-midnight-900 transition hover:bg-lavender-200 dark:bg-midnight-900/90 dark:text-lavender-200 dark:hover:bg-midnight-800 ${
              collapsed ? "justify-center px-0" : ""
            }`}
          >
            {preferences.theme === "dark" ? (
              <>
                <Sun className="h-4 w-4 shrink-0 text-lavender-300" />
                {!collapsed && <span>Light Mode</span>}
              </>
            ) : (
              <>
                <Moon className="h-4 w-4 shrink-0 text-midnight-900" />
                {!collapsed && <span>Dark Mode</span>}
              </>
            )}
          </button>

          {/* Logout */}
          <button
            type="button"
            onClick={handleLogout}
            title="Sign out"
            className={`flex items-center gap-3 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-600 transition hover:bg-rose-500/20 dark:text-rose-300 ${
              collapsed ? "justify-center px-0" : ""
            }`}
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Logout</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Top Mini Header (< 768px) */}
      <header className="sticky top-0 z-40 flex items-center justify-between border-b border-lavender-500/15 bg-lavender-50/85 px-4 py-3 backdrop-blur-xl dark:bg-midnight-950/85 md:hidden">
        <Link to="/" className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-lavender-500 to-lavender-300">
            <Sparkles className="h-4 w-4 text-midnight-950" />
          </div>
          <span className="text-base font-bold text-midnight-950 dark:text-lavender-50">
            MeetMind <span className="text-xs text-lavender-400">AI</span>
          </span>
        </Link>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-lavender-500/20 bg-midnight-900/80 text-lavender-200"
          >
            {preferences.theme === "dark" ? (
              <Sun className="h-4 w-4 text-lavender-300" />
            ) : (
              <Moon className="h-4 w-4" />
            )}
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-rose-500/25 bg-rose-500/10 text-rose-300"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Mobile Bottom Tab Bar (< 768px) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-6 border-t border-lavender-500/20 bg-lavender-50/90 px-1 py-1.5 backdrop-blur-xl dark:border-lavender-500/15 dark:bg-midnight-950/95 md:hidden"
      >
        {navItems.map(({ to, label, icon: Icon }) => {
          const active = isActive(to);
          return (
            <Link
              key={to}
              to={to}
              className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[11px] font-medium transition ${
                active
                  ? "bg-lavender-500/20 text-midnight-950 font-semibold dark:bg-lavender-500/20 dark:text-lavender-300"
                  : "text-midnight-900/60 hover:text-midnight-950 dark:text-lavender-200/60 dark:hover:text-lavender-50"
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