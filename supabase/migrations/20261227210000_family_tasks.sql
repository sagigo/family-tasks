-- Family tasks: one shared list for the whole family.
-- Row-level security is on and there are no policies, so only the server
-- function (service role) can read or write.

create table public.people (
  id bigint generated always as identity primary key,
  name text not null unique check (char_length(name) between 1 and 40),
  color text not null,
  created_at timestamptz not null default now()
);

create table public.tasks (
  id bigint generated always as identity primary key,
  title text not null check (char_length(title) between 1 and 200),
  -- Empty means "Everyone". Removing a person moves their tasks there.
  person_id bigint references public.people (id) on delete set null,
  -- Israel local date and time.
  due_date date,
  due_time time,
  note text check (char_length(note) <= 1000),
  done_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  check (due_time is null or due_date is not null)
);
create index tasks_person_id_idx on public.tasks (person_id);

create table public.shopping_items (
  id bigint generated always as identity primary key,
  title text not null check (char_length(title) between 1 and 200),
  done_at timestamptz,
  created_at timestamptz not null default now()
);

-- Comments that assistants save when something goes wrong.
create table public.feedback (
  id bigint generated always as identity primary key,
  from_name text,
  text text not null check (char_length(text) <= 2000),
  user_agent text,
  created_at timestamptz not null default now(),
  handled_at timestamptz
);

-- Holds family_key_hash: the SHA-256 of the family key, never the key itself.
create table public.settings (
  name text primary key,
  value text not null
);

alter table public.people enable row level security;
alter table public.tasks enable row level security;
alter table public.shopping_items enable row level security;
alter table public.feedback enable row level security;
alter table public.settings enable row level security;
revoke all on public.people, public.tasks, public.shopping_items, public.feedback, public.settings from anon, authenticated;
grant select, insert, update, delete on public.people, public.tasks, public.shopping_items, public.feedback, public.settings to service_role;
