const rawBaseUrl = import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000/api/v1";
const API_BASE_URL = rawBaseUrl.replace(/\/+$/, "");

function normalizeEndpoint(endpoint) {
  const cleanEndpoint = endpoint.replace(/^\/api\/v1/, "");
  return cleanEndpoint.startsWith("/") ? cleanEndpoint : `/${cleanEndpoint}`;
}

/**
 * Extracts the logged-in Supabase user's UUID from localStorage.
 */
export function getCurrentUserId() {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith("sb-") && key.endsWith("-auth-token")) {
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        const uid =
          parsed?.user?.id ||
          parsed?.currentSession?.user?.id ||
          parsed?.session?.user?.id;
        if (uid) return String(uid);
      }
    }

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
 * Extracts the active Supabase JWT access_token from localStorage.
 */
export function getAuthToken() {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith("sb-") && key.endsWith("-auth-token")) {
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        const token =
          parsed?.access_token ||
          parsed?.currentSession?.access_token ||
          parsed?.session?.access_token;
        if (token) return String(token);
      }
    }
  } catch {
    // Ignore storage access or JSON parse issues
  }
  return "";
}

export function getWebSocketUrl(meetingId) {
  const resolvedBase = API_BASE_URL.startsWith("http")
    ? API_BASE_URL
    : `${window.location.origin}${normalizeEndpoint(API_BASE_URL)}`;

  const wsBase = resolvedBase.replace(/^http/, "ws");
  const token = getAuthToken();
  const query = token ? `?token=${encodeURIComponent(token)}` : "";
  return `${wsBase}/ws/meetings/${encodeURIComponent(meetingId)}${query}`;
}

export async function apiRequest(endpoint, options = {}) {
  const url = `${API_BASE_URL}${normalizeEndpoint(endpoint)}`;
  const isFormData = options.body instanceof FormData;
  const userId = getCurrentUserId();
  const token = getAuthToken();

  const headers = {
    ...(isFormData ? {} : { "Content-Type": "application/json" }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(userId ? { "X-User-Id": userId } : {}),
    ...(options.headers || {}),
  };

  const response = await fetch(url, {
    ...options,
    headers,
  });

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

function uploadWithProgress(endpoint, formData, { onProgress, signal, fallbackError } = {}) {
  return new Promise((resolve, reject) => {
    const url = `${API_BASE_URL}${normalizeEndpoint(endpoint)}`;
    const xhr = new XMLHttpRequest();
    const userId = getCurrentUserId();
    const token = getAuthToken();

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

    xhr.onload = () => {
      let data = {};
      try {
        data = JSON.parse(xhr.responseText || "{}");
      } catch {
        // Non-JSON response body
      }

      if (xhr.status >= 200 && xhr.status < 300) {
        if (typeof onProgress === "function") onProgress(100);
        resolve(data);
      } else {
        reject(new Error(data.detail || `${fallbackError || "Upload failed"} (${xhr.status})`));
      }
    };

    xhr.onerror = () => reject(new Error("Network error while uploading file."));
    xhr.onabort = () => reject(new DOMException("Upload aborted", "AbortError"));

    xhr.send(formData);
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

  listMeetings: (search = "", options = {}) => {
    const token = getAuthToken();
    if (!token) {
      return Promise.resolve({ meetings: [] });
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

  getOriginalAudioUrl: (meetingId) => `${API_BASE_URL}/audio/${meetingId}/original`,

  getEnhancedAudioUrl: (meetingId) => `${API_BASE_URL}/audio/${meetingId}/enhanced`,

  fetchAuthenticatedAudioBlobUrl: async (meetingId, type = "original") => {
    const endpoint =
      type === "enhanced"
        ? `/audio/${meetingId}/enhanced`
        : `/audio/${meetingId}/original`;
    const res = await apiRequest(endpoint);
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

  getReportDownloadUrl: (meetingId, format) =>
    `${API_BASE_URL}/meetings/${meetingId}/reports/${format.toLowerCase()}`,

  downloadReportBlob: async (meetingId, format, filenameBase = "MeetMind_Report") => {
    const res = await apiRequest(`/meetings/${meetingId}/reports/${format.toLowerCase()}`);
    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${filenameBase.replace(/\s+/g, "_")}.${format.toLowerCase()}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  },

  deleteMeeting: (meetingId) =>
    apiJson(`/meetings/${meetingId}`, {
      method: "DELETE",
    }),
};

export { API_BASE_URL };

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

  listDocuments: (search = "", options = {}) => {
    const token = getAuthToken();
    if (!token) {
      return Promise.resolve({ documents: [] });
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
  listEvents: (_userId = "", options = {}) => {
    const token = getAuthToken();
    if (!token) {
      return Promise.resolve({ events: [] });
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