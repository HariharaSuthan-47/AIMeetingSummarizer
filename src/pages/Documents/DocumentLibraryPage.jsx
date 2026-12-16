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
  FolderOpen,
} from "lucide-react";
import { documentApi } from "../../services/api";
import { formatDate } from "../../utils/formatters";

const ALLOWED_EXTS = [".pdf", ".docx", ".txt"];

function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const idx = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1
  );
  return `${(bytes / Math.pow(1024, idx)).toFixed(idx === 0 ? 0 : 1)} ${
    units[idx]
  }`;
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
      setErrorMsg(
        "Unsupported file type. Please upload a PDF, DOCX, or TXT file."
      );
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
      setDocuments((prev) => [
        created,
        ...prev.filter((d) => d.id !== created.id),
      ]);
      setSelectedDocId(created.id);
      setStatusBanner(
        `"${created.filename}" uploaded and indexed (${created.word_count.toLocaleString()} words).`
      );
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
        prev.map((d) =>
          d.id === docId ? { ...d, ...updatedDoc, summary: res.summary } : d
        )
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
    if (!window.confirm("Remove this file and its summary from your library?"))
      return;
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
      `File Type: ${doc.file_type} | Words: ${doc.word_count.toLocaleString()} | Generated: ${formatDate(
        doc.updated_at
      )}`,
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
      setErrorMsg(
        "Unable to copy to clipboard. Please check browser permissions."
      );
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
    <div className="grid w-full grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
      {/* Left Floating Console: Upload & File Library (4 Cols) */}
      <div className="liquid-glass relative flex flex-col rounded-3xl border border-indigo-500/20 bg-[#12121C]/90 p-5 shadow-2xl shadow-black/50 backdrop-blur-2xl lg:sticky lg:top-3.5 lg:col-span-4 lg:h-[calc(100vh-3rem)]">
        <div className="pointer-events-none absolute -top-20 left-1/2 h-36 w-64 -translate-x-1/2 rounded-full bg-indigo-500/20 blur-3xl" />

        {/* Library Header */}
        <div className="relative z-10 flex items-center justify-between border-b border-white/10 pb-3.5">
          <div>
            <div className="flex items-center gap-1.5">
              <FolderOpen className="h-3.5 w-3.5 text-indigo-400" />
              <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-indigo-300">
                Document Vault
              </span>
            </div>
            <h2 className="mt-0.5 text-base font-extrabold text-white">
              Files & AI ({documents.length})
            </h2>
          </div>

          <button
            type="button"
            onClick={() => fetchDocuments(searchQuery)}
            title="Refresh library"
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-slate-950/80 text-slate-300 transition hover:border-indigo-500/40 hover:text-white"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loadingList ? "animate-spin" : ""}`}
            />
          </button>
        </div>

        {/* Compact Drag & Drop Upload Box */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          onClick={() => !uploading && fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if ((e.key === "Enter" || e.key === " ") && !uploading) {
              fileInputRef.current?.click();
            }
          }}
          className={`relative z-10 mt-3.5 cursor-pointer rounded-2xl border-2 border-dashed p-3.5 text-center transition-all ${
            isDragging
              ? "border-indigo-400 bg-indigo-500/15"
              : "border-indigo-500/30 bg-slate-950/80 hover:border-indigo-400/70 hover:bg-slate-900/90"
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
            onChange={handleFileChange}
            className="hidden"
          />

          <div className="flex items-center justify-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-indigo-500/30 bg-indigo-500/15 text-indigo-300">
              {uploading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <UploadCloud className="h-4 w-4" />
              )}
            </div>
            <div className="text-left">
              <p className="text-xs font-bold text-white">
                {uploading ? "Uploading File..." : "Drop PDF, DOCX, or TXT"}
              </p>
              <p className="text-[10px] text-slate-400">
                Click to browse • Max 20 MB
              </p>
            </div>
          </div>

          {uploading && (
            <div className="mt-2.5">
              <div className="mb-1 flex items-center justify-between font-mono text-[10px] text-indigo-300">
                <span className="truncate pr-2">{uploadingFilename}</span>
                <span>{uploadProgress}%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-purple-500 transition-all duration-200"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Search Input */}
        <form onSubmit={handleSearchSubmit} className="relative z-10 mt-3 flex gap-1.5">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search uploaded files..."
              className="min-h-[34px] w-full rounded-xl border border-white/10 bg-slate-950/90 pl-8 pr-3 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="min-h-[34px] shrink-0 rounded-xl border border-indigo-500/30 bg-indigo-500/15 px-3 text-xs font-bold text-indigo-300 transition hover:bg-indigo-500/25"
          >
            Go
          </button>
        </form>

        {/* Scrollable File List */}
        <div className="relative z-10 mt-3.5 flex-1 space-y-2.5 overflow-y-auto pr-1">
          {loadingList && documents.length === 0 ? (
            <div className="space-y-2.5">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-24 animate-pulse rounded-2xl border border-white/5 bg-slate-950/60"
                />
              ))}
            </div>
          ) : documents.length === 0 ? (
            <div className="flex h-full min-h-[160px] flex-col items-center justify-center rounded-2xl border border-dashed border-indigo-500/25 bg-slate-950/60 p-6 text-center">
              <FileText className="h-7 w-7 text-indigo-400/70" />
              <p className="mt-2 text-xs font-bold text-white">
                No files uploaded yet
              </p>
              <p className="mt-1 text-[11px] text-slate-400">
                Upload a PDF, DOCX, or TXT document above to summarize.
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
                    if (e.key === "Enter" || e.key === " ")
                      setSelectedDocId(doc.id);
                  }}
                  className={`group cursor-pointer rounded-2xl border p-3.5 transition-all ${
                    isSelected
                      ? "border-indigo-500/60 bg-indigo-500/15 shadow-md shadow-indigo-950/40"
                      : "border-white/10 bg-slate-950/75 hover:border-indigo-500/40 hover:bg-slate-900/90"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md border border-indigo-500/35 bg-indigo-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-indigo-300">
                        {doc.file_type}
                      </span>
                      {doc.summary && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                          <FileCheck2 className="h-3 w-3" /> Summarized
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={(e) => handleDelete(e, doc.id)}
                      className="-mr-1 -mt-1 rounded-lg p-1 text-slate-500 transition hover:bg-rose-500/15 hover:text-rose-400"
                      title="Delete file"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <h3
                    title={doc.filename}
                    className="mt-2 truncate text-xs font-bold text-white sm:text-sm"
                  >
                    {doc.filename}
                  </h3>

                  <p className="mt-1 font-mono text-[10px] text-slate-400">
                    {formatBytes(doc.file_size)} •{" "}
                    {doc.word_count.toLocaleString()} words
                  </p>

                  <button
                    type="button"
                    disabled={isProc}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedDocId(doc.id);
                      handleGenerateSummary(doc.id, Boolean(doc.summary));
                    }}
                    className="mt-3 inline-flex min-h-[34px] w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 px-3 py-1.5 text-[11px] font-bold text-white shadow-sm shadow-indigo-600/25 transition hover:brightness-110 disabled:opacity-50"
                  >
                    {isProc ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Summarizing...
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-3.5 w-3.5" />
                        {doc.summary
                          ? "Regenerate Summary"
                          : "Generate AI Summary"}
                      </>
                    )}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Right Floating Viewer: AI Document Intelligence Panel (8 Cols) */}
      <div className="liquid-glass flex flex-col rounded-3xl border border-indigo-500/20 bg-[#12121C]/90 p-5 sm:p-6 shadow-2xl shadow-black/50 backdrop-blur-2xl lg:col-span-8 lg:h-[calc(100vh-3rem)]">
        {/* Status & Error Alerts */}
        {errorMsg && (
          <div className="mb-4 flex items-center gap-2.5 rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-200">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
            <span>{errorMsg}</span>
          </div>
        )}

        {statusBanner && !errorMsg && (
          <div className="mb-4 flex items-center gap-2.5 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            <span>{statusBanner}</span>
          </div>
        )}

        {!selectedDoc ? (
          <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-indigo-500/25 bg-slate-950/60 p-8 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-indigo-500/30 bg-indigo-500/15 text-indigo-300">
              <Sparkles className="h-7 w-7" />
            </div>
            <h3 className="mt-4 text-lg font-extrabold text-white">
              Document AI Studio
            </h3>
            <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-400 sm:text-sm">
              Upload or select a PDF, DOCX, or TXT file from the left vault to extract short summaries, bullet-point takeaways, and deep analysis.
            </p>
          </div>
        ) : (
          <div className="flex flex-1 flex-col overflow-hidden">
            {/* Selected Document Header */}
            <div className="flex flex-col justify-between gap-4 border-b border-white/10 pb-4 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md border border-indigo-500/35 bg-indigo-500/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-indigo-300">
                    {selectedDoc.file_type}
                  </span>
                  <span className="font-mono text-xs text-slate-400">
                    {formatBytes(selectedDoc.file_size)} •{" "}
                    {selectedDoc.word_count.toLocaleString()} words •{" "}
                    {formatDate(selectedDoc.created_at)}
                  </span>
                </div>
                <h1 className="mt-1.5 truncate text-lg font-extrabold text-white sm:text-xl">
                  {selectedDoc.filename}
                </h1>
              </div>

              {/* Export Actions */}
              {selectedDoc.summary && (
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(formatSummaryTextForExport(selectedDoc), "all")
                    }
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/10 bg-slate-950/90 px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:border-indigo-500/40 hover:text-white"
                  >
                    {copiedKey === "all" ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                        Copied All
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5 text-indigo-400" />
                        Copy All
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDownloadSummary(selectedDoc)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 px-3.5 py-2 text-xs font-bold text-white shadow-md shadow-indigo-600/25 transition hover:brightness-110"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export .TXT
                  </button>
                </div>
              )}
            </div>

            {/* Body Area: Scrollable Preview or AI Summary */}
            <div className="mt-4 flex-1 overflow-y-auto pr-1">
              {!selectedDoc.summary ? (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-white/10 bg-slate-950/80 p-4 sm:p-5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-300">
                      Extracted Text Preview
                    </p>
                    <p className="mt-2.5 whitespace-pre-line text-xs leading-relaxed text-slate-300">
                      {selectedDoc.preview_text}
                      {selectedDoc.char_count > 400 ? "..." : ""}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-indigo-500/25 bg-indigo-500/10 p-6 text-center">
                    <Sparkles className="mx-auto h-8 w-8 text-indigo-400" />
                    <h3 className="mt-2.5 text-base font-bold text-white">
                      Ready for AI Synthesis
                    </h3>
                    <p className="mx-auto mt-1 max-w-md text-xs text-slate-300">
                      Extract an executive overview, bullet-point takeaways, and detailed analysis in one AI pass.
                    </p>
                    <button
                      type="button"
                      disabled={summarizingId === selectedDoc.id}
                      onClick={() => handleGenerateSummary(selectedDoc.id, false)}
                      className="mt-4 inline-flex min-h-[42px] items-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 via-purple-600 to-indigo-600 px-6 py-2.5 text-xs font-bold text-white shadow-lg shadow-indigo-600/30 transition hover:brightness-110 disabled:opacity-50 sm:text-sm"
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
                <div className="space-y-4">
                  {/* Format Switcher Tabs + Section Copy */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="inline-flex flex-wrap rounded-2xl border border-white/10 bg-slate-950/90 p-1">
                      {[
                        { id: "short", label: "Short Summary", icon: Sparkles },
                        {
                          id: "bullets",
                          label: "Bullet Points",
                          icon: ListChecks,
                        },
                        {
                          id: "detailed",
                          label: "Detailed Summary",
                          icon: AlignLeft,
                        },
                      ].map(({ id, label, icon: Icon }) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setActiveTab(id)}
                          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                            activeTab === id
                              ? "bg-gradient-to-r from-indigo-600 to-purple-600 text-white shadow-sm"
                              : "text-slate-400 hover:text-white"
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
                      className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl border border-white/10 bg-slate-950/90 px-3 py-1.5 text-xs font-semibold text-slate-300 transition hover:border-indigo-500/40 hover:text-white"
                    >
                      {copiedKey === activeTab ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5 text-indigo-400" />
                          Copy Section
                        </>
                      )}
                    </button>
                  </div>

                  {/* Active Summary Content Card */}
                  <div className="rounded-2xl border border-white/10 bg-slate-950/80 p-5">
                    {activeTab === "short" && (
                      <div>
                        <h3 className="text-[11px] font-bold uppercase tracking-wider text-indigo-300">
                          Short Executive Summary
                        </h3>
                        <p className="mt-3 text-sm leading-relaxed text-slate-200">
                          {selectedDoc.summary.short_summary}
                        </p>
                      </div>
                    )}

                    {activeTab === "bullets" && (
                      <div>
                        <h3 className="text-[11px] font-bold uppercase tracking-wider text-indigo-300">
                          Key Bullet-Point Takeaways
                        </h3>
                        <ul className="mt-3 space-y-2.5 text-sm leading-relaxed text-slate-200">
                          {(selectedDoc.summary.bullet_points || []).map(
                            (point, idx) => (
                              <li key={idx} className="flex items-start gap-2.5">
                                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-400" />
                                <span>{point}</span>
                              </li>
                            )
                          )}
                        </ul>
                      </div>
                    )}

                    {activeTab === "detailed" && (
                      <div>
                        <h3 className="text-[11px] font-bold uppercase tracking-wider text-indigo-300">
                          Detailed Document Summary
                        </h3>
                        <div className="mt-3 space-y-3 text-sm leading-relaxed text-slate-200">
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
          </div>
        )}
      </div>
    </div>
  );
}