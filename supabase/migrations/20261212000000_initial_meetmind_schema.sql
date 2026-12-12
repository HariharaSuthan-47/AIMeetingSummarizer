-- MeetMindAI initial database schema
-- Run this in Supabase SQL Editor or through `supabase db push`.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  avatar_url text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.meetings (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  language text not null default 'auto',
  duration_seconds double precision not null default 0,
  audio_storage_path text,
  enhanced_audio_storage_path text,
  source_type text not null default 'live',
  original_filename text,
  audio_enhanced boolean not null default false,
  status text not null default 'Ready'
    constraint meetings_status_check
    check (status in ('Ready', 'Recording', 'Paused', 'Processing', 'Completed', 'Failed')),
  short_summary text,
  detailed_summary text,
  key_points jsonb not null default '[]'::jsonb,
  analytics jsonb not null default '{}'::jsonb,
  error_message text,
  processing_stage text,
  processing_progress integer not null default 0
    constraint meetings_processing_progress_check
    check (processing_progress between 0 and 100),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.audio_chunks (
  id uuid primary key default gen_random_uuid(),
  meeting_id text not null references public.meetings(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  chunk_index integer not null,
  start_offset double precision not null default 0,
  duration double precision not null default 0,
  content_hash text,
  status text not null default 'queued'
    constraint audio_chunks_status_check
    check (status in ('queued', 'processing', 'completed', 'failed')),
  raw_storage_path text,
  enhanced_storage_path text,
  error_message text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (meeting_id, chunk_index)
);

create table if not exists public.transcript_segments (
  id text primary key,
  meeting_id text not null references public.meetings(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  chunk_index integer not null default 0,
  speaker_label text,
  speaker_name text,
  start_time double precision not null default 0,
  end_time double precision not null default 0,
  text text not null,
  language text not null default 'en',
  confidence double precision,
  original_text text,
  is_edited boolean not null default false,
  is_important boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.bookmarks (
  id text primary key,
  meeting_id text not null references public.meetings(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  timestamp_seconds double precision not null,
  label text not null,
  note text not null default '',
  segment_type text not null default 'bookmark',
  created_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.meeting_summaries (
  meeting_id text primary key references public.meetings(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  meeting_title text not null,
  meeting_date text,
  meeting_duration text,
  participants jsonb not null default '[]'::jsonb,
  meeting_overview text,
  main_discussion_points jsonb not null default '[]'::jsonb,
  important_topics jsonb not null default '[]'::jsonb,
  decisions_made jsonb not null default '[]'::jsonb,
  action_items jsonb not null default '[]'::jsonb,
  task_assignments jsonb not null default '[]'::jsonb,
  deadlines jsonb not null default '[]'::jsonb,
  important_questions jsonb not null default '[]'::jsonb,
  pending_issues jsonb not null default '[]'::jsonb,
  final_meeting_summary text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.action_items (
  id uuid primary key default gen_random_uuid(),
  meeting_id text not null references public.meetings(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  assignee text,
  due_at timestamptz,
  is_completed boolean not null default false,
  source_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.documents (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  filename text not null,
  file_type text not null,
  file_size bigint not null,
  char_count integer not null default 0,
  word_count integer not null default 0,
  extracted_text text,
  storage_path text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.document_summaries (
  document_id text primary key references public.documents(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  short_summary text,
  detailed_summary text,
  bullet_points jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  meeting_id text not null references public.meetings(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  format text not null
    constraint reports_format_check check (format in ('pdf', 'docx', 'txt')),
  storage_path text,
  file_size bigint,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_meetings_user_created
  on public.meetings(user_id, created_at desc);
create index if not exists idx_meetings_status
  on public.meetings(status);
create index if not exists idx_audio_chunks_meeting
  on public.audio_chunks(meeting_id, chunk_index);
create index if not exists idx_transcript_segments_meeting_time
  on public.transcript_segments(meeting_id, start_time);
create index if not exists idx_bookmarks_meeting
  on public.bookmarks(meeting_id, timestamp_seconds);
create index if not exists idx_action_items_meeting
  on public.action_items(meeting_id, is_completed);
create index if not exists idx_documents_user_created
  on public.documents(user_id, created_at desc);
create index if not exists idx_reports_meeting
  on public.reports(meeting_id, created_at desc);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

drop trigger if exists set_meetings_updated_at on public.meetings;
create trigger set_meetings_updated_at
before update on public.meetings
for each row execute function public.set_updated_at();

drop trigger if exists set_audio_chunks_updated_at on public.audio_chunks;
create trigger set_audio_chunks_updated_at
before update on public.audio_chunks
for each row execute function public.set_updated_at();

drop trigger if exists set_transcript_segments_updated_at on public.transcript_segments;
create trigger set_transcript_segments_updated_at
before update on public.transcript_segments
for each row execute function public.set_updated_at();

drop trigger if exists set_meeting_summaries_updated_at on public.meeting_summaries;
create trigger set_meeting_summaries_updated_at
before update on public.meeting_summaries
for each row execute function public.set_updated_at();

drop trigger if exists set_action_items_updated_at on public.action_items;
create trigger set_action_items_updated_at
before update on public.action_items
for each row execute function public.set_updated_at();

drop trigger if exists set_documents_updated_at on public.documents;
create trigger set_documents_updated_at
before update on public.documents
for each row execute function public.set_updated_at();

drop trigger if exists set_document_summaries_updated_at on public.document_summaries;
create trigger set_document_summaries_updated_at
before update on public.document_summaries
for each row execute function public.set_updated_at();

alter table public.profiles enable row level security;
alter table public.meetings enable row level security;
alter table public.audio_chunks enable row level security;
alter table public.transcript_segments enable row level security;
alter table public.bookmarks enable row level security;
alter table public.meeting_summaries enable row level security;
alter table public.action_items enable row level security;
alter table public.documents enable row level security;
alter table public.document_summaries enable row level security;
alter table public.reports enable row level security;

create policy "Users manage their own profile"
on public.profiles for all
using (auth.uid() = id)
with check (auth.uid() = id);

create policy "Users manage their own meetings"
on public.meetings for all
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy "Users manage audio chunks through their meetings"
on public.audio_chunks for all
using (exists (select 1 from public.meetings m where m.id = meeting_id and m.user_id = auth.uid()))
with check (exists (select 1 from public.meetings m where m.id = meeting_id and m.user_id = auth.uid()));

create policy "Users manage transcript segments through their meetings"
on public.transcript_segments for all
using (exists (select 1 from public.meetings m where m.id = meeting_id and m.user_id = auth.uid()))
with check (exists (select 1 from public.meetings m where m.id = meeting_id and m.user_id = auth.uid()));

create policy "Users manage bookmarks through their meetings"
on public.bookmarks for all
using (exists (select 1 from public.meetings m where m.id = meeting_id and m.user_id = auth.uid()))
with check (exists (select 1 from public.meetings m where m.id = meeting_id and m.user_id = auth.uid()));

create policy "Users manage summaries through their meetings"
on public.meeting_summaries for all
using (exists (select 1 from public.meetings m where m.id = meeting_id and m.user_id = auth.uid()))
with check (exists (select 1 from public.meetings m where m.id = meeting_id and m.user_id = auth.uid()));

create policy "Users manage action items through their meetings"
on public.action_items for all
using (exists (select 1 from public.meetings m where m.id = meeting_id and m.user_id = auth.uid()))
with check (exists (select 1 from public.meetings m where m.id = meeting_id and m.user_id = auth.uid()));

create policy "Users manage their own documents"
on public.documents for all
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy "Users manage document summaries through their documents"
on public.document_summaries for all
using (exists (select 1 from public.documents d where d.id = document_id and d.user_id = auth.uid()))
with check (exists (select 1 from public.documents d where d.id = document_id and d.user_id = auth.uid()));

create policy "Users manage reports through their meetings"
on public.reports for all
using (exists (select 1 from public.meetings m where m.id = meeting_id and m.user_id = auth.uid()))
with check (exists (select 1 from public.meetings m where m.id = meeting_id and m.user_id = auth.uid()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('meeting-audio', 'meeting-audio', false, 262144000,
   array['audio/mpeg', 'audio/wav', 'audio/mp4', 'audio/webm', 'video/mp4', 'video/webm']),
  ('meetmind-documents', 'meetmind-documents', false, 20971520,
   array['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'text/plain'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "Users manage objects in their own audio folder"
on storage.objects for all
using (
  bucket_id = 'meeting-audio'
  and (storage.foldername(name))[1] = auth.uid()::text
)
with check (
  bucket_id = 'meeting-audio'
  and (storage.foldername(name))[1] = auth.uid()::text
);

create policy "Users manage objects in their own document folder"
on storage.objects for all
using (
  bucket_id = 'meetmind-documents'
  and (storage.foldername(name))[1] = auth.uid()::text
)
with check (
  bucket_id = 'meetmind-documents'
  and (storage.foldername(name))[1] = auth.uid()::text
);
