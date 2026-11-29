-- Schema cho Neon Postgres. Chạy an toàn nhiều lần (idempotent).
-- Các câu lệnh được tách bằng dòng "-- ---" để scripts/setup-db.js chạy từng câu.

create table if not exists site_settings (
  id          int primary key default 1 check (id = 1),
  data        jsonb not null default '{}'::jsonb,
  updated_at  timestamptz not null default now()
);

-- ---

create table if not exists projects (
  id          serial primary key,
  title       text not null,
  description text not null default '',
  year        text not null default '',
  tags        text[] not null default '{}',
  image_url   text not null default '',
  link_url    text not null default '',
  accent      text not null default 'cobalt',
  sort_order  int  not null default 0,
  visible     boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ---

create table if not exists skill_groups (
  id          serial primary key,
  title       text not null,
  icon        text not null default 'fas fa-code',
  items       text[] not null default '{}',
  sort_order  int  not null default 0,
  visible     boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ---

create table if not exists tech_stack (
  id          serial primary key,
  name        text not null,
  icon        text not null default 'fas fa-code',
  color       text not null default '',
  sort_order  int  not null default 0,
  visible     boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
