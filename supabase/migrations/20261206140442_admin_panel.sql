create schema if not exists beta_admin;
revoke all on schema beta_admin from public, anon, authenticated;
grant usage on schema beta_admin to authenticated;
create table beta_admin.staff (
  user_id uuid primary key references auth.users(id) on delete cascade
);
revoke all on beta_admin.staff from public, anon, authenticated;
alter table beta_admin.staff enable row level security;

create function beta_admin.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select from beta_admin.staff s join auth.users u on u.id=s.user_id
    where s.user_id=auth.uid() and u.email_confirmed_at is not null);
$$;
create function public.is_site_admin() returns boolean
language sql stable security invoker set search_path = '' as $$ select beta_admin.is_staff() $$;
create function beta_admin.require_staff() returns void
language plpgsql stable security invoker set search_path = '' as $$
begin
  if not beta_admin.is_staff() then raise insufficient_privilege using message='Administrator access required'; end if;
end $$;

alter table public.lesson_material add column module_name text,
  add column added_at timestamptz not null default now();
create function beta_admin.course_outline()
returns table(lesson_id text,product text,title text,module_name text)
language sql stable security definer set search_path = '' as $$
  select l.lesson_id,l.product,l.title,l.module_name from public.lesson_material l order by l.added_at,l.lesson_id;
$$;
create function public.course_outline()
returns table(lesson_id text,product text,title text,module_name text)
language sql stable security invoker set search_path = '' as $$ select * from beta_admin.course_outline() $$;
create policy staff_read_lessons on public.lesson_material for select to authenticated using ((select beta_admin.is_staff()));
create policy staff_add_lessons on public.lesson_material for insert to authenticated with check ((select beta_admin.is_staff()));
create policy staff_edit_lessons on public.lesson_material for update to authenticated
  using ((select beta_admin.is_staff())) with check ((select beta_admin.is_staff()));
grant insert(lesson_id,product,title,body,module_name,video_path,resource_path),
  update(title,body,module_name,video_path,resource_path) on public.lesson_material to authenticated;
create policy staff_upload_media on storage.objects for insert to authenticated
  with check (bucket_id='course-media' and (select beta_admin.is_staff()));
create policy staff_read_media on storage.objects for select to authenticated
  using (bucket_id='course-media' and (select beta_admin.is_staff()));
create policy staff_remove_media on storage.objects for delete to authenticated
  using (bucket_id='course-media' and (select beta_admin.is_staff()));

create policy staff_read_tests on public.practice_tests for select to authenticated using ((select beta_admin.is_staff()));
create policy staff_read_questions on public.practice_questions for select to authenticated using ((select beta_admin.is_staff()));
create function beta_admin.test_questions(test_number integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform beta_admin.require_staff();
  return coalesce((select jsonb_agg(jsonb_build_object('prompt',q.prompt,'options',q.options,'correct',k.correct) order by q.id)
    from public.practice_questions q join public.practice_keys k on k.question_id=q.id where q.test_id=test_number),'[]');
end $$;
create function public.admin_test_questions(test_number integer) returns jsonb
language sql stable security invoker set search_path = '' as $$ select beta_admin.test_questions(test_number) $$;

create sequence beta_admin.test_ids;
select setval('beta_admin.test_ids',coalesce(max(id),0)+1,false) from public.practice_tests;
create sequence beta_admin.question_ids;
select setval('beta_admin.question_ids',coalesce(max(id),0)+1,false) from public.practice_questions;
create function beta_admin.save_test(test_number integer, test_title text, questions jsonb, release boolean)
returns integer language plpgsql security definer set search_path = '' as $$
declare item jsonb; qid integer; live boolean; answer integer;
begin
  perform beta_admin.require_staff();
  if nullif(trim(test_title),'') is null or length(test_title)>200 or jsonb_typeof(questions) is distinct from 'array'
    or jsonb_array_length(questions) not between 1 and 100 or release is null then raise exception 'Enter a title and 1–100 questions'; end if;
  if test_number is null then
    test_number := nextval('beta_admin.test_ids');
    insert into public.practice_tests(id,title,published) values(test_number,trim(test_title),false);
  else
    select t.published into strict live from public.practice_tests t where t.id=test_number for update;
    if live or exists(select from public.test_attempts a where a.test_id=test_number) then raise exception 'Released tests are locked'; end if;
    delete from public.practice_keys k using public.practice_questions q where k.question_id=q.id and q.test_id=test_number;
    delete from public.practice_questions where test_id=test_number;
  end if;
  for item in select value from jsonb_array_elements(questions) loop
    if jsonb_typeof(item->'prompt') is distinct from 'string' or nullif(trim(item->>'prompt'),'') is null
      or jsonb_typeof(item->'options') is distinct from 'array' or jsonb_array_length(item->'options')<>4
      or exists(select from jsonb_array_elements(item->'options') o where jsonb_typeof(o)<>'string' or trim(o#>>'{}')='')
      or jsonb_typeof(item->'correct') is distinct from 'number' or (item->>'correct') !~ '^[0-3]$'
      then raise exception 'Each question needs four choices and one correct answer'; end if;
    answer := (item->>'correct')::integer;
    qid := nextval('beta_admin.question_ids');
    insert into public.practice_questions values(qid,test_number,trim(item->>'prompt'),item->'options');
    insert into public.practice_keys values(qid,answer);
  end loop;
  update public.practice_tests set title=trim(test_title),published=release where id=test_number;
  return test_number;
end $$;
create function public.admin_save_test(test_number integer,test_title text,questions jsonb,release boolean)
returns integer language sql security invoker set search_path = '' as $$
  select beta_admin.save_test(test_number,test_title,questions,release)
$$;

create function beta_admin.directory(search_text text,page_number integer,buyers_only boolean)
returns table(user_id uuid,email text,joined_at timestamptz,purchases jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform beta_admin.require_staff();
  return query select u.id,u.email::text,u.created_at,coalesce((
    select jsonb_agg(jsonb_build_object('product',p.product,'reference',p.reference,'amount',p.amount_inr,
      'date',p.created_at,'order_total',o.amount_paise,'sku',o.sku) order by p.created_at desc,p.id desc)
    from public.purchases p left join public.checkout_orders o on o.id::text=p.reference and o.user_id=u.id
    where p.user_id=u.id),'[]'::jsonb)
  from auth.users u where coalesce(u.email,'') ilike '%'||coalesce(search_text,'')||'%'
    and (not buyers_only or exists(select from public.purchases p where p.user_id=u.id))
  order by u.created_at desc,u.id limit 26 offset (greatest(page_number,0)::bigint*25);
end $$;
create function public.admin_directory(search_text text,page_number integer,buyers_only boolean)
returns table(user_id uuid,email text,joined_at timestamptz,purchases jsonb)
language sql stable security invoker set search_path = '' as $$ select * from beta_admin.directory(search_text,page_number,buyers_only) $$;
create function beta_admin.grant_access(member_id uuid,product_key text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform beta_admin.require_staff();
  insert into public.purchases(user_id,product,reference) values(member_id,product_key,'admin-grant')
    on conflict(user_id,product) do nothing;
end $$;
create function public.admin_grant_access(member_id uuid,product_key text) returns void
language sql security invoker set search_path = '' as $$ select beta_admin.grant_access(member_id,product_key) $$;

revoke all on all functions in schema beta_admin from public,anon;
grant execute on all functions in schema beta_admin to authenticated;
revoke all on function public.is_site_admin(),public.course_outline(),public.admin_test_questions(integer),
  public.admin_save_test(integer,text,jsonb,boolean),public.admin_directory(text,integer,boolean),public.admin_grant_access(uuid,text) from public,anon;
grant execute on function public.is_site_admin(),public.course_outline(),public.admin_test_questions(integer),
  public.admin_save_test(integer,text,jsonb,boolean),public.admin_directory(text,integer,boolean),public.admin_grant_access(uuid,text) to authenticated;
