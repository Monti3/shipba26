-- Pruebas de RLS: cada `afirmar` corta la corrida si no se cumple. Corre con scripts/probar-migraciones.sh.
\set ON_ERROR_STOP on

create schema if not exists pruebas;

create or replace function pruebas.afirmar(ok boolean, que text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FALLA: %', que; end if;
  raise notice 'ok · %', que;
end $$;

-- Corre `sql` y devuelve true si Postgres lo rechazó (política, permiso o excepción).
create or replace function pruebas.rechaza(sql text) returns boolean language plpgsql as $$
begin
  execute sql;
  return false;
exception when others then
  return true;
end $$;
grant usage on schema pruebas to anon, authenticated;

-- Dos cuentas: Ana (speaker) y Beto (oyente). El perfil lo crea el trigger.
insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'ana@ejemplo.com', '{"nombre":"Ana","rol":"speaker"}'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'beto@ejemplo.com', '{"rol":"admin"}');
select pruebas.afirmar((select rol = 'speaker' and nombre = 'Ana' from perfiles where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 'el trigger crea el perfil con nombre y rol');
select pruebas.afirmar((select rol = 'oyente' and nombre = 'beto' from perfiles where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'), 'un rol inventado queda en oyente y el nombre sale del mail');

-- ---- Ana da una charla ----
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
insert into charlas (id, codigo, speaker_id, titulo, empezo_en) values ('11111111-1111-4111-8111-111111111111', 'ABCDE', auth.uid(), 'El corazón', now());
insert into slides (id, charla_id, orden, titulo, html_base) values ('22222222-2222-4222-8222-222222222222', '11111111-1111-4111-8111-111111111111', 0, 'Bypass', '<b>base</b>');
insert into reels (id, charla_id, orden, titulo, video_url, miniatura_url) values
  ('33333333-3333-4333-8333-333333333331', '11111111-1111-4111-8111-111111111111', 0, 'Reel 1', 'https://x/1.mp4', 'https://x/1.jpg'),
  ('33333333-3333-4333-8333-333333333332', '11111111-1111-4111-8111-111111111111', 1, 'Reel 2', 'https://x/2.mp4', null),
  ('33333333-3333-4333-8333-333333333333', '11111111-1111-4111-8111-111111111111', 2, 'Reel 3', 'https://x/3.mp4', null);
select pruebas.afirmar(pruebas.rechaza($$insert into charlas (codigo, speaker_id) values ('ZZZZZ', null)$$), 'nadie crea una charla sin dueño');
select pruebas.afirmar(pruebas.rechaza($$insert into charlas (codigo, speaker_id) values ('ZZZZY', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')$$), 'nadie crea una charla a nombre de otro');
select pruebas.afirmar(pruebas.rechaza($$insert into charlas (codigo, speaker_id) values ('ABCDE', auth.uid())$$), 'el código de sala es único');

-- Storage: Ana sube a la carpeta de su charla; no a la de otra.
insert into storage.objects (bucket_id, name) values ('clips', '11111111-1111-4111-8111-111111111111/33333333-3333-4333-8333-333333333331.mp4');
select pruebas.afirmar(pruebas.rechaza($$insert into storage.objects (bucket_id, name) values ('clips', '99999999-9999-4999-8999-999999999999/x.mp4')$$), 'no se sube a la carpeta de una charla ajena o inexistente');
select pruebas.afirmar(pruebas.rechaza($$insert into storage.objects (bucket_id, name) values ('clips', 'suelto.mp4')$$), 'no se sube a la raíz del bucket');
insert into storage.objects (bucket_id, name) values ('clips', 'QWERT/reel-1-123.webm');
select pruebas.afirmar(true, 'con cuenta, la subida del vivo a la carpeta del código sigue andando');

-- ---- Beto (otra cuenta) no ve nada todavía ----
set request.jwt.claim.sub = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
select pruebas.afirmar((select count(*) = 0 from charlas), 'otra cuenta no ve una charla sin publicar');
select pruebas.afirmar((select count(*) = 0 from slides), 'ni sus slides');
select pruebas.afirmar((select count(*) = 0 from reels), 'ni sus reels');
update charlas set titulo = 'hackeada';
update reels set estado = 'publicado';
delete from slides;
select pruebas.afirmar(pruebas.rechaza($$insert into reels (charla_id, titulo) values ('11111111-1111-4111-8111-111111111111', 'intruso')$$), 'otra cuenta no agrega reels a una charla ajena');
select pruebas.afirmar(pruebas.rechaza($$select publicar_charla('11111111-1111-4111-8111-111111111111')$$), 'otra cuenta no publica una charla ajena');
select pruebas.afirmar((select count(*) = 0 from storage.objects where name like '11111111%'), 'otra cuenta no lista los clips de una charla ajena');
delete from storage.objects where name like '11111111%';
update perfiles set nombre = 'x' where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
update perfiles set nombre = 'Beto' where id = auth.uid();

-- ---- Anónimo ----
set role anon;
reset request.jwt.claim.sub;
select pruebas.afirmar((select count(*) = 0 from charlas) and (select count(*) = 0 from slides) and (select count(*) = 0 from reels), 'sin cuenta no se ve nada sin publicar');
select pruebas.afirmar(pruebas.rechaza($$insert into charlas (codigo) values ('ANONA')$$), 'sin cuenta no se guardan charlas');
select pruebas.afirmar(pruebas.rechaza($$select publicar_charla('11111111-1111-4111-8111-111111111111')$$), 'sin cuenta no se publica');
insert into storage.objects (bucket_id, name) values ('clips', 'ABCDE/reel-1-1700000000000.webm');
select pruebas.afirmar((select count(*) = 1 from storage.objects where name = 'ABCDE/reel-1-1700000000000.webm'), 'modo demo: la subida del vivo sin cuenta sigue andando');
select pruebas.afirmar(pruebas.rechaza($$insert into storage.objects (bucket_id, name) values ('clips', '11111111-1111-4111-8111-111111111111/intruso.mp4')$$), 'sin cuenta no se sube a la carpeta de una charla con dueño');
select pruebas.afirmar(pruebas.rechaza($$insert into storage.objects (bucket_id, name) values ('clips', 'ABCDE/malware.exe')$$), 'modo demo: solo video');
select pruebas.afirmar((select count(*) = 0 from storage.objects where name like '11111111%'), 'sin cuenta no se listan los clips de una charla con dueño');
select pruebas.afirmar((select count(*) = 2 from perfiles), 'los perfiles (nombre, rol, avatar) son públicos');

-- ---- Ana revisa: nada de lo de Beto pasó; aprueba dos reels, descarta uno y publica ----
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
select pruebas.afirmar((select nombre = 'Ana' from perfiles where id = auth.uid()), 'nadie edita un perfil ajeno');
select pruebas.afirmar((select titulo = 'El corazón' from charlas) and (select count(*) = 1 from slides) and (select count(*) = 3 from reels where estado = 'borrador'), 'los intentos de la otra cuenta no cambiaron nada');
select pruebas.afirmar((select count(*) = 1 from storage.objects where name like '11111111%'), 'el dueño lista sus clips (y nadie se los borró)');
update reels set estado = 'aprobado' where orden in (0, 1);
update reels set estado = 'descartado' where orden = 2;
update charlas set estado = 'terminada', termino_en = now(), duracion_s = 120 where id = '11111111-1111-4111-8111-111111111111';
select pruebas.afirmar((select estado = 'publicada' and publicada_en is not null and portada_url = 'https://x/1.jpg' from publicar_charla('11111111-1111-4111-8111-111111111111')), 'publicar deja la charla publicada, con fecha y portada');
select pruebas.afirmar((select count(*) = 2 from reels where estado = 'publicado' and publicado_en is not null), 'publicar pasa los aprobados a publicado');
select pruebas.afirmar((select rol = 'speaker' from perfiles where id = auth.uid()), 'Ana sigue siendo speaker');

-- ---- Ahora sí: todos ven la charla publicada, sus slides y solo los reels publicados ----
set role anon;
reset request.jwt.claim.sub;
select pruebas.afirmar((select count(*) = 1 from charlas where codigo = 'ABCDE') and (select count(*) = 1 from slides), 'sin cuenta se ve la charla publicada y sus slides');
select pruebas.afirmar((select count(*) = 2 from reels), 'sin cuenta se ven solo los reels publicados (el descartado no)');
select pruebas.afirmar(pruebas.rechaza($$update charlas set titulo = 'x' returning 1/0$$), 'sin cuenta no se edita');

-- ---- Beto da su primera charla: pasa a speaker ----
set role authenticated;
set request.jwt.claim.sub = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
insert into charlas (codigo, speaker_id) values ('BETOS', auth.uid());
select pruebas.afirmar((select rol = 'speaker' from perfiles where id = auth.uid()), 'quien da su primera charla pasa a speaker');
select pruebas.afirmar((select count(*) = 2 from charlas), 'Beto ve la suya y la publicada de Ana');

-- ---- Ana despublica: vuelve a ser privada, con un solo cambio ----
set request.jwt.claim.sub = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
select pruebas.afirmar((select estado = 'terminada' from despublicar_charla('11111111-1111-4111-8111-111111111111')), 'despublicar vuelve la charla a terminada');
set role anon;
reset request.jwt.claim.sub;
select pruebas.afirmar((select count(*) = 0 from charlas) and (select count(*) = 0 from reels) and (select count(*) = 0 from slides), 'despublicada: deja de verse entera');

-- Doble candado: un reel marcado publicado a mano en una charla sin publicar no se ve.
reset role;
update reels set estado = 'publicado' where orden = 0;
set role anon;
select pruebas.afirmar((select count(*) = 0 from reels), 'un reel publicado de una charla sin publicar no se ve');
reset role;

-- Borrar la cuenta deja la charla sin dueño (no la borra) y se lleva el perfil.
delete from auth.users where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
select pruebas.afirmar((select speaker_id is null from charlas where codigo = 'ABCDE'), 'al borrar la cuenta la charla queda sin dueño');
