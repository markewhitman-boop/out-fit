-- 002_outfit_storage.sql
-- Private Storage bucket + per-user folder RLS for garment photos, people photos, and virtual try-on renders

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'outfit-media',
  'outfit-media',
  false,
  20971520,
  array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='outfit_media_select') then
    create policy outfit_media_select on storage.objects
      for select to authenticated
      using (
        bucket_id = 'outfit-media'
        and (storage.foldername(name))[1] = auth.uid()::text
      );
  end if;

  if not exists (select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='outfit_media_insert') then
    create policy outfit_media_insert on storage.objects
      for insert to authenticated
      with check (
        bucket_id = 'outfit-media'
        and (storage.foldername(name))[1] = auth.uid()::text
      );
  end if;

  if not exists (select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='outfit_media_update') then
    create policy outfit_media_update on storage.objects
      for update to authenticated
      using (
        bucket_id = 'outfit-media'
        and (storage.foldername(name))[1] = auth.uid()::text
      )
      with check (
        bucket_id = 'outfit-media'
        and (storage.foldername(name))[1] = auth.uid()::text
      );
  end if;

  if not exists (select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='outfit_media_delete') then
    create policy outfit_media_delete on storage.objects
      for delete to authenticated
      using (
        bucket_id = 'outfit-media'
        and (storage.foldername(name))[1] = auth.uid()::text
      );
  end if;
end $$;
