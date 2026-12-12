import React from "react";
import { BrowserRouter } from "react-router-dom";
import { MeetingProvider } from "./context/MeetingContext";
import Navbar from "./components/layout/Navbar";
import AppRoutes from "./routes/AppRoutes";

export default function App() {
  return (
    <BrowserRouter>
      <MeetingProvider>
        <div className="relative min-h-screen w-full overflow-x-hidden bg-gradient-to-br from-slate-50 via-indigo-50/30 to-slate-100 text-slate-900 dark:from-slate-950 dark:via-indigo-950/20 dark:to-slate-950 dark:text-slate-100">
          {/* Ambient Liquid Glass Glow Orbs */}
          <div className="pointer-events-none fixed inset-0 overflow-hidden">
            <div className="absolute -left-24 -top-24 h-80 w-80 rounded-full bg-indigo-500/10 blur-3xl dark:bg-indigo-500/15" />
            <div className="absolute -bottom-24 -right-24 h-96 w-96 rounded-full bg-purple-500/10 blur-3xl dark:bg-purple-500/15" />
          </div>

          <div className="relative z-10 flex min-h-screen flex-col">
            <Navbar />
            <main className="flex-1 pb-24 md:pb-10">
              <AppRoutes />
            </main>
          </div>
        </div>
      </MeetingProvider>
    </BrowserRouter>
  );
}
