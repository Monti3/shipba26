# Sistema visual · «Negro»

Decisión de Facu (13/12, la última): sin colores, sin ruido. Negro puro, blanco y gris, al estilo de
los sitios de infraestructura premium, con identidad propia. Todo vive en `src/app/globals.css`
(tokens, utilidades y clases) y `src/design/` (motivo, íconos).

## La idea en tres líneas

1. **Negro, blanco y gris.** Fondo `#000`, texto `#f4f4f4` / `#a0a0a0` / `#767676`. Nada de aura ni de lima, menta o cian en la interfaz.
2. **El color es contenido**: vive solo dentro de las slides generadas, y en el punto coral de «en vivo».
3. **Una sola luz por pantalla**: el motivo. Lo demás se ordena con líneas finas (`border-linea`) y aire.

## Fondo y motivo

| Qué | Cuándo |
| --- | --- |
| `bg-noche` (negro puro) | Siempre. Las secciones se separan con `border-linea`, las grillas con bordes de 1 px. |
| `<Motivo />` (`src/design/Motivo.tsx`) | El isotipo como objeto: disco negro con luz blanca detrás y el anillo punteado hecho vúmetro. `modo="voz"` (hero del inicio), `"espera"` (respira lento: espera del público), `"quieto"` (404). Uno por pantalla, nunca de adorno repetido. |
| `Ambiente` / `Aura` (`src/design/aura`) | Ya no se usan en la interfaz. |

Títulos grandes: Geologica 300 con `tracking-[-0.05em]`; títulos de sección: 200. Botones del hero:
píldora blanca (`boton-primario`) + píldora negra con borde (`boton`).

## Superficies

| Clase | Qué es | Cuándo |
| --- | --- | --- |
| `glass` | Blanco 7 %, blur 22 px, borde blanco 16 %, brillo interior | Solo sobre video o slide oscura. Nunca sobre negro liso |
| `glass-oscuro` | Noche 50 %, blur 26 px | Lo mismo, cuando lo de atrás puede ser claro o pasa contenido por debajo (barra fija, controles sobre un video o una slide) |
| `plano` | `noche-2` con borde fino | Sobre negro liso. Reemplaza al cristal donde no hay nada vivo detrás |

Radios: barras y botones `rounded-full`; paneles 28–32 px; superficies planas 20 px.
Dentro de un panel de cristal los controles son planos (`bg-white/10`, `boton-primario`), no otro cristal.

## Acciones

| Clase | Qué es | Cuándo |
| --- | --- | --- |
| `boton-primario` | Blanco sólido, texto noche, 500 | La acción principal. Una por pantalla |
| `boton` | Negro con borde gris | Secundaria sobre negro o `plano`. Con `aria-pressed="true"` queda llena (selector) |
| `boton-cristal` | Cristal claro | Secundaria suelta sobre video o slide |
| `boton-fantasma` | Solo texto gris | Terciaria («Volver», «Cancelar») |

Tamaños: `boton-ch` (36 px), sin sufijo (44 px), `boton-g` (56 px). `boton-icono` lo hace redondo
(el «+» del mockup: `boton-primario boton-icono`). Estados incluidos: hover, active, `:disabled`
/ `aria-disabled`, y el foco global (anillo blanco de 2 px).

## Formularios

- `campo`: input, select o textarea de cristal. Foco = borde blanco. `aria-invalid` = borde coral.
- `check`: `<input type="checkbox" class="check">`. Marcado = blanco con tilde noche.
- `hecho`: marca de paso cumplido que no es un input: `<span class="hecho" data-ok>`.
- `interruptor`: `<input type="checkbox" role="switch" class="interruptor">`.
- `rango`: `<input type="range" class="rango" style="--lleno: 40%">`.

## Datos y estado

- `dato`: Martian Mono 11 px en mayúsculas. Para datos de máquina, nunca para frases.
- `chip`: etiqueta chica con borde; llena con `aria-pressed`, `aria-current` o `data-activo`.
- `medidor`: barra de nivel o progreso, blanca: `<div class="medidor" style="--valor: .6">`.
- `punto-vivo`: el punto coral. Solo si de verdad hay algo en vivo. `data-late` lo hace latir.
- `punto`: el mismo punto en blanco (esperando, novedad); `data-apagado` lo deja gris.
- `enfasis`: Geologica 500 dentro de un título 200. Es la única forma de destacar: sin color.
- `subrayado`: la palabra clave de un subtítulo (500 + raya blanca).

## Generado por IA

- Ícono `<Generado />` de `src/design/icons.tsx`, en `text-tinta` o `text-tinta-2`.
  Mientras genera: `className="generando"` (gira lento).
- `anillo-ia`: borde punteado blanco para marcar un bloque generado.
- Nunca el destello ✨ ni un color propio para «IA».

## Qué no hacer

- `bg-lima`, `text-lima`, `text-menta`, `border-lima`… en interfaz. Esos tokens quedan en el tema
  solo para contenido (slides, piezas del carril rápido, aura).
- Cristal sobre negro liso, o un cristal dentro de otro.
- Verde para «ok» o «listo»: es blanco (`hecho`, `check`, `medidor`).
- Degradados decorativos, palabras pintadas en títulos, tarjetas dentro de tarjetas.
