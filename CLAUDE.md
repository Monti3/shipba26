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

## Arquitectura (obligatorio leer antes de tocar el motor o el vivo)

- `docs/arquitectura.md`: capas, límites, reglas para agregar features y plan de migración.
- `docs/datos.md`: tablas, RLS, Storage, cuentas (Supabase Auth) y publicación. Es el contrato entre el estudio y la app del oyente.
- Lo nuevo de dominio va en `src/core` (contratos Zod, reductor de la sesión, puertos y adaptadores), con test (`pnpm test:unit`). No sumar estado de la charla en refs de componentes.

## Stack

Next.js · TypeScript · Tailwind · Motion · three.js (en el kit del iframe) · Supabase · Zod · ElevenLabs Scribe v2 Realtime · GPT · Vercel.

## Identidad visual (dirección E · Cristal, paleta Ácido, 13/12)

- Fondo noche #05060A · texto #F3F6F8 / #A3ACBA / #6B7484.
- Aura «Ácido» (ya no se usa en la interfaz; queda solo como paleta de contenido): lima #D4FF3A · menta #2EFFB0 · cian #00B2FF · hondo #062A4F. Es un degradado vivo en WebGL (`src/design/aura`), no manchas sobre negro.
- **Interfaz monocroma sobre negro (decisión de Facu, 13/12, la última):** sin colores, sin ruido, limpio y prolijo, al estilo de los sitios de infraestructura premium (negro puro, tipografía grande, botón píldora blanco + secundario con borde, un único motivo central iluminado en blanco), sin copiar ninguno: hay jueces de Vercel. Nada de aura de color en la interfaz. Cristal solo donde hay contenido vivo detrás (slide, video). El color vive solo dentro de las slides generadas y en el punto coral #FF4D6D de «en vivo». Anillo punteado = «generado por IA» (nunca ✨), en blanco/gris.
- Tipografía: Geologica (200 títulos, 500 énfasis) + Martian Mono chica para datos.
- Cristal solo sobre algo vivo (aura, video, slide); nunca cristal sobre cristal. Texto sobre aura clara: `glass-oscuro`.
- Íconos: `src/design/icons.tsx` (grilla 24, trazo 1,5).
- Anti-slop: nada de degradados decorativos, palabras sueltas pintadas en títulos, filas de métricas de relleno ni tarjetas dentro de tarjetas.
