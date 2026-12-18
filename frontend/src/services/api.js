import { supabase } from "../supabaseClient";

const configuredBaseUrl =
  import.meta.env.VITE_API_URL || import.meta.env.VITE_API_BASE_URL;
const rawBaseUrl =
  configuredBaseUrl ||
  (import.meta.env.DEV ? "http://127.0.0.1:8000/api/v1" : "");
const trimmedBaseUrl = rawBaseUrl.replace(/\/+$/, "");
export const API_BASE_URL = trimmedBaseUrl
  ? trimmedBaseUrl.endsWith("/api/v1")
    ? trimmedBaseUrl
    : `${trimmedBaseUrl}/api/v1`
  : "";

function normalizeEndpoint(endpoint) {
  const cleanEndpoint = endpoint.replace(/^\/api\/v1/, "");
  return cleanEndpoint.startsWith("/") ? cleanEndpoint : `/${cleanEndpoint}`;
}

function requireApiBaseUrl() {
  if (!API_BASE_URL) {
    throw new Error("VITE_API_URL is not configured for this production build.");
  }
  return API_BASE_URL;
}

function readLocalAuthEntry() {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith("sb-") && key.endsWith("-auth-token")) {
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        return JSON.parse(raw);
      }
    }
  } catch {
    // Ignore storage access or JSON parse issues
  }
  return null;
}

/**
 * Extracts the logged-in Supabase user's UUID from localStorage.
 */
export function getCurrentUserId() {
  try {
    const parsed = readLocalAuthEntry();
    const uid =
      parsed?.user?.id ||
      parsed?.currentSession?.user?.id ||
      parsed?.session?.user?.id;
    if (uid) return String(uid);

    const directId =
      localStorage.getItem("meetmind_user_id") || localStorage.getItem("user_id");
    if (directId) return directId;

    const storedUser =
      localStorage.getItem("meetmind_user") || localStorage.getItem("user");
    if (storedUser) {
      const parsedUser = JSON.parse(storedUser);
      if (parsedUser?.id) return String(parsedUser.id);
    }
  } catch {
    // Ignore storage access or JSON parse issues
  }
  return "";
}

/**
 * Synchronous token read from localStorage (used by synchronous URL builders).
 */
export function getAuthToken() {
  const parsed = readLocalAuthEntry();
  const token =
    parsed?.access_token ||
    parsed?.currentSession?.access_token ||
    parsed?.session?.access_token;
  return token ? String(token) : "";
}

/**
 * Async token retrieval that automatically refreshes expired Supabase JWTs.
 */
export async function getFreshAuthToken() {
  if (supabase) {
    try {
      const { data, error } = await supabase.auth.getSession();
      if (!error && data?.session?.access_token) {
        return String(data.session.access_token);
      }
      // Explicitly attempt refresh if session expired
      const { data: refreshed } = await supabase.auth.refreshSession();
      if (refreshed?.session?.access_token) {
        return String(refreshed.session.access_token);
      }
    } catch {
      // Fallback to localStorage token below
    }
  }
  return getAuthToken();
}

export function getWebSocketUrl(meetingId) {
  const apiBaseUrl = requireApiBaseUrl();
  const resolvedBase = apiBaseUrl.startsWith("http")
    ? apiBaseUrl
    : `${window.location.origin}${normalizeEndpoint(apiBaseUrl)}`;

  const wsBase = resolvedBase.replace(/^http/, "ws");
  const token = getAuthToken();
  const query = token ? `?token=${encodeURIComponent(token)}` : "";
  return `${wsBase}/ws/meetings/${encodeURIComponent(meetingId)}${query}`;
}

export async function getFreshWebSocketUrl(meetingId) {
  await getFreshAuthToken();
  return getWebSocketUrl(meetingId);
}

export async function apiRequest(endpoint, options = {}) {
  const url = `${requireApiBaseUrl()}${normalizeEndpoint(endpoint)}`;
  const isFormData = options.body instanceof FormData;
  const token = await getFreshAuthToken();
  const userId = getCurrentUserId();

  const headers = {
    ...(isFormData ? {} : { "Content-Type": "application/json" }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(userId ? { "X-User-Id": userId } : {}),
    ...(options.headers || {}),
  };

  let response = await fetch(url, {
    ...options,
    headers,
  });

  // Retry once with a forced session refresh if backend returned 401
  if (response.status === 401 && supabase) {
    try {
      const { data } = await supabase.auth.refreshSession();
      const newToken = data?.session?.access_token;
      if (newToken && newToken !== token) {
        response = await fetch(url, {
          ...options,
          headers: {
            ...headers,
            Authorization: `Bearer ${newToken}`,
          },
        });
      }
    } catch {
      // Keep original 401 response
    }
  }

  if (!response.ok) {
    let errorDetail = `Request failed (${response.status})`;
    try {
      const errData = await response.json();
      errorDetail = errData.detail || errorDetail;
    } catch {
      // Non-JSON error response
    }
    throw new Error(errorDetail);
  }

  return response;
}

async function apiJson(endpoint, options = {}) {
  const response = await apiRequest(endpoint, options);
  if (response.status === 204) return null;
  return response.json();
}

function uploadWithProgress(
  endpoint,
  formData,
  { onProgress, signal, fallbackError } = {},
  hasRetried = false
) {
  return new Promise((resolve, reject) => {
    getFreshAuthToken()
      .then((token) => {
        const url = `${requireApiBaseUrl()}${normalizeEndpoint(endpoint)}`;
        const xhr = new XMLHttpRequest();
        const userId = getCurrentUserId();

        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable && typeof onProgress === "function") {
            const percent = Math.min(99, Math.round((event.loaded / event.total) * 100));
            onProgress(percent);
          }
        };

        xhr.open("POST", url);
        if (token) {
          xhr.setRequestHeader("Authorization", `Bearer ${token}`);
        }
        if (userId) {
          xhr.setRequestHeader("X-User-Id", userId);
        }

        if (signal) {
          if (signal.aborted) {
            xhr.abort();
            return reject(new DOMException("Upload aborted", "AbortError"));
          }
          signal.addEventListener("abort", () => xhr.abort(), { once: true });
        }

        xhr.onload = async () => {
          let data = {};
          try {
            data = JSON.parse(xhr.responseText || "{}");
          } catch {
            // Non-JSON response body
          }

          if (xhr.status >= 200 && xhr.status < 300) {
            if (typeof onProgress === "function") onProgress(100);
            resolve(data);
            return;
          }

          // Retry once with forced Supabase session refresh on 401
          if (xhr.status === 401 && !hasRetried && supabase) {
            try {
              const { data: refreshed } = await supabase.auth.refreshSession();
              const newToken = refreshed?.session?.access_token;
              if (newToken && newToken !== token) {
                const retryResult = await uploadWithProgress(
                  endpoint,
                  formData,
                  { onProgress, signal, fallbackError },
                  true
                );
                resolve(retryResult);
                return;
              }
            } catch {
              // Fall through to reject with original 401 error
            }
          }

          reject(
            new Error(data.detail || `${fallbackError || "Upload failed"} (${xhr.status})`)
          );
        };

        xhr.onerror = () => reject(new Error("Network error while uploading file."));
        xhr.onabort = () => reject(new DOMException("Upload aborted", "AbortError"));

        xhr.send(formData);
      })
      .catch(reject);
  });
}

export const meetingApi = {
  health: () => apiJson("/health"),

  createMeeting: (payload) =>
    apiJson("/meetings", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  uploadMediaFile: (
    file,
    { title = "", language = "auto", enableNoiseReduction = true } = {},
    onProgress,
    signal
  ) => {
    const formData = new FormData();
    formData.append("file", file);
    if (title.trim()) formData.append("title", title.trim());
    formData.append("language", language || "auto");
    formData.append("enable_noise_reduction", enableNoiseReduction ? "true" : "false");

    return uploadWithProgress("/meetings/upload-media", formData, {
      onProgress,
      signal,
      fallbackError: "Media upload failed",
    });
  },

  listMeetings: async (search = "", options = {}) => {
    const token = await getFreshAuthToken();
    if (!token) {
      return { meetings: [] };
    }
    const query = search ? `?search=${encodeURIComponent(search)}` : "";
    return apiJson(`/meetings${query}`, options);
  },

  getMeeting: (meetingId, options = {}) => apiJson(`/meetings/${meetingId}`, options),

  setStatus: (meetingId, status) =>
    apiJson(`/meetings/${meetingId}/status?status=${encodeURIComponent(status)}`, {
      method: "POST",
    }),

  uploadChunk: (meetingId, blob, chunkIndex, startOffset, duration = 5.0) => {
    const formData = new FormData();
    formData.append("file", blob, `chunk_${chunkIndex}.webm`);
    formData.append("chunk_index", String(chunkIndex));
    formData.append("start_offset", String(startOffset));
    formData.append("duration", String(duration));

    return apiJson(`/audio/${meetingId}/chunk`, {
      method: "POST",
      body: formData,
    });
  },

  retryChunk: (meetingId, chunkIndex) =>
    apiJson(`/audio/${meetingId}/chunks/${chunkIndex}/retry`, {
      method: "POST",
    }),

  getOriginalAudioUrl: (meetingId) => {
    const token = getAuthToken();
    const base = `${requireApiBaseUrl()}/audio/${meetingId}/original`;
    return token ? `${base}?token=${encodeURIComponent(token)}` : base;
  },

  getEnhancedAudioUrl: (meetingId) => {
    const token = getAuthToken();
    const base = `${requireApiBaseUrl()}/audio/${meetingId}/enhanced`;
    return token ? `${base}?token=${encodeURIComponent(token)}` : base;
  },

  fetchAuthenticatedAudioBlobUrl: async (meetingId, type = "original", options = {}) => {
    const endpoint =
      type === "enhanced"
        ? `/audio/${meetingId}/enhanced`
        : `/audio/${meetingId}/original`;
    const res = await apiRequest(endpoint, options);
    const blob = await res.blob();
    return window.URL.createObjectURL(blob);
  },

  stopMeeting: (meetingId) =>
    apiJson(`/meetings/${meetingId}/stop`, {
      method: "POST",
    }),

  renameSpeaker: (meetingId, oldName, newName) =>
    apiJson(`/meetings/${meetingId}/speakers/rename`, {
      method: "POST",
      body: JSON.stringify({ old_name: oldName, new_name: newName }),
    }),

  editSegment: (meetingId, segmentId, { text, speaker, isImportant } = {}) => {
    const payload = {};
    if (text !== undefined) payload.text = text;
    if (speaker !== undefined) payload.speaker = speaker;
    if (isImportant !== undefined) payload.is_important = isImportant;

    return apiJson(`/meetings/${meetingId}/transcript/${segmentId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },

  addBookmark: (meetingId, payload) =>
    apiJson(`/meetings/${meetingId}/bookmarks`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  trimTranscript: (meetingId, segmentIdsToRemove) =>
    apiJson(`/meetings/${meetingId}/transcript/trim`, {
      method: "POST",
      body: JSON.stringify({ segment_ids_to_remove: segmentIdsToRemove }),
    }),

  getSpeakerAnalytics: (meetingId) => apiJson(`/meetings/${meetingId}/speaker-analytics`),

  summarizeMeeting: (meetingId, forceRegenerate = false) =>
    apiJson(
      `/meetings/${meetingId}/summarize?force_regenerate=${forceRegenerate ? "true" : "false"}`,
      { method: "POST" }
    ),

  previewReport: (meetingId) => apiJson(`/meetings/${meetingId}/reports/preview`),

  getReportDownloadUrl: (meetingId, format) => {
    const token = getAuthToken();
    const base = `${requireApiBaseUrl()}/meetings/${meetingId}/reports/${format.toLowerCase()}`;
    return token ? `${base}?token=${encodeURIComponent(token)}` : base;
  },

  downloadReportBlob: async (meetingId, format, filenameBase = "MeetMind_Report") => {
    const fmt = format.toLowerCase();
    const res = await apiRequest(`/meetings/${meetingId}/reports/${fmt}`);
    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);

    // Use server filename from Content-Disposition if available
    const disposition = res.headers.get("Content-Disposition") || "";
    const match = disposition.match(/filename="?([^";]+)"?/i);
    const safeBase = (filenameBase || "MeetMind_Report").replace(/[^\w\-]+/g, "_");
    const filename = match ? match[1] : `${safeBase}.${fmt}`;

    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();

    setTimeout(() => window.URL.revokeObjectURL(url), 5000);
  },

  deleteMeeting: (meetingId) =>
    apiJson(`/meetings/${meetingId}`, {
      method: "DELETE",
    }),
};

export const documentApi = {
  uploadDocument: (file, onProgress, signal) => {
    const formData = new FormData();
    formData.append("file", file);

    return uploadWithProgress("/documents/upload", formData, {
      onProgress,
      signal,
      fallbackError: "Upload failed",
    });
  },

  listDocuments: async (search = "", options = {}) => {
    const token = await getFreshAuthToken();
    if (!token) {
      return { documents: [] };
    }
    const query = search ? `?search=${encodeURIComponent(search)}` : "";
    return apiJson(`/documents${query}`, options);
  },

  getDocument: (docId, options = {}) => apiJson(`/documents/${docId}`, options),

  summarizeDocument: (docId, forceRegenerate = false) =>
    apiJson(
      `/documents/${docId}/summarize?force_regenerate=${forceRegenerate ? "true" : "false"}`,
      { method: "POST" }
    ),

  deleteDocument: (docId) =>
    apiJson(`/documents/${docId}`, {
      method: "DELETE",
    }),
};

export const calendarApi = {
  listEvents: async (_userId = "", options = {}) => {
    const token = await getFreshAuthToken();
    if (!token) {
      return { events: [] };
    }
    return apiJson("/calendar/events", options);
  },

  createEvent: (payload) =>
    apiJson("/calendar/events", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  deleteEvent: (eventId) =>
    apiJson(`/calendar/events/${eventId}`, {
      method: "DELETE",
    }),
};