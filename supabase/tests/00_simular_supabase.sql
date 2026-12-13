-- Lo mínimo de Supabase para probar las migraciones en un Postgres pelado (sin tocar la base real):
-- roles, auth.users, auth.uid() y las tablas de Storage que usan las políticas.
do $$ begin
  if not exists (select from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $$;

create schema if not exists auth;
create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  raw_user_meta_data jsonb default '{}'
);
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

create schema if not exists storage;
create table if not exists storage.buckets (
  id text primary key, name text, public boolean default false,
  file_size_limit bigint, allowed_mime_types text[]
);
create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets (id), name text,
  unique (bucket_id, name)
);
alter table storage.objects enable row level security;
grant usage on schema public, storage, auth to anon, authenticated;
grant all on storage.objects to anon, authenticated;

-- Así estaba el bucket antes de la migración.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('clips', 'clips', true, 104857600, array['video/mp4', 'video/webm']) on conflict do nothing;
drop policy if exists "clips: leer" on storage.objects;
create policy "clips: leer" on storage.objects for select to anon, authenticated using (bucket_id = 'clips');
drop policy if exists "clips: subir con clave publica" on storage.objects;
create policy "clips: subir con clave publica" on storage.objects for insert to anon with check (bucket_id = 'clips');
