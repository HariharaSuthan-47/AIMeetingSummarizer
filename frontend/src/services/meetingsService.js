import { meetingApi } from "./api";

export const meetingsService = {
  createMeeting: ({ title, language = "auto", enableNoiseReduction = true }) =>
    meetingApi.createMeeting({
      title,
      language,
      enable_noise_reduction: enableNoiseReduction,
    }),
  listMeetings: (search = "") => meetingApi.listMeetings(search),
  getMeeting: (meetingId) => meetingApi.getMeeting(meetingId),
  setStatus: (meetingId, status) => meetingApi.setStatus(meetingId, status),
  stopMeeting: (meetingId) => meetingApi.stopMeeting(meetingId),
  renameSpeaker: (meetingId, oldName, newName) =>
    meetingApi.renameSpeaker(meetingId, oldName, newName),
  addBookmark: (meetingId, { timestamp, label, note = "", segmentType = "bookmark" }) =>
    meetingApi.addBookmark(meetingId, {
      timestamp,
      label,
      note,
      segment_type: segmentType,
    }),
  trimTranscript: (meetingId, segmentIdsToRemove) =>
    meetingApi.trimTranscript(meetingId, segmentIdsToRemove),
  deleteMeeting: (meetingId) => meetingApi.deleteMeeting(meetingId),
};
