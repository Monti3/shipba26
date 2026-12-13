# Motor en tiempo real (Claude)

## Camino de una idea

1. **Voz → texto.** `src/lib/vivo.ts` compromete lo dicho cada ~8 palabras (~3 s).
2. **Director** (`src/lib/director.ts` → `/api/decidir`). Lee cada 2,5 s si cerró una frase, a los 4 s sí o sí; la primera lectura sale apenas hay una frase. Claude Haiku 5.5, sin razonar, JSON con esquema (`output_config.format`), prompt en caché.
3. **Artista** (`src/lib/artista.ts` → `/api/artista`). Arranca en la primera lectura con `visual_rico` y confianza ≥ 0,6. Claude Opus 5.5 en streaming, `effort: low`, modo rápido (`speed: "fast"`), prompt + kit en caché.
4. **Dibujo progresivo** (`src/lib/progresivo.ts`, `src/components/VistaPrevia.tsx`). Mientras llega el código se corta en la última sentencia completa y ese prefijo corre en un iframe con el mismo sandbox y CSP que la slide final. Cada vista carga oculta y reemplaza a la anterior cuando avisa «listo». Si un prefijo falla, no se muestra.
5. **Slide lista.** El código completo pasa la prueba de siempre (iframe oculto → «listo») y reemplaza a la vista previa.

`/api/calentar` deja la caché escrita antes de la primera slide (se llama al abrir el estudio y cada 4 min mientras hay charla).

## Métricas

`useMetricas()` de `src/lib/metricas.ts` (cualquier componente cliente):

| Campo | Qué mide |
|---|---|
| `director.ms` / `director.servidorMs` | lectura del director: ida y vuelta / solo el modelo |
| `director.esperaHablaMs` | cuánto llevaba dicho de «lo nuevo» al mandar la lectura |
| `slide.primerTokenMs` | pedido de la slide → primer token del artista |
| `slide.primerDibujoMs` | pedido → la slide se empieza a dibujar |
| `slide.listaMs` | pedido → slide completa y verificada |
| `slide.ideaADibujoMs` / `slide.ideaAListaMs` | desde que se mandó la lectura que la disparó |
| `slide.modelo`, `rapido`, `cacheLeidos`, `tokensSalida` | qué respondió el servidor |

`slide` es la última pedida; `porSlide[id]` tiene todas. `ultima` de `Prototipo` sigue igual y suma `servidorMs`, `modelo` y `proveedor`.

## Variables (Vercel)

Obligatoria: `ANTHROPIC_API_KEY` (también se acepta `CLAUDE_API_KEY`). El resto, en `.env.example`. Con `OPENAI_API_KEY` además, OpenAI queda de respaldo.

## Probar

Sin claves (API de Claude falsa, rutas reales):

```bash
pnpm build && node scripts/probar-ia.mjs --start   # o sin --start para usar next dev
pnpm test                                          # corte del dibujo progresivo
```

Con clave real (`pnpm dev` con `ANTHROPIC_API_KEY` en `.env.local`, o contra el deploy):

```bash
URL=http://localhost:3000
BRIEF='{"contexto":"Charla sobre el bypass coronario","glosario":[],"paleta":{"fondo":"#05060A","texto":"#F3F6F8","acento":"#D4FF3A","acento2":"#2EFFB0"}}'

# 1. Precalentar. La segunda vez, artista.cacheLeidos tiene que ser > 0.
curl -s -X POST $URL/api/calentar

# 2. Director. Mirar ms (~1 s), modelo y cache.leidos (> 0 desde el segundo pedido).
curl -s -X POST $URL/api/decidir -H 'content-type: application/json' -d "{\"brief\":$BRIEF,\"lienzo\":{\"temas\":[],\"slides\":[],\"actual\":null},\"ventana\":\"Hoy les cuento cómo funciona un bypass coronario: un injerto esquiva la arteria tapada.\",\"nuevo\":\"\",\"segundos\":8}"

# 3. Artista. -N muestra el código a medida que llega; la última línea <!--lg:m ...--> trae
#    primerTextoMs, totalMs, rapido y uso.cacheLeidos.
curl -sN -X POST $URL/api/artista -H 'content-type: application/json' -d "{\"brief\":$BRIEF,\"titulo\":\"Cómo funciona un bypass\",\"idea\":\"Un injerto esquiva la arteria tapada\",\"visualIdea\":\"Corazón 3D con una coronaria tapada y el injerto; botón antes/después\",\"transcripcion\":\"un injerto esquiva la arteria tapada\",\"errorAnterior\":null,\"codigoAnterior\":null}"
```

Si los logs de Vercel muestran `[claude] artista: 400 con extras`, la cuenta no acepta `speed` o `fallbacks`: sigue andando sin ellos (poner `ANTHROPIC_SPEED_ARTISTA=standard` y/o `ANTHROPIC_FALLBACKS=0` evita el intento fallido).

## Enlace con el público (protocolo v2)

Estudio → celulares por Supabase Realtime broadcast, canal `charla:<codigo>`, dos eventos: `lg` (estudio → público) y `lgp` (público → estudio). Contrato en `src/core/dominio/enlace.ts`; lógica pura y tests en `src/core/publico` (`emision.ts`, `recepcion.ts`, `enlace.test.ts`); timers y Supabase en `src/lib/publico.ts` (`Emisor`) y `src/core/adaptadores/enlace-supabase.ts`; el celular lo usa con `useCharla` + `useStore`.

| Mensaje | Lleva | Para qué |
|---|---|---|
| `slide`, `tablero`, `rica`, `estado`, `reel` | número de secuencia `n` | cambios de la charla; repetidos se descartan, un salto pide la foto |
| `codigo` | `id`, `version`, `desde`, `texto` | código de la interactiva por deltas mientras el artista escribe (tramos de hasta 6000 caracteres) |
| `sub` | subtítulo | volátil |
| `latido` | último `n` | cada 4 s: detecta pérdidas y que el estudio sigue ahí |
| `foto` | todo menos el código | respuesta a `hola` (varios `hola` en 150 ms = una foto) |
| `hola` / `pedir` / `ping` | del celular | entrar o ponerse al día / pedir código desde un carácter / medir el desfase de relojes |

- **Freno**: tablero, código y subtítulos parciales salen como mucho cada 120 ms (el primero al instante, el último siempre). Cada mensaje lleva `t` = reloj del estudio cuando pasó lo que cuenta, así la latencia medida incluye el freno.
- **Entrar tarde**: `hola` → `foto` liviana → el celular pide el código de la slide que mira y de la actual; el resto se rellena de a una por segundo.
- **Reconexión** (la decide el reductor, no Supabase): cada intento es un cliente de Realtime nuevo; espera 0,5 s → 8 s con azar; al volver la red o la pestaña (más de 4 s oculta) se abre un canal nuevo; 9,5 s sin latidos reabre una vez y después avisa «Sin señal del speaker».
- **Latencia**: `ping`/`pong` estima el desfase de relojes; cada mensaje suma una muestra. Se ve tocando el indicador de conexión del celular (o `__lgEnlace().diag` en la consola).
- **E2E**: `tests/e2e/vivo-celulares.spec.ts` (estudio + iPhone 13 + Pixel 7 sobre un Realtime de mentira compartido, `crearSala` en `tests/e2e/apoyo.ts`) y `latencia.spec.ts`. Con un servidor ya levantado: `E2E_BASE=http://localhost:3281 pnpm exec playwright test vivo-celulares --project=escritorio`.
- No hay compatibilidad con v1: estudio y celulares se despliegan juntos; un celular con la página vieja abierta queda «esperando» hasta recargar.
