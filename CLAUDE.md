# LiveGuide · Ship BA 2026

## Cómo trabajar con Facu (obligatorio)

- **Respondé siempre en español, conciso.** Sin relleno ni repeticiones.
- **No seas literal.** Lo que dice Facu es dirección, no especificación: interpretá la intención, no las palabras exactas.
- **Criterio propio y proactividad.** En cada tarea complementá, sumá ideas y detectá riesgos. Si algo no tiene sentido, decilo con el motivo y una alternativa.
- **Libertad creativa.** Tomá decisiones de diseño y técnica razonables sin pedir permiso para cada detalle; consultá solo lo que cambia el rumbo.
- **Objetivo:** impresionar al jurado de Ship BA. Prioridad absoluta a lo que se ve en la demo y en el pitch de 1:30.

## Proyecto

- Gestión en Telar, proyecto **LG**, tablero **«Ship BA»**. Empezá por **LG-23**.
- Idea: mientras alguien da una charla, LiveGuide genera slides interactivas en vivo (HTML/CSS/JS, 2D y 3D, en iframe aislado) a partir de la idea que se explica (nunca por palabras clave), corta reels automáticos y publica la charla para que se consuma y se comparta.
- Frentes: Juan · motor de slides + subtítulos (LG-27) · Facu · UX/UI celular y PC (LG-42) + plataforma Supabase/QR/deploy/publicación (LG-29) · Tomás · reels (LG-28) · Mateo · reCamera (LG-33).
- Ideas nuevas: tarjeta tipo *idea* en la lista «Brainstorming»; Facu aprueba.
- Rama de trabajo `claude/busy-faraday-82q8p2`; `main` es lo que se despliega (Vercel). Deploy: https://liveguide-seven.vercel.app

## Qué existe hoy (rutas)

| Ruta | Para quién | Qué es |
|---|---|---|
| `/` | todos | Inicio negro con la «línea de voz» y la demo real del motor |
| `/vivo` | speaker | Estudio: preparación → en vivo (Tablero total) → cierre. Mesa de pruebas con **H** |
| `/vivo?motor=v2` | speaker | Motor V2 · Ensayo (escena viva 3D/SVG, YouTube por pestaña, A/B con V1). Ver `docs/motor-v2.md` |
| `/vivo?escena=1` | dev | Escena viva de Codex (pruebas) |
| `/vivo/qr` | proyector | QR público de la charla |
| `/s/[codigo]` | público | Vista en vivo del celular (slide de alto fijo, navegación, subtítulos, Me perdí, reels) |
| `/camara/[token]` | speaker | Celular como cámara de la PC (QR privado, WebRTC) |
| `/entrar` | todos | Cuenta (mail o solo usuario → `@liveguide.test`) y contraseña |
| `/mis-charlas`, `/mis-charlas/[id]` | speaker | Revisar slides, aprobar reels y publicar |
| `/reels`, `/reels/[id]` | oyente | Feed vertical de reels publicados |
| `/charlas`, `/c/[id]` | oyente | Charlas publicadas con sus slides |
| `/rapido` | dev | Carril rápido sin IA (piezas por temática) |
| `/diagnostico` | dev | Errores y latencias del navegador |

**Motores:** en la preparación del estudio se elige V1 (estable) o V2 (ensayo). En la mesa de pruebas se elige el proveedor: **Claude** (decide Haiku 5.5 · dibuja Opus 5.5, por defecto), GPT o Simulado.

**Cuentas de prueba (base real):** `usuariotest` / `usuariotest` (oyente) y `speackertest` / `speackertest` (speaker). Por dentro son `<usuario>@liveguide.test`.

## Arquitectura (obligatorio leer antes de tocar el motor o el vivo)

- `docs/arquitectura.md`: capas, límites, reglas para agregar features y plan de migración.
- `docs/datos.md`: tablas, RLS, Storage, cuentas (Supabase Auth) y publicación. Contrato entre el estudio y la app del oyente.
- `docs/flujos.md` (pantallas), `docs/tiempo-real.md` (protocolo estudio ↔ celulares), `docs/motor-v2.md`, `docs/escena-viva.md`, `docs/sistema-visual.md`, `docs/entorno.md` (variables).
- Lo nuevo de dominio va en `src/core` (contratos Zod, reductor de la sesión, puertos y adaptadores), con test (`pnpm test:unit`). No sumar estado de la charla en refs de componentes.
- Base de datos: migraciones en `supabase/migrations/` (**ya aplicadas** al proyecto `kvvpcgvcoheneqvcgtmf`, São Paulo). Cambios nuevos: migración nueva e idempotente, nunca editar una aplicada.

## Pruebas

`pnpm typecheck` · `pnpm test:todo` (unitarias + gestos + QR) · `pnpm lint:ci` · `pnpm build` · `pnpm test:e2e` (Playwright; los bordes externos —IA, Supabase, ElevenLabs— van simulados). El build usa mucha memoria: no lo corras en paralelo con otros.

## Stack

Next.js 16 (cacheComponents) · TypeScript · Tailwind v4 · Motion · three.js (en el kit del iframe) · Supabase (Auth, Postgres, Realtime, Storage) · Zod · Claude (Haiku 5.5 + Opus 5.5) · OpenAI (respaldo, Whisper e imágenes de portada) · ElevenLabs Scribe v2 Realtime · WebRTC · Vercel.

## Identidad visual (13/12, vigente)

- **Interfaz monocroma sobre negro:** sin colores, sin ruido, limpio y prolijo, estilo sitio de infraestructura premium (negro puro, tipografía grande, botón píldora blanco + secundario con borde) **sin copiar ninguno**: hay jueces de Vercel. Nada de aura de color, objeto central con halo ni composición simétrica tipo vercel.com.
- El color vive solo dentro de las slides generadas y en el punto coral #FF4D6D de «en vivo». Anillo punteado = «generado por IA» (nunca ✨), en blanco/gris.
- Texto #F4F4F4 / #A0A0A0 / #767676 sobre #000. Tipografía: Geologica (200–300 títulos, 500 énfasis) + Martian Mono chica para datos.
- Cristal solo donde hay contenido vivo detrás (slide, video); nunca cristal sobre cristal. Superficies planas negras con borde fino gris.
- Íconos: `src/design/icons.tsx` (grilla 24, trazo 1,5). Clases del sistema: `docs/sistema-visual.md`.
- Anti-slop: nada de degradados decorativos, palabras sueltas pintadas en títulos, filas de métricas de relleno ni tarjetas dentro de tarjetas.
- La paleta «Ácido» (lima, menta, cian) queda solo como paleta de contenido de las slides.
