-- GrowthOS (Personal Upgrade Hub) PostgreSQL Schema
-- Run via psql against your database:
--   psql "$DATABASE_URL" -f supabase/schema.sql
--
-- If you are using a self-hosted / local PostgreSQL server and want a dedicated database first:
--   CREATE DATABASE growthos;
--   \c growthos
-- (On Supabase Free Tier, run directly against the default "postgres" database.)

create extension if not exists pgcrypto;

-- 1. Users (Open Google OAuth + optional local username/password fallback)
create table if not exists public.users (
  id uuid primary key default gen_random_uuid(),
  username text not null unique check (username ~ '^[a-z0-9_.-]{3,32}$'),
  email text not null unique,
  password_hash text, -- nullable for Google-only accounts; format: scrypt:<salt_hex>:<hash_hex>
  google_sub text unique,
  display_name text,
  avatar_url text,
  role text not null default 'user' check (role in ('user', 'super_admin')),
  ai_access_status text not null default 'none' check (ai_access_status in ('none', 'pending', 'approved', 'rejected')),
  ai_requested_at timestamptz,
  ai_approved_at timestamptz,
  created_at timestamptz not null default now()
);

-- 2. Sessions (Revocable server-side sessions; stores SHA-256 hash of raw token)
create table if not exists public.sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists idx_sessions_user on public.sessions (user_id);
create index if not exists idx_sessions_expires on public.sessions (expires_at);

-- 3. Learning Items (user_id NULL = shared seed item; non-null = personal item via UI/AI)
create table if not exists public.learning_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.users(id) on delete cascade,
  category text not null check (category in ('dsa', 'system_design', 'code_review', 'english_vocab', 'english_interview')),
  difficulty text check (difficulty in ('easy', 'medium', 'hard')),
  title text,
  prompt text not null,
  options jsonb,
  correct_option_index smallint check (correct_option_index between 0 and 3),
  answer text not null,
  tags text[] not null default '{}',
  created_at timestamptz not null default now(),
  constraint chk_mcq_consistency check (
    (options is null and correct_option_index is null)
    or (jsonb_typeof(options) = 'array' and correct_option_index is not null)
  )
);
create index if not exists idx_learning_items_category on public.learning_items (category);
create index if not exists idx_learning_items_user on public.learning_items (user_id);

-- 4. Study Progress / Spaced Repetition System (per user + item)
create table if not exists public.study_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  item_id uuid not null references public.learning_items(id) on delete cascade,
  next_review_at timestamptz not null default now(),
  interval_days int not null default 1,
  ease_factor double precision not null default 2.5,
  repetitions int not null default 0,
  last_result text check (last_result in ('forgot', 'hard', 'good', 'easy', 'requeue', 'mastered')),
  is_mastered boolean not null default false,
  last_counted_date date, -- prevents double-counting srs_done when an item is reviewed same WIB day
  updated_at timestamptz not null default now(),
  unique (user_id, item_id)
);
create index if not exists idx_study_progress_user_next on public.study_progress (user_id, next_review_at);

-- Idempotent migration for existing databases
alter table public.study_progress
  add column if not exists is_mastered boolean not null default false;
alter table public.study_progress
  drop constraint if exists study_progress_last_result_check;
alter table public.study_progress
  add constraint study_progress_last_result_check
  check (last_result in ('forgot', 'hard', 'good', 'easy', 'requeue', 'mastered'));
create index if not exists idx_study_progress_user_mastered on public.study_progress (user_id, is_mastered, next_review_at);

-- 5. Knowledge Vault (strictly per user so read/action-item state is isolated)
create table if not exists public.knowledge_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  title text not null,
  source_type text not null default 'general' check (source_type in ('book', 'article', 'interview_feedback', 'general')),
  author_or_ref text,
  summary_md text not null,
  action_items jsonb not null default '[]'::jsonb,
  is_read boolean not null default false,
  first_read_at timestamptz, -- idempotent guard for reading_done
  tags text[] not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists idx_knowledge_notes_user_type on public.knowledge_notes (user_id, source_type);

-- 6. Daily Logs (NO UTC default current_date — app always supplies Asia/Jakarta YYYY-MM-DD)
create table if not exists public.daily_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  log_date date not null,
  srs_done int not null default 0,
  quiz_done int not null default 0,
  reading_done int not null default 0,
  completed_at timestamptz,
  unique (user_id, log_date)
);
create index if not exists idx_daily_logs_user_date on public.daily_logs (user_id, log_date desc);

-- 7. Shared Word Glossary Cache (EN -> ID tap-to-translate)
create table if not exists public.word_glossary (
  id uuid primary key default gen_random_uuid(),
  word text not null unique, -- normalized lowercase word
  meaning_id text not null,
  part_of_speech text,
  example_en text,
  model_used text,
  created_at timestamptz not null default now()
);

-- 8. Admin Login Brute-Force Rate Limit & Lockout
create table if not exists public.admin_login_attempts (
  attempt_key text primary key, -- hashed "ip:<ip>" or "user:<username>"
  failed_count int not null default 0,
  window_started_at timestamptz not null default now(),
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);

-- 9. Dynamic Application Settings (e.g. runtime AI provider/model config)
create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

-- 10. Personal Access Tokens (for private Chrome Extension Bearer auth)
create table if not exists public.personal_access_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  name text not null,
  token_prefix text not null, -- e.g. "gos_a1b2c3d4"
  token_hash text not null unique, -- SHA-256 hex digest of raw token
  last_used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_pat_user on public.personal_access_tokens (user_id);

-- Defense-in-depth for Supabase: lock down public PostgREST API access completely.
-- Only direct server connections (DATABASE_URL) read/write these tables.
alter table public.users enable row level security;
alter table public.sessions enable row level security;
alter table public.learning_items enable row level security;
alter table public.study_progress enable row level security;
alter table public.knowledge_notes enable row level security;
alter table public.daily_logs enable row level security;
alter table public.word_glossary enable row level security;
alter table public.admin_login_attempts enable row level security;
alter table public.app_settings enable row level security;
alter table public.personal_access_tokens enable row level security;
