const rawBaseUrl = import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000/api/v1";
const API_BASE_URL = rawBaseUrl.replace(/\/+$/, "");

function normalizeEndpoint(endpoint) {
  const cleanEndpoint = endpoint.replace(/^\/api\/v1/, "");
  return cleanEndpoint.startsWith("/") ? cleanEndpoint : `/${cleanEndpoint}`;
}

export function getWebSocketUrl(meetingId) {
  // Support both absolute URLs (http://...) and relative paths (/api/v1) behind reverse proxies
  const resolvedBase = API_BASE_URL.startsWith("http")
    ? API_BASE_URL
    : `${window.location.origin}${normalizeEndpoint(API_BASE_URL)}`;

  const wsBase = resolvedBase.replace(/^http/, "ws");
  return `${wsBase}/ws/meetings/${encodeURIComponent(meetingId)}`;
}

export async function apiRequest(endpoint, options = {}) {
  const url = `${API_BASE_URL}${normalizeEndpoint(endpoint)}`;
  const isFormData = options.body instanceof FormData;

  const headers = {
    ...(isFormData ? {} : { "Content-Type": "application/json" }),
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
  // Safely handle 204 No Content responses (e.g., DELETE endpoints)
  if (response.status === 204) return null;
  return response.json();
}

function uploadWithProgress(endpoint, formData, { onProgress, signal, fallbackError } = {}) {
  return new Promise((resolve, reject) => {
    const url = `${API_BASE_URL}${normalizeEndpoint(endpoint)}`;
    const xhr = new XMLHttpRequest();

    // Register upload listeners before open()/send() for consistent browser behavior
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && typeof onProgress === "function") {
        const percent = Math.min(99, Math.round((event.loaded / event.total) * 100));
        onProgress(percent);
      }
    };

    xhr.open("POST", url);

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
  listEvents: (userId = "", options = {}) => {
    const query = userId ? `?user_id=${encodeURIComponent(userId)}` : "";
    return apiJson(`/calendar/events${query}`, options);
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