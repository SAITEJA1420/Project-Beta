-- ─────────────────────────────────────────────────────────────
-- Project Beta — database for the member area
-- Run once: Supabase dashboard → SQL Editor → New query → paste all → Run.
-- Safe to run again: everything is "create if not exists" / "create or replace".
--
-- Who can do what (Row Level Security):
--   purchases        members read their own; only you (dashboard) or a
--                    payment webhook can add them
--   lesson_progress  members read, add and remove their own, and only for
--                    courses they bought
--   cohort_sessions  cohort members read; you add sessions in the dashboard
--   review_slots     you add open slots; cohort members book through the
--                    functions below, which never reveal who booked what
-- ─────────────────────────────────────────────────────────────

-- Purchases: one row per product a member owns.
create table if not exists public.purchases (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  product     text not null check (product in ('placement', 'communication', 'video', 'cohort')),
  amount_inr  integer,
  reference   text,                         -- order / payment id from the selling platform
  created_at  timestamptz not null default now(),
  unique (user_id, product)
);
alter table public.purchases enable row level security;
drop policy if exists "read own purchases" on public.purchases;
create policy "read own purchases" on public.purchases
  for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.purchases from anon;
grant select on public.purchases to authenticated;

-- Which course a lesson belongs to, from its id prefix (pd-, cm-, ve-).
create or replace function public.course_of(lesson text)
returns text language sql immutable set search_path = '' as $$
  select case split_part(lesson, '-', 1)
    when 'pd' then 'placement'
    when 'cm' then 'communication'
    when 've' then 'video'
  end;
$$;

-- Lesson progress: a row means "done".
create table if not exists public.lesson_progress (
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  lesson_id     text not null,
  completed_at  timestamptz not null default now(),
  primary key (user_id, lesson_id)
);
alter table public.lesson_progress enable row level security;
drop policy if exists "read own progress" on public.lesson_progress;
drop policy if exists "add own progress" on public.lesson_progress;
drop policy if exists "remove own progress" on public.lesson_progress;
create policy "read own progress" on public.lesson_progress
  for select to authenticated using (user_id = (select auth.uid()));
create policy "add own progress" on public.lesson_progress
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.purchases p
      where p.user_id = (select auth.uid()) and p.product = public.course_of(lesson_id)
    )
  );
create policy "remove own progress" on public.lesson_progress
  for delete to authenticated using (user_id = (select auth.uid()));
revoke all on public.lesson_progress from anon;
grant select, insert, delete on public.lesson_progress to authenticated;

-- Is the signed-in member in the cohort?
create or replace function public.is_cohort_member()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.purchases p
    where p.user_id = auth.uid() and p.product = 'cohort'
  );
$$;
revoke all on function public.is_cohort_member() from public, anon;
grant execute on function public.is_cohort_member() to authenticated;

-- Live sessions (and their recordings, once you add recording_url).
create table if not exists public.cohort_sessions (
  id             bigint generated always as identity primary key,
  title          text not null,
  starts_at      timestamptz not null,
  minutes        integer not null default 60,
  join_url       text,                     -- Zoom / Meet link; shown 10 minutes before
  recording_url  text,                     -- add after the session to list it under Recordings
  created_at     timestamptz not null default now()
);
alter table public.cohort_sessions enable row level security;
drop policy if exists "cohort members read sessions" on public.cohort_sessions;
create policy "cohort members read sessions" on public.cohort_sessions
  for select to authenticated using ((select public.is_cohort_member()));
revoke all on public.cohort_sessions from anon;
grant select on public.cohort_sessions to authenticated;

-- Review call slots: you add rows (starts_at, minutes); members book them.
create table if not exists public.review_slots (
  id         bigint generated always as identity primary key,
  starts_at  timestamptz not null unique,
  minutes    integer not null default 30,
  booked_by  uuid references auth.users (id) on delete set null,
  booked_at  timestamptz
);
alter table public.review_slots enable row level security;   -- no direct access; use the functions
revoke all on public.review_slots from anon, authenticated;

-- Open slots for the next weeks: whether each is taken, and whether it's yours.
create or replace function public.list_review_slots()
returns table (id bigint, starts_at timestamptz, minutes integer, taken boolean, mine boolean)
language sql stable security definer set search_path = '' as $$
  select s.id, s.starts_at, s.minutes, s.booked_by is not null, s.booked_by = auth.uid()
  from public.review_slots s
  where s.starts_at > now() and public.is_cohort_member()
  order by s.starts_at;
$$;

-- Book a slot. One upcoming call per member: booking a new one frees the old one.
create or replace function public.book_review_slot(slot_id bigint)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_cohort_member() then
    raise exception 'Only cohort members can book review calls';
  end if;
  if not exists (
    select 1 from public.review_slots
    where id = slot_id and booked_by is null and starts_at > now()
  ) then
    return false;                                    -- just taken by someone else
  end if;
  update public.review_slots set booked_by = null, booked_at = null
    where booked_by = auth.uid() and starts_at > now() and id <> slot_id;
  update public.review_slots set booked_by = auth.uid(), booked_at = now()
    where id = slot_id and booked_by is null;
  return found;
end;
$$;

create or replace function public.cancel_review_slot(slot_id bigint)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.review_slots set booked_by = null, booked_at = null
    where id = slot_id and booked_by = auth.uid() and starts_at > now();
  return found;
end;
$$;

-- Delete my account (and, through "on delete cascade", my purchases and progress).
create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

revoke all on function public.list_review_slots() from public, anon;
revoke all on function public.book_review_slot(bigint) from public, anon;
revoke all on function public.cancel_review_slot(bigint) from public, anon;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.list_review_slots() to authenticated;
grant execute on function public.book_review_slot(bigint) to authenticated;
grant execute on function public.cancel_review_slot(bigint) to authenticated;
grant execute on function public.delete_my_account() to authenticated;
