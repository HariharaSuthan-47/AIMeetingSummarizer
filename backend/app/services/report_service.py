import logging
from pathlib import Path
from xml.sax.saxutils import escape

from docx import Document
from docx.shared import Pt, RGBColor
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    HRFlowable,
    ListFlowable,
    ListItem,
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from backend.app.api.schemas import MeetingRecord
from backend.app.config import settings
from backend.app.services.analytics_service import analytics_service

logger = logging.getLogger("meetmind.reports")


def _fmt_ts(seconds: float) -> str:
    total = int(round(seconds))
    mins, secs = divmod(total, 60)
    hrs, mins = divmod(mins, 60)
    return f"{hrs:02d}:{mins:02d}:{secs:02d}"


def _register_unicode_font() -> str:
    candidate_fonts = []
    if settings.TAMIL_FONT_PATH:
        candidate_fonts.append(Path(settings.TAMIL_FONT_PATH))
    candidate_fonts.extend(
        [
            Path("C:/Windows/Fonts/Nirmala.ttf"),
            Path("C:/Windows/Fonts/arialuni.ttf"),
            Path("/usr/share/fonts/truetype/noto/NotoSansTamil-Regular.ttf"),
            Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
        ]
    )
    for font_path in candidate_fonts:
        if font_path.exists():
            try:
                pdfmetrics.registerFont(TTFont("MeetMindUnicode", str(font_path)))
                return "MeetMindUnicode"
            except Exception as e:
                logger.warning(f"Failed loading font {font_path}: {e}")
    return "Helvetica"


class ReportService:
    def __init__(self):
        self.pdf_font = _register_unicode_font()

    def _validate_ready(self, meeting: MeetingRecord) -> None:
        if not meeting.summary:
            raise ValueError("Meeting summary has not been generated yet.")

    def build_preview_payload(self, meeting: MeetingRecord) -> dict:
        self._validate_ready(meeting)
        analytics = analytics_service.compute_speaker_analytics(
            [segment.model_dump() for segment in meeting.transcript],
            total_meeting_duration=meeting.duration_seconds,
        )
        return {
            "meeting_id": meeting.id,
            "summary": meeting.summary.model_dump(),
            "speaker_analytics": analytics,
            "transcript": [
                {
                    "id": seg.id,
                    "timestamp": _fmt_ts(seg.start_time),
                    "start_time": seg.start_time,
                    "end_time": seg.end_time,
                    "speaker": seg.speaker,
                    "text": seg.text,
                    "is_important": getattr(seg, "is_important", False),
                }
                for seg in meeting.transcript
            ],
            "available_formats": ["pdf", "docx", "txt"],
        }

    def generate_pdf(self, meeting: MeetingRecord) -> Path:
        self._validate_ready(meeting)
        s = meeting.summary
        out_path = settings.REPORTS_DIR / f"{meeting.id}_report.pdf"

        doc = SimpleDocTemplate(
            str(out_path),
            pagesize=A4,
            rightMargin=45,
            leftMargin=45,
            topMargin=50,
            bottomMargin=50,
            title=s.meeting_title,
        )

        styles = getSampleStyleSheet()
        title_style = ParagraphStyle(
            "MMTitle",
            parent=styles["Heading1"],
            fontName=self.pdf_font,
            fontSize=20,
            textColor=colors.HexColor("#1E293B"),
            spaceAfter=6,
        )
        h2_style = ParagraphStyle(
            "MMH2",
            parent=styles["Heading2"],
            fontName=self.pdf_font,
            fontSize=13,
            textColor=colors.HexColor("#0F172A"),
            spaceBefore=14,
            spaceAfter=6,
        )
        body_style = ParagraphStyle(
            "MMBody",
            parent=styles["BodyText"],
            fontName=self.pdf_font,
            fontSize=10,
            leading=14,
            textColor=colors.HexColor("#334155"),
        )

        story = []
        story.append(Paragraph(escape(s.meeting_title), title_style))
        story.append(
            Paragraph(
                f"<b>Date:</b> {escape(s.meeting_date)} &nbsp;|&nbsp; "
                f"<b>Duration:</b> {escape(s.meeting_duration)} &nbsp;|&nbsp; "
                f"<b>Participants:</b> {escape(', '.join(s.participants))}",
                body_style,
            )
        )
        story.append(Spacer(1, 10))
        story.append(HRFlowable(width="100%", thickness=1, color=colors.HexColor("#CBD5E1")))
        story.append(Spacer(1, 10))

        def add_section(heading: str, content: str):
            story.append(Paragraph(escape(heading), h2_style))
            story.append(Paragraph(escape(content or "None recorded."), body_style))

        def add_bullet_section(heading: str, items: list[str]):
            story.append(Paragraph(escape(heading), h2_style))
            if not items:
                story.append(Paragraph("None recorded.", body_style))
                return
            bullets = [
                ListItem(Paragraph(escape(item), body_style), leftIndent=14)
                for item in items
            ]
            story.append(ListFlowable(bullets, bulletType="bullet"))

        add_section("1. Meeting Overview", s.meeting_overview)
        add_bullet_section("2. Main Discussion Points", s.main_discussion_points)
        add_bullet_section("3. Important Topics", s.important_topics)
        add_bullet_section("4. Decisions Made", s.decisions_made)

        story.append(Paragraph("5. Action Items", h2_style))
        if s.action_items:
            table_data = [["Task", "Responsible Owner", "Deadline"]]
            for item in s.action_items:
                table_data.append(
                    [
                        Paragraph(escape(str(item.get("task", ""))), body_style),
                        Paragraph(escape(str(item.get("owner", "Unassigned"))), body_style),
                        Paragraph(escape(str(item.get("deadline", "No deadline specified"))), body_style),
                    ]
                )
            tbl = Table(table_data, colWidths=[260, 120, 115])
            tbl.setStyle(
                TableStyle(
                    [
                        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#F1F5F9")),
                        ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#0F172A")),
                        ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                        ("VALIGN", (0, 0), (-1, -1), "TOP"),
                        ("PADDING", (0, 0), (-1, -1), 6),
                    ]
                )
            )
            story.append(tbl)
        else:
            story.append(Paragraph("No action items recorded.", body_style))

        add_bullet_section("6. Task Assignments", s.task_assignments)
        add_bullet_section("7. Deadlines", s.deadlines)
        add_bullet_section("8. Important Questions", s.important_questions)
        add_bullet_section("9. Pending Issues", s.pending_issues)
        add_section("10. Final Meeting Summary", s.final_meeting_summary)

        story.append(PageBreak())
        story.append(Paragraph("11. Full Speaker-Labelled Transcript", title_style))
        story.append(Spacer(1, 8))
        for seg in meeting.transcript:
            line = f"<b>[{_fmt_ts(seg.start_time)}] {escape(seg.speaker)}:</b> {escape(seg.text)}"
            story.append(Paragraph(line, body_style))
            story.append(Spacer(1, 4))

        def draw_footer(canvas, doc_obj):
            canvas.saveState()
            canvas.setFont("Helvetica", 8)
            canvas.setFillColor(colors.grey)
            canvas.drawRightString(
                A4[0] - 45, 25, f"MeetMind AI Report | Page {doc_obj.page}"
            )
            canvas.restoreState()

        doc.build(story, onFirstPage=draw_footer, onLaterPages=draw_footer)
        return out_path

    def generate_docx(self, meeting: MeetingRecord) -> Path:
        self._validate_ready(meeting)
        s = meeting.summary
        out_path = settings.REPORTS_DIR / f"{meeting.id}_report.docx"

        doc = Document()
        title = doc.add_heading(s.meeting_title, level=0)
        if title.runs:
            title.runs[0].font.color.rgb = RGBColor(30, 41, 59)

        meta = doc.add_paragraph()
        meta.add_run("Meeting Date: ").bold = True
        meta.add_run(f"{s.meeting_date}   |   ")
        meta.add_run("Duration: ").bold = True
        meta.add_run(f"{s.meeting_duration}" + chr(10))
        meta.add_run("Participants: ").bold = True
        meta.add_run(", ".join(s.participants))

        def add_sec(heading: str, text: str):
            doc.add_heading(heading, level=1)
            doc.add_paragraph(text or "None recorded.")

        def add_bullets(heading: str, items: list[str]):
            doc.add_heading(heading, level=1)
            if not items:
                doc.add_paragraph("None recorded.")
                return
            for item in items:
                doc.add_paragraph(item, style="List Bullet")

        add_sec("Meeting Overview", s.meeting_overview)
        add_bullets("Main Discussion Points", s.main_discussion_points)
        add_bullets("Important Topics", s.important_topics)
        add_bullets("Decisions Made", s.decisions_made)

        doc.add_heading("Action Items", level=1)
        if s.action_items:
            table = doc.add_table(rows=1, cols=3)
            table.style = "Table Grid"
            hdr = table.rows[0].cells
            hdr[0].text = "Task"
            hdr[1].text = "Responsible Owner"
            hdr[2].text = "Deadline"
            for item in s.action_items:
                row = table.add_row().cells
                row[0].text = str(item.get("task", ""))
                row[1].text = str(item.get("owner", "Unassigned"))
                row[2].text = str(item.get("deadline", "No deadline specified"))
        else:
            doc.add_paragraph("No action items recorded.")

        add_bullets("Task Assignments", s.task_assignments)
        add_bullets("Deadlines", s.deadlines)
        add_bullets("Important Questions", s.important_questions)
        add_bullets("Pending Issues", s.pending_issues)
        add_sec("Final Meeting Summary", s.final_meeting_summary)

        doc.add_page_break()
        doc.add_heading("Full Speaker-Labelled Transcript", level=1)
        for seg in meeting.transcript:
            p = doc.add_paragraph()
            p.paragraph_format.space_after = Pt(4)
            run_lbl = p.add_run(f"[{_fmt_ts(seg.start_time)}] {seg.speaker}: ")
            run_lbl.bold = True
            p.add_run(seg.text)

        doc.save(str(out_path))
        return out_path

    def generate_txt(self, meeting: MeetingRecord) -> Path:
        self._validate_ready(meeting)
        s = meeting.summary
        out_path = settings.REPORTS_DIR / f"{meeting.id}_report.txt"

        lines = [
            "=" * 72,
            f"MEETING TITLE: {s.meeting_title}",
            f"MEETING DATE : {s.meeting_date}",
            f"DURATION     : {s.meeting_duration}",
            f"PARTICIPANTS : {', '.join(s.participants)}",
            "=" * 72,
            "",
            "1. MEETING OVERVIEW",
            "-" * 40,
            s.meeting_overview,
            "",
            "2. MAIN DISCUSSION POINTS",
            "-" * 40,
            *[f"- {pt}" for pt in (s.main_discussion_points or ["None recorded."])],
            "",
            "3. IMPORTANT TOPICS",
            "-" * 40,
            *[f"- {tp}" for tp in (s.important_topics or ["None recorded."])],
            "",
            "4. DECISIONS MADE",
            "-" * 40,
            *[f"- {dc}" for dc in (s.decisions_made or ["None recorded."])],
            "",
            "5. ACTION ITEMS",
            "-" * 40,
            *(
                [
                    f"- {a.get('task')} | Owner: {a.get('owner', 'Unassigned')} | Deadline: {a.get('deadline', 'No deadline specified')}"
                    for a in s.action_items
                ]
                or ["None recorded."]
            ),
            "",
            "6. TASK ASSIGNMENTS",
            "-" * 40,
            *[f"- {ta}" for ta in (s.task_assignments or ["None recorded."])],
            "",
            "7. DEADLINES",
            "-" * 40,
            *[f"- {dl}" for dl in (s.deadlines or ["None recorded."])],
            "",
            "8. IMPORTANT QUESTIONS",
            "-" * 40,
            *[f"- {iq}" for iq in (s.important_questions or ["None recorded."])],
            "",
            "9. PENDING ISSUES",
            "-" * 40,
            *[f"- {pi}" for pi in (s.pending_issues or ["None recorded."])],
            "",
            "10. FINAL MEETING SUMMARY",
            "-" * 40,
            s.final_meeting_summary,
            "",
            "=" * 72,
            "FULL SPEAKER-LABELLED TRANSCRIPT",
            "=" * 72,
            *[
                f"[{_fmt_ts(seg.start_time)}] {seg.speaker}: {seg.text}"
                for seg in meeting.transcript
            ],
        ]

        out_path.write_text(chr(10).join(lines), encoding="utf-8")
        return out_path


report_service = ReportService()