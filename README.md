# LiveGuide · motor de slides en tiempo real (prototipo)

Prototipo de **LG-27**: mientras se reproduce una charla grabada, se generan slides en vivo en un lienzo infinito. La entrada es una grabación, pero el motor recibe los mismos segmentos que va a mandar el intérprete de audio en vivo, así que integrarlo es cambiar la fuente (ver abajo).

## Cómo correrlo

Lo más rápido: `bash scripts/demo-local.sh` (instala, te pide las claves la primera vez y abre el navegador).

A mano:

```bash
npm install            # también copia three.js a public/vendor (postinstall)
cp .env.example .env.local   # y completá OPENAI_API_KEY (y ELEVENLABS_API_KEY si la usás)
npm run dev            # http://localhost:3000
```

En la pantalla:

1. **Demo** carga una charla de ejemplo de 83 s sobre el bypass coronario (audio con voz sintética + transcripción) y su brief.
2. O cargá tu **Audio** (cualquier formato que abra el navegador: mp3, mp4, m4a, mov, wav, ogg, webm, flac…; también videos) y elegí cómo transcribirlo: **Whisper local** (el CLI de tu compu), **ElevenLabs** o **Whisper por API**. También podés **Cargar JSON** con una transcripción ya hecha (formato de Whisper, ElevenLabs, whisper.cpp o el propio). Con **↓ JSON** la guardás para no volver a pagarla.
3. **▶ Reproducir**. El director lee la charla cada 5–8 s y las slides aparecen solas; la cámara sigue a la slide actual.
4. **Clic en una slide**: se centra y se vuelve interactiva (rotar el 3D, botones, sliders). **Esc** o clic afuera para salir. **Seguir al speaker** vuelve a enganchar la cámara.
5. **H** oculta los paneles (modo escenario). **Brief** abre contexto, glosario y paleta (LG-41).
6. **Simulado (sin IA)** prueba la interfaz y el kit sin gastar API.

### Whisper local

Con [openai-whisper](https://github.com/openai/whisper) instalado (`pip install -U openai-whisper`, necesita `ffmpeg`), el botón **Transcribir** con «Whisper local» ejecuta:

```
whisper <audio> --model small --language es --word_timestamps True --output_format json
```

Se cambia con `WHISPER_CMD` y `WHISPER_MODEL` en `.env.local`. Alternativa: transcribir a mano con ese comando y usar **Cargar JSON** con el `.json` que genera.

## Cómo funciona (LG-27)

```
segmentos (grabación o en vivo)
   │
   ▼
Director (src/lib/director.ts) ── cada 5–8 s ──► /api/decidir (GPT, JSON estricto)
   │   ventana de ~45 s + lo nuevo + resumen de la pantalla
   │   ◄── lectura: tema, tipo, accion (seguir|ampliar|nueva), título, idea, puntos, dato,
   │                visual_rico, visual_idea, confianza
   ▼
aplicarLectura (src/lib/lienzo.ts)
   ├─ «nueva» → slide BASE al instante (plantilla, sin otra llamada a la IA)
   ├─ «ampliar» → la slide actual crece (no se reemplaza)
   └─ si es proceso/mecanismo/comparación, con visual_rico y confianza ≥ 0,7
      durante 2 lecturas seguidas → pide la slide RICA
            │
            ▼
      /api/artista (GPT en streaming) escribe HTML/CSS/JS usando el kit
            │  se ve el código escribiéndose sobre la slide
            ▼
      corre oculta en su iframe ── «listo» ──► reemplaza a la base con un flash
                                 └ «error» ──► 1 reintento con el error; si vuelve a fallar, queda la base
```

- **Historia y opinión nunca piden 3D.** Lo interactivo exige que la explicación se sostenga en dos lecturas seguidas.
- **El público nunca ve una slide rota:** la rica corre oculta hasta que avisa que cargó sin errores.
- **Layout estable:** cada tema es una fila; las slides nuevas van a la derecha y nunca mueven a las anteriores.

### El kit de las slides (`public/kit/lg-kit.js`)

Cada slide corre en un `iframe` con `sandbox="allow-scripts"` (no ve la app) y una CSP que solo deja cargar el kit y three.js desde este servidor. La IA escribe ~40–90 líneas usando:

| Ayuda | Qué hace |
|---|---|
| `LG.titulo(t, bajada)`, `LG.nota(t)` | Columna de texto a la izquierda |
| `LG.escena3d({ zona })` | Escena, cámara, luces, OrbitControls (el público rota) y encuadre automático |
| `LG.material(color)` | Material con los colores de la paleta (`acento`, `acento2`, `texto`) |
| `LG.etiqueta(obj, texto)` | Etiqueta HTML que sigue a un objeto 3D |
| `LG.explotar(grupo)` | Vista explotada animada |
| `LG.cortar(esc, obj)` | Corte transversal animado |
| `LG.flujo(esc, puntos)` | Partículas por un camino (sangre, datos, aire) |
| `LG.curva(puntos)`, `LG.tubo(puntos)` | Curvas y tubos a partir de arreglos |
| `LG.controles([...])` | Botones y sliders |
| `LG.lineaDeTiempo(hitos)` | Línea de tiempo 2D animada |
| `LG.tween(dur, fn)` | Animación con easing |

## Integrar el intérprete en vivo

El director solo necesita segmentos finales con la forma de `Segment` de LG-26 (`src/lib/segmento.ts`):

```ts
director.recibir({ id, sessionId, startMs, endMs, text, words?, final: true });
director.terminar(); // al cerrar la charla
```

Hoy los manda `Reproductor` (`src/lib/reproductor.ts`) a medida que el audio pasa por cada segmento; en vivo los manda el intérprete de audio. **Pendiente de acordar con Tomás (LG-28):** usar la misma señal de «se cerró una idea» (la lectura `nueva` del director) para cortar los reels.

## Archivos

| Archivo | Qué es |
|---|---|
| `src/components/Prototipo.tsx` | Pantalla: carga, reproducción, director, slides ricas, métricas |
| `src/components/Lienzo.tsx`, `SlideNode.tsx` | Lienzo infinito (React Flow), cámara y cada slide (iframes base y rica) |
| `src/lib/director.ts` | Cuándo leer y qué mandarle al modelo |
| `src/lib/lienzo.ts` | Estado, reglas de LG-27 y layout |
| `src/lib/prompts.ts` | Prompts del director y del artista |
| `src/lib/documento.ts` | Documento aislado de cada slide y la slide base |
| `src/app/api/decidir`, `api/artista`, `api/transcribir` | Rutas del servidor (OpenAI, ElevenLabs, Whisper) |
| `public/fixtures/` | Charla de ejemplo (audio sintético + transcripción de Whisper) |

## Proveedor de IA: GPT o Claude

El selector de la barra elige quién arma las slides: **GPT** (`OPENAI_API_KEY`), **Claude** (`ANTHROPIC_API_KEY`) o **Simulado**. Muestra el modelo de cada uno y marca «(sin clave)» si falta la clave en ese deploy; la elección se guarda en el navegador.

Con Claude se usa el SDK oficial (`@anthropic-ai/sdk`), modelo `claude-opus-5-5` para los dos roles: el director con esfuerzo `low` y salida JSON con esquema (structured outputs), el artista con esfuerzo `medium` en streaming. Si Claude rechaza una petición por sus filtros de seguridad, la API la reintenta sola con otro modelo (`fallbacks: "default"`). Se cambia con `ANTHROPIC_MODEL`, `ANTHROPIC_MODEL_ARTISTA`, `ANTHROPIC_EFFORT` y `ANTHROPIC_EFFORT_ARTISTA`. La transcripción sigue siendo Whisper o ElevenLabs.

## Notas

- Modelo por defecto `gpt-5.4-mini`: director sin razonamiento (~1,3 s por lectura) y artista con razonamiento bajo (~7–8 s por slide rica). Se cambia con `OPENAI_MODEL`, `OPENAI_MODEL_ARTISTA` y `OPENAI_REASONING_EFFORT_ARTISTA`.
- Con ElevenLabs o Whisper por API, el navegador decodifica el archivo, lo pasa a mono 16 kHz y lo parte en tramos de ~2 min (cortando en silencios) que se transcriben en paralelo. Así no hay límite de duración ni choca con los ~4,5 MB por pedido de Vercel. Whisper local recibe el archivo original (usa ffmpeg).
- En Vercel no hay Whisper local.
- Los modelos 3D son estilizados (formas simples): un órgano realista no sale en segundos.

## Whisper en vivo

Ejecutá `npm ci` y `npm run dev`. En localhost o HTTPS, elegí **Whisper local**
(requiere ffmpeg y openai-whisper en el servidor) o **Whisper (API OpenAI)**
(requiere OPENAI_API_KEY en .env.local y envía el audio a OpenAI con costo).
Tocá **Whisper en vivo** y permití el acceso al micrófono. Al iniciarse la
captura se reemplaza la sesión anterior. El modo simulado del director permite
probar el lienzo sin una clave adicional.

Se envían bloques de 2 a 6 segundos, buscando pausas. Los subtítulos y el
lienzo reciben frases completas con la demora adicional de cada transcripción.
El CLI local carga el modelo por bloque. Si se atrasa, probá WHISPER_MODEL=tiny
o la API. **Detener micrófono** procesa el último bloque y permite descargar
el JSON o reproducir el texto con reloj virtual. No se guarda la grabación.
