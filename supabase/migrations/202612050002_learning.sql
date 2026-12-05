-- Preserve existing members and their records. Stop automatic tester enrolment.
drop trigger if exists pb_testing_grant on auth.users;
revoke all on public.purchases, public.cohort_sessions, public.lesson_progress from anon, authenticated;
grant select on public.purchases, public.cohort_sessions, public.lesson_progress to authenticated;
grant insert, delete on public.lesson_progress to authenticated;

create table public.lesson_material (
 lesson_id text primary key, product text not null check(product=public.course_of(lesson_id) and product in ('placement','communication','video')),
 title text not null, body text not null default '', video_path text, resource_path text
);
alter table public.lesson_material enable row level security;
revoke all on public.lesson_material from public,anon,authenticated;
grant select on public.lesson_material to authenticated;
create policy material_owner on public.lesson_material for select to authenticated using
(exists(select 1 from public.purchases p where p.user_id=(select auth.uid()) and p.product=lesson_material.product));
-- Validate new writes while preserving older prototype progress records.
alter table public.lesson_progress add constraint progress_lesson_fk foreign key (lesson_id) references public.lesson_material(lesson_id) not valid;
create table public.lesson_activity (
 user_id uuid primary key default auth.uid() references auth.users on delete cascade,
 lesson_id text not null references public.lesson_material
);
alter table public.lesson_activity enable row level security;
revoke all on public.lesson_activity from public,anon,authenticated;
grant select, insert, update on public.lesson_activity to authenticated;
create policy activity_member on public.lesson_activity for all to authenticated using(user_id=(select auth.uid()))
 with check(user_id=(select auth.uid()) and exists(select 1 from public.lesson_material m where m.lesson_id=lesson_activity.lesson_id));

create table public.interview_profiles(
 position smallint primary key check(position between 1 and 10), name text not null, company text not null, package_label text, linkedin_url text check(linkedin_url like 'https://%'), approved boolean not null default false
);
alter table public.interview_profiles enable row level security;
revoke all on public.interview_profiles from public,anon,authenticated;
grant select on public.interview_profiles to anon,authenticated;
create policy approved_profiles on public.interview_profiles for select using(approved);
create table public.member_requests(
 user_id uuid not null default auth.uid() references auth.users on delete cascade,
 kind text not null check(kind in ('waitlist','free','contact')), message text not null default '' check(length(message)<=2000),
 updated_at timestamptz not null default now(), primary key(user_id,kind)
);
alter table public.member_requests enable row level security;
revoke all on public.member_requests from public,anon,authenticated;
grant select on public.member_requests to authenticated;
create policy own_requests on public.member_requests for select to authenticated using(user_id=(select auth.uid()));
create function public.register_interest(request_kind text, request_message text default '') returns void
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or (request_kind='contact' and length(trim(request_message))<5) then raise exception 'Provide a valid request'; end if;
 insert into public.member_requests(user_id,kind,message) values(auth.uid(),request_kind,trim(request_message))
 on conflict (user_id,kind) do update set message=excluded.message,updated_at=now();
end $$;
revoke all on function public.register_interest(text,text) from public,anon;
grant execute on function public.register_interest(text,text) to authenticated;

-- Serialise scheduling changes and lock the destination before releasing the original booking.
create or replace function public.book_review_slot(slot_id bigint) returns boolean
language plpgsql security definer set search_path='' as $$
declare target public.review_slots;
begin
 if not public.is_cohort_member() then raise exception 'Cohort membership required'; end if;
 perform pg_advisory_xact_lock(28936,1);
 select * into target from public.review_slots where id=slot_id and starts_at>now() for update;
 if not found or (target.booked_by is not null and target.booked_by<>auth.uid()) then return false; end if;
 update public.review_slots set booked_by=null,booked_at=null where booked_by=auth.uid() and starts_at>now() and id<>slot_id;
 update public.review_slots set booked_by=auth.uid(),booked_at=now() where id=slot_id;
 return true;
end $$;
create table public.practice_tests(id integer primary key,title text not null,published boolean not null default false);
create table public.practice_questions(
 id integer primary key,test_id integer not null references public.practice_tests, prompt text not null,
 options jsonb not null check(jsonb_typeof(options)='array' and jsonb_array_length(options)>=2));
create table public.practice_keys(question_id integer primary key references public.practice_questions, correct integer not null check(correct>=0));
create table public.test_attempts(
 user_id uuid not null default auth.uid() references auth.users on delete cascade,
 test_id integer not null references public.practice_tests, answers jsonb not null default '{}',
 score integer check(score between 0 and 100),submitted_at timestamptz, primary key(user_id,test_id));
alter table public.practice_tests enable row level security;
alter table public.practice_questions enable row level security;
alter table public.practice_keys enable row level security;
alter table public.test_attempts enable row level security;
revoke all on public.practice_tests,public.practice_questions,public.practice_keys,public.test_attempts from public,anon,authenticated;
grant select on public.practice_tests,public.practice_questions,public.test_attempts to authenticated;
create policy test_owners on public.practice_tests for select to authenticated using
(exists(select 1 from public.purchases p where p.user_id=(select auth.uid()) and p.product='placement'));
create policy released_questions on public.practice_questions for select to authenticated using
(exists(select 1 from public.practice_tests t where t.id=practice_questions.test_id and t.published));
create policy own_attempts on public.test_attempts for select to authenticated using(user_id=(select auth.uid()));
create function public.save_test(test_number integer, responses jsonb, finish boolean) returns integer
language plpgsql security definer set search_path='' as $$
declare total integer; hits integer; prior integer;
begin
 if not exists(select 1 from public.purchases where user_id=auth.uid() and product='placement') or not exists(select 1 from public.practice_tests where id=test_number and published) then raise exception 'Test unavailable'; end if;
 if jsonb_typeof(responses) is distinct from 'object' or pg_column_size(responses)>16000 then raise exception 'Invalid answers'; end if;
 insert into public.test_attempts(user_id,test_id) values(auth.uid(),test_number) on conflict do nothing;
 select score into prior from public.test_attempts where user_id=auth.uid() and test_id=test_number for update;
 if prior is not null then return prior; end if;
 if exists(select 1 from jsonb_each(responses) e left join public.practice_questions q on q.id::text=e.key and q.test_id=test_number
 where q.id is null or jsonb_typeof(e.value)<>'number' or e.value::text !~ '^[0-9]{1,3}$' or (e.value::text)::int>=jsonb_array_length(q.options)) then raise exception 'Invalid answer'; end if;
 if finish then
 select count(*),count(*) filter(where responses->>q.id::text=k.correct::text) into total,hits from public.practice_questions q join public.practice_keys k on k.question_id=q.id where q.test_id=test_number;
 if total=0 or total<>(select count(*) from public.practice_questions where test_id=test_number) or total<>(select count(*) from jsonb_object_keys(responses)) then raise exception 'Answer every question before submitting'; end if;
 prior=round(hits*100.0/total);
 end if;
 update public.test_attempts set answers=responses,score=prior,submitted_at=case when finish then now() end where user_id=auth.uid() and test_id=test_number;
 return prior;
end $$;
revoke all on function public.save_test(integer,jsonb,boolean) from public,anon;
grant execute on function public.save_test(integer,jsonb,boolean) to authenticated;
