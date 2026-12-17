import { test, expect } from "@playwright/test";

const APP_URL = process.env.MEETMIND_E2E_URL || "http://127.0.0.1:5173";
const MEETING_ID = "e2e-authenticated-audio";
const AUTH_TOKEN = "e2e-test-token";

const meetingDetails = {
  id: MEETING_ID,
  title: "Authenticated audio regression",
  source_type: "upload",
  combined_enhanced_audio: "enhanced.wav",
  status: "Completed",
  duration_seconds: 2,
  language: "English",
  transcript: [],
  summary: "E2E test summary",
};

function makeWav(durationSeconds = 2, sampleRate = 8000) {
  const sampleCount = durationSeconds * sampleRate;
  const dataSize = sampleCount * 2;
  const buffer = Buffer.alloc(44 + dataSize);

  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write("WAVE", 8);
  buffer.write("fmt ", 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(dataSize, 40);

  return buffer;
}

async function installAuth(page) {
  await page.addInitScript(
    ({ token }) => {
      const session = {
        access_token: token,
        refresh_token: "e2e-refresh-token",
        expires_in: 3600,
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        token_type: "bearer",
        user: { id: "e2e-user" },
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

async function mockMeetingApi(page, { enhancedStatus = 200, originalStatus = 200 } = {}) {
  const audioRequests = [];
  const wav = makeWav();

  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());

    if (url.pathname === `/api/v1/meetings/${MEETING_ID}`) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(meetingDetails),
      });
      return;
    }

    if (url.pathname === `/api/v1/meetings/${MEETING_ID}/speaker-analytics`) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ speakers: [] }),
      });
      return;
    }

    const track = url.pathname.endsWith("/enhanced")
      ? "enhanced"
      : url.pathname.endsWith("/original")
      ? "original"
      : null;

    if (track) {
      const authorization = request.headers()["authorization"];
      audioRequests.push({ track, authorization, url: request.url() });
      const status = track === "enhanced" ? enhancedStatus : originalStatus;

      if (authorization !== `Bearer ${AUTH_TOKEN}` || status !== 200) {
        await route.fulfill({
          status: authorization === `Bearer ${AUTH_TOKEN}` ? status : 401,
          contentType: "application/json",
          body: JSON.stringify({ detail: "Unauthorized" }),
        });
        return;
      }

      await route.fulfill({
        status: 200,
        contentType: "audio/wav",
        body: wav,
      });
      return;
    }

    await route.fulfill({
      status: 404,
      contentType: "application/json",
      body: JSON.stringify({ detail: "Not mocked" }),
    });
  });

  return audioRequests;
}

async function openMeeting(page) {
  await page.goto(`${APP_URL}/meetings/${MEETING_ID}`);
  await expect(
    page.getByRole("heading", { name: "Authenticated audio regression" })
  ).toBeVisible();
}

test("authenticated audio request reproduces the old failure and enables playback", async ({ page }) => {
  await installAuth(page);
  const audioRequests = await mockMeetingApi(page);

  await openMeeting(page);

  const playButton = page.getByRole("button", { name: "Play recording" });
  await expect(playButton).toBeEnabled();
  await expect
    .poll(() => audioRequests.filter(({ track }) => track === "enhanced").length)
    .toBe(1);

  const enhancedRequest = audioRequests.find(({ track }) => track === "enhanced");
  expect(enhancedRequest).toMatchObject({
    track: "enhanced",
    authorization: `Bearer ${AUTH_TOKEN}`,
  });
  expect(enhancedRequest.url).not.toContain("token=");
  await expect(page.locator("audio")).toHaveAttribute("src", /^blob:/);

  await playButton.click();
  await expect
    .poll(() => page.locator("audio").evaluate((audio) => !audio.paused))
    .toBe(true);
});

test("track switch preserves playback position after the authenticated blob loads", async ({ page }) => {
  await installAuth(page);
  await mockMeetingApi(page);

  await openMeeting(page);
  const playButton = page.getByRole("button", { name: "Play recording" });
  await expect(playButton).toBeEnabled();

  const audio = page.locator("audio");
  await expect
    .poll(() => audio.evaluate((element) => element.readyState >= 1))
    .toBe(true);
  await audio.evaluate((element) => {
    element.currentTime = 0.75;
  });

  await page.getByRole("button", { name: "Original" }).click();
  await expect(page.getByText("Original Captured Track")).toBeVisible();
  await expect
    .poll(() => audio.evaluate((element) => element.currentTime))
    .toBeCloseTo(0.75, 1);
});

test("failed enhanced audio falls back to the authenticated original track", async ({ page }) => {
  await installAuth(page);
  const audioRequests = await mockMeetingApi(page, { enhancedStatus: 404 });

  await openMeeting(page);

  await expect(page.getByText("Original Captured Track")).toBeVisible();
  await expect(page.getByRole("button", { name: "Play recording" })).toBeEnabled();
  await expect
    .poll(() => audioRequests.filter(({ track }) => track === "enhanced").length)
    .toBe(1);
  await expect
    .poll(() => audioRequests.filter(({ track }) => track === "original").length)
    .toBeGreaterThan(0);
  expect(audioRequests.every(({ authorization }) => authorization === `Bearer ${AUTH_TOKEN}`)).toBe(true);
});

test("failed original audio shows a user-visible error and disables playback", async ({ page }) => {
  await installAuth(page);
  await mockMeetingApi(page, { enhancedStatus: 404, originalStatus: 404 });

  await openMeeting(page);

  await expect(page.getByText("Unauthorized")).toBeVisible();
  await expect(page.getByRole("button", { name: "Play recording" })).toBeDisabled();
});
