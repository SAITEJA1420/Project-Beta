insert into storage.buckets(id,name,public) values('course-media','course-media',false) on conflict(id) do nothing;
create policy member_course_files on storage.objects for select to authenticated using
(bucket_id='course-media' and exists(select 1 from public.lesson_material m where storage.objects.name in(m.video_path,m.resource_path)));
