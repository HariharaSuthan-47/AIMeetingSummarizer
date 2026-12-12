import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FileText,
  UploadCloud,
  Sparkles,
  Copy,
  Check,
  Download,
  Trash2,
  Search,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Loader2,
  ListChecks,
  AlignLeft,
  FileCheck2,
} from "lucide-react";
import { documentApi } from "../../services/api";
import { formatDate } from "../../utils/formatters";

const ALLOWED_EXTS = [".pdf", ".docx", ".txt"];

function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / Math.pow(1024, idx)).toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export default function DocumentLibraryPage() {
  const fileInputRef = useRef(null);

  const [documents, setDocuments] = useState([]);
  const [selectedDocId, setSelectedDocId] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [loadingList, setLoadingList] = useState(true);

  // Upload state
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadingFilename, setUploadingFilename] = useState("");

  // Processing & feedback state
  const [summarizingId, setSummarizingId] = useState(null);
  const [activeTab, setActiveTab] = useState("short"); // "short" | "detailed" | "bullets"
  const [copiedKey, setCopiedKey] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [statusBanner, setStatusBanner] = useState("");

  const fetchDocuments = useCallback(async (query = "") => {
    setLoadingList(true);
    try {
      const res = await documentApi.listDocuments(query);
      const list = res.documents || [];
      setDocuments(list);
      setSelectedDocId((prev) => {
        if (prev && list.some((d) => d.id === prev)) return prev;
        return list.length > 0 ? list[0].id : null;
      });
    } catch (err) {
      setErrorMsg(err.message || "Failed to load uploaded documents.");
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    fetchDocuments("");
  }, [fetchDocuments]);

  const selectedDoc = useMemo(
    () => documents.find((d) => d.id === selectedDocId) || null,
    [documents, selectedDocId]
  );

  const validateAndUpload = async (file) => {
    if (!file) return;
    setErrorMsg("");
    setStatusBanner("");

    const lowerName = file.name.toLowerCase();
    const isValidExt = ALLOWED_EXTS.some((ext) => lowerName.endsWith(ext));
    if (!isValidExt) {
      setErrorMsg("Unsupported file type. Please upload a PDF, DOCX, or TXT file.");
      return;
    }

    if (file.size > 20 * 1024 * 1024) {
      setErrorMsg("File exceeds the 20 MB limit.");
      return;
    }

    setUploading(true);
    setUploadProgress(5);
    setUploadingFilename(file.name);

    try {
      const res = await documentApi.uploadDocument(file, (pct) => {
        setUploadProgress(pct);
      });
      const created = res.document;
      setDocuments((prev) => [created, ...prev.filter((d) => d.id !== created.id)]);
      setSelectedDocId(created.id);
      setStatusBanner(`"${created.filename}" uploaded and indexed (${created.word_count.toLocaleString()} words).`);
    } catch (err) {
      setErrorMsg(err.message || "Failed to upload file.");
    } finally {
      setUploading(false);
      setUploadingFilename("");
      setTimeout(() => setUploadProgress(0), 600);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) validateAndUpload(file);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) validateAndUpload(file);
  };

  const handleGenerateSummary = async (docId, forceRegenerate = false) => {
    if (!docId) return;
    setErrorMsg("");
    setStatusBanner("");
    setSummarizingId(docId);

    try {
      const res = await documentApi.summarizeDocument(docId, forceRegenerate);
      const updatedDoc = res.document;
      setDocuments((prev) =>
        prev.map((d) => (d.id === docId ? { ...d, ...updatedDoc, summary: res.summary } : d))
      );
      setSelectedDocId(docId);
      setStatusBanner(
        res.cached
          ? "Loaded cached AI summary (zero extra API tokens used)."
          : "AI summary generated successfully."
      );
    } catch (err) {
      setErrorMsg(err.message || "AI summary generation failed.");
    } finally {
      setSummarizingId(null);
    }
  };

  const handleDelete = async (e, docId) => {
    e.stopPropagation();
    if (!window.confirm("Remove this file and its summary from your library?")) return;
    setErrorMsg("");
    try {
      await documentApi.deleteDocument(docId);
      setDocuments((prev) => {
        const next = prev.filter((d) => d.id !== docId);
        if (selectedDocId === docId) {
          setSelectedDocId(next.length > 0 ? next[0].id : null);
        }
        return next;
      });
      setStatusBanner("File deleted from library.");
    } catch (err) {
      setErrorMsg(err.message || "Failed to delete file.");
    }
  };

  const formatSummaryTextForExport = (doc) => {
    if (!doc?.summary) return "";
    const s = doc.summary;
    const bullets = (s.bullet_points || []).map((b) => `- ${b}`).join("\n");
    return [
      `DOCUMENT AI SUMMARY: ${doc.filename}`,
      `File Type: ${doc.file_type} | Words: ${doc.word_count.toLocaleString()} | Generated: ${formatDate(doc.updated_at)}`,
      "",
      "=== SHORT SUMMARY ===",
      s.short_summary || "",
      "",
      "=== BULLET-POINT TAKEAWAYS ===",
      bullets,
      "",
      "=== DETAILED SUMMARY ===",
      s.detailed_summary || "",
    ].join("\n");
  };

  const handleCopy = async (text, key) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(""), 2000);
    } catch {
      setErrorMsg("Unable to copy to clipboard. Please check browser permissions.");
    }
  };

  const handleDownloadSummary = (doc) => {
    const content = formatSummaryTextForExport(doc);
    if (!content) return;
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    const stem = doc.filename.replace(/\.[^/.]+$/, "");
    link.href = url;
    link.download = `${stem}_AI_Summary.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    fetchDocuments(searchQuery);
  };

  const currentTabText = useMemo(() => {
    if (!selectedDoc?.summary) return "";
    const s = selectedDoc.summary;
    if (activeTab === "short") return s.short_summary || "";
    if (activeTab === "detailed") return s.detailed_summary || "";
    return (s.bullet_points || []).map((b) => `• ${b}`).join("\n");
  }, [selectedDoc, activeTab]);

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
            Document Intelligence
          </span>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
            Upload Files & AI Summary
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Upload existing PDF, DOCX, or TXT files to organize your library and generate short,
            detailed, and bullet-point AI summaries.
          </p>
        </div>

        <button
          type="button"
          onClick={() => fetchDocuments(searchQuery)}
          className="inline-flex min-h-[42px] self-start items-center gap-2 rounded-xl border border-slate-300/80 bg-white/80 px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900/80 dark:text-slate-200 dark:hover:bg-slate-800 sm:self-auto"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loadingList ? "animate-spin" : ""}`} />
          Refresh Library
        </button>
      </div>

      {/* Upload Dropzone Card */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`liquid-glass rounded-2xl border-2 border-dashed p-6 text-center transition-all sm:p-8 ${
          isDragging
            ? "border-indigo-500 bg-indigo-500/10"
            : "border-slate-300/90 hover:border-indigo-400 dark:border-slate-700/90 dark:hover:border-indigo-500/70"
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
          onChange={handleFileChange}
          className="hidden"
        />

        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
          <UploadCloud className="h-6 w-6" />
        </div>

        <h2 className="mt-3 text-base font-semibold text-slate-900 dark:text-white">
          Drag & drop your file here, or browse
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Supports PDF, DOCX, and TXT files up to 20 MB
        </p>

        <div className="mt-4">
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-600/25 transition hover:brightness-110 disabled:opacity-50"
          >
            {uploading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Uploading & Extracting Text...
              </>
            ) : (
              <>
                <UploadCloud className="h-4 w-4" />
                Select File (PDF, DOCX, TXT)
              </>
            )}
          </button>
        </div>

        {/* Upload Progress Bar */}
        {uploading && (
          <div className="mx-auto mt-5 max-w-md text-left">
            <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
              <span className="truncate pr-2">{uploadingFilename}</span>
              <span>{uploadProgress}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-purple-600 transition-all duration-200"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Status & Error Banners */}
      {errorMsg && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-sm text-rose-700 dark:text-rose-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
          <span>{errorMsg}</span>
        </div>
      )}

      {statusBanner && !errorMsg && (
        <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3.5 text-sm text-emerald-700 dark:text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
          <span>{statusBanner}</span>
        </div>
      )}

      {/* Main Split Workspace: File Library (Left) + AI Summary Viewer (Right) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* File Library Column */}
        <div className="space-y-4 lg:col-span-5">
          <div className="liquid-glass rounded-2xl p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
                <FileText className="h-4 w-4 text-indigo-500" />
                File Library ({documents.length})
              </h2>
            </div>

            {/* Search Library */}
            <form onSubmit={handleSearchSubmit} className="mt-3 flex gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search files..."
                  className="min-h-[38px] w-full rounded-xl border border-slate-300/80 bg-white/80 py-1.5 pl-9 pr-3 text-xs text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900/70 dark:text-white"
                />
              </div>
              <button
                type="submit"
                className="min-h-[38px] rounded-xl border border-slate-300/80 bg-slate-100 px-3 text-xs font-medium text-slate-700 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                Filter
              </button>
            </form>

            {/* File Cards */}
            <div className="mt-4 max-h-[540px] space-y-2.5 overflow-y-auto pr-1">
              {loadingList && documents.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  Loading file library...
                </div>
              ) : documents.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300/80 p-6 text-center dark:border-slate-800">
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                    No files uploaded yet
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Upload a PDF, DOCX, or TXT document above to get started.
                  </p>
                </div>
              ) : (
                documents.map((doc) => {
                  const isSelected = doc.id === selectedDocId;
                  const isProc = summarizingId === doc.id;
                  return (
                    <div
                      key={doc.id}
                      onClick={() => setSelectedDocId(doc.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") setSelectedDocId(doc.id);
                      }}
                      className={`group cursor-pointer rounded-xl border p-3.5 transition-all ${
                        isSelected
                          ? "border-indigo-500 bg-indigo-500/10 shadow-sm"
                          : "border-slate-200/80 bg-white/60 hover:border-indigo-400/60 dark:border-slate-800 dark:bg-slate-950/50"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="shrink-0 rounded-md border border-indigo-500/30 bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-indigo-700 dark:text-indigo-300">
                              {doc.file_type}
                            </span>
                            {doc.summary && (
                              <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                                <FileCheck2 className="h-3 w-3" /> Summarized
                              </span>
                            )}
                          </div>
                          <h3 className="mt-1.5 truncate text-sm font-semibold text-slate-900 dark:text-white">
                            {doc.filename}
                          </h3>
                          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            {formatBytes(doc.file_size)} • {doc.word_count.toLocaleString()} words •{" "}
                            {formatDate(doc.created_at)}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={(e) => handleDelete(e, doc.id)}
                          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-500/15 hover:text-rose-500"
                          title="Delete file"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="mt-3 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          disabled={isProc}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedDocId(doc.id);
                            handleGenerateSummary(doc.id, Boolean(doc.summary));
                          }}
                          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50"
                        >
                          {isProc ? (
                            <>
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              Summarizing...
                            </>
                          ) : (
                            <>
                              <Sparkles className="h-3.5 w-3.5" />
                              {doc.summary ? "Regenerate Summary" : "Generate AI Summary"}
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Summary Output Column */}
        <div className="lg:col-span-7">
          {!selectedDoc ? (
            <div className="liquid-glass flex min-h-[360px] flex-col items-center justify-center rounded-2xl p-8 text-center">
              <Sparkles className="h-10 w-10 text-indigo-500" />
              <h3 className="mt-3 text-lg font-semibold text-slate-900 dark:text-white">
                Select or Upload a Document
              </h3>
              <p className="mt-1 max-w-md text-sm text-slate-600 dark:text-slate-400">
                Choose any file from your library to view its short summary, detailed breakdown, and
                bullet-point highlights.
              </p>
            </div>
          ) : (
            <div className="liquid-glass space-y-5 rounded-2xl p-5 sm:p-6">
              {/* Selected Document Header */}
              <div className="flex flex-col justify-between gap-4 border-b border-slate-200/80 pb-4 dark:border-slate-800 sm:flex-row sm:items-start">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md border border-indigo-500/30 bg-indigo-500/15 px-2 py-0.5 text-xs font-bold uppercase text-indigo-700 dark:text-indigo-300">
                      {selectedDoc.file_type}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {formatBytes(selectedDoc.file_size)} •{" "}
                      {selectedDoc.word_count.toLocaleString()} words
                    </span>
                  </div>
                  <h2 className="mt-1.5 break-words text-lg font-bold text-slate-900 dark:text-white sm:text-xl">
                    {selectedDoc.filename}
                  </h2>
                </div>

                {/* Summary Actions: Copy & Download */}
                {selectedDoc.summary && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        handleCopy(formatSummaryTextForExport(selectedDoc), "all")
                      }
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-300/80 bg-white/80 px-3 py-2 text-xs font-semibold text-slate-800 transition hover:border-indigo-500 hover:text-indigo-600 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200"
                    >
                      {copiedKey === "all" ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-500" />
                          Copied All
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copy All
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDownloadSummary(selectedDoc)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-500"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download .TXT
                    </button>
                  </div>
                )}
              </div>

              {/* If Not Yet Summarized */}
              {!selectedDoc.summary ? (
                <div className="space-y-4">
                  <div className="rounded-xl border border-slate-200/80 bg-white/60 p-4 dark:border-slate-800 dark:bg-slate-950/60">
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Extracted Text Preview
                    </p>
                    <p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                      {selectedDoc.preview_text}
                      {selectedDoc.char_count > 400 ? "..." : ""}
                    </p>
                  </div>

                  <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/10 p-6 text-center">
                    <Sparkles className="mx-auto h-8 w-8 text-indigo-500" />
                    <h3 className="mt-2 text-base font-semibold text-slate-900 dark:text-white">
                      Ready to Summarize
                    </h3>
                    <p className="mx-auto mt-1 max-w-md text-xs text-slate-600 dark:text-slate-400">
                      Generate short, detailed, and bullet-point summaries in a single AI pass.
                    </p>
                    <button
                      type="button"
                      disabled={summarizingId === selectedDoc.id}
                      onClick={() => handleGenerateSummary(selectedDoc.id, false)}
                      className="mt-4 inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-600/25 transition hover:bg-indigo-500 disabled:opacity-50"
                    >
                      {summarizingId === selectedDoc.id ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Generating AI Summary...
                        </>
                      ) : (
                        <>
                          <Sparkles className="h-4 w-4" />
                          Generate AI Summary
                        </>
                      )}
                    </button>
                  </div>
                </div>
              ) : (
                /* Summary View Tabs + Content */
                <div className="space-y-4">
                  {/* Format Switcher Tabs */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex rounded-xl border border-slate-200/80 bg-slate-100/80 p-1 dark:border-slate-800 dark:bg-slate-900/80">
                      {[
                        { id: "short", label: "Short Summary", icon: Sparkles },
                        { id: "bullets", label: "Bullet Points", icon: ListChecks },
                        { id: "detailed", label: "Detailed Summary", icon: AlignLeft },
                      ].map(({ id, label, icon: Icon }) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setActiveTab(id)}
                          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                            activeTab === id
                              ? "bg-indigo-600 text-white shadow-sm"
                              : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          {label}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleCopy(currentTabText, activeTab)}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-300/80 bg-white/80 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                    >
                      {copiedKey === activeTab ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-500" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copy Section
                        </>
                      )}
                    </button>
                  </div>

                  {/* Active Tab Display */}
                  <div className="rounded-xl border border-slate-200/80 bg-white/70 p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-950/60">
                    {activeTab === "short" && (
                      <div>
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                          Short Executive Summary
                        </h3>
                        <p className="mt-2.5 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                          {selectedDoc.summary.short_summary}
                        </p>
                      </div>
                    )}

                    {activeTab === "bullets" && (
                      <div>
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                          Key Bullet-Point Takeaways
                        </h3>
                        <ul className="mt-3 space-y-2.5 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                          {(selectedDoc.summary.bullet_points || []).map((point, idx) => (
                            <li key={idx} className="flex items-start gap-2.5">
                              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500" />
                              <span>{point}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {activeTab === "detailed" && (
                      <div>
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                          Detailed Document Summary
                        </h3>
                        <div className="mt-2.5 space-y-3 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                          {(selectedDoc.summary.detailed_summary || "")
                            .split(/\n\n+/)
                            .filter(Boolean)
                            .map((para, idx) => (
                              <p key={idx}>{para}</p>
                            ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
