import { test, expect } from "@playwright/test";

const APP_URL = process.env.MEETMIND_E2E_URL || "http://127.0.0.1:5173";
const AUTH_TOKEN = "e2e-dashboard-token";

const meetings = [
  {
    id: "meeting-1",
    title: "Design Sync",
    status: "Completed",
    source_type: "upload",
    duration_seconds: 3661,
    detected_speakers: ["Speaker 1", "Speaker 2"],
    created_at: "2026-12-17T09:30:00Z",
    summary: {
      action_items: [
        { task: "Ship the dashboard test", owner: "Speaker 1", deadline: "Friday" },
        { task: "Review analytics", owner: "Speaker 2", deadline: "Monday" },
      ],
    },
  },
  {
    id: "meeting-2",
    title: "Live Product Review",
    status: "Completed",
    source_type: "live",
    duration_seconds: 59,
    detected_speakers: ["Speaker 2", "Speaker 3"],
    created_at: "2026-12-16T14:00:00Z",
    summary: null,
  },
  {
    id: "meeting-3",
    title: "Release Planning",
    status: "Completed",
    source_type: "upload",
    duration_seconds: 60,
    detected_speakers: ["Speaker 3"],
    created_at: "2026-12-15T11:00:00Z",
    summary: {
      action_items: [
        { task: "Prepare release notes", owner: "Speaker 3", deadline: "TBD" },
      ],
    },
  },
];

async function installAuth(page) {
  await page.addInitScript(
    ({ token }) => {
      const session = {
        access_token: token,
        refresh_token: "e2e-refresh-token",
        expires_in: 3600,
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        token_type: "bearer",
        user: { id: "e2e-dashboard-user" },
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

async function mockApi(page, meetingList, { meetingsGate } = {}) {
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

    if (url.pathname === "/api/v1/meetings") {
      if (meetingsGate) await meetingsGate;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ meetings: meetingList }),
      });
      return;
    }

    await route.fulfill({
      status: 404,
      contentType: "application/json",
      body: JSON.stringify({ detail: "Not mocked" }),
    });
  });
}

async function openDashboard(page) {
  await page.goto(`${APP_URL}/dashboard`, { waitUntil: "domcontentloaded" });
  await expect(
    page.getByRole("heading", { name: "MeetMind AI Dashboard" })
  ).toBeVisible();
}

function statCard(page, label) {
  return page.getByText(label, { exact: true }).locator("..").locator("..");
}

test("dashboard renders API-backed metrics, sessions, and action items after loading", async ({ page }) => {
  await installAuth(page);

  let releaseMeetings;
  const meetingsGate = new Promise((resolve) => {
    releaseMeetings = resolve;
  });
  await mockApi(page, meetings, { meetingsGate });

  const consoleErrors = [];
  const failedRequests = [];
  const pageErrors = [];
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("requestfailed", (request) => failedRequests.push(request.url()));
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await openDashboard(page);
  await expect(page.locator(".animate-pulse").first()).toBeVisible();

  releaseMeetings();

  await expect(page.getByText("Design Sync", { exact: true })).toBeVisible();
  await expect(page.locator(".animate-pulse").first()).not.toBeVisible();

  await expect(statCard(page, "Total Meetings").getByText("3", { exact: true })).toBeVisible();
  await expect(statCard(page, "Total Meetings").getByText("2 uploaded • 1 live", { exact: true })).toBeVisible();
  await expect(statCard(page, "Processed Audio").getByText("01:03:00", { exact: true })).toBeVisible();
  await expect(statCard(page, "AI Summaries").getByText("2", { exact: true })).toBeVisible();
  await expect(statCard(page, "AI Summaries").getByText("3 action item(s) extracted", { exact: true })).toBeVisible();
  await expect(statCard(page, "Detected Speakers").getByText("3", { exact: true })).toBeVisible();
  await expect(statCard(page, "Detected Speakers").getByText(/Across 3 session\(s\).*API online/)).toBeVisible();

  await expect(page.getByRole("link", { name: /Design Sync/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Live Product Review/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Release Planning/ })).toBeVisible();
  await expect(page.getByText("Ship the dashboard test", { exact: true })).toBeVisible();
  await expect(page.getByText("Prepare release notes", { exact: true })).toBeVisible();

  expect(consoleErrors).toEqual([]);
  expect(failedRequests).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test("dashboard renders proper empty states when the API returns no meetings", async ({ page }) => {
  await installAuth(page);
  await mockApi(page, []);

  await openDashboard(page);

  await expect(page.getByText("No meetings recorded yet", { exact: true })).toBeVisible();
  await expect(page.getByText("No action items yet", { exact: true })).toBeVisible();
  await expect(statCard(page, "Total Meetings").getByText("0", { exact: true })).toBeVisible();
  await expect(statCard(page, "Processed Audio").getByText("00:00", { exact: true })).toBeVisible();
  await expect(statCard(page, "AI Summaries").getByText("0", { exact: true })).toBeVisible();
  await expect(statCard(page, "Detected Speakers").getByText("0", { exact: true })).toBeVisible();
});

test("dashboard quick links and recent meeting cards navigate to the correct pages", async ({ page }) => {
  await installAuth(page);
  await mockApi(page, meetings);

  await openDashboard(page);
  await page.getByRole("link", { name: "Capture / Upload" }).click();
  await expect(page).toHaveURL(/\/record$/);
  await expect(page.getByRole("button", { name: "Live Studio" })).toBeVisible();

  await openDashboard(page);
  await page.getByRole("main").getByRole("link", { name: "All Meetings" }).click();
  await expect(page).toHaveURL(/\/meetings$/);
  await expect(page.getByRole("heading", { name: "Saved Meetings" })).toBeVisible();

  await openDashboard(page);
  await page.getByRole("main").getByRole("link", { name: "Calendar" }).click();
  await expect(page).toHaveURL(/\/calendar$/);
  await expect(page.getByRole("heading", { name: /Scheduled Timeline/ })).toBeVisible();

  await openDashboard(page);
  await page.getByRole("link", { name: /Design Sync/ }).click();
  await expect(page).toHaveURL(/\/meetings\/meeting-1$/);
});
