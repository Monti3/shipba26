# Sistema visual · «Cristal»

Referencia exacta: `docs/referencias/E-Cristal.dc.html` (el teléfono del mockup). Todo vive en
`src/app/globals.css` (tokens, utilidades y clases) y `src/design/` (aura, ambiente, íconos).

## La idea en tres líneas

1. **Interfaz monocroma**: cristal, blanco, negro y gris. Nada de lima, menta ni cian en controles.
2. **El color es contenido**: aura, slides, video. Y un solo acento de interfaz: el punto coral de «en vivo».
3. **Cristal solo sobre algo vivo** y un solo nivel: nunca cristal sobre cristal.

## Fondo

| Qué | Cuándo |
| --- | --- |
| `<Ambiente />` (`src/design/aura/Ambiente.tsx`) | El fondo vivo de una pantalla o de un hero. Aura honda (islas de luz sobre negro) con velo. `fija` para pantallas de una vista; `fundir` para empalmar con el negro de abajo; `velo` 0–1 si el texto va directo encima. El padre va `relative`, el contenido también. |
| `<Aura />` | Solo como contenido (miniaturas, portada de una charla). Para fondo de interfaz usá `Ambiente`. |
| `bg-noche` liso | Páginas largas de lectura (el resto del inicio, diagnóstico). Ahí no hay cristal. |

La paleta del ambiente se cambia en un solo lugar: `PALETA_AMBIENTE` en `Ambiente.tsx`.

## Superficies

| Clase | Qué es | Cuándo |
| --- | --- | --- |
| `glass` | Blanco 7 %, blur 22 px, borde blanco 16 %, brillo interior | Paneles y barras sobre `Ambiente`, video o slide oscura |
| `glass-oscuro` | Noche 50 %, blur 26 px | Lo mismo, cuando lo de atrás puede ser claro o pasa contenido por debajo (barra fija, controles sobre un video o una slide) |
| `plano` | `noche-2` con borde fino | Sobre negro liso. Reemplaza al cristal donde no hay nada vivo detrás |

Radios: barras y botones `rounded-full`; paneles 28–32 px; superficies planas 20 px.
Dentro de un panel de cristal los controles son planos (`bg-white/10`, `boton-primario`), no otro cristal.

## Acciones

| Clase | Qué es | Cuándo |
| --- | --- | --- |
| `boton-primario` | Blanco sólido, texto noche, 500 | La acción principal. Una por pantalla |
| `boton` | Blanco 5 % con borde fino | Secundaria sobre negro o `plano`. Con `aria-pressed="true"` queda llena (selector) |
| `boton-cristal` | Cristal claro | Secundaria suelta sobre aura, video o slide |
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
