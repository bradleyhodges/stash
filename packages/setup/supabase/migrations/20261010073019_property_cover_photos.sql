-- NextAuth ownership is checked by the application. No browser Storage grants.
alter table public.property add column cover_photo_path text;
alter table public.property add constraint property_cover_photo_path_format
    check (cover_photo_path is null or cover_photo_path ~ '^[0-9a-f]{64}/[0-9a-f-]{36}\.webp$');

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('property-covers', 'property-covers', false, 2097152, array['image/webp']);

-- Restrictive policies also protect this bucket if broader permissive policies are added later.
create policy property_covers_server_only on storage.objects as restrictive
    for all to anon, authenticated
    using (bucket_id <> 'property-covers')
    with check (bucket_id <> 'property-covers');
