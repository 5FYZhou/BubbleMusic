-- BubbleMusic 练习数据：参与者 / 会话 / 轮次
create table if not exists public.participants (
  pid           text primary key,
  experience    text not null default 'unknown',
  first_seen    bigint not null,
  updated_at    bigint not null
);
create table if not exists public.sessions (
  sid            text primary key,
  pid            text not null,
  device_type    text not null default 'unknown',
  input_methods  text[] not null default '{}',
  started_at     bigint not null,
  updated_at     bigint not null
);
create index if not exists sessions_pid_idx on public.sessions (pid);
create table if not exists public.practice_rounds (
  id               text primary key,
  pid              text not null,
  sid              text,
  round_id         text not null,
  at               bigint not null,
  received_at      bigint not null,
  schema_version   integer not null default 2,
  lesson           text,
  level            integer,
  step_id          text,
  title            text,
  version          text,
  exercise         text,
  source_round     text,
  mode             text,
  hint             text,
  bpm              integer,
  attempt          integer,
  "from"           integer not null default 0,
  total            integer,
  hits             integer,
  misses           integer,
  extras           integer,
  duration_hits    integer,
  mean_abs         double precision,
  avg_offset       double precision,
  shift            double precision,
  correct_rate     double precision,
  passed           boolean,
  issue            text,
  precision        text,
  experience       text,
  device_type      text,
  input_methods    text[],
  rating_difficulty     integer,
  rating_hint_helpful   integer,
  quick_id         text,
  quick_phase      text,
  quick_step       integer,
  record           jsonb not null
);
create index if not exists rounds_pid_at_idx on public.practice_rounds (pid, at desc);
create index if not exists rounds_step_idx on public.practice_rounds (step_id);
create index if not exists rounds_lesson_idx on public.practice_rounds (lesson);
create index if not exists rounds_level_idx on public.practice_rounds (level);
create index if not exists rounds_version_idx on public.practice_rounds (version);
create index if not exists rounds_quick_idx on public.practice_rounds (quick_id);
