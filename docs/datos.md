# Datos, cuentas y publicación · LiveGuide

Estado: 13/12/2026. Contrato entre el estudio del speaker (cuentas, guardado, revisión y publicación)
y la app del oyente (feed de reels y charlas publicadas). Si necesitás cambiarlo, cambiá **en el mismo
commit**: la migración, `src/lib/db/tipos.ts`, `src/core/dominio/archivo.ts` y este archivo.

- Migración: `supabase/migrations/20261213120000_cuentas_y_charlas.sql` (idempotente).
- Tipos de las filas: `src/lib/db/tipos.ts` (a mano). Dominio (camelCase, Zod): `src/core/dominio/archivo.ts`.
- Cliente: `db()` de `src/lib/db/cliente.ts`. Cuenta: `useCuenta()` de `src/lib/db/cuenta.ts`.
- Probar el SQL sin tocar la base real: `./scripts/probar-migraciones.sh` (Postgres local descartable,
  aplica la migración dos veces y corre `supabase/tests/10_rls.sql`).

## Tablas

| Tabla | Qué es | Columnas |
|---|---|---|
| `perfiles` | Una fila por cuenta (`id` = `auth.users.id`). La crea el trigger `al_crear_usuario`. | `nombre`, `rol` (`speaker` \| `oyente`, por defecto `oyente`), `avatar_url`, `creado_en` |
| `charlas` | Una charla dada con cuenta. | `codigo` (único, 5 letras), `speaker_id`, `titulo`, `descripcion`, `estado` (`en_vivo` → `terminada` → `publicada`), `empezo_en`, `termino_en`, `duracion_s`, `publicada_en`, `portada_url`, **`paleta`** (jsonb), `creado_en` |
| `slides` | Las slides de una charla, en `orden`. | `titulo`, `idea`, `tipo`, `tema`, `html_base`, `html_rica`, `t_ms`, `creado_en` |
| `reels` | Los reels de una charla, en `orden`. | `titulo`, `video_url`, `miniatura_url`, `formato` (`camara`), `duracion_s`, `estado` (`borrador` \| `aprobado` \| `publicado` \| `descartado`), `t_inicio_ms`, `t_fin_ms`, `creado_en`, `publicado_en` |

Funciones (RPC, solo el dueño): `publicar_charla(charla uuid)` y `despublicar_charla(charla uuid)`; devuelven la fila de `charlas`.

### Cambios respecto del contrato original (todos aditivos)

1. **`charlas.paleta jsonb`** (`{fondo,texto,acento,acento2}` o null): los colores con los que se dibujan las slides de esa charla. Null = `PALETA_ACIDO`.
2. **`publicar_charla` / `despublicar_charla`**: publicar es atómico (charla + reels aprobados) en vez de dos updates desde el navegador.
3. `slides.id` y `reels.id` tienen `default gen_random_uuid()` (el estudio igual los manda: nacen en el navegador).
4. Un trigger pasa a `speaker` el perfil de quien crea su primera charla (el rol ordena la interfaz, no da permisos).
5. El nombre del perfil sale de `raw_user_meta_data.nombre`, si no de `.usuario`, si no de la parte local del mail. La migración también crea los perfiles de las cuentas que ya existían.

## Cómo leer una charla publicada (app del oyente)

```ts
const sb = db()!; // anónimo o con cuenta: RLS deja ver solo lo publicado
const { data: charla } = await sb.from("charlas").select("*").eq("codigo", codigo).eq("estado", "publicada").maybeSingle();
const { data: slides } = await sb.from("slides").select("*").eq("charla_id", charla.id).order("orden");
const { data: reels } = await sb.from("reels").select("*").eq("charla_id", charla.id).order("orden"); // solo llegan los 'publicado'
// Feed general: reels publicados de todas las charlas publicadas
const { data: feed } = await sb.from("reels").select("*, charlas(codigo, titulo, speaker_id)").order("publicado_en", { ascending: false });
```

- **Slides:** `html_base` y `html_rica` son **fragmentos** (lo que va dentro de `#slide`), no documentos. Se dibujan con
  `documentoSlide(fragmento, charla.paleta ?? PALETA_ACIDO, token)` de `src/lib/documento.ts`, en un iframe `sandbox="allow-scripts"`
  de 1280×720 escalado. `html_base` es la lámina quieta (sin el anillo de «generando»); `html_rica` existe solo si la interactiva llegó a estar lista.
  Componente listo para reusar: `VistaSlideGuardada` (`src/components/charlas/SlideGuardada.tsx`).
- **Link público:** `/s/<codigo>` (el mismo del vivo; `linkPublico()` en el dominio). Hoy esa ruta solo muestra el vivo: servir ahí la charla publicada es parte de la app del oyente.
- **Perfil del speaker:** `perfiles` es de lectura pública (nombre, rol, avatar; el mail no está ahí).

## Decisiones de RLS

| Qué | Regla |
|---|---|
| `charlas` | Cualquiera lee las `publicada`. El dueño (`speaker_id = auth.uid()`) lee, edita y borra las suyas. Insertar: solo autenticado y a su nombre. |
| `slides` | Públicas si su charla está publicada. El dueño, todo. |
| `reels` | **Doble candado:** un reel se ve si está `publicado` **y** su charla está `publicada`. Así despublicar la charla esconde todo de una, y un reel nunca se filtra de una charla sin publicar. El dueño, todo. |
| `perfiles` | Lectura pública; cada cuenta edita el suyo (`nombre`, `rol`, `avatar_url`). |

- **Aprobar ≠ publicar.** El speaker aprueba o descarta reels; «Publicar charla» pasa los `aprobado` a `publicado`. Con la charla ya publicada, aprobar un reel lo publica en el acto (regla `alternarReel` en el dominio). Despublicar vuelve los `publicado` a `aprobado`.
- **Sin cuenta (modo demo):** `/vivo` anda exactamente como antes y **no escribe nada en la base**: la charla queda en la pantalla y no se puede publicar. Por la API nadie puede crear una charla sin dueño; `speaker_id` solo queda null si el speaker borra su cuenta.

## Storage: bucket `clips`

| Ruta | Qué | Quién escribe |
|---|---|---|
| `<charla_id>/<reel_id>.(mp4\|webm)` | Video de un reel de una charla con cuenta | Solo el dueño de la charla (autenticado) |
| `<charla_id>/<reel_id>.jpg` | Miniatura (cuadro a ~0,6 s, 540 px de ancho) | Ídem |
| `<CODIGO>/reel-N-<ms>.(mp4\|webm)` | Reels del vivo sin cuenta (como hasta hoy) | Cualquiera, solo video y solo dentro de la carpeta de un código de sala |

Decisión: **el bucket sigue siendo público** (lectura por URL). Un `<video>` no puede mandar credenciales y el público del vivo ve cada reel
apenas se corta, así que «privado hasta publicar» no se sostiene para algo que ya se emitió en vivo. Lo que se endureció:
se borraron las políticas abiertas a todo el bucket (`clips: leer`, `clips: subir con clave publica`); con cuenta solo el dueño sube, lista, reemplaza y borra
dentro de la carpeta de su charla; nadie más puede listar esas carpetas (las URL llevan dos UUID: no se adivinan); el bucket acepta solo video e imagen, hasta 100 MB.
Lo que **no** cubre: quien tenga la URL de un reel en borrador o descartado puede verlo (el público que estuvo en el vivo la recibió). Si hace falta
privacidad real para borradores, el camino es bucket privado + URL firmadas, y cambia cómo se emiten los reels en vivo.

## Cuentas (Supabase Auth)

- **Mail + contraseña.** Sin magic link (depende del SMTP, con límite de envíos). `/entrar` ingresa o crea la cuenta, con rol speaker u oyente.
- **Usuario sin mail:** si lo que se escribe no tiene `@`, se completa con `@liveguide.test` (`mailDeCuenta` en el dominio). Ej.: `speackertest` → `speackertest@liveguide.test`.
- **Sesión: cliente puro, en `localStorage`** (clave `sb-kvvpcgvcoheneqvcgtmf-auth-token`), sin `@supabase/ssr` ni cookies. Por qué:
  todas las pantallas con cuenta son de cliente (el estudio usa cámara y Realtime) y los permisos los decide RLS en la base, no el servidor de Next;
  con `cacheComponents`, leer cookies en el servidor volvería dinámicas esas rutas y obligaría a refrescar tokens en `proxy.ts`, sin ganar seguridad.
  Si más adelante hay rutas de servidor que dependan de la cuenta (o SSR del feed personalizado), ahí sí corresponde `@supabase/ssr`.
- **Un solo cliente por pestaña:** `supabase()` de `src/lib/publico.ts`. La sesión vale también para Realtime y Storage.
- `/entrar?siguiente=/ruta` vuelve a esa ruta al ingresar (solo rutas internas).

### Qué configurar en Supabase (proyecto `kvvpcgvcoheneqvcgtmf`)

1. **Aplicar la migración** `supabase/migrations/20261213120000_cuentas_y_charlas.sql`. Hasta entonces las cuentas ingresan pero nada se guarda (el estudio lo avisa al terminar y sigue andando como sin cuenta).
2. **Authentication → Sign In / Providers → Email:** proveedor activado y **«Confirm email» desactivado** para la demo (si queda activado, registrarse muestra «Revisá tu mail» y no hay sesión hasta abrir el link; además el SMTP por defecto manda muy pocos mails por hora). «Allow new users to sign up» activado.
3. En **Authentication → URL Configuration**, usar `https://liveguide-seven.vercel.app` como **Site URL** de producción.
   Para confirmar por mail, agregar a **Redirect URLs** la URL exacta de `/entrar` de cada entorno habilitado, por ejemplo `https://liveguide-seven.vercel.app/entrar` y el alias de la rama de preview terminado en `/entrar`.
   El registro envía esa ruta del sitio actual en `emailRedirectTo`. Si Supabase no la admite, vuelve a **Site URL**. Al volver a `/entrar`, el cliente procesa la sesión de registro y limpia el fragmento de la URL.
4. **Storage:** nada a mano; la migración deja el bucket `clips` público, con sus tipos, su límite y las políticas nuevas.
5. Después de aplicar: correr los *advisors* de seguridad del proyecto y confirmar que no marcan tablas sin RLS.

## El bug «vuelve la charla anterior»

Con `cacheComponents: true`, Next 16 no desmonta una ruta al navegar con `<Link>`: la esconde con `<Activity>` y conserva su estado de React
(hasta 3 rutas; `node_modules/next/dist/docs/app/guides/preserving-ui-state.md`). `/vivo` quedaba en fase «cierre», con el tablero y los reels de la charla anterior.
No era `localStorage` (`lg-charla-vivo` se borra al terminar), ni un singleton, ni el canal de Supabase (se cierra en el cleanup del efecto).
Arreglo: `src/components/estudio/EstudioFresco.tsx` cambia la `key` del estudio cuando la ruta se esconde, así cada visita monta uno nuevo
(también con «atrás/adelante» del navegador). Test: `tests/e2e/charla-limpia.spec.ts`.
**Regla para pantallas nuevas:** el estado que no deba sobrevivir a una navegación se resetea en un cleanup de `useLayoutEffect` o con una `key`.

## Dónde está cada cosa

| Qué | Dónde |
|---|---|
| Reglas puras (estados, rutas del bucket, qué slides guardar, cuándo se puede publicar) | `src/core/dominio/archivo.ts` (+ test) |
| Puerto `RepositorioDeCharlas` | `src/core/puertos.ts` |
| Cronista: guarda la charla mientras pasa (cola en orden, nunca frena el vivo) | `src/core/charlas/cronista.ts` (+ test) |
| Adaptador Supabase del repositorio · miniatura del video | `src/core/adaptadores/charlas-supabase.ts` · `miniatura-navegador.ts` |
| Repositorio en memoria para tests | `src/core/pruebas/repositorio-falso.ts` |
| Supabase de mentira para Playwright (Auth + REST + Storage, con RLS mínima) | `tests/e2e/supabase-falso.ts` |
| Pantallas | `/entrar`, `/mis-charlas`, `/mis-charlas/[id]` (`src/components/cuenta`, `src/components/charlas`) |
