-- LiveGuide · cuentas, charlas guardadas y publicación de reels.
-- Contrato: docs/datos.md. Tipos a mano: src/lib/db/tipos.ts (si cambia esto, cambia aquello).
-- Idempotente: se puede correr más de una vez.

-- ---------------------------------------------------------------------------
-- 1. Tablas
-- ---------------------------------------------------------------------------

create table if not exists public.perfiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nombre text,
  rol text not null default 'oyente' check (rol in ('speaker', 'oyente')),
  avatar_url text,
  creado_en timestamptz not null default now()
);

create table if not exists public.charlas (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique,
  -- Null solo si el speaker borró su cuenta: por la API nadie puede crear una charla sin dueño.
  speaker_id uuid references public.perfiles (id) on delete set null,
  titulo text,
  descripcion text,
  estado text not null default 'en_vivo' check (estado in ('en_vivo', 'terminada', 'publicada')),
  empezo_en timestamptz,
  termino_en timestamptz,
  duracion_s int,
  publicada_en timestamptz,
  portada_url text,
  -- Extensión del contrato: colores con los que se dibujan las slides ({fondo,texto,acento,acento2}).
  paleta jsonb,
  creado_en timestamptz not null default now()
);
alter table public.charlas add column if not exists paleta jsonb;

create table if not exists public.slides (
  id uuid primary key default gen_random_uuid(),
  charla_id uuid not null references public.charlas (id) on delete cascade,
  orden int not null default 0,
  titulo text,
  idea text,
  tipo text,
  tema text,
  -- Fragmentos (lo que va dentro de #slide), no documentos: se dibujan con documentoSlide().
  html_base text,
  html_rica text,
  t_ms int,
  creado_en timestamptz not null default now()
);

create table if not exists public.reels (
  id uuid primary key default gen_random_uuid(),
  charla_id uuid not null references public.charlas (id) on delete cascade,
  orden int not null default 0,
  titulo text,
  video_url text,
  miniatura_url text,
  formato text not null default 'camara',
  duracion_s numeric,
  estado text not null default 'borrador' check (estado in ('borrador', 'aprobado', 'publicado', 'descartado')),
  t_inicio_ms int,
  t_fin_ms int,
  creado_en timestamptz not null default now(),
  publicado_en timestamptz
);

create index if not exists charlas_speaker_idx on public.charlas (speaker_id, creado_en desc);
create index if not exists charlas_publicadas_idx on public.charlas (publicada_en desc) where estado = 'publicada';
create index if not exists slides_charla_idx on public.slides (charla_id, orden);
create index if not exists reels_charla_idx on public.reels (charla_id, orden);
create index if not exists reels_publicados_idx on public.reels (publicado_en desc) where estado = 'publicado';

-- ---------------------------------------------------------------------------
-- 2. Perfil automático al registrarse
-- ---------------------------------------------------------------------------

create or replace function public.crear_perfil()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.perfiles (id, nombre, rol)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'nombre'), ''), nullif(trim(new.raw_user_meta_data ->> 'usuario'), ''), split_part(coalesce(new.email, ''), '@', 1)),
    case when new.raw_user_meta_data ->> 'rol' = 'speaker' then 'speaker' else 'oyente' end
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists al_crear_usuario on auth.users;
create trigger al_crear_usuario
  after insert on auth.users
  for each row execute function public.crear_perfil();

-- Cuentas que ya existían antes de esta migración.
insert into public.perfiles (id, nombre, rol)
select u.id,
       coalesce(nullif(trim(u.raw_user_meta_data ->> 'nombre'), ''), nullif(trim(u.raw_user_meta_data ->> 'usuario'), ''), split_part(coalesce(u.email, ''), '@', 1)),
       case when u.raw_user_meta_data ->> 'rol' = 'speaker' then 'speaker' else 'oyente' end
from auth.users u
on conflict (id) do nothing;

-- Quien da su primera charla pasa a ser speaker (el rol ordena la interfaz, no da permisos).
create or replace function public.marcar_speaker()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.speaker_id is not null then
    update public.perfiles set rol = 'speaker' where id = new.speaker_id and rol <> 'speaker';
  end if;
  return new;
end;
$$;

drop trigger if exists al_crear_charla on public.charlas;
create trigger al_crear_charla
  after insert on public.charlas
  for each row execute function public.marcar_speaker();

-- ---------------------------------------------------------------------------
-- 3. Permisos y RLS
-- ---------------------------------------------------------------------------

alter table public.perfiles enable row level security;
alter table public.charlas enable row level security;
alter table public.slides enable row level security;
alter table public.reels enable row level security;

revoke all on public.perfiles, public.charlas, public.slides, public.reels from anon, authenticated;
grant select on public.perfiles, public.charlas, public.slides, public.reels to anon, authenticated;
grant update (nombre, rol, avatar_url) on public.perfiles to authenticated;
grant insert, update, delete on public.charlas, public.slides, public.reels to authenticated;

-- perfiles: nombre, rol y avatar son públicos (firma de las charlas). El mail no vive acá.
drop policy if exists "perfiles: leer" on public.perfiles;
create policy "perfiles: leer" on public.perfiles
  for select to anon, authenticated using (true);

drop policy if exists "perfiles: editar el propio" on public.perfiles;
create policy "perfiles: editar el propio" on public.perfiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- charlas: todo el mundo lee las publicadas; el dueño lee y escribe las suyas.
drop policy if exists "charlas: leer publicadas" on public.charlas;
create policy "charlas: leer publicadas" on public.charlas
  for select to anon, authenticated using (estado = 'publicada');

drop policy if exists "charlas: leer las propias" on public.charlas;
create policy "charlas: leer las propias" on public.charlas
  for select to authenticated using (speaker_id = (select auth.uid()));

drop policy if exists "charlas: crear como dueño" on public.charlas;
create policy "charlas: crear como dueño" on public.charlas
  for insert to authenticated with check (speaker_id = (select auth.uid()));

drop policy if exists "charlas: editar las propias" on public.charlas;
create policy "charlas: editar las propias" on public.charlas
  for update to authenticated
  using (speaker_id = (select auth.uid()))
  with check (speaker_id = (select auth.uid()));

drop policy if exists "charlas: borrar las propias" on public.charlas;
create policy "charlas: borrar las propias" on public.charlas
  for delete to authenticated using (speaker_id = (select auth.uid()));

-- ¿La charla es de quien pregunta? Security definer para no depender de las políticas de charlas.
create or replace function public.es_mi_charla(charla uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.charlas c where c.id = charla and c.speaker_id = (select auth.uid()));
$$;

create or replace function public.charla_publicada(charla uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.charlas c where c.id = charla and c.estado = 'publicada');
$$;

revoke all on function public.es_mi_charla(uuid), public.charla_publicada(uuid) from public;
grant execute on function public.es_mi_charla(uuid), public.charla_publicada(uuid) to anon, authenticated;

-- slides: públicas si la charla está publicada.
drop policy if exists "slides: leer de charlas publicadas" on public.slides;
create policy "slides: leer de charlas publicadas" on public.slides
  for select to anon, authenticated using (public.charla_publicada(charla_id));

drop policy if exists "slides: todo en las propias" on public.slides;
create policy "slides: todo en las propias" on public.slides
  for all to authenticated
  using (public.es_mi_charla(charla_id))
  with check (public.es_mi_charla(charla_id));

-- reels: doble candado. Un reel se ve si está 'publicado' Y su charla está 'publicada':
-- despublicar la charla esconde todos sus reels sin tocarlos uno por uno.
drop policy if exists "reels: leer publicados" on public.reels;
create policy "reels: leer publicados" on public.reels
  for select to anon, authenticated
  using (estado = 'publicado' and public.charla_publicada(charla_id));

drop policy if exists "reels: todo en los propios" on public.reels;
create policy "reels: todo en los propios" on public.reels
  for all to authenticated
  using (public.es_mi_charla(charla_id))
  with check (public.es_mi_charla(charla_id));

-- ---------------------------------------------------------------------------
-- 4. Publicar y despublicar (atómico; corre con los permisos de quien llama)
-- ---------------------------------------------------------------------------

create or replace function public.publicar_charla(charla uuid)
returns public.charlas
language plpgsql
security invoker
set search_path = ''
as $$
declare
  fila public.charlas;
begin
  update public.charlas c
     set estado = 'publicada',
         publicada_en = coalesce(c.publicada_en, now()),
         termino_en = coalesce(c.termino_en, now()),
         portada_url = coalesce(
           c.portada_url,
           (select r.miniatura_url from public.reels r
             where r.charla_id = c.id and r.estado in ('aprobado', 'publicado') and r.miniatura_url is not null
             order by r.orden limit 1))
   where c.id = charla and c.speaker_id = (select auth.uid())
  returning * into fila;
  if fila.id is null then
    raise exception 'No existe esa charla o no es tuya' using errcode = '42501';
  end if;
  update public.reels r
     set estado = 'publicado', publicado_en = coalesce(r.publicado_en, now())
   where r.charla_id = charla and r.estado = 'aprobado';
  return fila;
end;
$$;

create or replace function public.despublicar_charla(charla uuid)
returns public.charlas
language plpgsql
security invoker
set search_path = ''
as $$
declare
  fila public.charlas;
begin
  update public.charlas c
     set estado = 'terminada', publicada_en = null
   where c.id = charla and c.speaker_id = (select auth.uid())
  returning * into fila;
  if fila.id is null then
    raise exception 'No existe esa charla o no es tuya' using errcode = '42501';
  end if;
  -- Los reels vuelven a 'aprobado': al publicar de nuevo salen los mismos.
  update public.reels r set estado = 'aprobado', publicado_en = null
   where r.charla_id = charla and r.estado = 'publicado';
  return fila;
end;
$$;

revoke all on function public.publicar_charla(uuid), public.despublicar_charla(uuid) from public, anon;
grant execute on function public.publicar_charla(uuid), public.despublicar_charla(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Storage: bucket `clips`
-- ---------------------------------------------------------------------------
-- Rutas:
--   <charla_id>/<reel_id>.(mp4|webm)   video de un reel de una charla con dueño
--   <charla_id>/<reel_id>.jpg          su miniatura
--   <CODIGO>/<lo que sea>              modo demo sin cuenta (como hasta hoy: código de sala de 5 letras)
--
-- El bucket sigue siendo público: un <video> no puede mandar credenciales, y el público del vivo
-- ve cada reel apenas se corta. Lo que se endurece es quién escribe, quién lista y quién borra:
-- con cuenta solo el dueño de la charla; las rutas llevan dos UUID, no se adivinan ni se listan.
-- Borrar una charla borra sus archivos (descartar un reel no: se puede recuperar).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('clips', 'clips', true, 104857600, array['video/mp4', 'video/webm', 'image/jpeg', 'image/webp', 'image/png'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Políticas viejas (abiertas a todo el bucket).
drop policy if exists "clips: leer" on storage.objects;
drop policy if exists "clips: subir con clave publica" on storage.objects;

-- ¿El primer tramo de la ruta es una charla de quien pregunta?
create or replace function public.clip_de_mi_charla(ruta text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  carpeta text := split_part(ruta, '/', 1);
begin
  if carpeta !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  return exists (select 1 from public.charlas c where c.id = carpeta::uuid and c.speaker_id = (select auth.uid()));
end;
$$;

revoke all on function public.clip_de_mi_charla(text) from public;
grant execute on function public.clip_de_mi_charla(text) to anon, authenticated;

-- Con cuenta: el dueño sube, lista, reemplaza y borra dentro de la carpeta de su charla.
drop policy if exists "clips: el dueño sube" on storage.objects;
create policy "clips: el dueño sube" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'clips' and public.clip_de_mi_charla(name));

drop policy if exists "clips: el dueño lista" on storage.objects;
create policy "clips: el dueño lista" on storage.objects
  for select to authenticated
  using (bucket_id = 'clips' and public.clip_de_mi_charla(name));

drop policy if exists "clips: el dueño reemplaza" on storage.objects;
create policy "clips: el dueño reemplaza" on storage.objects
  for update to authenticated
  using (bucket_id = 'clips' and public.clip_de_mi_charla(name))
  with check (bucket_id = 'clips' and public.clip_de_mi_charla(name));

drop policy if exists "clips: el dueño borra" on storage.objects;
create policy "clips: el dueño borra" on storage.objects
  for delete to authenticated
  using (bucket_id = 'clips' and public.clip_de_mi_charla(name));

-- Modo demo (sin cuenta): igual que hoy, pero solo dentro de la carpeta de un código de sala.
-- El select hace falta porque la subida devuelve la fila que insertó.
drop policy if exists "clips: demo sube" on storage.objects;
create policy "clips: demo sube" on storage.objects
  for insert to anon, authenticated
  with check (bucket_id = 'clips' and split_part(name, '/', 1) ~ '^[A-Z]{5}$' and name ~ '\.(mp4|webm)$');

drop policy if exists "clips: demo lee" on storage.objects;
create policy "clips: demo lee" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'clips' and split_part(name, '/', 1) ~ '^[A-Z]{5}$');

-- Portadas de reels con IA (src/lib/portadas.ts): portadas/<CODIGO>/<reel>-<marca>.(webp|png|jpg).
-- Las sube el estudio, con o sin cuenta, y se leen públicas como el resto del bucket.
drop policy if exists "clips: portadas sube" on storage.objects;
create policy "clips: portadas sube" on storage.objects
  for insert to anon, authenticated
  with check (
    bucket_id = 'clips'
    and split_part(name, '/', 1) = 'portadas'
    and split_part(name, '/', 2) ~ '^[A-Z]{5}$'
    and name ~ '\.(webp|png|jpe?g)$'
  );

drop policy if exists "clips: portadas lee" on storage.objects;
create policy "clips: portadas lee" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'clips' and split_part(name, '/', 1) = 'portadas');
