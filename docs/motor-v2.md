# Motor V2 · En vivo (`/vivo?motor=v2`) y ensayo (`/vivo?motor=v2&ensayo=1`)

Rama local `claude/motor-v2-lab`, construida sobre `codex/escena-viva` (f2c658c), con los aportes de Mateo portados como política explícita. El estudio normal (`/vivo` sin parámetros) no cambia.

**Desde 955f0cd:** `/vivo?motor=v2` es el **estudio en vivo** con el motor V2 (selector V1 · V2 en la preparación): transmite, graba y publica; paginar no corta reels (e2e `tests/e2e/motor-v2-vivo.spec.ts`). El laboratorio de ensayo de abajo pasó a **`/vivo?motor=v2&ensayo=1`** («Ensayar con YouTube»).

## Probarlo en tres pasos

1. `pnpm install --frozen-lockfile && pnpm dev` y abrí **`/vivo?motor=v2&ensayo=1`** en Chrome de escritorio. Aparece «Motor V2 · Ensayo»: escenario grande, selector de fuente y nada encendido (ni cámara, ni micrófono, ni sala).
2. Pegá `https://youtu.be/HX1Sxg4avKI?t=72` y en «fin» `04:52` (220 s del original). Se precarga el reproductor oficial (`youtube-nocookie.com`). Tocá **«Escuchar esta pestaña»**, elegí **Esta pestaña** y dejá prendido **Compartir audio de la pestaña**.
3. Mirá cómo se arma el escenario. Con «Detener» queda la última escena; «↓ JSON» guarda lo escuchado (LG-26); **«Comparar con V1»** repite ese mismo registro con V1 y después con V2 (avisa antes: una corrida real consume IA); «Diagnóstico» muestra p50/p95/máx y exporta.

**Volver al estudio:** botón «Volver al estudio» (carga `/vivo` de cero: no queda ninguna pista viva) o entrar por `/vivo` sin parámetros. `/vivo?escena=1` sigue siendo la prueba de Codex.

## Qué hace y dónde está

```
YouTube (audio de pestaña) | micrófono | archivo | replay LG-26
  → adaptador activo (lib/ensayo/ensayo.ts) → finales con epoch y seq (core/dominio/ensayo.ts)
  → Canal (lib/ensayo/canal.ts): Director.recibir → /api/decidir {escena, motor:"v2"}
  → lectura + intención visual (una sola llamada) → aplicarLectura(POLITICA_V2) + transición editorial
  → stores → EscenarioVisual (Three persistente) | MapaVivo (SVG) | slide base / artista aislado
```

- **Una sola decisión de modo** (`core/dominio/motor.ts`): `v1 | escena | v2`, leída una vez de la URL en `components/estudio/ElegirMotor.tsx` (frontera cliente con `useSearchParams` dentro de `<Suspense>`; el respaldo es un cascarón quieto, `EsperaEstudio`, nunca un estudio: el V1 de respaldo se montaba de verdad en la navegación del cliente y se tragaba el «Salir en vivo»; `/vivo` queda `○ static`). Viaja como dato al Director, a `/api/calentar` (`?motor=v2`) y a `/api/decidir` (campo `motor`). V1 no manda capacidad visual ni cambia prompts, esquema ni reglas de avance (tests en `ensayo.test.ts` y e2e «/vivo sin flag»).
- **El flag no da permisos.** `src/proxy.ts` no cambió: el redirect que limpia `llave` conserva `motor=v2`; sin llave el rol sigue siendo público (`tests/unit/proxy-motor.test.ts`). Guardias, tasa, CSP y sandbox intactos.
- **Ensayo sin vivo:** el laboratorio no monta `PanelEnVivo` (ni cámara, emisor, sala, QR, grabación ni reels). No escribe `lg-modo` ni `lg-brief` (los lee). El micrófono se pide solo si se elige.
- **Tres decisiones separadas** (`core/dominio/transicion.ts`): cambio de plano (intención visual), **paginar** una slide llena (25 s, o 14 s con dos ampliaciones: conserva objeto, fase y cámara; nunca cierra la idea), **otra idea** y **otro tema** (libera el mundo previo: el host 3D se vuelve a montar). El director V2 lo declara en `cambio`; si no, se deduce. Cortes de reel: solo idea/tema, nunca por paginar ni por tiempo (en el ensayo se cuentan, no se graban).
- **Aportes de Mateo** (`core/dominio/politica.ts`): `POLITICA_LEGADA` por defecto en todo el repo; `POLITICA_V2` solo en el ensayo (puntos sin repetir, ampliar solo con novedad, tipo estable, slide completa, indicaciones al director, bocetos y textos de 3a0c391). `origenDelKit` solo con `documentoSlide(..., { kitPublico: true })` (V2), con regex anclada y origen constante.
- **YouTube** (`lib/youtube.ts`, se conservó lo de Mateo): watch, youtu.be, shorts, live y embed con `t`/`start`; inicio y fin en mm:ss validados (≤ 30 min). Mensajes del reproductor aceptados solo si `origin` es `https://www.youtube-nocookie.com` **y** `source` es la ventana de nuestro iframe. Maneja listo, play, pausa, fin, autoplay bloqueado, salto (reinicio explícito desde el nuevo tiempo), embed denegado (101/150/153 → ofrece audio o JSON) y fin de rango. Reloj del reproductor para el rango; `performance.now()` para latencias.
- **Pestaña:** `getDisplayMedia` bajo el clic, en contexto seguro. La pista de audio va a `Subtitulador.iniciar(t0, pista)` (firma de Mateo, con reinicio sobre la misma pista). No se usa la imagen ni se mezcla el micrófono. Se mide el nivel de la pestaña («pista sin voz» ≠ «voz») y se avisa si Chrome < 135 o si llega texto con la pestaña en silencio (puede estar oyendo el micrófono). Voz del servidor solo si está configurada y con aviso explícito de envío de audio. Nunca se cambia al micrófono en silencio.
- **Ciclo de vida:** pausa = no consume y guarda la última frase; fin = drena una vez (≤ 1,5 s + director ≤ 6 s), deja la última escena y suelta pistas, reconocimiento, timers, listeners, AudioContext, pedidos y URLs. Cubre permiso rechazado (segunda sesión exitosa en e2e), promesa tardía tras desmontar y el botón nativo «Dejar de compartir».
- **Escenario:** grande, un foco, video original secundario plegable (≥ 200 px de alto, nunca encima de sus controles). Plegar la mesa o pantalla completa no desmonta iframe ni captura. Si cae la GPU, 2D y la franja lo marca («· 2D»). En V2 el «reducir» achica primero (pies anclados, referente a la vista) y después acerca la cámara (`crearMotor(canvas, { secuencial })`; Codex sin cambios).
- **Diagnóstico** (`core/dominio/diagnostico.ts`, vista `components/laboratorio/DiagnosticoEnsayo.tsx`): por lectura correlaciona sesión, epoch, seq, rev; fin de audio (solo replay), recepción, envío, respuesta, primer cambio visible (`lg:frame` de Codex para 3D/SVG, «listo» del iframe para la slide) y modo de dibujo. p50/p95/máx/n, cobertura, genéricas, errores, descartes, pedidos a director y artista, caché. Separa ASR, espera, modelo, servidor y render. Exporta JSON local sin claves ni texto (la transcripción solo con la casilla).

## Comparación A/B

Botón «Comparar con V1»: el MISMO registro de finales, dos corridas sucesivas (nunca en paralelo), mismo brief, proveedor, velocidad y reloj virtual. A = V1 (política del estudio: sin repetir y con ritmo, esquema original, sin foto del mundo); B = V2. El modelo solo ve lo que el reproductor ya emitió.

Resultado disponible en este entorno (**proveedor SIMULADO en el borde HTTP**, respuestas deterministas con 120 ms de demora; render por software en Playwright; 9 frases de chip + finanzas, 1×):

| Medida | A · V1 | B · V2 | Real / simulado |
|---|---|---|---|
| final → 1.er cambio p50 / p95 / máx | 0,61 / 0,73 / 0,73 s | 1,37 / 2,86 / 2,86 s | simulado (modelo y GPU) |
| espera (cadencia) p50 | 0 s | 0 s | real (lógica del director) |
| modelo ida y vuelta p50 / p95 | 0,14 / 0,15 s | 0,95 / 2,05 s | simulado; la diferencia es la CPU que consume el 3D por software |
| render p50 / p95 | 0,46 / 0,59 s | 0,39 / 1,60 s | software (SwiftShader), no representa el equipo de la charla |
| cobertura | 100 % | 100 % | — |
| terminó en slide genérica | 9 de 9 | 0 de 9 | real del recorrido (selección simulada) |
| dibujo | slide 9 | 3D 7 · SVG 2 | real del renderer |
| páginas · cierres · cortes de reel | 0 · 2 · 2 | 1 · 1 · 1 | real de las reglas |
| pedidos director · artista | 9 · 0 | 9 · 0 | — |
| ASR | n/d | n/d | con audio de pestaña no se puede medir |

Meta inicial (final recibido → primer cambio útil: mediana ≤ 3 s, p95 ≤ 6 s): se cumple en esta corrida simulada; **no está medida con un modelo real**. JSON completo: `comparacion-ab.json` en la carpeta de capturas.

## Ensayos de §4

`tests/e2e/motor-v2-ensayos.spec.ts` corre Salud, Finanzas (10 → 6, corregir a 8 cambia la misma barra y conserva «productos»), Tecnología (ruta y después canal solo cuando se explica el transistor), Autoayuda (ruta → ciclo cuando se describe el retorno), Chip (persona → reducir ×1000 → encapsulado [paginación] → silicio → 10 capas → «son cuatro» → canal; cerrar y reabrir la mesa conserva el mismo canvas) y Mecánica (biela, invertir, y cambio de tema a una transmisión sin forzar la biela). Usan el laboratorio real con un **director simulado**: validan el recorrido y el dibujo, no la selección semántica. La prueba ciega de 90 s con un modelo real queda pendiente.

## Pruebas

`pnpm test:todo` (25 + 6 + 381), `pnpm typecheck`, `pnpm lint:ci` (0 errores), `pnpm build` (`/vivo` estático) y `pnpm test:e2e` (19 en verde, incluidas las de Codex, estudio, público móvil y reels). Nuevas: `src/core/dominio/ensayo.test.ts`, `tests/unit/motor-v2.test.ts`, `tests/unit/proxy-motor.test.ts`, `tests/e2e/motor-v2.spec.ts` (reproductor, `getDisplayMedia` y reconocimiento falsos; renderer y stores reales; rechazo de permiso + segunda sesión; pausa, salto, «no la cierres», paginación sin corte, «Dejar de compartir», cero anuncios/subidas, V1 sin pistas al volver) y `tests/e2e/motor-v2-ensayos.spec.ts`. Capturas: `CAPTURAS_V2=<carpeta> CI=1 pnpm exec playwright test tests/e2e/motor-v2-ensayos.spec.ts`.

## Pendiente y riesgos

- **Prueba real no hecha acá:** este entorno no tiene claves de IA ni puede compartir una pestaña con audio. `youtube-nocookie.com/embed/HX1Sxg4avKI` responde 200 desde el sandbox, pero la reproducción, la captura y el reconocimiento de Chrome (que usa servidores de Google) solo se validan en Chrome de escritorio con permisos. Una demo con mocks o JSON no valida audio de pestaña ni selección semántica.
- `SpeechRecognition.start(pista)` requiere Chrome reciente; en versiones viejas escucharía el micrófono: se avisa por versión y por señal, pero no hay detección infalible.
- Detener la pista de video de la captura no se hizo (queda viva hasta terminar) para no arriesgar que Chrome corte el audio; no se usa ni se envía.
- `origenDelKit`: verificado que `lg-kit.js`, `three.module.js` y `three.core.js` del sitio público son idénticos byte a byte a los de esta rama y responden `Access-Control-Allow-Origin: *`. Si el kit cambia en una rama antes de llegar a producción, una preview protegida V2 cargaría el kit viejo.
- Tiempos de Playwright (render por software) no son latencia del vivo. «Estabilización» hoy es igual al primer cambio: el 3D no informa el fin de su transición.
- No se borró `CharlaYouTube.tsx` (se preserva el componente de Mateo; el laboratorio usa su adaptador, no el componente).
