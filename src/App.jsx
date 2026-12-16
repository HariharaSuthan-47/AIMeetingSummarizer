import React, { useEffect, useState } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { supabase } from "./supabaseClient";
import { MeetingProvider } from "./context/MeetingContext";
import Navbar from "./components/layout/Navbar";
import AppRoutes from "./routes/AppRoutes";
import LandingPage from "./pages/Landing/LandingPage";
import AuthPage from "./pages/Auth/AuthPage";

export default function App() {
  const [session, setSession] = useState(undefined);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
    });

    return () => subscription.unsubscribe();
  }, []);

  if (session === undefined) return null;

  return (
    <BrowserRouter>
      {!session ? (
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<AuthPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      ) : (
        <MeetingProvider>
          <div className="relative min-h-screen w-full overflow-x-hidden bg-slate-50 text-slate-900 dark:bg-[#0B0B12] dark:text-slate-100 transition-colors duration-200">
            {/* Ambient Obsidian-Indigo Studio Glow Orbs */}
            <div className="pointer-events-none fixed inset-0 overflow-hidden">
              <div className="absolute -left-28 -top-28 h-96 w-96 rounded-full bg-indigo-600/12 blur-3xl" />
              <div className="absolute -bottom-28 -right-28 h-[28rem] w-[28rem] rounded-full bg-purple-600/10 blur-3xl" />
            </div>

            {/* Left Sidebar + Right Main Content Layout */}
            <div className="relative z-10 flex min-h-screen flex-col md:flex-row">
              <Navbar />
              <main className="mx-auto flex w-full max-w-[1600px] min-w-0 flex-1 flex-col px-4 pt-4 pb-24 sm:px-6 sm:pt-6 md:pb-6 lg:px-8">
                <AppRoutes />
              </main>
            </div>
          </div>
        </MeetingProvider>
      )}
    </BrowserRouter>
  );
}