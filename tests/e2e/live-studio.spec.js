import { test, expect } from "@playwright/test";

const APP_URL = process.env.MEETMIND_E2E_URL || "http://127.0.0.1:5173";
const AUTH_TOKEN = "e2e-live-studio-token";
const MEETING_ID = "live-studio-e2e";

const meeting = {
  id: MEETING_ID,
  title: "E2E Live Studio",
  status: "Ready",
  language: "en",
  enable_noise_reduction: true,
  transcript: [],
  detected_speakers: [],
  chunks: [],
  summary: null,
};

async function installAuth(page) {
  await page.addInitScript(
    ({ token }) => {
      const session = {
        access_token: token,
        refresh_token: "e2e-refresh-token",
        expires_in: 3600,
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        token_type: "bearer",
        user: { id: "e2e-live-user" },
      };

      localStorage.setItem("sb-e2e-auth-token", JSON.stringify(session));
      localStorage.setItem(
        "sb-llinycmbqtjjuaepflpd-auth-token",
        JSON.stringify(session)
      );
    },
    { token: AUTH_TOKEN }
  );
}

async function installFakeMicrophone(page, { deny = false } = {}) {
  await page.addInitScript(
    ({ denyPermission }) => {
      window.__e2eTrackStopped = false;

      Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
        configurable: true,
        value: async () => {
          if (denyPermission) {
            throw new DOMException("Permission denied", "NotAllowedError");
          }

          const context = new AudioContext();
          window.__e2eFakeAudioContext = context;
          const oscillator = context.createOscillator();
          const destination = context.createMediaStreamDestination();
          oscillator.connect(destination);
          oscillator.start();

          const stream = destination.stream;
          const track = stream.getAudioTracks()[0];
          const originalStop = track.stop.bind(track);
          track.stop = () => {
            window.__e2eTrackStopped = true;
            originalStop();
          };
          return stream;
        },
      });
    },
    { denyPermission: deny }
  );
}

async function seedActiveSession(page, overrides = {}) {
  await page.addInitScript(
    ({ overrides }) => {
      const session = {
        studioForm: {
          title: "",
          language: "en",
          noiseReduction: true,
        },
        activeMeeting: {
          id: "live-studio-e2e",
          title: "E2E Live Studio",
          status: "Recording",
          language: "en",
          enable_noise_reduction: true,
          created_at: "2026-12-17T12:00:00Z",
        },
        liveTranscript: [],
        liveSpeakers: [],
        liveBookmarks: [],
        liveChunks: [],
        statusText: "Recording",
        elapsedSeconds: 0,
        ...overrides,
      };
      sessionStorage.setItem("meetmind_active_session_v1", JSON.stringify(session));
    },
    { overrides }
  );
}

async function mockApi(
  page,
  {
    createStatus = 200,
    stopStatus = 200,
    meetingDetails = meeting,
    stopMeetingDetails = meeting,
  } = {}
) {
  const requests = { createPayload: null, uploadCount: 0, stopCount: 0 };

  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());

    if (url.pathname === "/api/v1/health") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ status: "ok" }),
      });
      return;
    }

    if (url.pathname === "/api/v1/meetings" && request.method() === "POST") {
      requests.createPayload = request.postDataJSON();
      await route.fulfill({
        status: createStatus,
        contentType: "application/json",
        body: JSON.stringify(
          createStatus === 200
            ? meeting
            : { detail: "Unable to create live session" }
        ),
      });
      return;
    }

    if (
      url.pathname === `/api/v1/audio/${MEETING_ID}/chunk` &&
      request.method() === "POST"
    ) {
      requests.uploadCount += 1;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true }),
      });
      return;
    }

    if (
      url.pathname === `/api/v1/meetings/${MEETING_ID}/stop` &&
      request.method() === "POST"
    ) {
      requests.stopCount += 1;
      await route.fulfill({
        status: stopStatus,
        contentType: "application/json",
        body: JSON.stringify(
          stopStatus === 200
            ? { ...stopMeetingDetails, status: "Completed", transcript: [] }
            : { detail: "Unable to finalize live session" }
        ),
      });
      return;
    }

    if (
      url.pathname === `/api/v1/meetings/${MEETING_ID}` &&
      request.method() === "GET"
    ) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ...meetingDetails, status: "Completed" }),
      });
      return;
    }

    if (
      url.pathname === `/api/v1/meetings/${MEETING_ID}/speaker-analytics` &&
      request.method() === "GET"
    ) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ speakers: [] }),
      });
      return;
    }

    await route.fulfill({
      status: 404,
      contentType: "application/json",
      body: JSON.stringify({ detail: "Not mocked" }),
    });
  });

  return requests;
}

async function openLiveStudio(page) {
  await page.goto(`${APP_URL}/record`, { waitUntil: "domcontentloaded" });
  await expect(page.getByText("Capture Console", { exact: true })).toBeVisible();
}

test("live studio renders controls, language selector, and transcript panel", async ({ page }) => {
  await installAuth(page);
  await mockApi(page);

  await openLiveStudio(page);

  await expect(page.getByRole("button", { name: "Start Live Recording" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "English" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Tamil" })).toBeVisible();
  await expect(page.getByText("No transcript segments yet", { exact: true })).toBeVisible();
  await expect(page.getByText("Waiting for speech...", { exact: true })).toBeVisible();
  await expect(page.getByText("STANDBY", { exact: true })).toBeVisible();
});

test("start, pause, resume, and stop recording cleanly", async ({ page }) => {
  await installAuth(page);
  await installFakeMicrophone(page);
  const requests = await mockApi(page, {
    stopMeetingDetails: {
      ...meeting,
      summary: {
        meeting_title: "E2E Live Studio",
        meeting_date: "Dec 17, 2026",
        meeting_duration: "00:01",
        participants: ["Speaker 1"],
        meeting_overview: "A live studio test summary.",
        main_discussion_points: ["The test recording completed."],
        important_topics: ["Live Studio"],
        decisions_made: ["Use the authenticated API flow."],
        action_items: [
          { task: "Verify live studio", owner: "Speaker 1", deadline: "Today" },
        ],
        task_assignments: ["Speaker 1: Verify live studio"],
        deadlines: ["Today"],
        important_questions: [],
        pending_issues: [],
        final_meeting_summary: "Live Studio completed without regressions.",
      },
    },
  });

  await openLiveStudio(page);
  await page.getByRole("button", { name: "Tamil" }).click();
  await page.getByRole("button", { name: "Start Live Recording" }).click();

  await expect(page.getByText("REC", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
  await expect.poll(() => requests.createPayload?.language).toBe("ta");

  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.getByText("PAUSED", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Resume" })).toBeVisible();

  await page.getByRole("button", { name: "Resume" }).click();
  await expect(page.getByText("REC", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Stop & Save" }).click();
  await expect(page).toHaveURL(new RegExp(`/meetings/${MEETING_ID}$`));
  await expect.poll(() => requests.stopCount).toBe(1);
  await expect.poll(() => requests.uploadCount).toBeGreaterThan(0);
  await expect.poll(() => page.evaluate(() => window.__e2eTrackStopped)).toBe(true);
  await expect(page.getByText("AI Summary Ready", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Action Items" })).toBeVisible();
  await expect(page.getByText("Verify live studio", { exact: true })).toBeVisible();
});

test("live transcript updates from the WebSocket without crashing", async ({ page }) => {
  await installAuth(page);
  await installFakeMicrophone(page);
  const transcriptMeeting = {
    ...meeting,
    transcript: [
      {
        id: "segment-1",
        start_time: 0,
        end_time: 2,
        speaker: "Speaker 1",
        text: "Initial live transcript",
        is_important: false,
      },
    ],
    detected_speakers: ["Speaker 1"],
  };
  await mockApi(page, { meetingDetails: transcriptMeeting });
  await seedActiveSession(page, {
    liveTranscript: [
      {
        id: "segment-1",
        start_time: 0,
        end_time: 2,
        speaker: "Speaker 1",
        text: "Initial live transcript",
        is_important: false,
      },
    ],
    liveSpeakers: ["Speaker 1"],
  });

  let socket;
  await page.routeWebSocket("**/ws/meetings/**", (ws) => {
    socket = ws;
  });

  await openLiveStudio(page);
  await expect(page.getByText("Initial live transcript", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Speaker 1" })).toBeVisible();

  await expect.poll(() => Boolean(socket)).toBe(true);
  socket.send(
    JSON.stringify({
      type: "transcript_update",
      chunk_index: 0,
      detected_speakers: ["Speaker 1", "Speaker 2"],
      segments: [
        {
          id: "segment-2",
          start_time: 2,
          end_time: 4,
          speaker: "Speaker 2",
          text: "Live update from microphone",
          is_important: false,
        },
      ],
    })
  );

  await expect(page.getByText("Live update from microphone", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Speaker 2" })).toBeVisible();
});

test("microphone permission denial shows clean feedback", async ({ page }) => {
  await installAuth(page);
  await installFakeMicrophone(page, { deny: true });
  await mockApi(page);

  await openLiveStudio(page);
  await page.getByRole("button", { name: "Start Live Recording" }).click();

  await expect(page.getByText(/Permission denied/i)).toBeVisible();
  await expect(page.getByRole("button", { name: "Dismiss" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Resume" })).toBeEnabled();
});

test("API failure shows clean feedback and leaves the studio ready", async ({ page }) => {
  await installAuth(page);
  await installFakeMicrophone(page);
  await mockApi(page, { createStatus: 500 });

  await openLiveStudio(page);
  await page.getByRole("button", { name: "Start Live Recording" }).click();

  await expect(page.getByText(/Unable to create live session/i)).toBeVisible();
  await expect(page.getByRole("button", { name: "Start Live Recording" })).toBeEnabled();
  await expect(page.getByText("STANDBY", { exact: true })).toBeVisible();
});
