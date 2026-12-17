import { meetingApi } from "./api";

export const audioService = {
  uploadChunk: (meetingId, blob, chunkIndex, startOffset, duration) =>
    meetingApi.uploadChunk(meetingId, blob, chunkIndex, startOffset, duration),
  retryChunk: (meetingId, chunkIndex) => meetingApi.retryChunk(meetingId, chunkIndex),
  getOriginalAudioDownloadUrl: (meetingId) => meetingApi.getOriginalAudioUrl(meetingId),
};
