import { test, expect } from "@playwright/test";

const APP_URL = process.env.MEETMIND_E2E_URL || "http://127.0.0.1:5173";
const AUTH_TOKEN = "e2e-settings-token";
const PREFS_KEY = "meetmind_user_prefs_v1";

const defaultPreferences = {
  theme: "dark",
  defaultLanguage: "auto",
  defaultNoiseReduction: true,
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
        user: { id: "e2e-settings-user" },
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

    await route.fulfill({
      status: 404,
      contentType: "application/json",
      body: JSON.stringify({ detail: "Not mocked" }),
    });
  });
}

async function openSettings(page) {
  await page.goto(`${APP_URL}/settings`, { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Workspace Settings" })).toBeVisible();
}

async function setPreferences(page, preferences) {
  await page.evaluate(
    ({ key, value }) => localStorage.setItem(key, JSON.stringify(value)),
    { key: PREFS_KEY, value: preferences }
  );
}

async function readPreferences(page) {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key)), PREFS_KEY);
}

test("settings loads current preferences, API endpoint, and model stack", async ({ page }) => {
  await installAuth(page);
  await mockApi(page);

  await openSettings(page);

  await expect(page.getByRole("button", { name: /Liquid Dark/ })).toHaveClass(/border-indigo-500/);
  await expect(page.getByRole("button", { name: /Auto Detect/ })).toHaveClass(/border-indigo-500/);
  await expect(
    page.getByRole("checkbox", { name: /Audio Denoising by Default/ })
  ).toBeChecked();

  await expect(page.getByText("http://127.0.0.1:8000/api/v1", { exact: true })).toBeVisible();
  await expect(page.getByText("Faster-Whisper", { exact: true })).toBeVisible();
  await expect(page.getByText("Pyannote Audio", { exact: true })).toBeVisible();
  await expect(page.getByText("Gemini Intelligence", { exact: true })).toBeVisible();
  await expect(page.getByText("online", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Verify Connection" }).click();
  await expect(page.getByText("Connected successfully (healthy)", { exact: true })).toBeVisible();
});

test("malformed preference storage falls back to safe defaults", async ({ page }) => {
  await installAuth(page);
  await mockApi(page);

  await openSettings(page);
  await page.evaluate((key) => localStorage.setItem(key, "{not-json"), PREFS_KEY);
  await page.reload({ waitUntil: "domcontentloaded" });

  await expect(page.getByRole("button", { name: /Liquid Dark/ })).toHaveClass(/border-indigo-500/);
  await expect(page.getByRole("button", { name: /Auto Detect/ })).toHaveClass(/border-indigo-500/);
  await expect(
    page.getByRole("checkbox", { name: /Audio Denoising by Default/ })
  ).toBeChecked();
});

test("settings auto-save changes, persist on reload, and restore original values", async ({ page }) => {
  await installAuth(page);
  await mockApi(page);

  await openSettings(page);
  const originalPreferences = await readPreferences(page);

  try {
    await page.getByRole("button", { name: /Frosted Light/ }).click();
    await page.getByRole("button", { name: /Tamil/ }).click();
    await page
      .getByRole("checkbox", { name: /Audio Denoising by Default/ })
      .uncheck();

    await expect
      .poll(() => readPreferences(page))
      .toEqual({
        theme: "light",
        defaultLanguage: "ta",
        defaultNoiseReduction: false,
      });

    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByRole("button", { name: /Frosted Light/ })).toHaveClass(/border-indigo-500/);
    await expect(page.getByRole("button", { name: /Tamil/ })).toHaveClass(/border-indigo-500/);
    await expect(
      page.getByRole("checkbox", { name: /Audio Denoising by Default/ })
    ).not.toBeChecked();
    await expect(page.locator("html")).not.toHaveClass(/dark/);
  } finally {
    await setPreferences(page, originalPreferences || defaultPreferences);
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByRole("button", { name: /Liquid Dark/ })).toHaveClass(/border-indigo-500/);
    await expect(page.getByRole("button", { name: /Auto Detect/ })).toHaveClass(/border-indigo-500/);
    await expect(
      page.getByRole("checkbox", { name: /Audio Denoising by Default/ })
    ).toBeChecked();
  }
});
