# Escena viva · Integración para Claude

Integrá la rama codex/escena-viva en claude/busy-faraday-82q8p2 tras revisar los cambios que hayan entrado desde e1ec8be. La rama ya incluye la nueva mesa de pruebas de ese commit. No reemplaces los cambios posteriores de tus compañeros. No hace falta instalar dependencias nuevas, migrar tablas ni distribuir recursos del video.

## Activación y reversión

1. Con pnpm 10.33.1 usá pnpm install --frozen-lockfile y pnpm dev. Conservá la configuración de proveedores del estudio. El selector puede haber quedado en Simulado en localStorage (lg-modo). Elegí un proveedor disponible para probar la interpretación semántica.
2. Abrí /vivo?escena=1 en la pestaña del speaker. En la mesa (H) podés cargar audio primero y después JSON LG-26. El reproductor entrega cada segmento al llegar a su final. Con el micrófono normal pasá a Salir en vivo. El público entra por el QR habitual, sin cambiar la URL.
3. Para volver al motor anterior en la siguiente sesión entrá por /vivo sin parámetro. No recargues en medio de una charla. Simulado conserva su comportamiento clásico. El ensayo HTML externo usa órdenes manuales y no requiere claves.
4. Antes de activar por defecto probá en el equipo de presentación y al menos un celular real. Verificá que los modelos configurados por el equipo existan y acepten la salida estructurada. No hay resultados de proveedor real en este entorno.

## Recorrido del dato

El flujo activo sigue siendo PanelEnVivo → lib/director → /api/decidir → Prototipo. El flag incluye una foto validada en la lectura y selecciona el nuevo esquema en lib/ia y el calentamiento. El modelo sigue decidiendo cuándo hay idea nueva. En paralelo devuelve visual o null dentro del mismo JSON. Zod descarta la parte visual inválida sin perder el resto de una lectura válida. La API anterior funciona sin foto.

La orden cita evidencia de lo nuevo. El store puro de core/sesion/visual.ts asigna revisión, conserva fase, objeto, estado de canal y plano anterior. Una ampliación puede mover una pieza sin pedir HTML. La operación editorial nueva sigue siendo el único evento del director que corta la idea previa. Los reels siguen grabando la cámara. No se compone el escenario dentro de los videos.

- EscenarioVisual comparte Three entre planos físicos consecutivos, con coordenadas locales, instancias, cámara, mallas procedurales y un esquema Canvas 2D de respaldo. En movimiento reducido se dibujan estados estáticos. Un cambio a SVG o a slide clásica desmonta el mundo y libera recursos.
- MapaVivo compone SVG local a partir de 2–6 entidades y hasta 8 conexiones. Hay rutas, ciclos, ramas, convergencia, red dirigida y comparación de magnitudes no negativas en la misma unidad. Se reutilizan nombres como identidad. Los dibujos simbolizan relaciones. No se generan modelos anatómicos, maquinaria arbitraria ni simulaciones científicas exactas. Para casos sin relación representable siguen disponibles el boceto y el artista aislado, según elegibilidad clásica.
- Para ampliar cobertura agregá primero una relación reutilizable en core/dominio/visual.ts, lib/prompts.ts y MapaVivo. Para una geometría específica agregá una receta al módulo core/adaptadores/escena/motor.js y su actualización pura al reductor. Mantené orientación y cámara. Nunca inyectes código del modelo en el host.
- El emisor agrega visualV1 al lienzo público y a la foto de llegada. useCharla valida esa parte y descarta revisiones anteriores de la misma charla. VistaPublico muestra la escena al seguir el vivo y conserva navegación clásica para ideas anteriores. El reloj de fase se aproxima por Date.now, sin calibración entre dispositivos. No se sincroniza cada fotograma.

## Prueba real pendiente

Probá estas frases de a una y después repetilas en otro orden. Dejá unos segundos para cerrar cada frase. Usá también un tema desconocido sin brief anticipatorio.

| Caso | Entrada sugerida | Qué verificar |
|---|---|---|
| Salud | La sangre va del corazón a los pulmones y vuelve | Dos entidades y ciclo, sin recomendaciones añadidas |
| Finanzas | Antes compraba diez productos y ahora seis con el mismo dinero | Dos magnitudes y misma unidad. Corregir seis por ocho debe cambiar el segundo valor |
| Tecnología | El navegador pide datos al servidor y este consulta una base | Secuencia orientada. Evitar confundir servidor con microchip |
| Autoayuda | La señal inicia la rutina, la recompensa refuerza el ciclo | Tres etapas y retorno. Si el orador no menciona retorno, preferir ruta |
| Electrónica | El canal del transistor está abierto. Cerramos el paso. No lo abras. Ahora lo abrimos | Mismo canvas en las ampliaciones. No gastar en artista ni cortar reel por el cambio de compuerta |
| Mecánica | El disco mueve la biela y el pistón. Detenelo. Invertí el giro | Respetar longitud de biela y posición al pausar |

La inferencia no está garantizada. Un límite de una orden dominante por lectura puede perder cambios si el locutor se apura. Los números y etiquetas proceden de la interpretación del modelo. Validar especialmente salud y finanzas con una persona que conozca el contenido. La verificación textual de evidencia no sustituye la verificación de hechos.

## Verificación reproducible

- pnpm typecheck, pnpm lint:ci, pnpm test:todo, pnpm build y pnpm test:e2e. Playwright requiere Chromium. Las pruebas de navegador usan respuestas externas simuladas. Las de decidir-visual llaman al handler real sustituyendo únicamente proveedores. Las de visual y temas ejercitan la UI, el motor y los mensajes de sala. Los cambios en estudio.spec y publico.spec ajustan los selectores al diseño nuevo, incluyendo permisos automáticos, bandeja, confirmación de cierre y versión vertical.
- En /vivo?escena=1 medí la ejecución local con performance.getEntriesByType("mark").filter(m => m.name.startsWith("lg:")). Las marcas no contienen la transcripción. lg:lectura incluye recepción del último final, envío, seq, epoch y rev. lg:frame estima presentación con RAF. Emparejá únicamente revisiones que cambian y tengan un frame posterior. Una lectura sin cambio no exige un nuevo dibujo. El primer frame puede ser el comienzo de la transición. Para latencia real desde la voz, grabá audio y pantalla y anotá fin de evidencia y cambio visible.
- Medí p50/p95 y el total de acciones correctas, falladas, descartadas y tardías. Separá tiempo de ASR, espera, modelo y GPU. Hay una lectura en vuelo, vaciado tras 650 ms de silencio y separación de 2100 ms en el modo visual para respetar las 30 solicitudes por minuto por defecto. Si se configuró otra cuota, ajustá el presupuesto antes del evento.
- Faltan mediciones de hardware, dispositivos físicos, reconexión de una sala real, selección semántica a ciegas y costo. No presentes tiempos de Playwright bajo renderizado por software como latencia del vivo.
