from __future__ import annotations

from collections import defaultdict
from typing import Any


class AnalyticsService:
    """Computes non-overlapping speaker speaking duration analytics from transcript segments."""

    @staticmethod
    def _merge_intervals(intervals: list[tuple[float, float]]) -> list[tuple[float, float]]:
        if not intervals:
            return []
        sorted_intervals = sorted(intervals, key=lambda item: (item[0], item[1]))
        merged: list[tuple[float, float]] = [sorted_intervals[0]]
        for start, end in sorted_intervals[1:]:
            prev_start, prev_end = merged[-1]
            if start <= prev_end:
                merged[-1] = (prev_start, max(prev_end, end))
            else:
                merged.append((start, end))
        return merged

    def compute_speaker_analytics(
        self,
        transcript: list[dict[str, Any]] | None,
        total_meeting_duration: float | None = None,
    ) -> dict[str, Any]:
        segments = transcript or []
        speaker_intervals: dict[str, list[tuple[float, float]]] = defaultdict(list)
        speaker_segment_counts: dict[str, int] = defaultdict(int)
        first_appearance: dict[str, float] = {}
        last_appearance: dict[str, float] = {}

        for seg in segments:
            speaker = (seg.get("speaker") or "Speaker 1").strip() or "Speaker 1"
            start = max(0.0, float(seg.get("start_time") or 0.0))
            end = max(start, float(seg.get("end_time") or start))

            if end <= start:
                # Estimate minimal duration from word count if timestamps are equal
                words = len((seg.get("text") or "").split())
                end = start + max(0.5, round(words * 0.35, 2))

            speaker_intervals[speaker].append((start, end))
            speaker_segment_counts[speaker] += 1

            if speaker not in first_appearance or start < first_appearance[speaker]:
                first_appearance[speaker] = start
            if speaker not in last_appearance or end > last_appearance[speaker]:
                last_appearance[speaker] = end

        speaker_stats: list[dict[str, Any]] = []
        total_speaking_seconds = 0.0

        for speaker, raw_intervals in speaker_intervals.items():
            merged = self._merge_intervals(raw_intervals)
            duration_sec = round(sum(end - start for start, end in merged), 2)
            total_speaking_seconds += duration_sec
            speaker_stats.append(
                {
                    "speaker": speaker,
                    "total_duration_seconds": duration_sec,
                    "total_duration_minutes": round(duration_sec / 60.0, 2),
                    "segment_count": speaker_segment_counts[speaker],
                    "first_appearance": round(first_appearance[speaker], 2),
                    "last_appearance": round(last_appearance[speaker], 2),
                }
            )

        total_speaking_seconds = round(total_speaking_seconds, 2)
        speaker_stats.sort(key=lambda item: item["total_duration_seconds"], reverse=True)

        for item in speaker_stats:
            pct = (
                (item["total_duration_seconds"] / total_speaking_seconds) * 100.0
                if total_speaking_seconds > 0
                else 0.0
            )
            item["percentage_of_speaking_time"] = round(pct, 1)

        effective_meeting_duration = round(
            max(
                float(total_meeting_duration or 0.0),
                max(last_appearance.values(), default=0.0),
            ),
            2,
        )

        return {
            "speakers": speaker_stats,
            "total_detected_speaking_seconds": total_speaking_seconds,
            "total_meeting_duration_seconds": effective_meeting_duration,
            "speaker_count": len(speaker_stats),
        }


analytics_service = AnalyticsService()