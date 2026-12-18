import React, { useEffect, useState } from "react";
import { FileText, Upload, Trash2, Sparkles, Loader2, Search } from "lucide-react";
import { documentApi } from "../../services/api";

export default function DocumentLibraryPage() {
  const [documents, setDocuments] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [selectedDoc, setSelectedDoc] = useState(null);
  const [summarizingId, setSummarizingId] = useState(null);

  const fetchDocuments = async (query = "") => {
    try {
      setLoading(true);
      setError("");
      const data = await documentApi.listDocuments(query);
      setDocuments(data?.documents || data || []);
    } catch (err) {
      setError(err.message || "Failed to load documents.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDocuments();
  }, []);

  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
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
      e.target.value = "";
    }
  };

  const handleDelete = async (docId) => {
    try {
      setError("");
      await documentApi.deleteDocument(docId);
      setDocuments((prev) => prev.filter((d) => (d.id || d.document_id) !== docId));
      if (selectedDoc && (selectedDoc.id || selectedDoc.document_id) === docId) {
        setSelectedDoc(null);
      }
    } catch (err) {
      setError(err.message || "Failed to delete document.");
    }
  };

  const handleSummarize = async (docId) => {
    try {
      setSummarizingId(docId);
      setError("");
      const res = await documentApi.summarizeDocument(docId, true);
      setSelectedDoc(res);
      await fetchDocuments(search);
    } catch (err) {
      setError(err.message || "Failed to summarize document.");
    } finally {
      setSummarizingId(null);
    }
  };

  const filteredDocs = documents.filter((doc) => {
    const title = doc.filename || doc.title || "";
    return title.toLowerCase().includes(search.toLowerCase());
  });

  return (
    <div className="p-6 max-w-6xl mx-auto text-white">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold">Document Library</h1>
          <p className="text-sm text-gray-400">
            Upload PDF, DOCX, or TXT files to extract text and generate summaries.
          </p>
        </div>

        <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-purple-600 hover:bg-purple-700 cursor-pointer font-medium transition">
          {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
          <span>{uploading ? `Uploading ${progress}%` : "Upload Document"}</span>
          <input
            type="file"
            accept=".pdf,.docx,.txt"
            className="hidden"
            onChange={handleUpload}
            disabled={uploading}
          />
        </label>
      </div>

      {error && (
        <div className="mb-4 p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-300 text-sm">
          {error}
        </div>
      )}

      <div className="relative mb-6">
        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search documents..."
          className="w-full pl-10 pr-4 py-2 rounded-lg bg-gray-900 border border-gray-800 text-sm focus:outline-none focus:border-purple-500"
        />
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12 text-gray-400 gap-2">
          <Loader2 className="w-5 h-5 animate-spin" />
          <span>Loading documents...</span>
        </div>
      ) : filteredDocs.length === 0 ? (
        <div className="text-center py-12 border border-dashed border-gray-800 rounded-xl text-gray-400">
          <FileText className="w-10 h-10 mx-auto mb-2 opacity-50" />
          <p>No documents found. Upload your first PDF, DOCX, or TXT file.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredDocs.map((doc) => {
            const id = doc.id || doc.document_id;
            const name = doc.filename || doc.title || "Untitled Document";
            return (
              <div
                key={id}
                className="p-4 rounded-xl bg-gray-900 border border-gray-800 flex flex-col justify-between gap-3"
              >
                <div className="flex items-start gap-3">
                  <FileText className="w-5 h-5 text-purple-400 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <h3 className="font-medium truncate">{name}</h3>
                    <p className="text-xs text-gray-400 mt-1">
                      {doc.status || "Ready"}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-gray-800">
                  <button
                    onClick={() => handleSummarize(id)}
                    disabled={summarizingId === id}
                    className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-md bg-purple-600/20 text-purple-300 hover:bg-purple-600/30 transition"
                  >
                    {summarizingId === id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    Summarize
                  </button>

                  <button
                    onClick={() => handleDelete(id)}
                    className="p-1.5 text-gray-400 hover:text-red-400 transition"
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

      {selectedDoc && (
        <div className="mt-6 p-4 rounded-xl bg-gray-900 border border-purple-500/30">
          <div className="flex items-center justify-between mb-2">
            <h2 className="font-semibold text-purple-300">Document Summary</h2>
            <button
              onClick={() => setSelectedDoc(null)}
              className="text-xs text-gray-400 hover:text-white"
            >
              Close
            </button>
          </div>
          <pre className="text-sm text-gray-200 whitespace-pre-wrap font-sans">
            {typeof selectedDoc.summary === "string"
              ? selectedDoc.summary
              : JSON.stringify(selectedDoc.summary || selectedDoc, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}