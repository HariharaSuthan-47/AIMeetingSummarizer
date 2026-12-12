import { meetingApi } from "./api";

export const summaryService = {
  generateSummary: (meetingId, forceRegenerate = false) =>
    meetingApi.summarizeMeeting(meetingId, forceRegenerate),
};
