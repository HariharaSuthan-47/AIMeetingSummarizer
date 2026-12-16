import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { meetingApi } from "../services/api";
import { useAudioRecorder } from "../hooks/useAudioRecorder";
import { useMeetingSocket } from "../hooks/useMeetingSocket";

const SESSION_STORAGE_KEY = "meetmind_active_session_v1";
const PREFS_STORAGE_KEY = "meetmind_user_prefs_v1";

const MeetingContext = createContext(null);

function loadSessionState() {
  try {
    const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function loadPreferences() {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    return raw
      ? JSON.parse(raw)
      : {
          theme: "dark",
          defaultLanguage: "auto",
          defaultNoiseReduction: true,
        };
  } catch {
    return {
      theme: "dark",
      defaultLanguage: "auto",
      defaultNoiseReduction: true,
    };
  }
}

export function MeetingProvider({ children }) {
  const savedSession = useRef(loadSessionState()).current;
  const [preferences, setPreferences] = useState(loadPreferences);

  const [studioForm, setStudioForm] = useState(
    savedSession?.studioForm || {
      title: "",
      language: preferences.defaultLanguage || "auto",
      noiseReduction: preferences.defaultNoiseReduction ?? true,
    }
  );

  const [activeMeeting, setActiveMeeting] = useState(
    savedSession?.activeMeeting || null
  );
  const [liveTranscript, setLiveTranscript] = useState(
    savedSession?.liveTranscript || []
  );
  const [liveSpeakers, setLiveSpeakers] = useState(
    savedSession?.liveSpeakers || []
  );
  const [liveBookmarks, setLiveBookmarks] = useState(
    savedSession?.liveBookmarks || []
  );
  const [liveChunks, setLiveChunks] = useState(savedSession?.liveChunks || []);
  const [statusText, setStatusText] = useState(
    savedSession?.statusText || "Ready"
  );
  const [recordingError, setRecordingError] = useState("");
  const [isCreatingSession, setIsCreatingSession] = useState(false);
  const [isFinalizingSession, setIsFinalizingSession] = useState(false);

  const latestElapsedRef = useRef(savedSession?.elapsedSeconds || 0);

  const [meetingsList, setMeetingsList] = useState([]);
  const [meetingsLoaded, setMeetingsLoaded] = useState(false);
  const [meetingsLoading, setMeetingsLoading] = useState(false);
  const [meetingsSearchQuery, setMeetingsSearchQuery] = useState("");
  const [meetingDetailsCache, setMeetingDetailsCache] = useState({});
  const [speakerAnalyticsCache, setSpeakerAnalyticsCache] = useState({});
  const [summarizingIds, setSummarizingIds] = useState({});
  const [backendStatus, setBackendStatus] = useState("checking");

  // Apply Dark/Light theme cleanly
  useEffect(() => {
    const root = document.documentElement;
    if (preferences.theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    try {
      localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(preferences));
    } catch {
      // Ignore storage quota issues
    }
  }, [preferences]);

  const updatePreferences = useCallback((patch) => {
    setPreferences((prev) => {
      const next = { ...prev, ...patch };
      if (
        patch.defaultLanguage !== undefined ||
        patch.defaultNoiseReduction !== undefined
      ) {
        setStudioForm((form) => ({
          ...form,
          language: patch.defaultLanguage ?? form.language,
          noiseReduction: patch.defaultNoiseReduction ?? form.noiseReduction,
        }));
      }
      return next;
    });
  }, []);

  // Restore active meeting state from backend after browser refresh
  useEffect(() => {
    if (!savedSession?.activeMeeting?.id) return;
    meetingApi
      .getMeeting(savedSession.activeMeeting.id)
      .then((fresh) => {
        setActiveMeeting(fresh);
        setLiveTranscript(fresh.transcript || []);
        setLiveSpeakers(fresh.detected_speakers || []);
        setLiveBookmarks(fresh.bookmarks || []);
        setLiveChunks(fresh.chunks || []);
        setStatusText(fresh.status || "Ready");
      })
      .catch(() => {
        // Meeting might have been deleted on backend
      });
  }, [savedSession]);

  // Health check once on app mount
  useEffect(() => {
    meetingApi
      .health()
      .then(() => setBackendStatus("online"))
      .catch(() => setBackendStatus("offline"));
  }, []);

  // WebSocket event handler for live recording
  const handleWsEvent = useCallback((event) => {
    if (event.type === "state_sync" && event.meeting) {
      setLiveTranscript(event.meeting.transcript || []);
      setLiveSpeakers(event.meeting.detected_speakers || []);
      setLiveBookmarks(event.meeting.bookmarks || []);
      setLiveChunks(event.meeting.chunks || []);
      setStatusText(event.meeting.status || "Ready");
    } else if (event.type === "transcript_update") {
      setLiveTranscript((prev) => {
        const filtered = prev.filter((s) => s.chunk_index !== event.chunk_index);
        return [...filtered, ...(event.segments || [])].sort(
          (a, b) => a.start_time - b.start_time
        );
      });
      if (event.detected_speakers) setLiveSpeakers(event.detected_speakers);
    } else if (event.type === "speakers_updated") {
      setLiveSpeakers(event.detected_speakers || []);
      setLiveTranscript(event.transcript || []);
    } else if (event.type === "segment_edited" && event.segment) {
      setLiveTranscript((prev) =>
        prev.map((s) => (s.id === event.segment.id ? event.segment : s))
      );
      if (event.detected_speakers) setLiveSpeakers(event.detected_speakers);
    } else if (event.type === "transcript_trimmed") {
      setLiveTranscript(event.transcript || []);
    } else if (event.type === "bookmark_added" && event.bookmark) {
      setLiveBookmarks((prev) => {
        if (prev.some((b) => b.id === event.bookmark.id)) return prev;
        return [...prev, event.bookmark];
      });
    } else if (event.type === "status_update" && event.status) {
      setStatusText(event.status);
    }
  }, []);

  const { connected: wsConnected } = useMeetingSocket(
    activeMeeting?.id,
    handleWsEvent
  );

  const handleChunkUploaded = useCallback((chunkIndex) => {
    setLiveChunks((prev) => {
      const exists = prev.some((c) => c.chunk_index === chunkIndex);
      if (exists) {
        return prev.map((c) =>
          c.chunk_index === chunkIndex ? { ...c, status: "completed" } : c
        );
      }
      return [
        ...prev,
        {
          chunk_index: chunkIndex,
          start_offset: chunkIndex * 5,
          status: "completed",
        },
      ];
    });
  }, []);

  const handleElapsedChange = useCallback((sec) => {
    latestElapsedRef.current = sec;
  }, []);

  const recorder = useAudioRecorder({
    meetingId: activeMeeting?.id,
    initialElapsedSeconds: latestElapsedRef.current,
    initialChunkIndex: liveChunks.length,
    onElapsedChange: handleElapsedChange,
    onChunkUploaded: handleChunkUploaded,
    onError: setRecordingError,
  });

  // Keep stable refs to recorder methods so callbacks never recreate on ticks
  const recorderActionsRef = useRef(recorder);
  recorderActionsRef.current = recorder;

  // Persist session metadata ONLY when paused/idle (avoids main-thread lag during live capture)
  useEffect(() => {
    if (recorder.isRecording && !recorder.isPaused) return;

    const timer = setTimeout(() => {
      try {
        const snapshot = {
          studioForm,
          activeMeeting: activeMeeting
            ? {
                id: activeMeeting.id,
                title: activeMeeting.title,
                status: activeMeeting.status,
                language: activeMeeting.language,
                enable_noise_reduction: activeMeeting.enable_noise_reduction,
                created_at: activeMeeting.created_at,
              }
            : null,
          liveTranscript,
          liveSpeakers,
          liveBookmarks,
          liveChunks,
          statusText,
          elapsedSeconds: latestElapsedRef.current,
        };
        sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(snapshot));
      } catch {
        // Ignore sessionStorage errors
      }
    }, 500);

    return () => clearTimeout(timer);
  }, [
    recorder.isRecording,
    recorder.isPaused,
    studioForm,
    activeMeeting,
    liveTranscript,
    liveSpeakers,
    liveBookmarks,
    liveChunks,
    statusText,
  ]);

  const createAndStartSession = useCallback(async () => {
    setRecordingError("");
    const cleanTitle =
      studioForm.title.trim() || `Meeting ${new Date().toLocaleDateString()}`;
    setIsCreatingSession(true);
    try {
      const created = await meetingApi.createMeeting({
        title: cleanTitle,
        language: studioForm.language,
        enable_noise_reduction: studioForm.noiseReduction,
      });

      setLiveTranscript([]);
      setLiveSpeakers([]);
      setLiveBookmarks([]);
      setLiveChunks([]);
      latestElapsedRef.current = 0;
      recorderActionsRef.current.resetTimer();
      setActiveMeeting(created);
      setStatusText("Recording");
      setMeetingsLoaded(false);

      await recorderActionsRef.current.startRecording(created.id);
      return created;
    } catch (err) {
      setRecordingError(`Recording start failed: ${err.message}`);
      setStatusText("Failed");
      return null;
    } finally {
      setIsCreatingSession(false);
    }
  }, [studioForm]);

  const stopAndFinalizeSession = useCallback(async () => {
    if (!activeMeeting?.id) return null;
    setIsFinalizingSession(true);
    setStatusText("Processing");
    setRecordingError("");
    try {
      const finalized = await recorderActionsRef.current.stopRecording();
      if (finalized) {
        setMeetingDetailsCache((prev) => ({
          ...prev,
          [finalized.id]: finalized,
        }));
        setMeetingsLoaded(false);
        setActiveMeeting(null);
        setLiveTranscript([]);
        setLiveSpeakers([]);
        setLiveBookmarks([]);
        setLiveChunks([]);
        latestElapsedRef.current = 0;
        setStatusText("Ready");
        setStudioForm((prev) => ({ ...prev, title: "" }));
        sessionStorage.removeItem(SESSION_STORAGE_KEY);
      }
      return finalized;
    } catch (err) {
      setRecordingError(`Failed to finalize meeting: ${err.message}`);
      setStatusText("Failed");
      return null;
    } finally {
      setIsFinalizingSession(false);
    }
  }, [activeMeeting]);

  const discardActiveSession = useCallback(async () => {
    const meetingIdToDiscard = activeMeeting?.id;

    // 1. Stop microphone & MediaRecorder immediately without finalizing
    try {
      if (typeof recorderActionsRef.current.cancelRecording === "function") {
        recorderActionsRef.current.cancelRecording();
      } else if (
        recorderActionsRef.current.isRecording &&
        typeof recorderActionsRef.current.stopRecording === "function"
      ) {
        await recorderActionsRef.current.stopRecording({ skipFinalize: true });
      }
    } catch {
      // Ignore recorder teardown warnings
    }

    // 2. Clear frontend live session state immediately
    setActiveMeeting(null);
    setLiveTranscript([]);
    setLiveSpeakers([]);
    setLiveBookmarks([]);
    setLiveChunks([]);
    latestElapsedRef.current = 0;
    recorderActionsRef.current.resetTimer();
    setStatusText("Ready");
    setRecordingError("");
    setStudioForm((prev) => ({ ...prev, title: "" }));
    sessionStorage.removeItem(SESSION_STORAGE_KEY);

    // 3. Delete the discarded session from backend/Supabase so it doesn't clutter saved meetings
    if (meetingIdToDiscard) {
      setMeetingsList((prev) =>
        prev.filter((m) => m.id !== meetingIdToDiscard)
      );
      setMeetingDetailsCache((prev) => {
        const next = { ...prev };
        delete next[meetingIdToDiscard];
        return next;
      });
      try {
        await meetingApi.deleteMeeting(meetingIdToDiscard);
      } catch {
        // Ignore if already deleted or not yet persisted
      }
    }
  }, [activeMeeting]);

  const addLiveBookmark = useCallback(
    async ({ timestamp, label, note = "", segmentType = "bookmark" }) => {
      if (!activeMeeting?.id) return;
      try {
        const res = await meetingApi.addBookmark(activeMeeting.id, {
          timestamp: timestamp ?? latestElapsedRef.current,
          label,
          note,
          segment_type: segmentType,
        });
        if (res?.bookmark) {
          setLiveBookmarks((prev) =>
            prev.some((b) => b.id === res.bookmark.id)
              ? prev
              : [...prev, res.bookmark]
          );
        }
      } catch (err) {
        setRecordingError(err.message);
      }
    },
    [activeMeeting]
  );

  const retryLiveChunk = useCallback(
    async (chunkIndex) => {
      if (!activeMeeting?.id) return;
      try {
        await meetingApi.retryChunk(activeMeeting.id, chunkIndex);
      } catch (err) {
        setRecordingError(err.message);
      }
    },
    [activeMeeting]
  );

  const registerUploadedMeeting = useCallback((meeting) => {
    if (!meeting?.id) return;
    setMeetingDetailsCache((prev) => ({ ...prev, [meeting.id]: meeting }));
    setMeetingsList((prev) => {
      const filtered = prev.filter((m) => m.id !== meeting.id);
      return [meeting, ...filtered];
    });
    setMeetingsLoaded(true);
  }, []);

  const fetchMeetings = useCallback(
    async (search = "", force = false) => {
      if (!force && meetingsLoaded && search === meetingsSearchQuery) {
        return meetingsList;
      }
      setMeetingsLoading(true);
      try {
        const data = await meetingApi.listMeetings(search);
        const items = data.meetings || [];
        setMeetingsList(items);
        setMeetingsSearchQuery(search);
        setMeetingsLoaded(true);
        return items;
      } finally {
        setMeetingsLoading(false);
      }
    },
    [meetingsLoaded, meetingsSearchQuery, meetingsList]
  );

  const deleteMeetingById = useCallback(async (meetingId) => {
    await meetingApi.deleteMeeting(meetingId);
    setMeetingsList((prev) => prev.filter((m) => m.id !== meetingId));
    setMeetingDetailsCache((prev) => {
      const next = { ...prev };
      delete next[meetingId];
      return next;
    });
    setSpeakerAnalyticsCache((prev) => {
      const next = { ...prev };
      delete next[meetingId];
      return next;
    });
  }, []);

  const fetchMeetingDetail = useCallback(
    async (meetingId, force = false) => {
      if (!force && meetingDetailsCache[meetingId]) {
        return meetingDetailsCache[meetingId];
      }
      const data = await meetingApi.getMeeting(meetingId);
      setMeetingDetailsCache((prev) => ({ ...prev, [meetingId]: data }));
      return data;
    },
    [meetingDetailsCache]
  );

  const fetchSpeakerAnalytics = useCallback(
    async (meetingId, force = false) => {
      if (!force && speakerAnalyticsCache[meetingId]) {
        return speakerAnalyticsCache[meetingId];
      }
      const data = await meetingApi.getSpeakerAnalytics(meetingId);
      setSpeakerAnalyticsCache((prev) => ({ ...prev, [meetingId]: data }));
      return data;
    },
    [speakerAnalyticsCache]
  );

  const generateMeetingSummary = useCallback(
    async (meetingId, forceRegenerate = false) => {
      if (summarizingIds[meetingId]) return null;
      const existing = meetingDetailsCache[meetingId];
      if (!forceRegenerate && existing?.summary) {
        return existing;
      }

      setSummarizingIds((prev) => ({ ...prev, [meetingId]: true }));
      try {
        const res = await meetingApi.summarizeMeeting(
          meetingId,
          forceRegenerate
        );
        setMeetingDetailsCache((prev) => {
          const current = prev[meetingId] || { id: meetingId };
          return {
            ...prev,
            [meetingId]: {
              ...current,
              summary: res.summary,
              status: "Completed",
            },
          };
        });
        setMeetingsList((prev) =>
          prev.map((m) =>
            m.id === meetingId
              ? { ...m, summary: res.summary, status: "Completed" }
              : m
          )
        );
        return res;
      } finally {
        setSummarizingIds((prev) => {
          const next = { ...prev };
          delete next[meetingId];
          return next;
        });
      }
    },
    [summarizingIds, meetingDetailsCache]
  );

  const renameMeetingSpeaker = useCallback(
    async (meetingId, oldName, newName) => {
      const updated = await meetingApi.renameSpeaker(
        meetingId,
        oldName,
        newName
      );
      if (activeMeeting?.id === meetingId) {
        setLiveSpeakers(updated.detected_speakers || []);
        setLiveTranscript(updated.transcript || []);
      }
      setMeetingDetailsCache((prev) => ({ ...prev, [meetingId]: updated }));
      setSpeakerAnalyticsCache((prev) => {
        const next = { ...prev };
        delete next[meetingId];
        return next;
      });
      setMeetingsList((prev) =>
        prev.map((m) =>
          m.id === meetingId
            ? {
                ...m,
                detected_speakers:
                  updated.detected_speakers || m.detected_speakers,
              }
            : m
        )
      );
      return updated;
    },
    [activeMeeting]
  );

  const editMeetingSegment = useCallback(
    async (meetingId, segmentId, patch) => {
      const updated = await meetingApi.editSegment(
        meetingId,
        segmentId,
        patch
      );
      if (activeMeeting?.id === meetingId) {
        setLiveSpeakers(updated.detected_speakers || []);
        setLiveTranscript(updated.transcript || []);
      }
      setMeetingDetailsCache((prev) => ({ ...prev, [meetingId]: updated }));
      if (patch.speaker !== undefined) {
        setSpeakerAnalyticsCache((prev) => {
          const next = { ...prev };
          delete next[meetingId];
          return next;
        });
      }
      return updated;
    },
    [activeMeeting]
  );

  const trimMeetingTranscript = useCallback(
    async (meetingId, segmentIdsToRemove) => {
      const updated = await meetingApi.trimTranscript(
        meetingId,
        segmentIdsToRemove
      );
      if (activeMeeting?.id === meetingId) {
        setLiveTranscript(updated.transcript || []);
      }
      setMeetingDetailsCache((prev) => ({ ...prev, [meetingId]: updated }));
      setSpeakerAnalyticsCache((prev) => {
        const next = { ...prev };
        delete next[meetingId];
        return next;
      });
      return updated;
    },
    [activeMeeting]
  );

  const value = useMemo(
    () => ({
      preferences,
      updatePreferences,
      backendStatus,
      studioForm,
      setStudioForm,
      activeMeeting,
      liveTranscript,
      liveSpeakers,
      liveBookmarks,
      liveChunks,
      statusText,
      wsConnected,
      recordingError,
      setRecordingError,
      isCreatingSession,
      isFinalizingSession,
      recorder,
      createAndStartSession,
      stopAndFinalizeSession,
      discardActiveSession,
      addLiveBookmark,
      retryLiveChunk,
      registerUploadedMeeting,
      meetingsList,
      meetingsLoaded,
      meetingsLoading,
      meetingsSearchQuery,
      fetchMeetings,
      deleteMeetingById,
      meetingDetailsCache,
      fetchMeetingDetail,
      speakerAnalyticsCache,
      fetchSpeakerAnalytics,
      summarizingIds,
      generateMeetingSummary,
      renameMeetingSpeaker,
      editMeetingSegment,
      trimMeetingTranscript,
    }),
    [
      preferences,
      updatePreferences,
      backendStatus,
      studioForm,
      activeMeeting,
      liveTranscript,
      liveSpeakers,
      liveBookmarks,
      liveChunks,
      statusText,
      wsConnected,
      recordingError,
      isCreatingSession,
      isFinalizingSession,
      recorder,
      createAndStartSession,
      stopAndFinalizeSession,
      discardActiveSession,
      addLiveBookmark,
      retryLiveChunk,
      registerUploadedMeeting,
      meetingsList,
      meetingsLoaded,
      meetingsLoading,
      meetingsSearchQuery,
      fetchMeetings,
      deleteMeetingById,
      meetingDetailsCache,
      fetchMeetingDetail,
      speakerAnalyticsCache,
      fetchSpeakerAnalytics,
      summarizingIds,
      generateMeetingSummary,
      renameMeetingSpeaker,
      editMeetingSegment,
      trimMeetingTranscript,
    ]
  );

  return (
    <MeetingContext.Provider value={value}>{children}</MeetingContext.Provider>
  );
}

export function useMeetingContext() {
  const ctx = useContext(MeetingContext);
  if (!ctx) {
    throw new Error("useMeetingContext must be used inside a MeetingProvider");
  }
  return ctx;
}