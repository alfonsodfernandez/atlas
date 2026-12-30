# Rendimiento de ATLAS

## Tiempo, viajes, filtros y búsqueda (Fase 4)

La medición del 30 de diciembre de 2026 corresponde a la rama
`fase-4-tiempo-viajes` sobre `b5699a9` (Fase 3). Se añaden la línea de tiempo
acumulativa con reproducción, el panel **Explorar** (lista de viajes con tours
de cámara entre paradas y filtros por año, continente, transporte y tipo de
lugar), búsqueda sin acentos con atajo `/`, URLs con estado y separación visual
de vuelos de ida y vuelta, manteniendo intactos el dataset sintético, la carga
en 5 subrecursos y los mapas de detalle 1:50m diferidos.

| Medida                              | Fase 3 (`b5699a9`) |         Fase 4 |
| ----------------------------------- | -----------------: | -------------: |
| Descarga inicial estimada, bytes    |             53.818 |         61.546 |
| Subrecursos decodificados, bytes    |            128.929 |        159.102 |
| Subrecursos solicitados             |                  5 |              5 |
| JavaScript de build, bytes          |             65.045 |         88.065 |
| JavaScript de build con gzip, bytes |             23.931 |         30.661 |
| CSS con gzip, bytes                 |              4.746 |          5.744 |
| `data/atlas.json` (bruto / gzip), B |     20.529 / 3.022 | 20.529 / 3.022 |
| Mapas iniciales (tierra + IDs), B   |             22.119 |         22.119 |
| Mapas diferidos (tierra + IDs), B   |             61.142 |         61.142 |
| Muestra fría primer dibujo, ms      |                492 |            380 |

La estimación inicial suma JavaScript, CSS y `data/atlas.json` con gzip más los
dos mapas base (excluye HTML y cabeceras). Los cuatro presupuestos de Fase 4
permanecen verdes (`JS bruto 88.065 / 98.304`, `JS gzip 30.661 / 32.768`,
`carga inicial 61.546 / 69.632` y `detalle combinado 61.142 / 65.536`).
[Informe de compilación](fase-4-bundle.json).

La muestra de arranque es una única ejecución fría con Chromium + SwiftShader,
servidor local, 1280 × 850 a densidad 1 y movimiento reducido (2 tareas largas,
246 ms acumulados, 5 subrecursos y 159.102 bytes decodificados). No mide FPS en
hardware físico ni garantiza tiempos inferiores a los de una muestra anterior.
[Muestra registrada](fase-4-runtime.json).

## Visualización de datos sintéticos (Fase 3)

La medición del 30 de diciembre de 2026 corresponde a la rama
`fase-3-visualizacion` sobre `bb267f5` (Fase 2). El visor carga en paralelo
`public/data/atlas.json` (`synthetic: true`, 9 países, 13 ciudades, 8 viajes,
12 vuelos y 9 trayectos terrestres), aplica la coropleta logarítmica en
terracota sobre la LUT GPU existente, y añade dos pasadas WebGL 2 adicionales
bajo demanda (cintas de vuelos/trayectos y marcadores con clustering) manteniendo
una profundidad por hardware y `1..3` llamadas de dibujo por fotograma. Los
mapas de detalle 1:50m permanecen diferidos hasta hacer zoom.

| Medida                              | Oleada 3 (`0afe711`) |         Fase 3 |
| ----------------------------------- | -------------------: | -------------: |
| Descarga inicial estimada, bytes    |               40.853 |         53.818 |
| Subrecursos decodificados, bytes    |               74.072 |        128.929 |
| Subrecursos solicitados             |                    4 |              5 |
| JavaScript de build, bytes          |               38.704 |         65.045 |
| JavaScript de build con gzip, bytes |               15.355 |         23.931 |
| CSS con gzip, bytes                 |                3.379 |          4.746 |
| `data/atlas.json` (bruto / gzip), B |                    — | 20.529 / 3.022 |
| Mapas iniciales (tierra + IDs), B   |               22.119 |         22.119 |
| Mapas diferidos (tierra + IDs), B   |               61.142 |         61.142 |
| Muestra fría primer dibujo, ms      |                  343 |            492 |

La estimación inicial suma JavaScript, CSS y `data/atlas.json` con gzip más los
dos mapas base (excluye HTML y cabeceras). Los cuatro presupuestos de Fase 3
permanecen verdes (`JS bruto 65.045 / 65.536`, `JS gzip 23.931 / 24.576`,
`carga inicial 53.818 / 57.344` y `detalle combinado 61.142 / 65.536`).
[Informe de compilación](fase-3-bundle.json).

La muestra de arranque es una única ejecución fría con Chromium + SwiftShader,
servidor local, 1280 × 850 a densidad 1 y movimiento reducido (2 tareas largas,
330 ms acumulados, 5 subrecursos y 128.929 bytes decodificados). No mide FPS en
hardware físico. [Muestra registrada](fase-3-runtime.json).

## IDs de país, LUT GPU y modularización del motor (Oleada 3)

La medición del 25 de diciembre de 2026 corresponde a la rama
`fase-1-arquitectura-oleada-3` sobre `f1c7b17`. Se separan las máscaras en tierra
SDF indexada de 4 bits (`atlas-map*.png`) e IDs canónicos `R8` (`1..242`,
`atlas-ids*.png`), se introduce una LUT GPU `256×1` `RGBA8` pre-mezclada en
una sola pasada WebGL (eliminando las bounding boxes hardcodeadas de shader y
picking), se desactiva el polyfill muerto de `modulePreload` y se modulariza el
motor en `camera.ts`, `textures.ts`, `input.ts` y `GlobeRenderer.ts`.

| Medida                              | Oleada 2 (`f1c7b17`) | Oleada 3 |
| ----------------------------------- | -------------------: | -------: |
| Descarga inicial estimada, bytes    |               40.254 |   40.853 |
| Subrecursos decodificados, bytes    |               73.874 |   74.072 |
| Subrecursos solicitados             |                    3 |        4 |
| JavaScript de build, bytes          |               38.455 |   38.704 |
| JavaScript de build con gzip, bytes |               14.636 |   15.355 |
| CSS con gzip, bytes                 |                3.354 |    3.379 |
| Mapas iniciales (tierra + IDs), B   |               22.264 |   22.119 |
| Mapas diferidos (tierra + IDs), B   |               63.716 |   61.142 |
| Muestra fría primer dibujo, ms      |                  313 |      343 |

Los cuatro presupuestos del build permanecen verdes (`JS bruto 38.704 / 40.960`,
`JS gzip 15.355 / 15.360`, `carga inicial 40.853 / 45.056` y
`detalle combinado 61.142 / 65.536`). Ambos pares cartográficos reducen su peso
frente a la Oleada 2 (`-145 B` en base y `-2.574 B` en detalle).
[Informe de compilación](oleada-3-bundle.json).

La muestra de arranque es una única ejecución fría con Chromium + SwiftShader,
servidor local, 1280 × 850 a densidad 1 y movimiento reducido (2 tareas largas,
258 ms acumulados, 4 subrecursos y 74.072 bytes decodificados). No mide FPS en
hardware físico. [Muestra registrada](oleada-3-runtime.json).

## Calidad cartográfica y cámara adaptativa (Oleada 2)

La medición del 25 de diciembre de 2026 corresponde a la rama
`fase-1-pulido-oleada-2` sobre `7c4894f`. Se regeneran ambas máscaras SDF con
cuantización impar `5/4/5` (sin mesetas `0.5` ni islas cuadradas), se simplifica
el fragment shader a una sola lectura uniforme `texture()` con fronteras
continuas, se amplía la malla a `96 × 48`, se añade picking nativo empaquetado
a 1 bit y se incorporan `countryRange`, `near` dinámico, arrastre anclado, doble
clic, deselección y atajos de teclado.

| Medida                              | Oleada 1 (`7c4894f`) | Oleada 2 |
| ----------------------------------- | -------------------: | -------: |
| Descarga inicial estimada, bytes    |               40.543 |   40.254 |
| Subrecursos decodificados, bytes    |               73.496 |   73.874 |
| Subrecursos solicitados             |                    3 |        3 |
| JavaScript de build, bytes          |               37.432 |   38.455 |
| JavaScript de build con gzip, bytes |               14.280 |   14.636 |
| CSS con gzip, bytes                 |                3.354 |    3.354 |
| Mapa inicial SDF, bytes             |               22.909 |   22.264 |
| Mapa diferido SDF, bytes            |               65.459 |   63.716 |
| Muestra fría primer dibujo, ms      |                  333 |      313 |

La descarga inicial estimada baja **289 bytes** frente a la Oleada 1 y ambos
mapas SDF ganan margen (`2.312 B` en base y `1.820 B` en detalle). El JS bruto
conserva **2.505 bytes** de margen bajo 40 KiB.
[Informe de compilación](oleada-2-bundle.json).

La muestra de arranque es una única ejecución fría con Chromium + SwiftShader,
servidor local, 1280 × 850 a densidad 1 y movimiento reducido (2 tareas largas,
228 ms acumulados, 3 subrecursos y 73.874 bytes decodificados). No mide FPS en
hardware físico. [Muestra registrada](oleada-2-runtime.json).

## Rediseño editorial y pulido (Oleada 1)

La medición del 25 de diciembre de 2026 corresponde a la rama
`fase-1-pulido-oleada-1` sobre `4685a25`. Se sustituye la clase
`GlobeRenderer` por una función fábrica con clausura (`createGlobeRenderer`),
se compactan literales e identificadores internos GLSL en build y se mueven los
símbolos SVG estáticos a `index.html`, manteniendo `texts.ts` como fuente única
de textos y una sola pasada WebGL.

| Medida                              | PR #8 (`4685a25`) | Oleada 1 |
| ----------------------------------- | ----------------: | -------: |
| Descarga inicial estimada, bytes    |            40.666 |   40.543 |
| Subrecursos decodificados, bytes    |                 — |   73.496 |
| Subrecursos solicitados             |                 3 |        3 |
| JavaScript de build, bytes          |            40.957 |   37.432 |
| JavaScript de build con gzip, bytes |            14.820 |   14.280 |
| CSS con gzip, bytes                 |             2.937 |    3.354 |
| Mapa inicial SDF, bytes             |            22.909 |   22.909 |
| Mapa diferido SDF, bytes            |            65.459 |   65.459 |
| Muestra fría primer dibujo, ms      |                 — |      333 |

Los datos de PR #8 provienen del registro de CI de `4685a25` (`check:bundle`).
La descarga inicial estimada baja frente a PR #8 y el JavaScript bruto recupera
**3.528 bytes** de margen bajo el límite de 40 KiB (40.960 bytes). El límite del
mapa diferido sigue siendo 64 KiB (65.536 bytes). El detalle no se solicita en
el arranque y se excluye `public/data/README.md` de `apps/web/dist/`.
[Informe de compilación](editorial-bundle.json).

La muestra de arranque es una única ejecución fría con Chromium + SwiftShader,
servidor local, 1280 × 850 a densidad 1 y movimiento reducido. Registró 2 tareas
largas (246 ms acumulados), 3 subrecursos y 73.496 bytes decodificados. Estas
cifras describen inicialización en GPU emulada, no FPS en hardware físico.
[Muestra registrada](editorial-runtime.json).

## Rediseño del globo

La comparación del 18 de noviembre de 2026 toma como referencia `e07fe9e`.
El rediseño conserva una llamada WebGL por fotograma y añade el mapa regional
de Natural Earth 1:50m. La medición de arranque se hizo sin interactuar con
el visor, antes de solicitar ese mapa adicional.

| Medida                             | Globo cartográfico | Rediseño |
| ---------------------------------- | -----------------: | -------: |
| Descarga inicial estimada, bytes   |             32.757 |   33.447 |
| Subrecursos decodificados, bytes   |             63.136 |   62.837 |
| Subrecursos solicitados            |                  3 |        3 |
| JavaScript con gzip, bytes         |             12.088 |   12.348 |
| CSS con gzip, bytes                |              3.588 |    2.822 |
| Mapa inicial, bytes                |             17.081 |   18.277 |
| Mapa diferido al acercarse, bytes  |                  — |   51.920 |
| Mediana hasta el primer dibujo, ms |                153 |      156 |

La estimación inicial suma JavaScript y CSS con gzip más el mapa base. Excluye
HTML y cabeceras. El build limita esa carga a 44 KiB y el mapa diferido a
64 KiB. Las pruebas de navegador comprueban que el mapa diferido se pide una
vez al acercarse. [Informe de compilación](globe-first-bundle.json).

Se alternaron cinco arranques fríos por versión con Chromium, SwiftShader
y servidor local, a 1280 × 850, densidad 1 y movimiento reducido. Los tiempos
corresponden a estas muestras con GPU emulada. En una prueba aparte de dos
segundos con movimiento normal se midieron 31 dibujos por segundo durante la
entrada y el giro inicial del rediseño. La versión cartográfica anterior
arrancaba quieta. [Todas las muestras](globe-first-runtime.json).

## Globo cartográfico

La comparación del 18 de noviembre de 2026 toma como referencia la Tierra
ilustrada publicada en `56776d9`. El nuevo globo dibuja los límites de Natural
Earth con una máscara local de dos canales y una sola llamada WebGL.

| Medida                              | Tierra ilustrada | Globo cartográfico |
| ----------------------------------- | ---------------: | -----------------: |
| Descarga inicial estimada, bytes    |           48.006 |             32.757 |
| Subrecursos decodificados, bytes    |           81.262 |             63.136 |
| Subrecursos solicitados             |                3 |                  3 |
| JavaScript de build, bytes          |           36.014 |             32.389 |
| JavaScript de build con gzip, bytes |           13.257 |             12.088 |
| Imagen o máscara, bytes             |           30.768 |             17.081 |
| Llamadas de dibujo por fotograma    |                2 |                  1 |
| Mediana hasta el primer dibujo, ms  |              126 |                106 |

La descarga inicial estimada baja un **32 %**. Suma JavaScript y CSS con gzip
más el tamaño de la máscara y excluye HTML y cabeceras. El límite que aplica el
build es de 44 KiB para esa estimación, 40 KiB de JavaScript bruto y 15 KiB de
JavaScript con gzip. [Informe de compilación](cartographic-bundle.json).

Se alternaron cinco arranques fríos por versión con Chromium y SwiftShader,
servidor local, 1280 × 850 a densidad 1 y movimiento reducido. En otra prueba de
dos segundos con el movimiento normal y los controles intactos, la versión
anterior promedió 54 llamadas de dibujo por segundo y la actual hizo cero.
La actual deja la rotación apagada al abrir. Los tiempos corresponden a estas
muestras en un entorno con GPU emulada. [Todas las muestras](cartographic-runtime.json).

## Tierra original

La comparación del 17 de noviembre de 2026 toma como referencia `ffebdb5`,
la primera versión WebGL nativa publicada. Compara el mismo visor con los
contornos originales, el PNG indexado y el motor simplificado.

| Medida                                | WebGL anterior | Tierra original |
| ------------------------------------- | -------------: | --------------: |
| Descarga inicial estimada, bytes      |        590.694 |          48.006 |
| Subrecursos decodificados, bytes      |        627.383 |          81.262 |
| Subrecursos solicitados               |              5 |               3 |
| JavaScript de build, bytes            |         41.046 |          36.014 |
| JavaScript de build con gzip, bytes   |         14.920 |          13.257 |
| Cartografía descargada, bytes         |        571.763 |          30.768 |
| Llamadas de dibujo por fotograma      |              4 |               2 |
| Triángulos de la superficie terrestre |          9.216 |           4.096 |
| Mediana hasta el primer dibujo, ms    |            232 |             130 |

La descarga inicial estimada se reduce un **92 %**. La estimación suma
JavaScript y CSS con gzip más el tamaño de los mapas y excluye HTML y cabeceras.
El tráfico real depende de la compresión y la caché del servidor. El límite de
compilación es de 64 KiB para esa estimación, 48 KiB para JavaScript bruto y
20 KiB para JavaScript con gzip. [Informe de compilación](original-bundle.json).

El navegador se inició desde cero para cada una de tres muestras por versión,
alternadas en el mismo entorno. Se sirvieron los builds estáticos en local y se
usó Chromium con SwiftShader, una ventana de 1280 × 850 a densidad 1 y movimiento
reducido. Los tiempos fueron 494, 232 y 216 ms para la versión anterior y 182,
130 y 99 ms para la Tierra original. El marcador registra cuándo la aplicación
envía el primer dibujo con la Tierra cargada a WebGL. `PerformanceResourceTiming` excluye la página
HTML del recuento de subrecursos. Los resultados corresponden a estas muestras
locales con GPU emulada. [Todas las muestras](original-runtime.json).

## Reproducir la medición

```sh
npm ci
npx playwright install chromium
npm run build
npm run check:bundle -- --report /tmp/atlas-bundle.json
npm run preview -- --port 4173 --strictPort
```

Con el servidor abierto, ejecuta este comando en otra terminal.

```sh
npm run measure:runtime -- http://127.0.0.1:4173/atlas/ /tmp/atlas-runtime.json
```

Para comparar, compila también `e07fe9e` en un checkout separado y usa el
mismo script de medición con los dos builds. Alterna las versiones y ejecuta
un solo navegador a la vez para reducir la competencia por CPU y GPU.

## Migración de Cesium a WebGL nativo

El 16 de noviembre de 2026 se comparó el build de Cesium, React y Motion
(`9ee8fbf`) con la primera versión WebGL nativa. El JavaScript de build pasó
de 4.615.573 a 41.046 bytes. En una muestra fría por versión, el arranque
pasó de 3.110 a 247 ms y los subrecursos decodificados de 8.312.969 a 627.383
bytes. Las dos muestras se tomaron con Chromium y SwiftShader en local.
[Build de Cesium](before-bundle.json), [build WebGL](after-bundle.json),
[arranque de Cesium](before-runtime.json) y [arranque WebGL](after-runtime.json).
