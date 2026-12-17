import pytest

from backend.app.services.supabase_service import supabase_store


def test_supabase_connection():
    client = supabase_store.client
    if client is None:
        pytest.skip("Supabase credentials are not configured")

    required_tables = (
        "meetings",
        "audio_chunks",
        "transcript_segments",
        "bookmarks",
        "meeting_summaries",
        "action_items",
        "documents",
        "document_summaries",
        "reports",
    )

    for table_name in required_tables:
        result = client.table(table_name).select("*").limit(1).execute()
        assert isinstance(result.data, list), f"Unexpected result for table: {table_name}"
