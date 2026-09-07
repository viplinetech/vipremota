-- Tables required by the Knowledge Base / AI FAQ feature
-- (backend/controllers/knowledgeBaseController.js).
-- Safe to run even if one or both already exist.

create table if not exists kb_articles (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  content text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists faq_unanswered_log (
  id uuid primary key default gen_random_uuid(),
  question text not null,
  user_id uuid references users(id) on delete set null,
  resolved boolean not null default false,
  created_at timestamptz not null default now()
);
