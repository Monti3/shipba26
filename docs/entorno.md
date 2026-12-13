# Variables de entorno

Se cargan en Vercel (Production y Preview) y en `.env.local` para desarrollo. Nunca en el repo. El servidor las valida al arrancar (`src/env/servidor.ts`, `src/instrumentation.ts`); el detalle con ejemplos está en `.env.example`.

## Para la demo

| Variable | ¿Hace falta? | Para qué |
|---|---|---|
| `ANTHROPIC_API_KEY` (o `CLAUDE_API_KEY`) | **Sí** | Motor de slides: Claude Haiku 5.5 decide, Claude Opus 5.5 dibuja |
| `OPENAI_API_KEY` | Recomendada | Respaldo del motor, transcripción Whisper por tramos y portadas de reels |
| `ELEVENLABS_API_KEY` | Recomendada | Subtítulos en vivo con Scribe v2 Realtime (primer motor de voz) y transcripción de archivos |
| `NEXT_PUBLIC_SITE_URL` | Recomendada | Dirección pública (QR desde localhost y links de Open Graph) |
| `LIVEGUIDE_SESSION_SECRET` | Recomendada | Firma el token de sesión de `/api/*` (≥ 32 caracteres). Sin ella la guardia sigue con origen, tamaño y tasa |
| `LIVEGUIDE_STUDIO_KEY` | Opcional | Solo gasta IA quien entra por `/vivo?llave=<valor>` |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | No | Tienen respaldo al proyecto `kvvpcgvcoheneqvcgtmf` (la clave anónima es pública por diseño) |

## Ajustes opcionales

| Variable | Por defecto | Para qué |
|---|---|---|
| `ANTHROPIC_MODEL_ARTISTA`, `ANTHROPIC_MODEL_DIRECTOR` | `claude-opus-5-5`, `claude-haiku-5-5` | Modelos de Claude |
| `ANTHROPIC_EFFORT_ARTISTA`, `ANTHROPIC_EFFORT_DIRECTOR`, `ANTHROPIC_SPEED_ARTISTA`, `ANTHROPIC_FALLBACKS` | `low`, `low`, `fast`, prendido | Velocidad y respaldo de Claude |
| `OPENAI_MODEL`, `OPENAI_MODEL_ARTISTA`, `OPENAI_REASONING_EFFORT*` | `gpt-5.4-mini` | Proveedor GPT |
| `OPENAI_IMAGE_MODEL`, `OPENAI_IMAGE_QUALITY` | `gpt-image-2.6-flare`, `medium` | Portadas de reels |
| `ELEVENLABS_STT_MODEL`, `ELEVENLABS_REALTIME_MODEL` | `scribe_v2`, `scribe_v2_realtime` | Modelos de ElevenLabs |
| `LIVEGUIDE_VOZ_TIEMPO_REAL=0` | prendido | Apaga ElevenLabs en vivo aunque haya clave |
| `LIVEGUIDE_IA_APAGADA=1` | apagado | Corte de emergencia: las rutas de IA responden 503 |
| `LIVEGUIDE_ALLOWED_ORIGINS` | — | Orígenes extra para `/api/*` |
| `LIVEGUIDE_RL_*` | ver `.env.example` | Límites por sesión (director, artista, portadas) |
| `NEXT_PUBLIC_TURN_URL` + `TURN_SECRET` o `TURN_USERNAME`/`TURN_CREDENTIAL`, `NEXT_PUBLIC_STUN_URL` | STUN de Google | Cámara del celular en redes restrictivas (red del evento) |
| `NEXT_PUBLIC_DEMO_OYENTE` | `auto` | Contenido de ejemplo en `/reels` y `/charlas` (`auto`, `nunca`, `siempre`) |

## Solo para desarrollo o pruebas (no cargar en producción)

`LIVEGUIDE_PORTADA_SIMULADA`, `ELEVENLABS_API_URL`, `ELEVENLABS_REALTIME_URL`, `WHISPER_CMD`, `WHISPER_MODEL`, `OPENAI_STT_MODEL`.

## Supabase (panel, no variables)

- Auth → Email: desactivar «Confirm email» para que las cuentas nuevas entren al instante.
- Migraciones: `supabase/migrations/` (aplicadas). Advisors de seguridad revisados el 13/12.
