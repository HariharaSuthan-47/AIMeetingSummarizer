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
          <div className="relative min-h-screen w-full overflow-x-hidden bg-gradient-to-br from-lavender-50 via-lavender-100/40 to-lavender-200/30 text-midnight-950 dark:from-midnight-950 dark:via-midnight-900 dark:to-midnight-950 dark:text-lavender-50 transition-colors duration-200">
            {/* Ambient Lavender Glow Orbs */}
            <div className="pointer-events-none fixed inset-0 overflow-hidden">
              <div className="absolute -left-24 -top-24 h-80 w-80 rounded-full bg-lavender-500/15 blur-3xl dark:bg-lavender-500/15" />
              <div className="absolute -bottom-24 -right-24 h-96 w-96 rounded-full bg-lavender-300/15 blur-3xl dark:bg-lavender-400/10" />
            </div>

            {/* Left Sidebar + Right Main Content Layout */}
            <div className="relative z-10 flex min-h-screen flex-col md:flex-row">
              <Navbar />
              <main className="flex-1 flex flex-col min-w-0 w-full max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 pb-24 md:pb-6">
                <AppRoutes />
              </main>
            </div>
          </div>
        </MeetingProvider>
      )}
    </BrowserRouter>
  );
}