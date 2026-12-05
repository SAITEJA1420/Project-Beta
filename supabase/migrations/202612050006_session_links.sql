revoke select on public.cohort_sessions from authenticated;
create function public.member_sessions() returns table(id bigint,title text,starts_at timestamptz,minutes integer,join_url text,recording_url text)
language sql stable security definer set search_path='' as $$
 select s.id,s.title,s.starts_at,s.minutes,
 case when now() between s.starts_at-interval '10 minutes' and s.starts_at+make_interval(mins=>s.minutes) then s.join_url end,
 case when now()>s.starts_at+make_interval(mins=>s.minutes) then s.recording_url end
 from public.cohort_sessions s where public.is_cohort_member() order by s.starts_at
$$;
revoke all on function public.member_sessions() from public,anon;
grant execute on function public.member_sessions() to authenticated;
