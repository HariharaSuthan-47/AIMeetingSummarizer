import React, { useState } from "react";
import { FileText, FileSpreadsheet, FileCode } from "lucide-react";
import { reportsService } from "../../services/reportsService";

export default function ReportPreview({ meeting }) {
  const [downloadingFmt, setDownloadingFmt] = useState(null);
  const [downloadError, setDownloadError] = useState(null);

  if (!meeting || !meeting.summary) return null;
  const s = meeting.summary;

  const handleDownload = async (fmt) => {
    setDownloadingFmt(fmt);
    setDownloadError(null);
    try {
      await reportsService.downloadReport(meeting.id, fmt, s.meeting_title);
    } catch (err) {
      setDownloadError(`${fmt.toUpperCase()} Download Error: ${err.message}`);
    } finally {
      setDownloadingFmt(null);
    }
  };

  return (
    <div className="liquid-glass space-y-6 rounded-2xl p-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            {s.meeting_title}
          </h2>
          <p className="text-xs text-slate-500">
            Date: {s.meeting_date} • Duration: {s.meeting_duration} • Participants:{" "}
            {s.participants?.join(", ")}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => handleDownload("pdf")}
            disabled={downloadingFmt === "pdf"}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
          >
            <FileText size={15} />
            {downloadingFmt === "pdf" ? "Generating PDF..." : "Download PDF"}
          </button>

          <button
            type="button"
            onClick={() => handleDownload("docx")}
            disabled={downloadingFmt === "docx"}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            <FileSpreadsheet size={15} />
            {downloadingFmt === "docx" ? "Generating DOCX..." : "Download DOCX"}
          </button>

          <button
            type="button"
            onClick={() => handleDownload("txt")}
            disabled={downloadingFmt === "txt"}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-slate-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            <FileCode size={15} />
            {downloadingFmt === "txt" ? "Generating TXT..." : "Download TXT"}
          </button>
        </div>
      </div>

      {downloadError && (
        <div className="rounded-xl border border-rose-400/50 bg-rose-500/10 p-3 text-xs font-medium text-rose-600 dark:text-rose-300">
          {downloadError}
        </div>
      )}

      <div className="grid gap-5 md:grid-cols-2">
        <SectionCard title="1. Meeting Overview" content={s.meeting_overview} fullWidth />
        <ListCard title="2. Main Discussion Points" items={s.main_discussion_points} />
        <ListCard title="3. Important Topics" items={s.important_topics} />
        <ListCard title="4. Decisions Made" items={s.decisions_made} />
        <ListCard title="5. Task Assignments" items={s.task_assignments} />
        <ListCard title="6. Deadlines" items={s.deadlines} />
        <ListCard title="7. Important Questions" items={s.important_questions} />
        <ListCard title="8. Pending Issues" items={s.pending_issues} />
      </div>

      <div>
        <h3 className="mb-2 text-sm font-bold uppercase text-slate-700 dark:text-slate-300">
          9. Action Items
        </h3>
        {s.action_items?.length > 0 ? (
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="min-w-[480px] w-full text-left text-sm">
              <thead className="bg-slate-100/80 text-xs uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                <tr>
                  <th className="px-4 py-2.5">Task</th>
                  <th className="px-4 py-2.5">Owner</th>
                  <th className="px-4 py-2.5">Deadline</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                {s.action_items.map((item, idx) => (
                  <tr key={idx}>
                    <td className="px-4 py-2.5 text-slate-800 dark:text-slate-200">{item.task}</td>
                    <td className="px-4 py-2.5 font-medium text-indigo-600 dark:text-indigo-400">
                      {item.owner}
                    </td>
                    <td className="px-4 py-2.5 text-slate-500">{item.deadline}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-slate-500">No action items identified.</p>
        )}
      </div>

      <SectionCard title="10. Final Meeting Summary" content={s.final_meeting_summary} fullWidth />
    </div>
  );
}

function SectionCard({ title, content, fullWidth = false }) {
  return (
    <div className={fullWidth ? "md:col-span-2" : ""}>
      <h3 className="mb-1 text-sm font-bold uppercase text-slate-700 dark:text-slate-300">
        {title}
      </h3>
      <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
        {content || "None recorded."}
      </p>
    </div>
  );
}

function ListCard({ title, items = [] }) {
  return (
    <div>
      <h3 className="mb-1 text-sm font-bold uppercase text-slate-700 dark:text-slate-300">
        {title}
      </h3>
      {items.length === 0 ? (
        <p className="text-sm text-slate-500">None recorded.</p>
      ) : (
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700 dark:text-slate-300">
          {items.map((item, idx) => (
            <li key={idx}>{item}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
