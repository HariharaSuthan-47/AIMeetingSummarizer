import { test, expect } from "@playwright/test";

const APP_URL = process.env.MEETMIND_E2E_URL || "http://127.0.0.1:5173";
const AUTH_TOKEN = "e2e-files-ai-token";
const DOCUMENT_ID = "files-ai-e2e";

const uploadedDocument = {
  id: DOCUMENT_ID,
  filename: "e2e-note.txt",
  file_type: "txt",
  file_size: 42,
  word_count: 8,
  char_count: 42,
  preview_text: "MeetMind E2E document upload and summary test.",
  created_at: "2026-12-17T12:00:00Z",
  updated_at: "2026-12-17T12:00:00Z",
  summary: null,
};

const generatedSummary = {
  short_summary: "The test document confirms the Files & AI upload and summary flow.",
  bullet_points: [
    "The document was uploaded successfully.",
    "The AI summary rendered from the mocked response.",
  ],
  detailed_summary:
    "This document verifies that Files & AI can upload a supported file and render its generated summary.",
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
        user: { id: "e2e-files-user" },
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

async function mockDocumentApi(page, { uploadGate, summarizeGate } = {}) {
  let documents = [];
  const requests = { uploadCount: 0, summarizeCount: 0, deleteCount: 0 };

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

    if (url.pathname === "/api/v1/documents" && request.method() === "GET") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ documents }),
      });
      return;
    }

    if (url.pathname === "/api/v1/documents/upload" && request.method() === "POST") {
      requests.uploadCount += 1;
      if (uploadGate) await uploadGate;
      documents = [uploadedDocument, ...documents];
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ document: uploadedDocument }),
      });
      return;
    }

    if (
      url.pathname === `/api/v1/documents/${DOCUMENT_ID}/summarize` &&
      request.method() === "POST"
    ) {
      requests.summarizeCount += 1;
      if (summarizeGate) await summarizeGate;
      const summarizedDocument = {
        ...uploadedDocument,
        summary: generatedSummary,
      };
      documents = documents.map((doc) =>
        doc.id === DOCUMENT_ID ? summarizedDocument : doc
      );
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          document: summarizedDocument,
          summary: generatedSummary,
          cached: false,
        }),
      });
      return;
    }

    if (
      url.pathname === `/api/v1/documents/${DOCUMENT_ID}` &&
      request.method() === "DELETE"
    ) {
      requests.deleteCount += 1;
      documents = documents.filter((doc) => doc.id !== DOCUMENT_ID);
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ deleted: true }),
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

async function openFilesAi(page) {
  await page.goto(`${APP_URL}/documents`, { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Files & AI (0)" })).toBeVisible();
}

test("Files & AI renders upload, supported-file, and document AI controls", async ({ page }) => {
  await installAuth(page);
  await mockDocumentApi(page);

  await openFilesAi(page);

  await expect(
    page.getByRole("button", { name: /Drop PDF, DOCX, or TXT/ })
  ).toBeVisible();
  await expect(page.getByText("Click to browse • Max 20 MB", { exact: true })).toBeVisible();
  await expect(page.getByText("No files uploaded yet", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Document AI Studio" })).toBeVisible();
  await expect(page.getByText(/Upload or select a PDF, DOCX, or TXT file/)).toBeVisible();
});

test("unsupported file type shows clean validation feedback", async ({ page }) => {
  await installAuth(page);
  await mockDocumentApi(page);

  await openFilesAi(page);
  await page.locator('input[type="file"]').setInputFiles({
    name: "unsupported.exe",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("not a supported document"),
  });

  await expect(
    page.getByText("Unsupported file type. Please upload a PDF, DOCX, or TXT file.", {
      exact: true,
    })
  ).toBeVisible();
  await expect(page.getByText("No files uploaded yet", { exact: true })).toBeVisible();
});

test("upload, summarize, reload, and delete a test document", async ({ page }) => {
  await installAuth(page);

  let releaseUpload;
  const uploadGate = new Promise((resolve) => {
    releaseUpload = resolve;
  });
  let releaseSummary;
  const summarizeGate = new Promise((resolve) => {
    releaseSummary = resolve;
  });
  const requests = await mockDocumentApi(page, {
    uploadGate,
    summarizeGate,
  });

  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("requestfailed", (request) => failedRequests.push(request.url()));

  await openFilesAi(page);
  await page.locator('input[type="file"]').setInputFiles({
    name: "e2e-note.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("MeetMind E2E document upload and summary test."),
  });

  await expect(page.getByText("Uploading File...", { exact: true })).toBeVisible();
  await expect(page.getByText("5%", { exact: true })).toBeVisible();

  releaseUpload();

  await expect(page.getByText(/uploaded and indexed/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Files & AI (1)" })).toBeVisible();
  await expect(page.locator("h1").filter({ hasText: "e2e-note.txt" })).toBeVisible();
  await expect(page.getByText("42 B • 8 words", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Generate AI Summary" }).last().click();
  await expect(page.getByText("Generating AI Summary...", { exact: true })).toBeVisible();
  releaseSummary();
  await expect(
    page.getByText(
      "The test document confirms the Files & AI upload and summary flow.",
      { exact: true }
    )
  ).toBeVisible();
  await page.getByRole("button", { name: "Bullet Points" }).click();
  await expect(
    page.getByText("The document was uploaded successfully.", { exact: true })
  ).toBeVisible();
  await expect.poll(() => requests.summarizeCount).toBe(1);

  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Files & AI (1)" })).toBeVisible();
  await expect(page.locator("h1").filter({ hasText: "e2e-note.txt" })).toBeVisible();
  await expect(
    page.getByText(
      "The test document confirms the Files & AI upload and summary flow.",
      { exact: true }
    )
  ).toBeVisible();

  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Delete file" }).click();
  await expect(page.getByText("File deleted from library.", { exact: true })).toBeVisible();
  await expect(page.getByText("No files uploaded yet", { exact: true })).toBeVisible();
  await expect.poll(() => requests.deleteCount).toBe(1);

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
  expect(failedRequests).toEqual([]);
});
