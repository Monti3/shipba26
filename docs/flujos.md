# Flujos y estados · LiveGuide

Mapa de recorridos para el equipo y los agentes. Cada pantalla: **objetivo**, **acción principal**, **estados** y **a dónde lleva**.
Leyenda: ✅ existe · 🟡 a medias · ⬜ falta.

Reglas que valen para todas:
- Una sola acción en lima por pantalla. Coral solo para «en vivo» (no para errores). Anillo punteado = generado por IA.
- Nada de datos de muestra presentados como reales. Si no hay datos, estado vacío que diga qué va a pasar.
- Todo error dice qué pasó y qué hacer, en una línea. Ningún error deja la pantalla en blanco.
- Celular primero para el público; el speaker usa la compu o el celular (el estudio tiene composición vertical propia: cámara flotante, slide arriba, subtítulos y barra al pulgar).
- Voz: con `ELEVENLABS_API_KEY`, primero ElevenLabs en vivo (Scribe v2 Realtime por WebSocket, misma pista que el reel) en compu y celular. Respaldo: en compu, el navegador y después el servidor por tramos (`/api/transcribir/vivo`); en celular, el servidor y después el navegador. Si un motor no devuelve texto habiendo voz o se cae, se cambia solo al siguiente y se le avisa al speaker («ElevenLabs en vivo se cortó: usando …») (`src/core/dominio/escucha.ts`).

```
            ┌──────────── / inicio ────────────┐
            │                                   │
     Dar una charla                    Entrar a una charla
            │                          (código o lista en vivo)
            ▼                                   │        QR ──┐
   /vivo preparación                            ▼             ▼
            │ Empezar                 /s/CODIGO ── esperando ──┐
            ▼                                   │  (arranca)   │
   /vivo en vivo ──── emite por Supabase ──▶ /s en vivo ◀──────┘
            │ Terminar                          │ pestaña Reels
            ▼                                   ▼
   /vivo resumen y publicar ⬜          /s terminada → charla completa ⬜
```

---

## Speaker

### 1. Inicio · `/` ✅
- **Objetivo:** entender el producto viéndolo funcionar y elegir rol en un segundo.
- **Barra:** marca · En vivo (punto coral y cantidad solo si hay charlas reales) · Para el público · Para quien habla · Tiempo real · Dar una charla · «Entrar con código» (lleva a `#entrar` y enfoca el campo). En celular: marca + «Entrar con código» + menú.
- **Hero:** «La presentación se arma a la velocidad de tu voz.» + el escenario (`src/components/home/Escenario.tsx`): la pantalla del proyector con una slide rica de verdad (ejemplos del kit) que se escribe sola. Usa las piezas del motor: `documentoSlide` en iframe aislado, slide base mientras «llega» el código, dibujo progresivo de `VistaPrevia` y la slide final cuando avisa «listo». Abajo corre el subtítulo, el punto coral «En vivo» y el estado del motor con el tiempo idea → slide. Tres ideas que rotan (`guion.ts`, función pura `cuadro(t)`). La voz y el ritmo del código están simulados y la página lo dice («Demostración guionada»). Se pausa fuera de pantalla, con la pestaña oculta y mientras el visitante usa la slide; con movimiento reducido queda un cuadro fijo; en táctil la slide no captura el dedo hasta tocar «Tocar la slide».
- **Acción principal:** «Dar una charla» (lima) → `/vivo`. La entrada del público es una sección aparte, debajo del hero.
- **Debajo:** entrar con código + en vivo ahora · qué ve el público (con una slide de ejemplo que se toca) · qué ve quien habla · tiempo real por dentro · pie.
- **Estados:** sin estados propios del speaker. Si este dispositivo tiene una charla en vivo (`localStorage lg-charla-vivo`) y el vestíbulo la confirma, aparece en la lista marcada «Tu charla».
- **Lleva a:** `/vivo`.

### 2. Preparación · `/vivo` (antes de salir) ✅
- **Objetivo:** confirmar que cámara y micrófono andan antes de exponerse.
- **Acción principal:** «Permitir cámara y micrófono» → luego «Empezar en vivo».
- **Estados:**
  - Vacío: video negro con el botón de permiso al centro.
  - Carga: pidiendo permiso (el navegador muestra su diálogo).
  - Listo: vista previa espejada + medidor de nivel («Te escucho» / «Hablá para probar»).
  - Sin motor de voz (navegador sin reconocimiento y servidor sin clave): «Salir en vivo» sigue habilitado; la fila «Subtítulos y motor» dice qué falta y la charla sale sin subtítulos (cámara, reels y público andan). Regla: `vozEnPreparacion` en `src/core/dominio/escucha.ts`.
  - Error: permiso denegado o sin dispositivo → mensaje en una línea + cómo reintentar (candado del navegador). ⬜ hoy solo va al log.
  - Error de red Supabase: se puede dar la charla igual; avisar «El público no va a poder seguirla» ⬜.
- **Lleva a:** En vivo.

### 3. En vivo · `/vivo` ✅
- **Objetivo:** hablar; el tablero, los subtítulos y los reels pasan solos.
- **Acción principal:** hablar. Única acción visible: «Terminar» (no lima: es destructiva, pedir confirmación ⬜).
- **Debe estar siempre a la vista:** código de 5 letras + QR grandes (para proyectar), punto coral + reloj, estado de conexión con el público.
- **Estados:**
  - Vacío: tablero sin slides → «Empezá a explicar; la primera slide aparece al cerrar la idea» (no un spinner).
  - Carga: slide base al toque, slide rica generándose con anillo punteado; nunca bloquea la anterior.
  - Error de motor: la slide queda en su versión base, sin cartel rojo; reintento silencioso.
  - Error de subtítulos/transcripción: aviso chico «Sin subtítulos, reintentando».
  - Conexión público: conectando / conectado / error (punto en el header).
- **Lleva a:** Resumen.

### 4. Terminar · `/vivo` ✅
- **Objetivo:** cerrar y dar UN paso siguiente.
- **Pantalla:** «Tu charla terminó.» + duración, slides y reels.
- **Acción principal:** con cuenta, «Revisar y publicar» → `/mis-charlas/[id]` (mientras se termina de guardar dice «Guardando…»). Sin cuenta, «Crear cuenta para guardar la próxima» → `/entrar`; la charla queda solo en esa pantalla (reels para descargar).
- **Estados:** guardando · guardada · no se pudo guardar (dice por qué y deja descargar) · sin cuenta.
- **Lleva a:** revisión, o «Dar otra charla». Salir y volver a `/vivo` siempre arranca de cero.

### 5. Revisar y publicar · `/mis-charlas/[id]` ✅ (LG-29)
- **Objetivo:** que la charla quede publicada y compartible, eligiendo qué sale.
- **Tres pasos en una pantalla:** 1 · Slides (grilla; cada una se abre en grande, interactiva, con ← →) · 2 · Reels (reproductor, aprobar / descartar, «aprobar los N sin revisar») · 3 · Publicar.
- **Acción principal:** «Publicar charla» (columna fija en escritorio, barra al pulgar en celular). Publica las slides y los reels aprobados; después muestra el link público `/s/CODIGO` con copiar y compartir.
- **Título:** editable tocándolo.
- **Estados:** carga (esqueleto) · no existe o es de otra cuenta · error con reintentar · sin reels · recién terminada (el último reel aparece solo) · publicada (aprobar publica en el acto; «Despublicar»).

### 6. Mis charlas · `/mis-charlas` ✅
- Lista de las charlas de la cuenta, de la más nueva a la más vieja, con estado (en vivo · sin publicar · publicada). Vacío: invita a dar la primera. Sin cuenta: lleva a `/entrar`.

### Cuenta · `/entrar` ✅
- Ingresar o crear cuenta con mail (o solo usuario) + contraseña; al crear se elige «Doy charlas» o «Vengo a escuchar». Menú de cuenta en la barra del inicio. Detalle: `docs/datos.md`.

---

## Público

### 1. Entrar · `/` o QR ✅
- **Objetivo:** llegar a la charla sin cuenta ni fricción.
- **Acción principal:** escribir el código de 5 letras → «Entrar» → `/s/CODIGO`. El QR salta este paso.
- **Validación:** solo A–Z, se pasa a mayúsculas, se aceptan espacios/guiones y links pegados (`…/s/ABCDE`). Aviso suave si tiene I, L u O (los códigos no las usan). Botón deshabilitado hasta tener 5.
- **Lista «En vivo ahora»:** real, por el vestíbulo de Supabase (`charlas`: «quien» → «vivo»). Muestra código + última frase dicha; se refresca cada 5 s y una charla desaparece si no contesta en 13 s.
- **Estados de la lista:** buscando («Buscando charlas en vivo…») · vacío («Nadie está dando una charla ahora», aparece sola) · error («No pudimos ver qué charlas están en vivo. Con el código entrás igual»).
- **Lleva a:** `/s/CODIGO`.

### 2. Esperando · `/s/CODIGO` ✅
- **Objetivo:** no perder al que llegó antes de que arranque.
- **Acción principal:** ninguna: dejar la pantalla abierta. Se pasa sola a En vivo.
- **Estados:**
  - Carga: «Conectando con la charla…».
  - Esperando (nadie contesta en 2,5 s): «La charla CODIGO todavía no empezó. Dejá esta pantalla abierta».
  - Error de red: «No pudimos conectarnos. Revisá tu conexión y volvé a abrir el link» + botón Reintentar ⬜.
  - Código inexistente: hoy es igual a «esperando» (no hay registro de charlas). Con LG-29, «No existe esa charla» + volver al inicio ⬜.
- **Lleva a:** En vivo.

### 3. En vivo · `/s/CODIGO` ✅
- **Objetivo:** seguir la idea que se explica ahora, a ritmo propio.
- **Acción principal:** mirar/tocar la slide actual (es interactiva). Secundaria: pestaña Reels.
- **Contenido:** slide actual, subtítulo en vivo, tira «Lo que va de la charla» para volver a slides anteriores y botón «Volver al vivo» si se fue para atrás.
- **Estados:**
  - Vacío: conectado pero sin slides → subtítulo grande + «La primera slide aparece cuando cierre la idea».
  - Carga: slide base primero, rica cuando esté lista (sin parpadeo, misma caja 16:9).
  - Señal perdida: punto gris «Sin señal» y reconexión sola; se conserva lo que ya llegó.
- **Lleva a:** Reels · Terminada.

### 4. Reels · `/s/CODIGO` pestaña ✅
- **Objetivo:** consumir y compartir cada idea cerrada.
- **Acción principal:** compartir el reel ⬜ (Web Share API con el link).
- **Estados:** vacío («El primer reel sale cuando cierre la primera idea») · carga (video con póster) · error de video (texto del reel + reintentar).
- **Lleva a:** En vivo.

### 5. Terminada → Charla completa · `/s/CODIGO` 🟡
- **Objetivo:** que la charla siga viva después del aplauso.
- **Hoy:** la cabecera dice «Terminó» y queda lo último recibido en memoria; si se recarga, se pierde.
- **Falta (LG-29):** guardar la charla al publicar y que `/s/CODIGO` la sirva entera: todas las slides navegables, todos los reels, compartir.
- **Estados:** carga (esqueleto 16:9) · no publicada todavía («El speaker todavía no la publicó») · error.
- **Lleva a:** compartir · `/` para entrar a otra.

---

## Pendientes que salen de este mapa
1. Servir la charla publicada en `/s/CODIGO` (los datos ya están: `docs/datos.md`) → habilita «charla completa» y «código inexistente».
2. ~~Pantalla de resumen y publicar~~ hecho: `/mis-charlas/[id]`.
3. Confirmación al terminar y errores de permisos visibles en la preparación.
4. Compartir reel/charla con Web Share API en el celular.
5. Reintentar en el error de conexión del público.

## Cámara del celular (speaker)

El speaker da la charla desde la PC y usa su teléfono como cámara. Código: reglas puras en `src/core/dominio/camara.ts`, navegador en `src/lib/camara/*`, interfaz en `src/components/estudio/PanelCamaraCelular.tsx` y `src/components/camara/VistaCamaraCelular.tsx`.

1. **PC** (`/vivo`, preparación o en vivo, tecla `C`): «Usar la cámara del celular» muestra un **QR privado** → `/camara/<token>`. Solo existe en el panel del estudio: no está en `PanelPublico`, `/vivo/qr` ni en el protocolo del público. En vivo no aparece solo (primero avisa que es privado) y el speaker confirma el celular antes de que entre su video.
2. **Token**: vencimiento (5 min) + 128 bits al azar + huella de la clave pública de la PC. De un solo uso: el primer celular que saluda queda atado por su clave; el segundo recibe «usado». La PC es la que decide (el token vive en su memoria, atado a esa pestaña del estudio).
3. **Señalización**: Supabase Realtime, canal `cam:<sha256 del token>`. Después del saludo (ECDH P-256, el celular verifica la huella de la PC) todo viaja sellado con AES-GCM: quien haya visto el QR no puede leer ni inyectar SDP.
4. **Video**: WebRTC punto a punto, el celular ofrece. 720p30, techo de 2,5 Mb/s y el control de congestión de WebRTC hacia abajo. Girar la cámara reemplaza la pista sin renegociar. Corte: gracia de 2,5 s → reinicio de ICE (×2) → conexión nueva; a los 9 s sin video la PC vuelve a su cámara y avisa; si el celular vuelve, lo retoma.
5. **Fuente de cámara** (`src/lib/camara/fuente.ts`): entrega un `MediaStream` (video de la PC o del celular + audio elegido). La vista previa, el medidor, el `Grabador` y la transcripción por servidor lo consumen sin saber de dónde viene; cada cambio cierra el reel en curso y arranca otro.

**ICE**: `GET /api/camara/ice` (pasa por la guardia). STUN público por defecto; TURN opcional con `NEXT_PUBLIC_TURN_URL` + `TURN_SECRET` (o `TURN_USERNAME`/`TURN_CREDENTIAL`), ver `.env.example`.

**Cuentas (gancho)**: `src/lib/camara/cuenta.ts`. Si hay sesión de Supabase Auth en la PC y en el celular, el celular manda su JWT por el canal sellado, la PC lo verifica con `auth.getUser` y exige la misma cuenta (`mismaCuenta`). Hoy el cliente compartido no guarda sesión, así que la regla no se aplica: cuando entren las cuentas alcanza con que `supabase()` devuelva el cliente con la sesión del speaker.

**Límites conocidos**: el micrófono del celular va a los reels y a la transcripción por servidor; el reconocimiento de voz de Chrome siempre usa el micrófono de la PC. El canal de Realtime no es privado a nivel Supabase (sin Auth no hay RLS de canales): la protección es el sellado.
