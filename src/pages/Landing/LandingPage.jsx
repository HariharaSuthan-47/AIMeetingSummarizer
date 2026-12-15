import React from "react";
import { Link } from "react-router-dom";
import { Sparkles, Mic, FileText, ShieldCheck, ArrowRight } from "lucide-react";

export default function LandingPage() {
  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-gradient-to-br from-slate-50 via-indigo-50/30 to-slate-100 text-slate-900 dark:from-slate-950 dark:via-indigo-950/20 dark:to-slate-950 dark:text-slate-100">
      {/* Ambient Liquid Glass Glow Orbs */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -left-24 -top-24 h-80 w-80 rounded-full bg-indigo-500/15 blur-3xl" />
        <div className="absolute -bottom-24 -right-24 h-96 w-96 rounded-full bg-purple-500/15 blur-3xl" />
      </div>

      {/* Top Bar */}
      <nav className="relative z-10 mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <div className="flex items-center gap-2.5 text-xl font-bold tracking-tight">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 text-white shadow-lg shadow-indigo-500/25">
            <Sparkles className="h-5 w-5" />
          </div>
          <div className="flex items-center">
            <span>MeetMind</span>
            <span className="ml-1.5 rounded-md border border-indigo-500/30 bg-indigo-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-indigo-600 dark:text-indigo-300">
              AI
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <Link
            to="/login"
            className="rounded-xl px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-800/60"
          >
            Login
          </Link>
          <Link
            to="/login?mode=signup"
            className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-md shadow-indigo-500/25 transition hover:bg-indigo-500"
          >
            Get Started
          </Link>
        </div>
      </nav>

      {/* Hero Section */}
      <header className="relative z-10 mx-auto max-w-4xl px-6 pb-16 pt-16 text-center md:pt-24">
        <span className="inline-flex items-center gap-2 rounded-full border border-indigo-500/20 bg-indigo-500/10 px-4 py-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-300">
          <Sparkles className="h-3.5 w-3.5" />
          AI Meeting Summarizer & Multilingual Transcription
        </span>

        <h1 className="mt-6 text-4xl font-extrabold tracking-tight sm:text-6xl">
          Turn Every Meeting Into{" "}
          <span className="bg-gradient-to-r from-indigo-500 to-purple-500 bg-clip-text text-transparent">
            Structured Clarity
          </span>
        </h1>

        <p className="mx-auto mt-6 max-w-2xl text-base text-slate-600 dark:text-slate-400 sm:text-lg">
          Upload recordings or live audio to get accurate English & Tamil transcripts, speaker diarization, action items, and instant AI Q&A.
        </p>

        <div className="mt-9 flex flex-wrap items-center justify-center gap-4">
          <Link
            to="/login?mode=signup"
            className="inline-flex items-center gap-2 rounded-2xl bg-indigo-600 px-7 py-3.5 text-sm font-semibold text-white shadow-lg shadow-indigo-500/30 transition hover:bg-indigo-500"
          >
            Start Free Workspace <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            to="/login"
            className="rounded-2xl border border-slate-300/70 bg-white/60 px-7 py-3.5 text-sm font-semibold backdrop-blur-md transition hover:bg-white dark:border-slate-800 dark:bg-slate-900/60 dark:hover:bg-slate-900"
          >
            Sign In
          </Link>
        </div>
      </header>

      {/* Feature Cards */}
      <section className="relative z-10 mx-auto grid max-w-5xl grid-cols-1 gap-6 px-6 pb-20 md:grid-cols-3">
        <div className="rounded-2xl border border-slate-200/70 bg-white/70 p-6 backdrop-blur-xl dark:border-slate-800/80 dark:bg-slate-900/60">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-500">
            <Mic className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-lg font-bold">Speaker Diarization</h3>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Automatically detects who spoke when across English and Tamil conversations.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/70 bg-white/70 p-6 backdrop-blur-xl dark:border-slate-800/80 dark:bg-slate-900/60">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-purple-500/10 text-purple-500">
            <FileText className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-lg font-bold">Actionable Summaries</h3>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Extracts key takeaways, decisions, and follow-up tasks in seconds.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/70 bg-white/70 p-6 backdrop-blur-xl dark:border-slate-800/80 dark:bg-slate-900/60">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-500">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-lg font-bold">Private & Synced</h3>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Your meeting history, summaries, and Q&A stay securely tied to your account.
          </p>
        </div>
      </section>
    </div>
  );
}