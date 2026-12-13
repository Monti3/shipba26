# Arquitectura de LiveGuide

Estado: 13/12/2026. La base nueva vive en `src/core` y convive con el código actual (`src/lib`, `src/components`) hasta completar la migración del final de este documento.

## 1. Diagnóstico del código actual

Funciona y la demo sale, pero cada feature nueva cuesta más que la anterior. Los motivos, de más a menos grave:

| # | Problema | Dónde | Por qué duele |
|---|---|---|---|
| 1 | **El estado vive dos veces**: en `useState` y en una ref «fuente de verdad para callbacks» que se sincroniza a mano. | `Prototipo.tsx` (`lienzoRef`, `briefRef`, `modoRef`, `parcialesRef`), `PanelEnVivo.tsx` (10 refs) | Un render de atraso entre ref y estado; `pnpm lint` hoy falla con 4 errores (`react-hooks/refs`, memoización) justo en ese código. |
| 2 | **Las reglas de negocio están dentro de componentes**: la máquina de la slide rica (generar → probar → reintentar → fallo, versiones, vencimientos, mensajes del iframe) son `useCallback` circulares con `eslint-disable`. | `Prototipo.tsx` 110–203 | No se puede testear sin montar React, cámara y red. Cualquier cambio de UI puede romper el motor. |
| 3 | **Los módulos se hablan por callbacks pasados a mano**: `registrarCorte` guarda en una ref del padre una función del hijo para que el director corte reels; `director.reiniciar()` se llama dos veces al salir en vivo. | `Prototipo` ↔ `PanelEnVivo` | El orden de las llamadas es el contrato, y no está escrito en ningún lado. |
| 4 | **Contratos implícitos en los bordes**: el público recibe `payload as Instantanea` sin validar ni versión; `htmlBase(slide as unknown as Slide)`; `datos.lectura as Lectura` en el cliente; el token `id:rica:versión` se arma y se parte en lugares distintos. | `VistaPublico.tsx`, `director.ts`, `Prototipo.tsx`, `SlideNode.tsx` | Un cambio en el estudio rompe los celulares en silencio, en plena charla. |
| 5 | **Tipos duplicados o sin esquema**: `Slide` es un tipo a mano (sin Zod); `ReelVivo` / `ReelPublico`; el estado de conexión está declarado tres veces; `Modo` vive en `director.ts`. | `lienzo.ts`, `vivo.ts`, `publico.ts` | No hay un lugar donde mirar «qué es una slide». |
| 6 | **Infraestructura mezclada con decisiones**: `Director` decide cuándo leer *y* hace el `fetch`; `Emisor` transporta, guarda la foto, frena el envío *y* sube videos. | `director.ts`, `publico.ts` | Pasar a Claude Opus, a Scribe o a otro realtime obliga a tocar la lógica. |
| 7 | **Sin tests** fuera de `gestures`. | — | Cada arreglo en vivo es a ciegas. |
| 8 | **La charla solo existe en la pestaña del speaker**: si se recarga, se pierde todo; el que entra tarde depende de la foto en memoria del `Emisor`. Las URL `blob:` de los reels nunca se liberan. | `PanelEnVivo`, `publico.ts`, `vivo.ts` | Es el riesgo número uno para una charla larga. |

## 2. Arquitectura objetivo

Cuatro capas. Las dependencias van **siempre hacia abajo**; ESLint lo hace cumplir (`eslint.config.mjs`).

```
┌────────────────────────────────────────────────────────────────────┐
│ UI            src/app, src/components                              │
│               Dibuja y despacha. Sin reglas, sin fetch, sin refs   │
│               de estado. Lee con useStore(store, selector).        │
├────────────────────────────────────────────────────────────────────┤
│ Sesión        src/core/sesion, src/core/publico, src/core/store.ts │
│               Estado + reductor puro + efectos como datos.         │
│               El orquestador conecta el store con los puertos.     │
├──────────────────────────────┬─────────────────────────────────────┤
│ Puertos  src/core/puertos.ts │ Adaptadores  src/core/adaptadores   │
│ Lo que el core necesita del  │ Navegador, /api, Supabase,          │
│ mundo, en idioma del dominio │ MediaRecorder. Único lugar con red, │
│ (interfaces).                │ DOM o SDKs.                         │
├──────────────────────────────┴─────────────────────────────────────┤
│ Dominio       src/core/dominio                                     │
│               Contratos Zod (única fuente de verdad) y reglas      │
│               puras. Solo importa Zod.                             │
└────────────────────────────────────────────────────────────────────┘
```

### Límites de cada módulo

| Módulo | Es dueño de | No puede |
|---|---|---|
| `dominio/segmento` | `Segmento`, `Palabra`, cuándo cierra una frase | — |
| `dominio/lectura` | `Lectura` (lo ÚNICO que un motor le devuelve al core), umbrales de confianza | saber qué modelo la produjo |
| `dominio/slide` | `Slide` base + rica, estados y transiciones de la rica, token y avisos del iframe | saber cómo se dibuja |
| `dominio/lienzo` | `aplicarLectura`: qué le hace una lectura al tablero | tener efectos |
| `dominio/cadencia` | cuándo le toca leer al director y qué ventana manda | hacer el pedido |
| `dominio/reel` | `Reel` (datos, sin el video) | tocar `Blob` |
| `dominio/sesion` | `Sesion`, código de sala, `Charla` (documento publicable, versionado) | — |
| `dominio/presentacion` | modo presentación: mensajes estudio ↔ ventana de proyección, qué slide se proyecta (←/→), qué pantalla proponer | conocer ventanas ni pantallas reales |
| `dominio/protocolo` | eventos al público, versión, `aCable` / `deCable`, qué sale del estudio | conocer Supabase |
| `dominio/metricas` | latencias por etapa y su resumen | — |
| `store.ts` | cola de eventos, suscripción, efectos | conocer el dominio |
| `sesion/reducir` | TODA la coordinación: director, slide rica, reels | red, timers, `Date.now()` |
| `sesion/orquestador` | ejecutar efectos contra los puertos y publicar | decidir (si aparece un `if` de negocio, va al reductor) |
| `publico/reducir` | estado del celular | — |
| `adaptadores/*` | hablar con un servicio concreto | tener reglas de negocio |
| `react.ts` | `useStore` (`useSyncExternalStore` con selector) | — |

### Las tres ideas que sostienen todo

1. **Un solo estado, serializable.** `EstadoSesion` (`sesion/estado.ts`) tiene la charla entera: sesión, brief, tablero, voz, segmentos, director, reels, público, mediciones y registro. Sin `Blob`, streams ni funciones. Se puede guardar, mandar o volver a pasar.
2. **Eventos adentro, efectos afuera.** A la sesión le *pasan* cosas (`EventoSesion`: «llegó una frase», «el motor contestó», «el iframe avisó»). El reductor decide y devuelve estado nuevo más *efectos* como datos (`EfectoSesion`: «leer», «generar-rica», «cortar-reel»). Un bug se reproduce pasando la misma lista de eventos en un test.
3. **El mundo entra por puertos.** Voz, motor, canal, clips, grabador, reloj y azar son interfaces. Producción usa `puertosDelNavegador()`; los tests, `puertosFalsos()`. Cambiar de proveedor es escribir otro adaptador.

## 3. Una charla de punta a punta

```
micrófono ─► ReconocedorDeVoz ─► voz/parcial ────────────────► subtítulo ─► CanalEmisor ─► celular
                              └► voz/final ─► reductor
                                              │  cadencia: ¿toca leer? (5 s con frase cerrada, 8 s sí o sí)
                                              ▼
                                   efecto leer ─► MotorDeSlides.leer ─► LecturaSchema.parse
                                              ▼
                                   motor/lectura ─► aplicarLectura ─► slide base en el tablero ─► «lienzo» al público
                                              │                    └► idea nueva ─► efecto cortar-reel ─► GrabadorDeReels
                                              ▼ si la explicación se sostiene
                                   efecto generar-rica ─► MotorDeSlides.generarRica (streaming)
                                              ▼
                                   rica/generada (probando) ─► iframe aislado ─► postMessage «listo»
                                              ▼                               └► «error» o vencimiento ─► 1 reintento ─► base
                                   rica/lista ─► «lienzo» al público (recién ahora viaja el código)

grabador ─► reel/cortado ─► efecto subir-reel ─► AlmacenDeClips ─► reel/subido ─► «reel» al público
celular ─► CanalReceptor ─► deCable (valida y versiona) ─► reducirEspectador ─► VistaPublico
```

Tres relojes, no mezclarlos: **tiempo de charla** (`tMs`, ms desde el inicio; lo usan segmentos y slides), **reloj de pared** (`ahora`, lo pone el store; registro, mediciones, inicio y fin) y **versiones** (`rica.version`, `director.generacion`: descartan respuestas tardías sin depender del tiempo).

## 4. Cómo se usa el core

```tsx
// Una vez por pantalla del estudio (useState perezoso o un Context):
const sesion = crearSesionEnVivo(puertosDelNavegador({ stream: () => camara.current }));

// Leer: solo se redibuja si cambia lo elegido.
const slides = useStore(sesion.store, selCantidadSlides);
const sub = useStore(sesion.store, (e) => e.voz);

// Actuar: siempre por la sesión, nunca tocando estado.
const codigo = sesion.iniciar();          // abre sala, voz y grabación
window.addEventListener("message", (e) => sesion.mensajeDeSlide(e.data));
sesion.terminar();
sesion.destruir();                         // al desmontar
```

- Charla grabada (laboratorio): `sesion.recibirSegmento(seg)` y `sesion.finDeCharla()` en lugar del micrófono.
- Público: `crearStore(reducirEspectador, espectadorInicial())` + `crearCanalReceptorSupabase().conectar(codigo, …)`.
- Importar desde `@/core` (dominio, sesión, puertos), `@/core/adaptadores` (solo cliente) y `@/core/react`.
- Tests: `pnpm test:unit` (vitest, sin DOM). `pnpm test` sigue corriendo los de gestos; `pnpm test:todo` corre ambos.

## 5. Reglas para agregar features

**Dónde va cada cosa**

| Si lo nuevo es… | Va en… | Y además |
|---|---|---|
| Un dato que cruza un borde (red, disco, iframe, otro equipo) | esquema Zod en `dominio/`, tipo con `z.infer` | nunca un `type` a mano ni un `as` |
| Una regla («si pasa X, entonces Y») | función pura en `dominio/` o un `case` en `sesion/reducir.ts` | test que la nombre |
| Algo que le pasa a la sesión | un evento nuevo en `sesion/eventos.ts` | nombre en pasado: `reel/cortado` |
| Algo que hay que hacer afuera | un efecto nuevo + su `case` en el orquestador | el resultado vuelve como evento |
| Un servicio externo nuevo | interfaz en `puertos.ts` + archivo en `adaptadores/` + versión falsa en `pruebas/` | |
| Otro proveedor de algo que ya existe | solo otro adaptador | cero cambios en dominio y sesión |
| Un valor derivado para mostrar | selector en `sesion/proyecciones.ts` | no se guarda en el estado |
| Estado solo visual (pestaña abierta, hover, slide elegida) | `useState` en el componente | no entra al store |
| Algo nuevo para el celular | campo opcional en `dominio/protocolo.ts` | leé las reglas de versión en ese archivo |

**Reglas duras**

1. `dominio/` solo importa Zod. `sesion/`, `publico/`, `store.ts` y `puertos.ts` no importan React, Next, Supabase, `src/lib` ni adaptadores. ESLint lo corta.
2. Los componentes no hacen `fetch`, no crean `Emisor`, `Grabador` ni `Subtitulador`, y no guardan estado de la charla en refs. Las refs son para nodos del DOM y recursos del navegador (`MediaStream`, `<video>`).
3. Todo lo que entra de afuera se valida con su esquema *en el borde* (adaptador u orquestador). Adentro se confía en los tipos.
4. El reductor no llama a `Date.now()`, `Math.random()` ni `performance.now()`: el tiempo llega como `ahora` y lo aleatorio por el puerto `azar`.
5. Toda respuesta asíncrona lleva con qué descartarla si llega tarde (`version`, `generacion`).
6. Protocolo público: agregar campos opcionales es libre; quitar o cambiar significado sube `VERSION_PROTOCOLO` y `deCable` acepta las dos versiones mientras haya clientes viejos. Hay público con la página abierta durante un deploy.
7. Feature de dominio sin test no se integra. El test se escribe con eventos, como en `sesion/reducir.test.ts`.

**Ejemplos con lo que viene**

- *Carril rápido sin IA* (`src/lib/rapido`): es otra fuente de lecturas, no otro tablero. Puerto `CarrilRapido { leer(segmentos): Lectura | null }`, evento propio `rapido/lectura` que pasa por `aplicarLectura` **sin** tocar `director.enVuelo` (no reusar `motor/lectura`: liberaría la lectura en vuelo del director). La regla de quién gana cuando después llega la lectura de la IA es un `case` del reductor, con test.
- *Claude Opus*: cambia lo que hay detrás de `/api/decidir` y `/api/artista`. El contrato sigue siendo `LecturaSchema` y el stream de texto; `crearMotorHttp` no cambia. Si conviven dos modelos, se suma un valor a `MODOS` y su entrada en `motores`.
- *ElevenLabs Scribe* (hecho, 13/12): reglas en `dominio/scribe.ts` (URL, mensajes, frases con tiempos, reconexión) y `dominio/pcm.ts` (re-muestreo a 16 kHz); adaptador `adaptadores/voz-elevenlabs.ts` (`ConexionScribe` + captura); token en `/api/transcribir/token`. Hoy lo usa `src/lib/escucha.ts` como primer motor; para el puerto `ReconocedorDeVoz` falta pasarle el `MediaStream` (usa la pista del reel).
- *Guardar y publicar la charla (LG-29)*: hecho con el puerto `RepositorioDeCharlas`, el adaptador `charlas-supabase` y el `cronista` (`src/core/charlas`), que guarda slides y reels mientras la charla pasa. Contrato de datos, RLS y cuentas: `docs/datos.md`. Hasta el paso 6 de la migración lo alimenta `PanelEnVivo`; después, el orquestador.
- *reCamera (LG-33)*: otra implementación de `GrabadorDeReels`.
- *Modo presentación*: `P` en el estudio abre «¿Dónde presentamos?». Con Chrome o Edge (Windows y macOS) lista las pantallas (`adaptadores/pantallas.ts`, Window Management API) y abre `/vivo/presentacion` ya ubicada en la elegida; sin la API (Safari, Firefox) abre una ventana aparte y explica el atajo de cada sistema. Estudio y proyección se hablan por `BroadcastChannel` (`adaptadores/canal-presentacion.ts`) con los mensajes de `dominio/presentacion`, validados al llegar. La slide elegida con ←/→ es estado visual del estudio (`usePresentacion`), no entra al store.

**Video del reel (9:16 con subtítulos quemados)**

El reel no es la cámara cruda: es un canvas 9:16 que se graba con `captureStream` + el audio del micrófono.

- Reglas puras en `dominio/encuadre.ts` (recorte siguiendo la cara con zona muerta y paneo suave, tamaño de salida, formatos «camara» y «educativo», centrado de la slide) y `dominio/subtitulos-reel.ts` (troceo en fragmentos de 3–5 palabras, qué se ve en cada instante, línea de tiempo en vivo a partir de parciales y finales). Test: `dominio/reel-video.test.ts`.
- Navegador en `src/lib/reel`: `compositor.ts` (un canvas, un dibujo por cuadro de video), `caras.ts` (FaceDetector del navegador o MediaPipe local), `slides.ts` + `captura-iframe.ts` (la slide vive en un iframe aislado, así que se fotografía sola y manda cuadros por postMessage solo mientras se graba), `formato.ts` (formato elegido, guardado en el dispositivo).
- `Grabador` (`src/lib/vivo.ts`) sigue cortando por idea; ahora graba el canvas. El puerto `GrabadorDeReels` suma `parcial()` y el segmento en `anotar()`.
- Límite conocido: el reel se graba en una sola pasada en vivo, así que el subtítulo aparece cuando el texto existe. Con reconocimiento del navegador son ~300 ms; por servidor (celular) llega por tramos y va varios segundos atrás de la voz. La sincronía exacta pide una segunda pasada (re-quemar al cerrar) o parciales en tiempo real (Scribe).

## 6. Plan de migración

Cada paso compila, pasa `pnpm typecheck && pnpm test:unit` y se puede desplegar solo. No empezar un paso con el anterior a medias. **Aplicar después de integrar las ramas que hoy tocan `src/components` y `src/lib`.**

**Paso 0 · Integrar esta rama.** Solo agrega archivos (más `package.json`, lockfile y `eslint.config.mjs`). Correr `pnpm typecheck`: si falla en `src/core/adaptadores/compatibilidad.ts`, otra rama cambió un tipo de `src/lib`; llevar ese cambio al esquema del core. Si falla el test «decide igual que el motor actual», alguien cambió `aplicarLectura`: portar la diferencia a `src/core/dominio/lienzo.ts`.

**Paso 1 · Una sola definición de cada tipo.** `src/lib/segmento.ts`, `brief.ts`, `lienzo.ts` (tipos, `LecturaSchema`, `aplicarLectura`, `actualizarRica`, `lienzoVacio`) y los tipos de `publico.ts` pasan a reexportar de `@/core`. No cambia ningún import de componentes. Borrar `compatibilidad.ts` y el test de paridad. `Modo` se reexporta desde `director.ts`.

**Paso 2 · Público sobre el core** (el más chico y aislado; valida el protocolo en producción). En `VistaPublico.tsx`: los cinco `useState` de la charla y el `useEffect` del canal se reemplazan por un store con `reducirEspectador`, `crearCanalReceptorSupabase()` y `useStore`. `slideEnPantalla` reemplaza el cálculo de `idVista`. Sumar el aviso «recargá la página» para `desactualizado`. Desaparecen los `as` del payload.

**Paso 3 · El estudio emite con versión.** `Emisor.enviar` manda `aCable(evento)` (mismo nombre de evento, payload con `v: 1`). Los celulares del paso 2 ya lo entienden y los viejos ignoran el campo.

**Paso 4 · Proveedor de sesión.** Nuevo `src/components/estudio/SesionProvider.tsx`: crea `crearSesionEnVivo(puertosDelNavegador({ stream }))` una vez, lo expone por Context (`useSesion()`) y llama a `destruir()` al desmontar. Montarlo en `/vivo`. Todavía nadie lo usa.

**Paso 5 · El motor sale de `Prototipo`.** Borrar `Director`, `lanzarRica`, `fallarRica`, el listener de `message`, `lienzoRef`, `briefRef`, `modoRef`, `abortos`, `espera`, `parcialesRef` y los estados `lienzo`, `parciales`, `logs`, `ultima`, `latencias`. En su lugar: selectores con `useStore`, `sesion.mensajeDeSlide` en el listener, `sesion.fijarBrief/fijarModo/reiniciar`, y el `Reproductor` llama a `sesion.recibirSegmento` y `sesion.finDeCharla`. Puente temporal para no tocar todavía la captura: `PanelEnVivo` recibe `sesion` en lugar de `director` (cambia `director.recibir` por `sesion.recibirSegmento` y despacha `sesion/iniciada` / `sesion/terminada`), y el puerto `grabador` es un puente que llama a lo que registró `registrarCorte`.

**Paso 6 · La captura sale de `PanelEnVivo`.** `iniciar` y `terminar` pasan a ser `sesion.iniciar()` y `sesion.terminar()`. Se borran las refs `sub`, `grab`, `emisor`, `dejarDeAnunciar`, `ultimaFraseRef`, los estados `reels`, `parcial`, `ultimaFrase`, `codigo`, `conexion`, `enVivo`, el `useEffect` que emite el tablero, el puente del paso 5, `registrarCorte` y casi todas las props. Queda dueño solo de la cámara (dispositivos, vista previa, nivel del micrófono), que conviene sacar a un hook `useCamara()`.

**Paso 7 · Partir los componentes gigantes**, ya sin estado compartido que cuidar: `Prototipo` → `Estudio` (composición) + `Laboratorio` (audio grabado, transcribir, reproducción) + `Herramientas` (métricas y registro, leídos del store con `resumir`); `PanelEnVivo` → `Preparacion` + `EnVivo` + `ColumnaReels`.

**Paso 8 · Limpieza.** Borrar `src/lib/director.ts`. Mover lo que quede de `vivo.ts`, `publico.ts` y `artista.ts` adentro de sus adaptadores. Regla de ESLint para que `src/components` no importe `@/lib/{vivo,publico,director,artista}`. `pnpm lint` tiene que quedar en verde (casi todos los errores de hoy se van con el paso 5) y sumarse al chequeo previo a integrar.

**Después:** `AlmacenDeCharlas` (persistir y reanudar), carril rápido, Scribe, y liberar las URL `blob:` de los reels ya publicados.

## 7. Riesgos

- **Dos fuentes de verdad hasta el paso 1.** `src/core/dominio` y `src/lib` definen lo mismo. Dos alarmas lo vigilan (`compatibilidad.ts` en el typecheck, test de paridad en `test:unit`), pero solo sirven si se corren al integrar.
- **El orquestador y los adaptadores no se probaron contra servicios reales.** Los tests usan puertos de mentira; los adaptadores están tipados y envuelven código que ya anda, pero su primera prueba real es el paso 2 (público) y el paso 6 (captura). Probar en Chrome con cámara antes de una charla.
- **Diferencias chicas de comportamiento al migrar**: una lectura con forma inválida ahora se rechaza en el cliente y queda en el registro (antes entraba con `as`); si el navegador no tiene reconocimiento de voz, la sesión arranca igual y lo avisa como error de voz; el código parcial de la slide rica se vuelca cada 60 ms en lugar de por cuadro.
- **`voz-a-slide` es aproximada**: compara el reloj de pared con el tiempo de charla del reconocedor. Sirve para ver tendencia, no para afirmar un número en el pitch.
- **Memoria en charlas largas**: `segmentos` crece sin tope (hace falta para publicar la charla) y los videos de los reels quedan en memoria hasta `destruir()`. Para charlas de más de una hora hay que persistir por tramos.
- **Carril rápido**: si se integra reusando `motor/lectura` en vez de un evento propio, rompe la cadencia del director. Ver el ejemplo de la sección 5.
