import React, { useEffect, useState, useRef } from "react";
import {
  FileText,
  Upload,
  Trash2,
  Sparkles,
  Loader2,
  Search,
  CheckCircle2,
  AlertCircle,
  X,
  HardDrive,
  FileCode2,
  RefreshCw,
  List,
  Lightbulb,
  AlignLeft,
  Copy,
  Check,
} from "lucide-react";
import { documentApi } from "../../services/api";

const getFileExt = (name = "") => {
  const parts = name.split(".");
  return parts.length > 1 ? parts.pop().toUpperCase() : "FILE";
};

const getExtBadgeStyle = (ext) => {
  switch (ext) {
    case "PDF":
      return "bg-rose-500/15 text-rose-300 border-rose-500/30";
    case "DOCX":
    case "DOC":
      return "bg-indigo-500/15 text-indigo-300 border-indigo-500/30";
    case "TXT":
      return "bg-emerald-500/15 text-emerald-300 border-emerald-500/30";
    default:
      return "bg-purple-500/15 text-purple-300 border-purple-500/30";
  }
};

// Safely parse summary payload into 3 separated sections
const parseSummarySections = (doc) => {
  let raw = doc?.summary ?? doc;

  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw);
    } catch {
      return {
        shortSummary: raw.trim(),
        bulletPoints: [],
        importantPoints: [],
      };
    }
  }

  if (!raw || typeof raw !== "object") {
    return {
      shortSummary: "No summary available.",
      bulletPoints: [],
      importantPoints: [],
    };
  }

  const shortSummary =
    raw.short_summary ||
    raw.shortSummary ||
    raw.overview ||
    (typeof raw.summary === "string" ? raw.summary : "") ||
    "";

  // Extract bullet points from explicit arrays or split detailed_summary
  let bulletPoints = [];
  if (Array.isArray(raw.bullet_points)) {
    bulletPoints = raw.bullet_points;
  } else if (Array.isArray(raw.bulletPoints)) {
    bulletPoints = raw.bulletPoints;
  } else if (Array.isArray(raw.highlights)) {
    bulletPoints = raw.highlights;
  } else if (typeof raw.detailed_summary === "string") {
    bulletPoints = raw.detailed_summary
      .split(/\n+/)
      .map((line) => line.replace(/^[-*•]\s*/, "").trim())
      .filter(Boolean);
  } else if (typeof raw.detailedSummary === "string") {
    bulletPoints = raw.detailedSummary
      .split(/\n+/)
      .map((line) => line.replace(/^[-*•]\s*/, "").trim())
      .filter(Boolean);
  }

  // Extract important points from common backend keys
  let importantPoints = [];
  if (Array.isArray(raw.important_points)) {
    importantPoints = raw.important_points;
  } else if (Array.isArray(raw.importantPoints)) {
    importantPoints = raw.importantPoints;
  } else if (Array.isArray(raw.key_points)) {
    importantPoints = raw.key_points;
  } else if (Array.isArray(raw.keyPoints)) {
    importantPoints = raw.keyPoints;
  } else if (Array.isArray(raw.action_items)) {
    importantPoints = raw.action_items;
  } else if (Array.isArray(raw.decisions)) {
    importantPoints = raw.decisions;
  }

  return {
    shortSummary: shortSummary || "No short summary generated.",
    bulletPoints,
    importantPoints,
  };
};

export default function DocumentLibraryPage() {
  const [documents, setDocuments] = useState([]);
  const [search, setSearch] = useState("");
  const [fileFilter, setFileFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [selectedDoc, setSelectedDoc] = useState(null);
  const [summarizingId, setSummarizingId] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [copied, setCopied] = useState(false);
  const fileInputRef = useRef(null);

  const fetchDocuments = async (query = "") => {
    try {
      setLoading(true);
      setError("");
      const data = await documentApi.listDocuments(query);
      setDocuments(data?.documents || data || []);
    } catch (err) {
      setError(err.message || "Failed to fetch");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDocuments();
  }, []);

  const uploadFile = async (file) => {
    if (!file) return;
    try {
      setUploading(true);
      setProgress(0);
      setError("");
      await documentApi.uploadDocument(file, (pct) => setProgress(pct));
      await fetchDocuments(search);
    } catch (err) {
      setError(err.message || "Document upload failed.");
    } finally {
      setUploading(false);
      setProgress(0);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleUpload = (e) => {
    const file = e.target.files?.[0];
    if (file) uploadFile(file);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) uploadFile(file);
  };

  const handleDelete = async (docId) => {
    try {
      setError("");
      await documentApi.deleteDocument(docId);
      setDocuments((prev) =>
        prev.filter((d) => (d.id || d.document_id) !== docId)
      );
      if (selectedDoc && (selectedDoc.id || selectedDoc.document_id) === docId) {
        setSelectedDoc(null);
      }
    } catch (err) {
      setError(err.message || "Failed to delete document.");
    }
  };

  const handleSummarize = async (doc) => {
    const docId = doc.id || doc.document_id;
    try {
      setSummarizingId(docId);
      setError("");
      const res = await documentApi.summarizeDocument(docId, true);
      setSelectedDoc({
        ...doc,
        ...res,
        title: doc.filename || doc.title || res?.title || "Document Summary",
      });
      await fetchDocuments(search);
    } catch (err) {
      setError(err.message || "Failed to summarize document.");
    } finally {
      setSummarizingId(null);
    }
  };

  const handleCopySummary = (sections) => {
    const textParts = [
      `Short Summary:\n${sections.shortSummary}`,
      sections.bulletPoints.length > 0
        ? `\nBullet Points:\n${sections.bulletPoints.map((p) => `- ${p}`).join("\n")}`
        : "",
      sections.importantPoints.length > 0
        ? `\nImportant Points:\n${sections.importantPoints.map((p) => `- ${p}`).join("\n")}`
        : "",
    ];
    navigator.clipboard.writeText(textParts.filter(Boolean).join("\n"));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const filteredDocs = documents.filter((doc) => {
    const title = doc.filename || doc.title || "";
    const ext = getFileExt(title);
    const matchesSearch = title.toLowerCase().includes(search.toLowerCase());
    const matchesFilter =
      fileFilter === "ALL" ||
      ext === fileFilter ||
      (fileFilter === "DOCX" && ext === "DOC");
    return matchesSearch && matchesFilter;
  });

  const summariesReady = documents.filter(
    (d) =>
      d.summary ||
      (d.status || "").toLowerCase().includes("summar") ||
      (d.status || "").toLowerCase().includes("ready")
  ).length;

  const parsedSummary = selectedDoc ? parseSummarySections(selectedDoc) : null;

  return (
    <div className="min-h-full p-6 lg:p-8 max-w-6xl mx-auto text-white">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-white">
            Document Library
          </h1>
          <p className="text-sm text-purple-200/60 mt-1">
            Upload PDF, DOCX, or TXT files to extract text and generate summaries.
          </p>
        </div>

        <label className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 shadow-lg shadow-violet-600/25 cursor-pointer font-medium text-sm transition-all duration-200 active:scale-95">
          {uploading ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Upload className="w-4 h-4" />
          )}
          <span>{uploading ? `Uploading ${progress}%` : "Upload Document"}</span>
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.docx,.txt"
            className="hidden"
            onChange={handleUpload}
            disabled={uploading}
          />
        </label>
      </div>

      {/* Upload Progress Bar */}
      {uploading && (
        <div className="mb-5 p-3 rounded-xl bg-[#110d1b]/90 border border-[#261f38]">
          <div className="flex justify-between text-xs text-purple-200/80 mb-1.5">
            <span>Uploading document...</span>
            <span>{progress}%</span>
          </div>
          <div className="w-full h-1.5 bg-[#1e1730] rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-violet-500 to-indigo-400 transition-all duration-200"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      )}

      {/* Error Banner */}
      {error && (
        <div className="mb-5 px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-sm flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
            <span>{error}</span>
          </div>
          <button
            onClick={() => fetchDocuments(search)}
            className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-red-200 transition"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Retry
          </button>
        </div>
      )}

      {/* Glassmorphic Stat Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <div className="p-4 rounded-2xl bg-[#110d1b]/80 border border-[#261f38] backdrop-blur-md flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-violet-500/15 border border-violet-500/25 flex items-center justify-center text-violet-300">
            <FileText className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs text-purple-200/50">Total Documents</p>
            <p className="text-xl font-bold text-white">{documents.length}</p>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-[#110d1b]/80 border border-[#261f38] backdrop-blur-md flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-indigo-500/15 border border-indigo-500/25 flex items-center justify-center text-indigo-300">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs text-purple-200/50">AI Summaries Ready</p>
            <p className="text-xl font-bold text-white">{summariesReady}</p>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-[#110d1b]/80 border border-[#261f38] backdrop-blur-md flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/25 flex items-center justify-center text-emerald-300">
            <HardDrive className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs text-purple-200/50">Supported Formats</p>
            <p className="text-sm font-semibold text-white mt-0.5">
              PDF, DOCX, TXT
            </p>
          </div>
        </div>
      </div>

      {/* Search & Filter Pills */}
      <div className="flex flex-col sm:flex-row gap-3 mb-6">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-purple-200/40" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search documents..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#0f1422]/90 border border-[#261f38] text-sm text-white placeholder-purple-200/40 focus:outline-none focus:border-violet-500 focus:ring-1 focus:ring-violet-500/40 transition"
          />
        </div>

        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[#110d1b]/80 border border-[#261f38] self-start">
          {["ALL", "PDF", "DOCX", "TXT"].map((type) => (
            <button
              key={type}
              onClick={() => setFileFilter(type)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                fileFilter === type
                  ? "bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-sm"
                  : "text-purple-200/60 hover:text-white hover:bg-white/5"
              }`}
            >
              {type}
            </button>
          ))}
        </div>
      </div>

      {/* Content Area */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-16 text-purple-200/60 gap-3 rounded-2xl bg-[#110d1b]/50 border border-[#261f38]">
          <Loader2 className="w-6 h-6 animate-spin text-violet-400" />
          <span className="text-sm">Loading documents...</span>
        </div>
      ) : filteredDocs.length === 0 ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`text-center py-16 px-6 border border-dashed rounded-2xl transition-all duration-200 ${
            isDragging
              ? "border-violet-400 bg-violet-500/10"
              : "border-[#32274a] bg-[#110d1b]/50 hover:border-violet-500/50"
          }`}
        >
          <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-violet-500/15 border border-violet-500/30 flex items-center justify-center text-violet-400 shadow-lg shadow-violet-600/10">
            <FileCode2 className="w-7 h-7" />
          </div>
          <p className="text-base font-medium text-white">
            {isDragging
              ? "Drop your file here to upload"
              : "No documents found. Upload your first PDF, DOCX, or TXT file."}
          </p>
          <p className="text-xs text-purple-200/50 mt-1.5 mb-5">
            Drag and drop a file here, or click the button below to browse.
          </p>
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-violet-600/20 hover:bg-violet-600/30 border border-violet-500/30 text-violet-200 text-xs font-medium transition"
          >
            <Upload className="w-3.5 h-3.5" />
            Choose File
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredDocs.map((doc) => {
            const id = doc.id || doc.document_id;
            const name = doc.filename || doc.title || "Untitled Document";
            const ext = getFileExt(name);
            const badgeStyle = getExtBadgeStyle(ext);

            return (
              <div
                key={id}
                className="group p-5 rounded-2xl bg-[#110d1b]/90 border border-[#261f38] hover:border-violet-500/50 hover:shadow-lg hover:shadow-violet-600/10 flex flex-col justify-between gap-4 transition-all duration-200"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-violet-500/10 border border-violet-500/20 flex items-center justify-center text-violet-300 shrink-0">
                      <FileText className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-semibold text-sm text-white truncate group-hover:text-violet-200 transition">
                        {name}
                      </h3>
                      <div className="flex items-center gap-2 mt-1.5">
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border ${badgeStyle}`}
                        >
                          {ext}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px] text-purple-200/50">
                          <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                          {doc.status || "Ready"}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-[#261f38]">
                  <button
                    onClick={() => handleSummarize(doc)}
                    disabled={summarizingId === id}
                    className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg bg-gradient-to-r from-violet-600/25 to-indigo-600/25 hover:from-violet-600/40 hover:to-indigo-600/40 border border-violet-500/30 text-violet-200 transition disabled:opacity-50"
                  >
                    {summarizingId === id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    {summarizingId === id ? "Summarizing..." : "AI Summary"}
                  </button>

                  <button
                    onClick={() => handleDelete(id)}
                    className="p-1.5 rounded-lg text-purple-200/40 hover:text-red-400 hover:bg-red-500/10 transition"
                    title="Delete document"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Slide-Over AI Summary Drawer (3 Separated Sections) */}
      {selectedDoc && parsedSummary && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm">
          <div className="w-full max-w-lg h-full bg-[#110d1b] border-l border-[#261f38] p-6 flex flex-col shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-[#261f38]">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-violet-500/20 border border-violet-500/30 flex items-center justify-center text-violet-300 shrink-0">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="font-semibold text-white text-sm truncate">
                    {selectedDoc.title || "Document Summary"}
                  </h2>
                  <p className="text-xs text-purple-200/50">
                    AI Extracted Insights
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => handleCopySummary(parsedSummary)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-purple-200/70 hover:text-white hover:bg-white/10 transition"
                  title="Copy summary"
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copied ? "Copied" : "Copy"}
                </button>
                <button
                  onClick={() => setSelectedDoc(null)}
                  className="p-1.5 rounded-lg text-purple-200/60 hover:text-white hover:bg-white/10 transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto py-5 space-y-4">
              {/* 1. Short Summary */}
              <div className="p-4 rounded-xl bg-[#0a0712] border border-violet-500/25">
                <div className="flex items-center gap-2 mb-2 text-violet-300">
                  <AlignLeft className="w-4 h-4" />
                  <h3 className="text-xs font-semibold uppercase tracking-wider">
                    Short Summary
                  </h3>
                </div>
                <p className="text-sm text-purple-100/90 leading-relaxed">
                  {parsedSummary.shortSummary}
                </p>
              </div>

              {/* 2. Bullet Points */}
              <div className="p-4 rounded-xl bg-[#0a0712] border border-indigo-500/25">
                <div className="flex items-center gap-2 mb-2.5 text-indigo-300">
                  <List className="w-4 h-4" />
                  <h3 className="text-xs font-semibold uppercase tracking-wider">
                    Bullet Points
                  </h3>
                </div>
                {parsedSummary.bulletPoints.length > 0 ? (
                  <ul className="space-y-2 text-sm text-purple-100/85">
                    {parsedSummary.bulletPoints.map((point, idx) => (
                      <li key={idx} className="flex items-start gap-2.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 mt-2 shrink-0" />
                        <span className="leading-relaxed">
                          {typeof point === "string" ? point : JSON.stringify(point)}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-purple-200/40 italic">
                    No bullet points available.
                  </p>
                )}
              </div>

              {/* 3. Important Points */}
              <div className="p-4 rounded-xl bg-[#0a0712] border border-emerald-500/25">
                <div className="flex items-center gap-2 mb-2.5 text-emerald-300">
                  <Lightbulb className="w-4 h-4" />
                  <h3 className="text-xs font-semibold uppercase tracking-wider">
                    Important Points
                  </h3>
                </div>
                {parsedSummary.importantPoints.length > 0 ? (
                  <ul className="space-y-2 text-sm text-purple-100/85">
                    {parsedSummary.importantPoints.map((point, idx) => (
                      <li key={idx} className="flex items-start gap-2.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 mt-2 shrink-0" />
                        <span className="leading-relaxed">
                          {typeof point === "string" ? point : JSON.stringify(point)}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-purple-200/40 italic">
                    No separate important points returned by the API.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}