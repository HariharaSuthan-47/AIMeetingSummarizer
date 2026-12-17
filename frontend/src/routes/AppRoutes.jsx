import React from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import DashboardPage from "../pages/Dashboard/DashboardPage";
import AudioRecordingPage from "../pages/Recording/AudioRecordingPage";
import MeetingsPage from "../pages/Meetings/MeetingsPage";
import MeetingDetailPage from "../pages/Meetings/MeetingDetailPage";
// import DocumentLibraryPage from "../pages/Documents/DocumentLibraryPage";
import CalendarPage from "../pages/Calendar/CalendarPage";
import SettingsPage from "../pages/Settings/SettingsPage";

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="/dashboard" element={<DashboardPage />} />
      <Route path="/record" element={<AudioRecordingPage />} />
      <Route path="/meetings" element={<MeetingsPage />} />
      <Route path="/meetings/:meetingId" element={<MeetingDetailPage />} />
      {/* <Route path="/documents" element={<DocumentLibraryPage />} /> */}
      <Route path="/calendar" element={<CalendarPage />} />
      <Route path="/settings" element={<SettingsPage />} />
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}