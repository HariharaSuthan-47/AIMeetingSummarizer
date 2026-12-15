import { calendarApi } from "./api";

export const calendarService = {
  listEvents: (userId = "", options = {}) =>
    calendarApi.listEvents(userId, options),
  createEvent: (payload) => calendarApi.createEvent(payload),
  deleteEvent: (eventId) => calendarApi.deleteEvent(eventId),
};