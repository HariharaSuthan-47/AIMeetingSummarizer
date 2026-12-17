import { test, expect } from "@playwright/test";

const APP_URL = process.env.MEETMIND_E2E_URL || "http://127.0.0.1:5173";
const AUTH_TOKEN = "e2e-layout-token";
const PREFS_KEY = "meetmind_user_prefs_v1";

async function installAuth(page) {
  await page.addInitScript(
    ({ token }) => {
      if (sessionStorage.getItem("e2e-auth-installed")) return;
      sessionStorage.setItem("e2e-auth-installed", "true");

      const session = {
        access_token: token,
        refresh_token: "e2e-refresh-token",
        expires_in: 3600,
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        token_type: "bearer",
        user: { id: "e2e-layout-user" },
      };

      localStorage.setItem(
        "sb-llinycmbqtjjuaepflpd-auth-token",
        JSON.stringify(session)
      );
    },
    { token: AUTH_TOKEN }
  );
}

async function mockApi(page, { healthStatus = 200 } = {}) {
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());

    if (url.pathname === "/api/v1/health") {
      await route.fulfill({
        status: healthStatus,
        contentType: "application/json",
        body: JSON.stringify(
          healthStatus === 200
            ? { status: "healthy" }
            : { detail: "Backend unavailable" }
        ),
      });
      return;
    }

    if (url.pathname === "/api/v1/meetings") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ meetings: [] }),
      });
      return;
    }

    if (url.pathname === "/api/v1/documents") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ documents: [] }),
      });
      return;
    }

    if (url.pathname === "/api/v1/calendar/events") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ events: [] }),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({}),
    });
  });
}

async function openDashboard(page) {
  await page.goto(`${APP_URL}/dashboard`, { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "MeetMind AI Dashboard" })).toBeVisible();
}

async function assertActiveLink(page, label, path) {
  const link = page.getByRole("link", { name: label, exact: true });
  await expect(link).toHaveClass(/from-indigo-600/);
  await expect(page).toHaveURL(new RegExp(`${path}$`));
}

test("sidebar navigation updates URLs and active highlights", async ({ page }) => {
  await installAuth(page);
  await mockApi(page);

  await openDashboard(page);

  const destinations = [
    ["Dashboard", "/dashboard"],
    ["Live Studio", "/record"],
    ["Meetings", "/meetings"],
    ["Files & AI", "/documents"],
    ["Calendar", "/calendar"],
    ["Settings", "/settings"],
  ];

  for (const [label, path] of destinations) {
    await page.getByRole("link", { name: label, exact: true }).click();
    await assertActiveLink(page, label, path);
  }
});

test("sidebar collapse preserves API, theme, and logout controls", async ({ page }) => {
  await installAuth(page);
  await mockApi(page);

  await openDashboard(page);
  await expect(page.getByText("API Ready", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Collapse sidebar" }).click();
  await expect(page.getByRole("button", { name: "Expand sidebar" })).toBeVisible();
  await expect(page.getByTitle("API Status: online")).toBeVisible();
  await expect(page.getByRole("button", { name: "Toggle color theme" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();

  await page.getByRole("button", { name: "Expand sidebar" }).click();
  await expect(page.getByRole("button", { name: "Collapse sidebar" })).toBeVisible();
  await expect(page.getByText("API Ready", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Light Mode" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Logout" })).toBeVisible();
});

test("API status handles a mocked backend failure cleanly", async ({ page }) => {
  await installAuth(page);
  await mockApi(page, { healthStatus: 503 });

  await openDashboard(page);
  await expect(page.getByText("API Offline", { exact: true })).toBeVisible();
  await expect(page.getByTitle("API Status: offline")).toBeVisible();
});

test("theme toggle persists across navigation and reload", async ({ page }) => {
  await installAuth(page);
  await mockApi(page);

  await openDashboard(page);
  const originalPreferences = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)),
    PREFS_KEY
  );

  try {
    await page.getByRole("button", { name: "Light Mode" }).click();
    await expect(page.locator("html")).not.toHaveClass(/dark/);

    await page.getByRole("link", { name: "Meetings", exact: true }).click();
    await expect(page).toHaveURL(/\/meetings$/);
    await expect(page.locator("html")).not.toHaveClass(/dark/);

    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.locator("html")).not.toHaveClass(/dark/);
    await expect(page.getByRole("button", { name: "Dark Mode" })).toBeVisible();
  } finally {
    await page.evaluate(
      ({ key, preferences }) =>
        localStorage.setItem(key, JSON.stringify(preferences)),
      {
        key: PREFS_KEY,
        preferences: originalPreferences || {
          theme: "dark",
          defaultLanguage: "auto",
          defaultNoiseReduction: true,
        },
      }
    );
  }
});

test("logout clears auth state and reaches the login screen", async ({ page }) => {
  await installAuth(page);
  await mockApi(page);
  await page.route("**/auth/v1/logout", async (route) => {
    await route.fulfill({ status: 204, body: "" });
  });

  await openDashboard(page);
  await page.getByRole("button", { name: "Logout" }).click();

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("button", { name: "Log in" })).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(() =>
        localStorage.getItem("sb-llinycmbqtjjuaepflpd-auth-token")
      )
    )
    .toBeNull();

  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Welcome Back" })).toBeVisible();
});
