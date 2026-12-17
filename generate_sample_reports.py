from pathlib import Path

from backend.app.services.report_service import ReportExportService


meeting = {
    "title": "AI Project Meeting",
    "date": "08-12-2026",
    "language": "English",
    "short_summary": "Discussion about AI Meeting Summarizer project.",
    "detailed_summary": (
        "Attendees: John, David, Alex.\n"
        "Decision: Complete the frontend and backend integration."
    ),
    "key_points": ["Complete the frontend and backend integration."],
}
segments = []
actions = [
    {"task": "Test login"},
    {"task": "Generate reports"},
    {"task": "Fix bugs"},
]


def main():
    output_dir = Path(__file__).resolve().parent / "generated_reports"
    output_dir.mkdir(parents=True, exist_ok=True)

    service = ReportExportService()
    reports = {
        "meeting_report.pdf": service.generate_pdf(meeting, segments, actions),
        "meeting_report.docx": service.generate_docx(meeting, segments, actions),
        "meeting_report.txt": service.generate_txt(meeting, segments, actions),
    }

    for filename, content in reports.items():
        path = output_dir / filename
        path.write_bytes(content)
        print(f"Generated: {path}")


if __name__ == "__main__":
    main()
