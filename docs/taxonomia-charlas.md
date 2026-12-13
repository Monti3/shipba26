# Taxonomía de charlas y catálogo del carril rápido

> Para quien programe las piezas del **carril rápido** (sin IA, < 1 s). El carril rico (Claude, ~5 s) se ocupa de la idea; este carril se ocupa del **dato concreto que se acaba de decir**. Si una frase no trae un dato concreto, el carril rápido calla.
>
> Las frases de ejemplo son **habla ilustrativa** (cómo lo diría alguien), no estadísticas. Sirven tal cual como casos de prueba.

Índice: [0. Principios](#0-principios-del-carril-rápido) · [1. Estilos](#1-estilos-de-charla) · [2–3. Temáticas y datos](#2-3-temáticas-tipos-de-dato-y-frases) · [4. Normalizador del habla](#4-normalizador-del-habla-es-ar) · [5. Catálogo de piezas](#5-catálogo-de-piezas-visuales) · [6. Tabla y plan](#6-tabla-pieza--temáticas-prioridad-y-plan-de-2-horas)

---

## 0. Principios del carril rápido

1. **Dato o nada.** Dispara solo con una entidad concreta y anclada: número + unidad/objeto, año, lugar con nombre, lista con ≥ 2 ítems. Nunca por una palabra suelta del tema («inflación», «IA»).
2. **Primero normalizar, después detectar.** Un único normalizador convierte el habla en tokens tipados (`NUM`, `PCT`, `MONEY`, `YEAR`, `DATE`, `DUR`, `UNIT`, `PLACE`, `ORD`, `FACTOR`, `FRAC`, `APPROX`). Las piezas leen tokens, no texto crudo (ver §4).
3. **Parciales vs. finales.** Sobre el parcial de Scribe se puede *pre-armar* (fantasma al 30 % de opacidad); se *confirma* solo con el segmento final o con 600–800 ms de estabilidad. Evita el parpadeo.
4. **Una pieza por idea, que crece.** Si llega un dato del mismo tipo y el mismo tema dentro de ~20 s, se **suma** a la pieza viva (otra barra, otro hito, otro marcador) en vez de crear otra.
5. **El habla se corrige.** «Perdón», «no, mejor dicho», «digo», «bah», «en realidad», «corrijo» → reemplaza el último valor del mismo tipo con animación de tachado→nuevo valor (no se borra en seco: el cambio es parte del show).
6. **Respetar la duda.** «Casi», «más o menos», «unos», «alrededor de», «y pico», «largo» → la pieza muestra `~` o «casi» y nunca afirma precisión que el orador no dio.
7. **No dibujar lo negado ni lo hipotético.** «No son 30», «si fueran 100», «imaginate un millón» → no dispara (o dispara en estilo «hipótesis», P2).
8. **Prioridad de arbitraje** cuando una frase califica para varias piezas (de más específica a más genérica): Embudo › Mercado › Variación › Comparación › Proporción › Medidor/Rango › Equivalencia › Lista de cantidades › Línea de tiempo › Globo › Pasos › Cifra grande.

---

## 1. Estilos de charla

| Estilo | Estructura típica | Momentos visuales (qué aparece) | Piezas que más trabajan |
|---|---|---|---|
| **Pitch de startup** | Problema → tamaño del dolor → solución → demo → mercado → modelo de negocio → tracción → competencia → equipo → pedido | Cifra del dolor, TAM/SAM/SOM, curva de tracción «de X a Y», embudo, precio, «somos 4», monto que piden | Cifra/Monto, Mercado, Variación, Embudo, Versus, Comparación |
| **Clase / explicación técnica** | Pregunta disparadora → concepto → ejemplo → pasos → caso borde → resumen | Pasos numerados, fórmula, unidades, partes de algo, orden de magnitud | Pasos, Ecuación, Cifra, Equivalencia, Medidor |
| **TED / motivacional** | Anécdota → giro → idea central → evidencia → llamado a la acción | Un año, un lugar, una cifra que impacta, «uno de cada cuatro», cita | Cifra, Proporción, Globo, Línea de tiempo, Cita |
| **Presentación personal** | Quién soy → de dónde vengo → recorrido → qué hago hoy → qué busco | Ciudades vividas, años de carrera, empresas, «hace 10 años» | Globo (ruta), Línea de tiempo, Cifra |
| **Demo de producto** | Contexto → «miren esto» → flujo paso a paso → resultado → números de performance | Pasos del flujo, «de 10 minutos a 30 segundos», precio por plan | Pasos, Variación, Monto, Comparación |
| **Conferencia científica** | Antecedentes → hipótesis → método → resultados → discusión → límites | Muestra «n=», porcentajes, rangos, antes/después, unidades raras | Proporción, Rango, Variación, Cifra, Comparación |
| **Keynote corporativa** | Visión → hitos del año → números → lanzamientos → futuro | Récords, crecimiento %, países donde operan, timeline de lanzamientos | Variación, Globo, Línea de tiempo, Ranking |
| **Rendición de resultados (trimestre/gestión)** | Objetivos → resultados vs. meta → por área → desvíos → próximos pasos | Meta vs. real, % de cumplimiento, comparación por área, presupuesto | Medidor (meta), Comparación, Variación, Monto |
| **Taller práctico** | Materiales → pasos → errores comunes → práctica → cierre | Lista de materiales con cantidades, tiempos, temperaturas, pasos | Lista de cantidades, Pasos, Cifra (tiempo/temp.) |
| **Debate / panel** | Pregunta del moderador → posiciones → réplicas → cierre | Postura A vs. B, cifras en disputa, correcciones al aire, encuestas | Versus, Comparación, Pregunta al público |
| **Storytelling / crónica** | Situación → conflicto → viaje → clímax → transformación | Lugares en orden, fechas, duración, personas | Globo (ruta), Línea de tiempo, Cifra (duración) |
| **Charla divulgativa** | Pregunta curiosa → escala → comparaciones cotidianas → dato sorpresa | «Es como X canchas de fútbol», órdenes de magnitud, récords | Equivalencia, Cifra, Ranking, Medidor |
| **Clase de historia / política** | Contexto → causas → hechos en orden → consecuencias | Años, lugares, personas, cifras de población/votos | Línea de tiempo, Globo, Comparación, Proporción |
| **Webinar comercial / ventas** | Dolor → producto → casos → precios → objeciones → oferta | Planes y precios, ahorro %, ROI, logos de clientes | Monto, Variación, Comparación, Versus |
| **Charla médica / de salud** | Qué es → síntomas → factores de riesgo → tratamiento → prevención | Rangos normales, dosis, «uno de cada», etapas | Rango/Medidor, Proporción, Pasos, Cifra |
| **Sermón / discurso / brindis** | Apertura → anécdota → valores → cierre | Fecha, años juntos, cita | Línea de tiempo, Cita, Cifra |

**Lectura:** cifra + variación + comparación + proporción aparecen en casi todos los estilos; globo y línea de tiempo dominan lo narrativo; pasos domina lo explicativo. El pitch (el formato del jurado de Ship BA) es el que más piezas pide en 90 s.

---

## 2-3. Temáticas, tipos de dato y frases

Formato: **datos** que aparecen · frases habladas · piezas.

### 1. Tecnología / software
- **Datos:** usuarios, latencia (ms), uptime (%), versiones, años de lanzamiento, tamaño (GB/TB), costos de nube, pasos de un flujo, comparación de herramientas.
- «Bajamos la latencia de doscientos milisegundos a menos de cincuenta.»
- «Hoy tenemos un millón y medio de usuarios activos por mes.»
- «Esto corre en noventa y nueve coma nueve por ciento del tiempo.»
- «Primero hacés el login, después elegís el proyecto y al final le das a publicar.»
- «React salió en el dos mil trece, Next un par de años después.»
- **Piezas:** Variación, Cifra, Proporción, Pasos, Línea de tiempo.

### 2. Inteligencia artificial
- **Datos:** parámetros (miles de millones), tokens, precisión (%), costo por consulta, velocidad (x veces), años de hitos, benchmarks/rankings.
- «Un modelo de setenta mil millones de parámetros.»
- «Acierta casi nueve de cada diez veces.»
- «Es diez veces más barato que hace un año.»
- «En el dos mil diecisiete sale el paper de los transformers, en el veintidós ChatGPT.»
- «Quedó tercero en el ranking, atrás de los dos grandes.»
- **Piezas:** Cifra, Proporción, Variación (factor), Línea de tiempo, Ranking.

### 3. Startups / emprendimiento (pitch)
- **Datos:** TAM/SAM/SOM, ronda (USD), valuación, MRR/ARR, crecimiento mensual %, churn, CAC/LTV, embudo, equipo, países.
- «El mercado es de veinte mil millones de dólares, y nosotros apuntamos a un nicho de quinientos palos.»
- «Crecemos un quince por ciento mes a mes.»
- «De mil personas que entran, cien se registran y diez terminan pagando.»
- «Estamos levantando medio millón de dólares.»
- «Arrancamos en Argentina y ya estamos en Chile y México.»
- **Piezas:** Mercado, Embudo, Monto, Variación, Globo.

### 4. Finanzas personales / inversiones
- **Datos:** montos (pesos, dólares, «lucas», «palos»), tasas (% anual/mensual), plazos, rendimiento, interés compuesto, comparación de instrumentos.
- «Si ponés diez lucas por mes durante cinco años…»
- «El plazo fijo te da un tres por ciento mensual, el fondo un poquito más.»
- «En diez años esa plata se duplica.»
- «Un cuarto en bonos, la mitad en acciones y el resto en efectivo.»
- **Piezas:** Monto, Variación, Proporción (reparto), Comparación, Serie.

### 5. Economía / macro
- **Datos:** inflación (% mensual/anual), PBI, tipo de cambio, desempleo, pobreza (%), series por año, comparación entre países.
- «La inflación de octubre fue de dos coma siete por ciento.»
- «El dólar pasó de mil a mil cuatrocientos en un año.»
- «Casi cuatro de cada diez chicos están bajo la línea de pobreza.»
- «En el noventa y nueve, en el dos mil uno y en el dos mil dos todo se cae.»
- «Brasil crece el doble que nosotros.»
- **Piezas:** Proporción, Variación, Serie, Comparación, Globo.

### 6. Cripto / blockchain
- **Datos:** precio (USD), market cap, % de suba/baja, bloques, comisiones, años (halving), ranking de monedas.
- «Bitcoin pasó de veinte mil a cien mil dólares.»
- «Se cayó un treinta por ciento en una semana.»
- «Cada cuatro años hay un halving: veinte, veinticuatro, veintiocho.»
- «Ethereum es la segunda por capitalización.»
- **Piezas:** Variación, Monto, Línea de tiempo, Ranking.

### 7. Marketing / growth
- **Datos:** CTR (%), conversión, alcance, seguidores, CAC, embudo, A/B, segmentos (%).
- «La campaña llegó a dos millones de personas.»
- «El A tuvo un tres por ciento de conversión y el B un cinco.»
- «El setenta por ciento del tráfico viene del celular.»
- «Pasamos de cinco mil a cincuenta mil seguidores en seis meses.»
- **Piezas:** Comparación, Proporción, Variación, Embudo, Cifra.

### 8. Ventas / negocios
- **Datos:** facturación, metas vs. real, ticket promedio, clientes, ranking de vendedores, regiones, % de cumplimiento.
- «Facturamos tres palos y medio, la meta era cuatro.»
- «Cumplimos el ochenta y siete por ciento del objetivo.»
- «El norte vendió el doble que el sur.»
- «Nuestro mejor cliente es el diez por ciento de la facturación.»
- **Piezas:** Medidor (meta), Monto, Comparación, Proporción, Ranking.

### 9. Salud / medicina
- **Datos:** dosis (mg, ml), rangos normales (presión, glucemia), prevalencia («uno de cada»), etapas, tiempos de tratamiento, temperatura corporal, partes del cuerpo.
- «La presión normal está en doce ocho, más o menos.»
- «Uno de cada diez adultos tiene diabetes.» (ilustrativa)
- «Tomás quinientos miligramos cada ocho horas, durante siete días.»
- «Con más de treinta y ocho de fiebre, consultá.»
- «Son tres etapas: diagnóstico, tratamiento y seguimiento.»
- **Piezas:** Rango/Medidor, Proporción, Cifra, Pasos.

### 10. Nutrición / fitness
- **Datos:** calorías, gramos de macro, kilos, repeticiones/series, tiempos, frecuencia cardíaca, distancias, porcentajes de grasa.
- «Una banana tiene más o menos cien calorías.»
- «Tres series de doce repeticiones.»
- «Bajé ocho kilos en cuatro meses.»
- «Corré a ciento cuarenta pulsaciones, no más.»
- **Piezas:** Cifra, Lista de cantidades, Variación, Medidor.

### 11. Psicología / bienestar
- **Datos:** porcentajes de población, horas de sueño, escalas (del 1 al 10), etapas, tiempos de hábito, estudios con «n».
- «Dormimos en promedio seis horas, y deberíamos dormir ocho.»
- «Del uno al diez, ¿cuánto estrés sentís hoy?»
- «Hacen falta unos dos meses para formar un hábito.» (ilustrativa)
- «Las cinco etapas del duelo: negación, ira, negociación, depresión y aceptación.»
- **Piezas:** Comparación, Pregunta al público, Medidor (escala), Pasos.

### 12. Deporte
- **Datos:** resultados (3 a 1), tiempos (récords), distancias, velocidades (km/h), rankings/posiciones, años de campeonatos, sedes, porcentajes de posesión.
- «Ganamos tres a cero en la final.»
- «Corrió los cien metros en nueve coma cincuenta y ocho.»
- «Argentina salió campeón en el setenta y ocho, en el ochenta y seis y en el dos mil veintidós.»
- «El saque fue a doscientos veinte kilómetros por hora.»
- «Terminó segundo en la general.»
- **Piezas:** Marcador, Línea de tiempo, Cifra, Ranking, Globo.

### 13. Historia
- **Datos:** años, siglos, períodos (de X a Y), lugares, personas, duraciones, cifras de población/bajas, causas en orden.
- «En mil ochocientos diez, la Revolución de Mayo.»
- «La guerra duró seis años, del treinta y nueve al cuarenta y cinco.»
- «En el siglo quince los portugueses llegan a la India.»
- «Roma llegó a tener un millón de habitantes.»
- **Piezas:** Línea de tiempo (con rangos), Globo, Cifra.

### 14. Ciencia (física, química, biología)
- **Datos:** constantes y magnitudes con unidad, órdenes de magnitud, ecuaciones simples, temperaturas, pH, partes de una célula, procesos.
- «La luz va a trescientos mil kilómetros por segundo.»
- «E igual a eme ce al cuadrado.»
- «El agua hierve a cien grados al nivel del mar.»
- «Una célula mide unos diez micrones, cien veces más chica que un milímetro.»
- «El pH del limón es dos, el del agua siete.»
- **Piezas:** Cifra, Ecuación, Medidor (pH/temp), Equivalencia.

### 15. Espacio / astronomía
- **Datos:** distancias (km, años luz, UA), tamaños relativos, años de misiones, temperaturas extremas, velocidades, ranking de planetas.
- «La Luna está a casi cuatrocientos mil kilómetros.»
- «Júpiter es tan grande que entran mil trescientas Tierras.»
- «En el sesenta y nueve llegamos a la Luna.»
- «En Venus hace cuatrocientos sesenta grados.»
- **Piezas:** Equivalencia, Cifra, Línea de tiempo, Medidor.

### 16. Clima / ambiente
- **Datos:** grados de aumento, ppm de CO₂, % de emisiones por sector, años meta (2030, 2050), hectáreas, nivel del mar (cm), lugares afectados.
- «Ya estamos un grado y medio arriba de la era preindustrial.»
- «El transporte es casi un cuarto de las emisiones.»
- «Para el dos mil cincuenta tenemos que llegar a cero neto.»
- «Se quemaron cien mil hectáreas en Corrientes.»
- **Piezas:** Medidor (umbral), Proporción, Línea de tiempo, Globo, Equivalencia.

### 17. Energía
- **Datos:** MW/GW, kWh, precio por kWh, matriz energética (%), eficiencia, años, lugares (parques, Vaca Muerta).
- «El parque eólico tiene cien megavatios, alcanza para cien mil casas.»
- «El sesenta por ciento de la matriz todavía es gas.»
- «Vaca Muerta producía la mitad hace cinco años.»
- «Un panel rinde un veinte por ciento.»
- **Piezas:** Proporción (matriz), Equivalencia, Cifra, Globo, Variación.

### 18. Agro
- **Datos:** hectáreas, toneladas, quintales por hectárea, rindes, precios (USD/tn), campañas (24/25), provincias, lluvias (mm), cabezas de ganado.
- «Este año sembramos dieciséis millones de hectáreas de soja.»
- «El rinde dio treinta y cinco quintales, el año pasado veinte.»
- «Llovieron ochenta milímetros en una noche.»
- «La tonelada está a trescientos dólares.»
- **Piezas:** Variación, Cifra, Monto, Globo (provincias).

### 19. Industria / manufactura
- **Datos:** unidades por hora/día, tiempo de ciclo, defectos (ppm, %), capacidad instalada (%), pasos del proceso, partes de una máquina, temperaturas.
- «La línea saca doscientas piezas por hora.»
- «Bajamos los defectos del cinco al uno por ciento.»
- «Estamos al setenta por ciento de capacidad.»
- «Fundición, mecanizado, pintura y control de calidad.»
- «El horno trabaja a mil doscientos grados.»
- **Piezas:** Variación, Medidor, Pasos, Cifra.

### 20. Logística / transporte
- **Datos:** distancias, tiempos de entrega, rutas (origen → destino), contenedores, costos por km, flota.
- «De Rosario a Shanghái tarda unos cuarenta días en barco.»
- «Entregamos en menos de veinticuatro horas en todo AMBA.»
- «El flete subió un cuarenta por ciento.»
- «Tenemos ciento veinte camiones.»
- **Piezas:** Globo (arco con duración), Cifra, Variación.

### 21. Viajes / geografía / turismo
- **Datos:** países, ciudades, rutas, distancias, alturas (m), superficies, temperaturas, poblaciones, rankings («el más alto»).
- «Fui de Ushuaia a La Quiaca en moto.»
- «El Aconcagua tiene casi siete mil metros.»
- «Argentina es el octavo país más grande del mundo.»
- «En Mendoza, Salta y Jujuy.»
- **Piezas:** Globo (ruta, marcadores), Cifra, Ranking.

### 22. Política / sociedad / demografía
- **Datos:** % de votos, bancas, encuestas, población, años de elecciones, provincias, comparaciones.
- «Ganó con el cincuenta y cinco por ciento.»
- «Son doscientos cincuenta y siete diputados, necesitás ciento veintinueve.»
- «Somos cuarenta y seis millones.» (ilustrativa)
- «En Buenos Aires ganó uno, en Córdoba el otro.»
- **Piezas:** Proporción (hemiciclo/parte), Comparación, Globo, Cifra, Medidor (mayoría).

### 23. Educación
- **Datos:** % de egreso, alumnos por aula, horas de clase, notas, niveles, años, ranking de pruebas.
- «Solo la mitad termina la secundaria en tiempo.» (ilustrativa)
- «Tenemos treinta y cinco chicos por aula.»
- «En las pruebas PISA quedamos abajo de Chile y Uruguay.»
- «Primero leen, después discuten y al final escriben.»
- **Piezas:** Proporción, Ranking/Comparación, Pasos, Cifra.

### 24. Legal
- **Datos:** plazos (días hábiles), artículos/leyes (número), años, montos de multas, etapas de un proceso, porcentajes (indemnización).
- «Tenés diez días hábiles para apelar.»
- «El artículo catorce bis de la Constitución.»
- «La ley es del dos mil veinte.»
- «Demanda, contestación, prueba y sentencia.»
- **Piezas:** Pasos, Cifra (plazo), Línea de tiempo. *Ojo:* «artículo 14» no es una cifra (ver contraejemplos).

### 25. Cocina / gastronomía
- **Datos:** ingredientes con cantidades (g, tazas, cucharadas), temperaturas de horno, tiempos, pasos, porciones, proporciones («dos de harina por una de agua»).
- «Doscientos gramos de harina, tres huevos y una taza de leche.»
- «Al horno a ciento ochenta grados, unos cuarenta minutos.»
- «Una parte de vinagre por tres de aceite.»
- «Primero sellás la carne, después agregás la cebolla y dejás reducir.»
- **Piezas:** Lista de cantidades, Cifra (temp./tiempo), Proporción (ratio), Pasos.

### 26. Arte / diseño
- **Datos:** años/períodos, artistas, lugares (museos), dimensiones (cm), precios de subasta, proporciones (áurea), pasos de técnica.
- «La Gioconda mide setenta y siete por cincuenta y tres centímetros.»
- «Se vendió en cuatrocientos cincuenta millones de dólares.»
- «Del Renacimiento al Barroco pasan casi dos siglos.»
- «La proporción áurea, uno coma seis uno ocho.»
- **Piezas:** Cifra (dimensiones), Monto, Línea de tiempo, Equivalencia.

### 27. Música
- **Datos:** BPM, años de discos, reproducciones, notas/escalas, duraciones, ranking de listas, giras (ciudades).
- «La canción va a ciento veinte BPM.»
- «El disco salió en el ochenta y tres.»
- «Tiene mil millones de reproducciones en Spotify.»
- «Hicieron cuarenta shows en doce países.»
- **Piezas:** Cifra, Línea de tiempo, Globo (gira), Ranking.

### 28. Cine / medios / entretenimiento
- **Datos:** recaudación, presupuesto, años de estreno, duración, audiencia (rating), premios (cantidad), ranking.
- «Costó doscientos millones y recaudó dos mil.»
- «Dura tres horas y cuarto.»
- «Ganó once Oscar.»
- «Fue la más vista del año.»
- **Piezas:** Comparación (costo vs. recaudación), Monto, Cifra, Ranking.

### 29. Moda / textil
- **Datos:** litros de agua por prenda, % de fibras, talles, temporadas, precios, cantidades producidas, pasos de producción.
- «Para hacer un jean se usan miles de litros de agua.» (vago → no dispara cifra; sí con número exacto)
- «La remera es ochenta por ciento algodón y veinte poliéster.»
- «Sacamos dos colecciones por año: otoño-invierno y primavera-verano.»
- «Del hilado al tejido, después teñido y confección.»
- **Piezas:** Proporción (composición), Pasos, Cifra, Equivalencia.

### 30. Arquitectura / construcción / inmobiliario
- **Datos:** m², USD/m², pisos, alturas, plazos de obra, costos, ubicaciones, comparaciones por barrio.
- «Un dos ambientes de cuarenta y cinco metros cuadrados.»
- «En Palermo el metro está a tres mil dólares, en Caballito a dos mil.»
- «La torre tiene cincuenta pisos, casi doscientos metros.»
- «La obra dura dieciocho meses.»
- **Piezas:** Comparación, Monto, Cifra, Equivalencia, Globo (mapa ciudad, P2).

### 31. Trabajo / RRHH / liderazgo
- **Datos:** tamaño de equipo, rotación %, encuestas de clima, horas, salarios, etapas de onboarding, organigrama.
- «Pasamos de cinco a cuarenta personas en un año.»
- «La rotación bajó del treinta al diez por ciento.»
- «El ochenta por ciento prefiere trabajo híbrido.» (ilustrativa)
- «Tres días en la oficina, dos en casa.»
- **Piezas:** Variación, Proporción, Pregunta al público, Comparación.

### 32. Ciberseguridad
- **Datos:** cantidad de ataques, tiempo de detección, % de phishing, pasos de un ataque, monto de pérdidas, contraseñas (combinaciones).
- «El noventa por ciento de los ataques empieza con un mail.» (ilustrativa)
- «Una contraseña de ocho caracteres se rompe en horas, una de dieciséis en siglos.»
- «Reconocimiento, acceso, movimiento lateral y exfiltración.»
- **Piezas:** Proporción, Comparación, Pasos.

---

## 4. Normalizador del habla (es-AR)

Todas las piezas dependen de esto: **es la pieza P0 invisible**. Scribe a veces devuelve dígitos («160 grados») y a veces palabras («ciento sesenta grados»); hay que cubrir ambas.

### 4.1 Números hablados → valor
| Habla | Valor | Notas |
|---|---|---|
| «ciento sesenta», «mil quinientos», «dos mil veintidós» | 160, 1500, 2022 | Parser de cardinales con «y» («treinta y cinco»). |
| «un millón y medio», «dos millones y pico» | 1,5 M, ~2 M | «y medio» = +0,5 de la escala; «y pico» = aproximado. |
| «mil millones» | 1e9 | **No** es billón (en español billón = 1e12; si Scribe escribe «billón», tomar 1e12 salvo contexto en inglés). |
| «dos coma cinco», «dos punto cinco», «2,5», «2.5» | 2,5 | Coma o punto decimal. «Uno coma cero» ≠ lista. |
| «la mitad», «un tercio», «un cuarto», «tres cuartos» | 0,5 · 0,33 · 0,25 · 0,75 | → `FRAC`. |
| «uno de cada cuatro», «tres de cada diez» | 0,25 · 0,3 | → `FRAC` con forma pictograma. |
| «el doble», «el triple», «diez veces más», «la mitad que» | ×2, ×3, ×10, ×0,5 | → `FACTOR` (relativo, necesita referencia). |
| «una docena», «un par», «media docena» | 12, 2, 6 | Un par = 2 (aprox.). |
| «el ochenta y seis», «en el setenta y ocho» | 1986, 1978 | Año de dos cifras: siglo inferido (≤ año actual+5 → 20xx, si no 19xx). |
| «el siglo quince», «siglo XV» | 1400–1499 | Rango. |
| «doce ocho» (presión) | 120/80 | Solo con contexto «presión». P2. |

### 4.2 Unidades y moneda (rioplatense incluido)
- **Moneda:** «pesos», «dólares», «USD», «verdes», «euros», «reales». Rioplatense: «**luca(s)**» = ×1000 pesos (o dólares si «lucas verdes»/«lucas en dólares»); «**palo(s)**» = ×1 000 000; «**gamba**» = 100; «**mango(s)**» = peso (unidad). Sin moneda explícita en contexto de plata → moneda de la charla (por defecto ARS, configurable).
- **Unidades:** longitud (mm, cm, m, km, micrones, años luz), masa (g, kg, tn, quintales), volumen (ml, l, tazas, cucharadas), tiempo (ms, s, min, h, días, años), temperatura (grados, °C), velocidad (km/h, m/s), energía (kWh, MW), superficie (m², hectáreas), datos (GB), %, ppm, BPM, calorías, pulsaciones, pisos.
- «Grados» es ambiguo (temperatura vs. ángulo): con «horno», «fiebre», «hace», «temperatura», «calor/frío» → °C; con «gira», «ángulo», «vuelta», «inclinado» → ángulo.

### 4.3 Marcadores
- **Aproximación** (`APPROX`): casi, más o menos, unos/unas, alrededor de, cerca de, aproximadamente, y pico, largo/largos («dos horas largas»), «tipo» («tipo cien personas»), un toque más de.
- **Corrección:** perdón, no no, mejor dicho, digo, bah, en realidad, corrijo, me equivoqué, ah no.
- **Negación / hipótesis:** no son, no es que, si fuera(n), imaginate/imagínense, supongamos, ¿y si…?
- **Rango:** entre X y Y, de X a Y, X a Y, desde X hasta Y, X o Y («tres o cuatro»).

### 4.4 Contraejemplos globales (NUNCA disparan)
- Números de discurso: «uno de los temas», «una vez», «por un lado», «primero que nada», «en segundo lugar» (ojo: sí sirve para Pasos, no para Ranking), «mil veces te lo dije», «en dos minutos termino», «dame un segundo», «uno nunca sabe», «a la una, a las dos…».
- Identificadores: «artículo catorce», «ruta nueve», «el colectivo sesenta», «iPhone quince», «Windows once», «la versión tres», «capítulo dos», «la sala cuatro», teléfonos, DNI.
- Cantidades vagas: «miles de», «un montón», «una banda», «un toco», «muchísimos», «cientos de» → no hay número que dibujar.
- Horas del día: «a las nueve nos vemos» (no es duración).

---

## 5. Catálogo de piezas visuales

Orden = cobertura estimada (cuántas temáticas × estilos las usan). Cada pieza: **Dispara**, **No dispara**, **Datos**, **Se ve**, **Combina / corrige**.

### P-01 · Cifra grande *(existe)* — cobertura: 32/32
- **Dispara:** `NUM` + unidad o sustantivo contable concreto. «ciento sesenta grados», «sesenta centímetros», «un millón y medio de usuarios», «cuarenta días», «doscientas piezas por hora».
- **No dispara:** número sin unidad ni objeto («son tres»), identificadores (§4.4), cantidades vagas, horas del día, número dentro de otra pieza más específica (arbitraje §0.8).
- **Datos:** `valor`, `unidad`, `objeto` (2–3 palabras: «usuarios activos»), `aprox`, `escala` (k/M/mil millones).
- **Se ve:** número enorme Geologica 200 con conteo animado de 0 al valor (300 ms), unidad en Martian Mono chica debajo, objeto en gris #A3ACBA; `~` si aproximado.
- **Combina / corrige:** otra cifra de la misma unidad y objeto en < 20 s → se convierte en **Comparación** (2 barras) o **Variación** si hay «pasó/de… a». Corrección → tachado del valor viejo y conteo al nuevo. Máximo 3 cifras grandes en pantalla; la más vieja se achica a chip.
- **Variantes:** *Duración* (unidad de tiempo → arco de reloj que se llena), *Temperatura* (unidad °C → termómetro mini), *Distancia*.

### P-02 · Monto (dinero) — cobertura: 22/32
- **Dispara:** `MONEY`: número + moneda o jerga («diez lucas», «tres palos y medio», «quinientos mil dólares», «USD 2 millones», «cuarenta mangos»).
- **No dispara:** «no vale un peso» (idiomático), «plata» sin número, «sale caro».
- **Datos:** `valor`, `moneda`, `aprox`, `periodo` opcional («por mes», «al año»).
- **Se ve:** como Cifra grande pero con símbolo de moneda chico a la izquierda y período en mono («/mes»). Lima si es lo que se pide en un pitch («estamos levantando…»).
- **Combina / corrige:** mismo período + otro monto → Comparación (planes de precio en columnas). «Precio» + «antes/ahora» → Variación. Es una variante de P-01 en código (mismo componente, otro formateador).

### P-03 · Proporción (porcentaje, fracción, «uno de cada») — cobertura: 28/32
- **Dispara:** `PCT` («treinta por ciento», «30 %»), `FRAC` («la mitad», «casi un cuarto», «tres de cada diez»), composición («ochenta algodón y veinte poliéster»).
- **No dispara:** «cien por ciento seguro» / «al cien» (énfasis), «cincuenta y cincuenta» como opinión, % como variación («creció un 30 %» → va a Variación), «un ciento por ciento de acuerdo».
- **Datos:** `valor` (0–1), `forma` (`pct` | `frac` | `uno_de_cada`), `objeto` («de los chicos», «del tráfico»), `partes[]` si es composición.
- **Se ve:** `pct` → anillo que se llena con el número al centro; `uno_de_cada` → grilla de N íconos (persona/punto) con k encendidos en coral o lima; composición → barra apilada 100 % con etiquetas.
- **Combina / corrige:** nuevos % del mismo todo (que suman ≤ 100) → se agregan segmentos a la barra apilada; si suman > 100, se separan en Comparación. «El resto» completa el segmento faltante automáticamente.

### P-04 · Variación (antes → después, factor) — cobertura: 26/32
- **Dispara:** dos valores del mismo tipo unidos por verbo/estructura de cambio: «pasamos de X a Y», «bajó de X a Y», «de X a Y en N meses», «X, ahora Y», `FACTOR` con referente («diez veces más barato», «se duplicó», «el doble que el año pasado»), «creció/cayó un N %».
- **No dispara:** «de lunes a viernes», «de diez a doce horas» sin verbo de cambio (eso es Rango), «de Rosario a Shanghái» (es ruta → Globo), «del uno al diez» (escala → Medidor).
- **Datos:** `desde`, `hasta`, `unidad`, `delta` (abs. y %), `periodo` opcional, `sentido` (↑/↓, y si es bueno o malo: latencia ↓ = bueno).
- **Se ve:** número viejo chico y tachado a la izquierda → flecha animada → número nuevo grande; debajo, chip mono «×5» o «−75 %». Color: lima si mejora, coral si empeora (con heurística de unidad: costos/latencia/defectos ↓ = mejora).
- **Combina / corrige:** un tercer punto («y este año llegamos a Z») → se transforma en **Serie** (P-12). Solo factor sin valores («es diez veces más rápido») → dos barras proporcionales sin números.

### P-05 · Comparación (barras) *(existe)* — cobertura: 25/32
- **Dispara:** ≥ 2 entidades con valor del mismo tipo en la misma oración o seguidas: «A tuvo 3 % y B 5 %», «en Palermo 3000, en Caballito 2000», «costó 200 y recaudó 2000»; comparativo con números («Brasil crece el doble que nosotros»).
- **No dispara:** comparativo sin números («es mejor que», «más lindo») → eso es Versus (P-09); valores de tipos distintos (mezcla de % y $).
- **Datos:** `items[] {etiqueta, valor}`, `unidad`, `orden` (como se dijeron).
- **Se ve:** barras horizontales con etiqueta a la izquierda y valor en mono al final; la barra que se acaba de nombrar entra creciendo.
- **Combina / corrige:** nuevo ítem del mismo tipo → nueva barra y reescala animada. Más de 6 ítems → pasa a Ranking (ordena).

### P-06 · Línea de tiempo *(existe)* — cobertura: 22/32
- **Dispara:** `YEAR` / `DATE` / siglo con un hecho al lado: «en el sesenta y nueve llegamos a la Luna», «el disco salió en el ochenta y tres», «del treinta y nueve al cuarenta y cinco» (rango → tramo), «para el dos mil cincuenta» (meta futura → hito punteado).
- **No dispara:** año como cifra («2000 usuarios»), «hace un rato», «el año que viene» sin contexto (P2: relativo).
- **Datos:** `hitos[] {año | rango, etiqueta ≤ 4 palabras}`, `futuro` bool.
- **Se ve:** eje horizontal; cada hito es un punto que cae con su etiqueta; rangos como tramo grueso; «hoy» marcado en coral.
- **Combina / corrige:** cada año nuevo se inserta en orden y el eje se reescala. «Hace N años» → año = actual − N.

### P-07 · Pasos / enumeración *(existe)* — cobertura: 24/32
- **Dispara:** ordinales de discurso o conectores de secuencia con ≥ 2 ítems: «primero… después… al final…», «tres etapas: A, B y C», «uno… dos… tres…» marcando la cuenta con contenido, listas con dos puntos y comas.
- **No dispara:** «primero que nada, gracias por venir» (sin segundo paso en ~15 s se descarta), «después vemos», lista de cosas con cantidad (→ Lista de cantidades).
- **Datos:** `pasos[] {n, texto ≤ 5 palabras}`, `total` anunciado si lo dijeron («son cinco etapas»).
- **Se ve:** tarjetas numeradas en fila (o vertical en celular) unidas por línea; si se anunció el total, se dibujan los N huecos vacíos y se van llenando.
- **Combina / corrige:** cada «después» agrega uno; «me olvidé uno» / «antes de eso» inserta. Mismo patrón para *Partes* («tiene tres partes») con layout radial (P2).

### P-08 · Globo / mapa *(existe)* — cobertura: 18/32
- **Dispara:** `PLACE` de un gazetteer (países, capitales, provincias AR, ciudades grandes, accidentes famosos): «estamos en Chile y México», «de Ushuaia a La Quiaca» (ruta → arco), «en Mendoza, Salta y Jujuy».
- **No dispara:** gentilicios de idioma o equipos («hablo inglés», «River», «el francés» como persona), «la China» como apodo, nombres de calles («Av. Corrientes»), empresas con nombre de lugar («Banco Nación»).
- **Datos:** `lugares[] {nombre, lat, lon}`, `ruta` (orden si hay «de… a…»), `valor` opcional por lugar.
- **Se ve:** globo 3D que rota al último lugar; marcadores lima; arco animado si hay ruta; con valor → columna de altura proporcional (P1).
- **Combina / corrige:** cada lugar nuevo suma marcador y la cámara encuadra a todos. Ruta + duración/distancia → etiqueta sobre el arco («40 días»).

### P-09 · Versus / pros y contras — cobertura: 16/32
- **Dispara:** estructura dual sin números: «por un lado… por el otro…», «A versus B», «la ventaja es… la desventaja…», «antes hacíamos X, ahora hacemos Y», «no es X, es Y».
- **No dispara:** «por un lado» sin el «por otro» en ~15 s; comparación con números (→ P-05).
- **Datos:** `izq {título, puntos[]}`, `der {título, puntos[]}`.
- **Se ve:** dos columnas cristal enfrentadas con una línea vertical; los puntos entran en el lado que corresponde.
- **Combina / corrige:** cada nuevo «y además…» suma punto al último lado activo. Riesgo: más ruido que otras → umbral alto.

### P-10 · Medidor / rango / escala — cobertura: 17/32
- **Dispara:** valor sobre una escala conocida o rango explícito: «entre veinte y treinta grados», «del uno al diez», «pH dos», «un grado y medio de los dos permitidos», «cumplimos el ochenta y siete por ciento de la meta», «tres coma cinco de cuatro estrellas», «a ciento cuarenta pulsaciones».
- **No dispara:** rango temporal («de lunes a viernes» → nada; «del 39 al 45» → Línea de tiempo), «uno o dos» como vaguedad («tomate uno o dos días»).
- **Datos:** `min`, `max` (de la escala), `valor` o `[desde, hasta]`, `umbral` opcional (meta, límite), `unidad`.
- **Se ve:** arco semicircular o regla horizontal con aguja; el rango es una banda; el umbral una marca coral.
- **Combina / corrige:** «la meta era X» después de un valor → aparece la marca de meta y el % de cumplimiento. Escalas precargadas: temperatura corporal, pH 0–14, 1–10, estrellas 0–5, % 0–100, Richter.

### P-11 · Equivalencia (escala humana) — cobertura: 14/32 · *mucho «wow» por costo bajo*
- **Dispara:** «es como N X», «equivale a», «del tamaño de», «entran N X», «alcanza para N X»: «cien mil hectáreas, como cinco veces la Ciudad», «entran mil trescientas Tierras», «alcanza para cien mil casas».
- **No dispara:** «es como que no sé…» (muletilla), «como te decía», comparaciones sin número ni objeto contable.
- **Datos:** `n`, `objeto_referencia` (de una lista de íconos precargados: cancha de fútbol, casa, persona, auto, Tierra, Obelisco, colectivo, pileta olímpica, grano de arroz…), `valor_original` opcional.
- **Se ve:** pictograma que se repite N veces (≤ 100 visibles; si N > 100, un ícono grande + «×1300»).
- **Combina / corrige:** si el objeto no está en la lista → cae a Cifra grande con el texto «≈ N X». Se puede pedir al carril rico el ícono faltante en segundo plano.

### P-12 · Serie / tendencia — cobertura: 14/32
- **Dispara:** ≥ 3 valores del mismo tipo anclados a tiempo: «en el veintidós cien, en el veintitrés trescientos y este año mil», o una Variación que recibe un tercer punto.
- **No dispara:** valores sin ancla temporal (→ Comparación).
- **Datos:** `puntos[] {t, valor}`, `unidad`.
- **Se ve:** línea con área tenue, cada punto aparece con su etiqueta; último punto resaltado en lima.
- **Combina / corrige:** cada punto nuevo extiende la línea; proyecciones («y el año que viene esperamos…») → tramo punteado.

### P-13 · Ranking / podio — cobertura: 13/32
- **Dispara:** ordinal de posición + entidad: «terminó segundo», «el octavo país más grande», «somos la tercera empresa del rubro», «top tres», superlativo con «del mundo/del país» + nombre.
- **No dispara:** ordinales de discurso («en segundo lugar quiero decir…», → Pasos), «el primero que llegue».
- **Datos:** `items[] {posición, entidad}`, `foco` (la entidad de la que se habla), `total` opcional.
- **Se ve:** escalera/podio con la posición del foco iluminada; si solo hay una posición («octavo de 195»), columna con marcador en el lugar.
- **Combina / corrige:** nuevas posiciones completan el podio.

### P-14 · Lista de cantidades (receta, materiales, mezcla) — cobertura: 9/32
- **Dispara:** ≥ 2 pares cantidad + sustantivo seguidos: «doscientos gramos de harina, tres huevos y una taza de leche», «tres series de doce», «cuatro tornillos, dos placas».
- **No dispara:** un solo par (→ Cifra), cantidades vagas («un poco de sal» → se muestra sin cantidad solo si ya hay lista activa).
- **Datos:** `items[] {cantidad, unidad, ingrediente}`.
- **Se ve:** columna de chips tipo checklist con cantidad en mono a la izquierda; ícono del ingrediente si está en la lista precargada.
- **Combina / corrige:** «ah, y una pizca de sal» suma; «no, mejor dos huevos» corrige el ítem por nombre.

### P-15 · Embudo — cobertura: 7/32 (pero central en pitch/marketing/ventas)
- **Dispara:** ≥ 2 valores decrecientes encadenados con «de esos/de ellos/de los cuales»: «de mil que entran, cien se registran y diez pagan».
- **No dispara:** valores decrecientes sin encadenamiento (→ Comparación).
- **Datos:** `etapas[] {etiqueta, valor}`; se calcula conversión entre etapas.
- **Se ve:** trapecios apilados que se angostan, con % de conversión entre etapas en mono.
- **Combina / corrige:** nueva etapa al final; corrección de un valor reescala.

### P-16 · Mercado (TAM/SAM/SOM) — cobertura: 3/32 (pero **es el formato del jurado**)
- **Dispara:** «el mercado es de…» + monto, o las siglas TAM/SAM/SOM, «apuntamos a…», «el nicho es…» con montos decrecientes.
- **No dispara:** «mercado» sin monto, «el Mercado Libre».
- **Datos:** `niveles[] {etiqueta, monto}` (1–3).
- **Se ve:** círculos concéntricos que aparecen de afuera hacia adentro con su monto.
- **Combina / corrige:** cada nivel nuevo se anida; si llega uno mayor que el exterior, se reordenan.

### P-17 · Pregunta al público — cobertura: 12/32
- **Dispara:** pregunta dirigida al público con verbo de acción o escala: «¿cuántos de ustedes…?», «levanten la mano», «del uno al diez, ¿cuánto…?», «¿quién usó alguna vez…?».
- **No dispara:** preguntas retóricas que el orador responde enseguida («¿y saben qué pasó? Que…»).
- **Datos:** `pregunta` (texto del segmento), `tipo` (sí/no, escala, opción).
- **Se ve:** tarjeta grande con la pregunta + QR/link a la vista de público para votar; barras de respuesta en vivo (si Supabase está). Sin votación, solo la pregunta.
- **Combina / corrige:** resultados vivos alimentan una Proporción/Comparación.

### P-18 · Cita — cobertura: 10/32
- **Dispara:** «como decía X, …», «X dijo que…», «hay una frase de X que…» con X en gazetteer de personas famosas.
- **No dispara:** «como dice mi vieja» (P2: se puede mostrar sin foto), discurso indirecto largo.
- **Datos:** `autor`, `texto` (hasta el final del segmento).
- **Se ve:** comillas grandes, texto Geologica 200, autor en mono.

### P-19 · Marcador deportivo — cobertura: 2/32
- **Dispara:** «ganó tres a uno», «empataron dos a dos», «tres a cero en la final».
- **No dispara:** «de tres a cinco días» (rango), «uno a uno» (de a uno).
- **Datos:** `local`, `visitante`, `goles[2]`, `contexto`.
- **Se ve:** tablero de resultado tipo TV.

### P-20 · Ecuación / fórmula simple — cobertura: 4/32
- **Dispara:** «X igual a…», «más/menos/por/dividido», «al cuadrado», «raíz de»: «e igual a eme ce al cuadrado», «dos más dos cuatro».
- **No dispara:** «igual» como muletilla («igual no importa»), «por» de causa («por eso»).
- **Datos:** expresión normalizada a TeX mínimo.
- **Se ve:** fórmula grande con cada término apareciendo al ser dicho.

### P-21 · Persona / organización — cobertura: 15/32 (baja precisión sin IA)
- **Dispara:** nombre en gazetteer (personas y organizaciones conocidas) mencionado como protagonista.
- **No dispara:** nombres comunes («Juan», «María» del equipo) salvo lista de la charla.
- **Se ve:** chip con iniciales/logo y rol. Mejor dejarlo al carril rico.

---

## 6. Tabla pieza × temáticas, prioridad y plan de 2 horas

Temáticas abreviadas por número de §2-3. «●» uso fuerte, «○» uso ocasional.

| Pieza | Fuerte en (●) | Ocasional (○) | Prioridad | Estado |
|---|---|---|---|---|
| **Normalizador es-AR** (§4) | todas | — | **P0** | construir / revisar |
| P-01 Cifra grande (+duración, temp.) | 1,2,9,10,12,14,15,18,19,20,21,25,27,30 | resto | **P0** | existe |
| P-02 Monto | 3,4,5,6,8,18,26,28,30 | 7,20,24,31,32 | **P0** | variante de P-01 |
| P-03 Proporción | 2,4,5,7,9,11,16,17,22,23,29,31,32 | 3,8,19,25 | **P0** | nueva |
| P-04 Variación | 1,3,4,5,6,7,8,10,17,18,19,20,31 | 2,12,22,23 | **P0** | nueva |
| P-05 Comparación | 5,7,8,11,22,23,28,30,32 | 1,2,4,12,17,18 | **P0** | existe |
| P-06 Línea de tiempo | 1,2,6,12,13,15,16,26,27 | 5,22,24,28 | **P0** | existe |
| P-07 Pasos | 1,9,11,19,23,24,25,29,32 | 3,14,26 | **P0** | existe |
| P-08 Globo | 3,5,12,13,16,17,18,20,21,22,27 | 15,30 | **P0** | existe |
| P-10 Medidor / rango | 8,9,10,14,16,19,22 | 11,15,23 | **P1** | nueva |
| P-11 Equivalencia | 14,15,16,17,29,30 | 2,18,26 | **P1** | nueva |
| P-12 Serie | 3,5,6,7,8 | 4,16,17,31 | **P1** | evolución de P-04 |
| P-15 Embudo | 3,7,8 | 31 | **P1** | nueva |
| P-16 Mercado TAM/SAM/SOM | 3 | 6,8 | **P1** (P0 si la demo es un pitch) | nueva |
| P-13 Ranking | 2,6,12,21,23,27,28 | 8,22 | **P1** | nueva |
| P-09 Versus | 1,3,11,22,31 | 2,4,7,8,23 | **P1** | nueva |
| P-14 Lista de cantidades | 10,25 | 19,29 | **P1** | nueva |
| P-17 Pregunta al público | 11,23,31 | 3,7,9,22 | **P1** | nueva (usa vista de público) |
| P-18 Cita | 11,13,22,26 | 2,3 | **P2** | nueva |
| P-19 Marcador | 12 | — | **P2** | nueva |
| P-20 Ecuación | 14 | 4,15,26 | **P2** | nueva |
| P-21 Persona / organización | 13,22,26,27,28 | — | **P2** (dejar al carril rico) | — |
| P-07b Partes de un objeto | 9,14,19 | — | **P2** (carril rico) | variante de P-07 |

### Recomendación: qué construir en las próximas 2 horas

Con globo, cifra, línea de tiempo, barras y pasos ya hechos, lo que más suma cobertura por minuto es:

1. **Normalizador es-AR + correcciones** (≈ 35 min). Números en palabras, «y medio», «lucas/palos», fracciones, «uno de cada», factores, aproximación, corrección y negación, y la lista de contraejemplos (§4.4). Sin esto, las piezas que ya existen fallan con el habla real. **Usar las frases de §2-3 como tests de tabla** (frase → tokens esperados).
2. **P-04 Variación** (≈ 25 min). «De X a Y» aparece en 26/32 temáticas y en todo pitch y demo; es la pieza más narrativa (tachado → flecha → número nuevo). Incluye el salto a Serie con un tercer punto (P-12 gratis).
3. **P-03 Proporción** (≈ 25 min). Anillo + grilla «uno de cada N». Cubre salud, economía, política, educación, clima: la otra mitad de las charlas.
4. **P-02 Monto** (≈ 10 min). Es formateo sobre P-01, pero en un pitch la plata es lo que el jurado retiene.
5. **P-16 Mercado + P-15 Embudo** (≈ 25 min, si sobra tiempo). Son las dos piezas que hacen que el pitch de LiveGuide se dibuje solo mientras lo contamos: el jurado ve el producto funcionando sobre la propia presentación.

**Riesgos:**
- **Falsos positivos > falsos negativos.** Una pieza que aparece cuando no correspondía en plena demo queda peor que una que no aparece. Calibrar los umbrales para el lado conservador y probar con el guion real del pitch antes de subir al escenario.
- **Doble disparo con el carril rico.** Si los dos carriles dibujan la misma cifra, que el rico absorba la pieza rápida (la reemplaza con transición) y no la duplique.
- **Scribe y los números:** cuando da dígitos, se pierde «casi», «unos» si va pegado; mirar las 3–4 palabras previas al número y no solo el token.
- **Español de España/inglés:** «billón» y «coma decimal» cambian el valor en un factor de 1000; si se detecta inglés, cambiar el parser.
