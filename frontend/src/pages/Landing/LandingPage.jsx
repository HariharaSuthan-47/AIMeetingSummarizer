import React, { useState } from 'react';
import {
  Sparkles,
  Mic,
  FileText,
  ShieldCheck,
  ArrowRight,
  Play,
  CheckCircle2,
  MessageSquare,
  Languages,
  Clock,
  UploadCloud,
  Zap
} from 'lucide-react';

export default function LandingPage({ onGetStarted, onLogin, onNavigate }) {
  const [activeTab, setActiveTab] = useState('transcript');

  // Handles both prop-based state switching and direct URL routing
  const handleStart = () => {
    if (typeof onGetStarted === 'function') return onGetStarted();
    if (typeof onNavigate === 'function') return onNavigate('signup');
    window.location.href = '/login';
  };

  const handleLogin = () => {
    if (typeof onLogin === 'function') return onLogin();
    if (typeof onNavigate === 'function') return onNavigate('login');
    window.location.href = '/login';
  };

  return (
    <div className="min-h-screen bg-[#070711] text-slate-100 selection:bg-violet-500/30 selection:text-violet-200 overflow-x-hidden font-sans">
      {/* Subtle Architectural Grid & Ambient Radial Glow */}
      <div className="fixed inset-0 z-0 pointer-events-none">
        <div
          className="absolute inset-0 opacity-[0.04]"
          style={{
            backgroundImage: `linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)`,
            backgroundSize: '48px 48px',
          }}
        />
        <div className="absolute top-[-15%] left-1/2 -translate-x-1/2 w-[900px] h-[500px] rounded-full bg-violet-600/20 blur-[130px]" />
        <div className="absolute top-[30%] right-[-10%] w-[500px] h-[500px] rounded-full bg-indigo-600/10 blur-[120px]" />
      </div>

      {/* Floating Glassmorphic Navbar */}
      <header className="sticky top-0 z-50 border-b border-white/[0.06] bg-[#070711]/75 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          {/* Brand Logo */}
          <div
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="flex items-center gap-2.5 cursor-pointer"
          >
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-violet-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-violet-600/25">
              <Sparkles className="w-5 h-5 text-white" />
            </div>
            <span className="text-lg font-bold tracking-tight text-white">
              MeetMind
            </span>
            <span className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/[0.07] text-violet-300 border border-white/10">
              AI
            </span>
          </div>

          {/* Center Nav Links */}
          <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-slate-400">
            <a href="#features" className="hover:text-white transition-colors">
              Features
            </a>
            <a href="#preview" className="hover:text-white transition-colors">
              Live Demo
            </a>
            <a href="#workflow" className="hover:text-white transition-colors">
              How It Works
            </a>
          </nav>

          {/* Action Buttons */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleLogin}
              className="px-4 py-2 text-sm font-medium text-slate-300 hover:text-white transition-colors cursor-pointer"
            >
              Log in
            </button>
            <button
              type="button"
              onClick={handleStart}
              className="px-4 py-2 text-sm font-semibold text-white rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 shadow-md shadow-violet-600/25 transition-all active:scale-[0.98] cursor-pointer"
            >
              Get Started
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="relative z-10">
        {/* Hero Section */}
        <section className="max-w-6xl mx-auto px-6 pt-16 pb-20 text-center">
          {/* Top Pill Badge */}
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/[0.04] border border-white/10 text-xs font-medium text-violet-300 mb-7 shadow-inner">
            <Sparkles className="w-3.5 h-3.5 text-violet-400" />
            <span>AI Meeting Summarizer &amp; Bilingual Transcription</span>
            <span className="w-1 h-1 rounded-full bg-slate-600" />
            <span className="text-slate-400">English &amp; தமிழ்</span>
          </div>

          {/* Main Headline */}
          <h1 className="text-4xl sm:text-6xl lg:text-[64px] font-extrabold tracking-tight text-white leading-[1.1] max-w-4xl mx-auto">
            Turn Every Meeting Into{' '}
            <span className="bg-gradient-to-r from-violet-400 via-purple-400 to-indigo-400 bg-clip-text text-transparent">
              Structured Clarity
            </span>
          </h1>

          {/* Subtitle */}
          <p className="mt-6 text-base sm:text-lg text-slate-400 max-w-2xl mx-auto leading-relaxed">
            Upload audio recordings or capture live discussions to generate accurate{' '}
            <span className="text-slate-200 font-medium">English &amp; Tamil transcripts</span>,
            automatic speaker diarization, executive action items, and instant AI Q&amp;A.
          </p>

          {/* Primary & Secondary CTAs */}
          <div className="mt-9 flex flex-col sm:flex-row items-center justify-center gap-4">
            <button
              type="button"
              onClick={handleStart}
              className="w-full sm:w-auto px-7 py-3.5 rounded-xl font-semibold text-white bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 shadow-xl shadow-violet-600/25 flex items-center justify-center gap-2 transition-all hover:-translate-y-0.5 cursor-pointer"
            >
              <span>Start Free Workspace</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <a
              href="#preview"
              className="w-full sm:w-auto px-7 py-3.5 rounded-xl font-semibold text-slate-200 bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 flex items-center justify-center gap-2 transition-all"
            >
              <Play className="w-4 h-4 text-violet-400 fill-violet-400" />
              <span>See Interactive Preview</span>
            </a>
          </div>

          {/* Trust Micro-bar */}
          <div className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-slate-500">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> Multi-speaker detection
            </span>
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> Code-mixed Tamil + English
            </span>
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> One-click PDF &amp; Doc export
            </span>
          </div>

          {/* Interactive Product Preview Mockup (Above-the-Fold Anchor) */}
          <div id="preview" className="mt-14 relative max-w-5xl mx-auto text-left">
            {/* Outer Glow Ring */}
            <div className="absolute -inset-1 rounded-2xl bg-gradient-to-r from-violet-600/30 via-indigo-500/20 to-purple-600/30 blur-xl opacity-75 pointer-events-none" />

            <div className="relative rounded-2xl bg-[#0D0E1C]/95 border border-white/10 shadow-2xl overflow-hidden backdrop-blur-md">
              {/* Mock Window Header */}
              <div className="px-4 py-3 border-b border-white/[0.07] bg-white/[0.02] flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-rose-500/70" />
                  <span className="w-3 h-3 rounded-full bg-amber-500/70" />
                  <span className="w-3 h-3 rounded-full bg-emerald-500/70" />
                  <span className="ml-3 text-xs font-medium text-slate-400 hidden sm:inline">
                    Product_Sprint_Sync_Dec16.mp3 • 24m 18s
                  </span>
                </div>

                {/* Interactive Tab Switcher inside Mockup */}
                <div className="flex items-center gap-1 bg-black/40 p-1 rounded-lg border border-white/[0.06]">
                  <button
                    type="button"
                    onClick={() => setActiveTab('transcript')}
                    className={`px-3 py-1 rounded-md text-xs font-medium transition-all cursor-pointer ${
                      activeTab === 'transcript'
                        ? 'bg-violet-600 text-white shadow'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Diarized Transcript
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('summary')}
                    className={`px-3 py-1 rounded-md text-xs font-medium transition-all cursor-pointer ${
                      activeTab === 'summary'
                        ? 'bg-violet-600 text-white shadow'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    AI Summary &amp; Tasks
                  </button>
                </div>
              </div>

              {/* Mock Window Body */}
              <div className="p-6 grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Left 2 Columns: Dynamic Preview */}
                <div className="lg:col-span-2 space-y-4">
                  {activeTab === 'transcript' ? (
                    <>
                      <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.06] flex gap-3.5">
                        <div className="w-8 h-8 rounded-lg bg-violet-500/20 border border-violet-500/30 flex items-center justify-center text-xs font-bold text-violet-300 shrink-0">
                          S1
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-violet-300">Speaker 1 (Lead)</span>
                            <span className="text-[11px] text-slate-500">01:14</span>
                          </div>
                          <p className="mt-1 text-sm text-slate-300 leading-relaxed">
                            Let’s finalize the API latency benchmarks today. நம்ம backend response time 300ms-க்கு கீழ இருக்கணும்.
                          </p>
                        </div>
                      </div>

                      <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.06] flex gap-3.5">
                        <div className="w-8 h-8 rounded-lg bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-xs font-bold text-emerald-300 shrink-0">
                          S2
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-emerald-300">Speaker 2 (Dev)</span>
                            <span className="text-[11px] text-slate-500">01:42</span>
                          </div>
                          <p className="mt-1 text-sm text-slate-300 leading-relaxed">
                            Agreed. I’ve cached the diarization pipeline and updated the Supabase schema. Ready for QA deployment by Friday.
                          </p>
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.06] space-y-3">
                      <div className="text-xs font-semibold uppercase tracking-wider text-violet-400">
                        Key Decisions &amp; Action Items
                      </div>
                      <ul className="space-y-2.5 text-sm text-slate-300">
                        <li className="flex items-start gap-2.5">
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                          <span>Enforce &lt;300ms backend API latency target across endpoints.</span>
                        </li>
                        <li className="flex items-start gap-2.5">
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                          <span>Complete Supabase schema migration and caching before Friday QA.</span>
                        </li>
                        <li className="flex items-start gap-2.5">
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                          <span>Share bilingual summary report with stakeholders.</span>
                        </li>
                      </ul>
                    </div>
                  )}
                </div>

                {/* Right Column: Quick AI Q&A Card */}
                <div className="rounded-xl bg-gradient-to-b from-violet-950/40 to-[#0B0C18] border border-violet-500/20 p-4 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-semibold text-violet-300 mb-3">
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>Ask MeetMind AI</span>
                    </div>
                    <div className="p-2.5 rounded-lg bg-black/40 border border-white/[0.06] text-xs text-slate-400 mb-3">
                      “When is the QA deployment scheduled?”
                    </div>
                    <div className="p-3 rounded-lg bg-violet-600/15 border border-violet-500/25 text-xs text-slate-200 leading-relaxed">
                      Speaker 2 confirmed that QA deployment will be ready by <strong className="text-white">Friday</strong> after finalizing the Supabase schema updates.
                    </div>
                  </div>
                  <div className="mt-4 pt-3 border-t border-white/[0.06] flex items-center justify-between text-[11px] text-slate-500">
                    <span>99.2% Diarization Confidence</span>
                    <span className="text-emerald-400">● Synced</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Core Features Grid */}
        <section id="features" className="max-w-6xl mx-auto px-6 py-20 border-t border-white/[0.06]">
          <div className="text-center max-w-2xl mx-auto mb-14">
            <h2 className="text-2xl sm:text-4xl font-bold text-white tracking-tight">
              Built for Bilingual Teams &amp; Deep Focus
            </h2>
            <p className="mt-3 text-slate-400 text-sm sm:text-base">
              Everything you need to capture, organize, and query spoken conversations without manual note-taking.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            {/* Feature 1 */}
            <div className="group p-6 rounded-2xl bg-[#0D0E1C]/80 border border-white/[0.07] hover:border-violet-500/40 transition-all hover:-translate-y-1">
              <div className="w-11 h-11 rounded-xl bg-violet-500/10 border border-violet-500/20 flex items-center justify-center mb-5 group-hover:scale-105 transition-transform">
                <Mic className="w-5 h-5 text-violet-400" />
              </div>
              <h3 className="text-base font-semibold text-white mb-2">
                Speaker Diarization
              </h3>
              <p className="text-sm text-slate-400 leading-relaxed">
                Automatically separates and labels every speaker in multi-person meetings with timestamp precision.
              </p>
            </div>

            {/* Feature 2 */}
            <div className="group p-6 rounded-2xl bg-[#0D0E1C]/80 border border-white/[0.07] hover:border-indigo-500/40 transition-all hover:-translate-y-1">
              <div className="w-11 h-11 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center mb-5 group-hover:scale-105 transition-transform">
                <FileText className="w-5 h-5 text-indigo-400" />
              </div>
              <h3 className="text-base font-semibold text-white mb-2">
                Actionable Summaries
              </h3>
              <p className="text-sm text-slate-400 leading-relaxed">
                Condenses hour-long calls into crisp executive briefs, key decisions, and assigned follow-up tasks.
              </p>
            </div>

            {/* Feature 3 */}
            <div className="group p-6 rounded-2xl bg-[#0D0E1C]/80 border border-white/[0.07] hover:border-emerald-500/40 transition-all hover:-translate-y-1">
              <div className="w-11 h-11 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mb-5 group-hover:scale-105 transition-transform">
                <ShieldCheck className="w-5 h-5 text-emerald-400" />
              </div>
              <h3 className="text-base font-semibold text-white mb-2">
                Private &amp; Synced
              </h3>
              <p className="text-sm text-slate-400 leading-relaxed">
                Your meeting transcripts and audio stay securely isolated in your workspace, synced across devices.
              </p>
            </div>

            {/* Feature 4 */}
            <div className="group p-6 rounded-2xl bg-[#0D0E1C]/80 border border-white/[0.07] hover:border-amber-500/40 transition-all hover:-translate-y-1">
              <div className="w-11 h-11 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center mb-5 group-hover:scale-105 transition-transform">
                <Languages className="w-5 h-5 text-amber-400" />
              </div>
              <h3 className="text-base font-semibold text-white mb-2">
                English + Tamil Native
              </h3>
              <p className="text-sm text-slate-400 leading-relaxed">
                Handles seamless Tanglish and bilingual switching without losing context or technical terms.
              </p>
            </div>
          </div>
        </section>

        {/* 3-Step Workflow Section */}
        <section id="workflow" className="max-w-5xl mx-auto px-6 py-16">
          <div className="rounded-3xl bg-gradient-to-b from-white/[0.04] to-transparent border border-white/[0.08] p-8 sm:p-12">
            <div className="text-center mb-10">
              <h2 className="text-2xl sm:text-3xl font-bold text-white">
                From Raw Audio to Clarity in 3 Steps
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              <div className="flex flex-col items-center text-center">
                <div className="w-12 h-12 rounded-2xl bg-violet-600/20 border border-violet-500/30 flex items-center justify-center text-violet-300 font-bold mb-4">
                  <UploadCloud className="w-5 h-5" />
                </div>
                <h4 className="font-semibold text-white mb-1.5">1. Upload or Record</h4>
                <p className="text-xs sm:text-sm text-slate-400">
                  Drop an MP3/WAV file or record live directly from your browser mic.
                </p>
              </div>

              <div className="flex flex-col items-center text-center">
                <div className="w-12 h-12 rounded-2xl bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center text-indigo-300 font-bold mb-4">
                  <Zap className="w-5 h-5" />
                </div>
                <h4 className="font-semibold text-white mb-1.5">2. AI Transcribes &amp; Splits</h4>
                <p className="text-xs sm:text-sm text-slate-400">
                  Identifies speakers and transcribes English &amp; Tamil accurately.
                </p>
              </div>

              <div className="flex flex-col items-center text-center">
                <div className="w-12 h-12 rounded-2xl bg-emerald-600/20 border border-emerald-500/30 flex items-center justify-center text-emerald-300 font-bold mb-4">
                  <Clock className="w-5 h-5" />
                </div>
                <h4 className="font-semibold text-white mb-1.5">3. Export &amp; Ask AI</h4>
                <p className="text-xs sm:text-sm text-slate-400">
                  Download structured reports or chat with your meeting notes instantly.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Bottom CTA Banner */}
        <section className="max-w-4xl mx-auto px-6 py-16 text-center">
          <div className="rounded-3xl bg-gradient-to-r from-violet-900/40 via-indigo-900/40 to-purple-900/40 border border-violet-500/25 p-10 sm:p-12">
            <h2 className="text-2xl sm:text-4xl font-bold text-white">
              Ready to upgrade your meeting workflow?
            </h2>
            <p className="mt-3 text-slate-300 text-sm sm:text-base max-w-xl mx-auto">
              Create your free MeetMind AI workspace and turn your next discussion into clean, searchable knowledge.
            </p>
            <button
              type="button"
              onClick={handleStart}
              className="mt-7 px-8 py-3.5 rounded-xl font-semibold text-white bg-violet-600 hover:bg-violet-500 shadow-lg shadow-violet-600/30 inline-flex items-center gap-2 transition-all cursor-pointer"
            >
              <span>Launch Workspace Now</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </section>
      </main>

      {/* Clean Footer */}
      <footer className="relative z-10 border-t border-white/[0.06] py-8 px-6 text-center text-xs text-slate-500">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-slate-400 font-medium">
            <Sparkles className="w-4 h-4 text-violet-400" />
            <span>MeetMind AI</span>
          </div>
          <p>© {new Date().getFullYear()} MeetMind AI. Built for multilingual clarity.</p>
        </div>
      </footer>
    </div>
  );
}