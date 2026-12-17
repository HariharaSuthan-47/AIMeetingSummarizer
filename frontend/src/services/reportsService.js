import { meetingApi } from "./api";

export const reportsService = {
  downloadReport: (meetingId, format, filenameBase = "MeetMind_Report") =>
    meetingApi.downloadReportBlob(meetingId, format, filenameBase),
};
