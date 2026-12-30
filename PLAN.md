# ATLAS — hoja de ruta

El hito activo es la **Fase 4 — Tiempo y viajes**: el globo WebGL 2 nativo
renderiza el dataset **sintético** saneado `public/data/atlas.json` (9 países,
13 ciudades, 8 viajes, 12 vuelos y 9 trayectos terrestres) con coropleta por
días, marcadores con clustering, arcos de vuelo separados en ida y vuelta,
trazos terrestres, línea de tiempo acumulativa con reproducción, panel
**Explorar** (viajes con tours de cámara y filtros por año, continente,
transporte y tipo de lugar), búsqueda sin acentos (`/`), URLs con estado y lista
accesible. Todos los datos visibles siguen etiquetados como `Sintético`.

Se mantiene el avance por fases y un proyecto funcional en cada hito. No se
solicitan ni utilizan datos reales para desarrollar. El siguiente hito es la
Fase 5 (carga local en navegador).

## Fase 0 — Andamiaje

Rama: `fase-0-andamiaje`.

Integrada mediante la [PR #1](https://github.com/alfonsodfernandez/atlas/pull/1),
commit `bcbb4b4` en `main`, tras la indicación de continuar del usuario.

- [x] Inicializar `main` con `.gitignore`, instrucciones de privacidad y enlace
      de `CLAUDE.md` a `AGENTS.md` antes de incorporar código.
- [x] Preparar el monorepo npm: `apps/web`, `packages/timeline-parser` y
      `packages/geo`.
- [x] Preparar Vite + React + TypeScript strict y pantalla inicial en español,
      sin datos personales ni globo operativo.
- [x] Configurar ESLint, Prettier, Vitest y Playwright.
- [x] Preparar guardia de privacidad, hook de pre-commit Husky y pruebas.
- [x] Preparar CI para privacidad, formato, lint, tipos, tests y build.
- [x] Documentar arranque, privacidad, arquitectura y fases.
- [x] Verificar instalación reproducible con `npm ci` y controles locales.
- [x] Comprobar E2E de la pantalla inicial en escritorio y móvil.
- [x] Confirmar CI verde en GitHub antes de fusionar la fase en `main`.

**Criterio de cierre:** `npm ci`, `npm run build` y `npm test` pasan en CI; los
controles adicionales de privacidad, formato, lint y tipos también están verdes.
La publicación comienza en Fase 1 y no bloquea este hito.

## Fase 1 — Globo

La implementación original con Cesium se integró mediante la
[PR #2](https://github.com/alfonsodfernandez/atlas/pull/2), commit `9ee8fbf` en
`main`. Su código, pruebas y captura están registrados en la validación histórica
al final del documento. El usuario ha pedido sustituirla por un motor propio para
reducir la lentitud; sus resultados no validan automáticamente la reescritura.

### Primera versión WebGL nativa

Rama: `fase-1-webgl-nativo`. Integrada en `ffebdb5` mediante la [PR #3](https://github.com/alfonsodfernandez/atlas/pull/3).
[CI de main](https://github.com/alfonsodfernandez/atlas/actions/runs/44167058562) y
[despliegue](https://github.com/alfonsodfernandez/atlas/actions/runs/44167643885)
verificados el 17 de noviembre de 2026.

- [x] Dibujar un elipsoide WGS84 con geometría, cámara, matrices y shaders GLSL
      propios sobre WebGL, con textura NASA, estrellas e iluminación.
- [x] Sustituir la interfaz por TypeScript, DOM y CSS nativos; retirar Cesium,
      React, Motion, Zustand y Tailwind del runtime y sus assets auxiliares.
- [x] Decodificar las fronteras binarias verificadas y dibujarlas en un lote GPU.
- [x] Mantener giro, zoom, inclinación, teclado y gestos táctiles.
- [x] Dibujar al cambiar la escena y pausar la animación cuando el visor o la
      pestaña dejan de estar visibles; respetar movimiento reducido.
- [x] Limitar resolución y densidad de píxeles para controlar el coste gráfico.
- [x] Mantener privacidad, ayuda, proyecto y vista accesible con foco y teclado.
- [x] Conservar atribuciones completas y visibles en escritorio y móvil.
- [x] Liberar recursos y recuperar pérdidas de contexto o fallos de carga.
- [x] Validar matemáticas, geometría, binario y privacidad con pruebas unitarias.
- [x] Verificar el renderizado real y los controles con E2E de escritorio/móvil.
- [x] Cumplir el presupuesto de 64 KiB de JS de build y 24 KiB con gzip.
- [x] Registrar comparación de tamaño y arranque con el mismo método antes/después.
- [x] Confirmar instalación limpia, formato, lint, tipos, tests y build locales.
- [x] Completar el E2E final tras los ajustes de liberación de recursos GPU.
- [x] Confirmar CI verde para la revisión nativa.
- [x] Publicar la revisión nativa y comprobar la URL y sus recursos.

**Criterio de cierre:** globo nativo funcional, presupuesto de descarga comprobado,
pruebas verdes y publicación verificada. Los informes de tamaño y arranque no
sustituyen una medición de FPS en dispositivos físicos.

### Tierra original — versión anterior

Rama: `fase-1-tierra-original`. Integrada como `56776d9`.
[CI](https://github.com/alfonsodfernandez/atlas/actions/runs/44180645130) y
[publicación](https://github.com/alfonsodfernandez/atlas/actions/runs/44180902301)
verificadas. Sus contornos ilustrativos se sustituyen en el hito cartográfico.

- [x] Adoptar la geografía aproximada solicitada, con contornos originales y
      cuadrícula opcional.
- [x] Sustituir los recursos de cartografía de la primera versión nativa.
- [x] Dibujar planeta y estrellas en dos llamadas a la GPU y reutilizar la
      memoria de la cámara.
- [x] Limitar la resolución y la rotación automática. Mantener la interacción
      en el siguiente fotograma disponible.
- [x] Validar la textura, el presupuesto y los controles. La compilación suma
      48.006 bytes de JavaScript y CSS con gzip más el PNG. Las mediciones y su
      método están en [docs/performance/](docs/performance/).
- [x] Verificar la CI y el despliegue.

### Globo cartográfico — versión anterior

Rama: `fase-1-globo-cartografico`. Integrada como `e07fe9e` mediante la
[PR #5](https://github.com/alfonsodfernandez/atlas/pull/5). Sus medidas describen
la versión previa al rediseño del globo.

- [x] Generar una máscara local a partir de Natural Earth 1:110m fijado y registrar
      su procedencia, licencia y hashes.
- [x] Mostrar continentes y fronteras aproximadas en colores planos.
- [x] Conservar giro, zoom, inclinación, teclado, gestos y diálogos accesibles.
- [x] Mantener la rotación como opción explícita y respetar movimiento reducido.
- [x] Dibujar el globo en una llamada WebGL por fotograma y usar un fondo neutro.
- [x] Incluir solo el PNG necesario en el build. Conservar los polígonos fuente fuera de la web.
- [x] Verificar matemáticas, máscara, privacidad y controles con pruebas.
- [x] Cumplir los presupuestos de 40 KiB de JS, 15 KiB con gzip y 44 KiB de
      estimación inicial JS/CSS con gzip más el PNG.
- [x] Registrar medidas comparables y captura real de esta revisión.
- [x] Confirmar CI verde y despliegue público.

**Criterio de cierre:** globo político sencillo con fronteras reconocibles y
simplificadas, presupuesto de descarga comprobado, tests verdes y publicación
verificada. La máscara no acredita precisión topológica ni sirve para geocodificar.

### Globo protagonista — revisión actual

Rama: `fase-1-atlas-globo-central`.

- [x] Reorganizar la pantalla alrededor del planeta, con controles y paneles nativos.
- [x] Identificar ESP/MEX/JPN y sus cifras como ejemplos ficticios, separados de
      cualquier historial de Timeline.
- [x] Permitir centrar la cámara en España, México y Japón desde el panel de ejemplo.
- [x] Activar y desactivar los colores de la demostración y las fronteras.
- [x] Mantener teclado, gestos, reintento, privacidad y alternativa accesible.
- [x] Respetar movimiento reducido y detener la rotación al interactuar.
- [x] Cargar una máscara inicial 1:110m y solicitar el detalle 1:50m al hacer zoom.
- [x] Mantener los canales y el ejemplo coherentes entre los dos niveles de detalle.
- [x] Conservar una pasada WebGL y dibujo bajo demanda fuera de la rotación.
- [x] Verificar diseño, legibilidad, controles y fronteras en escritorio y móvil.
- [x] Registrar medidas y captura de esta revisión sin reutilizar resultados antiguos.
- [x] Confirmar CI y publicación:
      [CI de `6594096`](https://github.com/alfonsodfernandez/atlas/actions/runs/44327023885)
      y [Pages](https://github.com/alfonsodfernandez/atlas/actions/runs/44327355141).

**Criterio de cierre:** globo como escena principal, demostración claramente
ficticia, controles funcionales, detalle progresivo probado y publicación
verificada. Esto no completa las fases de datos personales.

### Rediseño editorial con cartografía SDF — versión anterior

Rama: `fase-1-rediseno-editorial`. Integrada mediante
[PR #7](https://github.com/alfonsodfernandez/atlas/pull/7) (`2fe6c20`,
[CI](https://github.com/alfonsodfernandez/atlas/actions/runs/45039055071),
[Pages](https://github.com/alfonsodfernandez/atlas/actions/runs/45039185731)) y
[PR #8](https://github.com/alfonsodfernandez/atlas/pull/8) (`4685a25`,
[CI](https://github.com/alfonsodfernandez/atlas/actions/runs/45075759319),
[Pages](https://github.com/alfonsodfernandez/atlas/actions/runs/45075906481)).

- [x] Lienzo a pantalla completa, paleta editorial papel/tinta/terracota e índice
      lateral de ejemplo (`ES`, `MX`, `JP`).
- [x] Máscaras SDF con envoltura horizontal en el antimeridiano, renderizado
      HiDPI, picking de ejemplo sobre el elipsoide, inercia, zoom al cursor y
      vuelos en arco.
- [x] Reconstrucción de fronteras interiores como _hairlines_ constantes en
      espacio de pantalla y cierre en `40.957 B` de JS bruto (3 bytes de margen).

### Pulido web — Oleada 1 — versión anterior

Rama: `fase-1-pulido-oleada-1`. Integrada mediante
[PR #9](https://github.com/alfonsodfernandez/atlas/pull/9) (`7c4894f`,
[CI](https://github.com/alfonsodfernandez/atlas/actions/runs/51822568319),
[Pages](https://github.com/alfonsodfernandez/atlas/actions/runs/51822793840)).

- [x] Recuperar margen en el presupuesto JS (`40.957 B → 37.432 B`) con sprite
      SVG en `index.html`, compactación GLSL en build y `createGlobeRenderer`
      como función fábrica con clausura.
- [x] Añadir favicon SVG inline (elimina el 404 de `/favicon.ico`), metadatos
      Open Graph/Twitter, `<noscript>` accesible y política CSP en build.
- [x] Versionar ambos mapas SDF por SHA-256 compartido entre preload y `fetch`,
      añadir reintento diferido del mapa de detalle y aviso visible/accesible
      ante fallo (`status-notice`).
- [x] Centralizar textos en `texts.ts`, evitar tooltips pegados tras toque,
      elevar objetivos táctiles móviles a 44 px (manteniendo 320 px sin
      desbordamiento), cerrar `<dialog>` al pulsar fuera y sincronizar hover
      bidireccional índice ↔ globo.
- [x] Excluir `public/data/README.md` de `apps/web/dist/`, alinear Vite y el
      límite de `map.test.ts` (64 KiB), reforzar `check-privacy.ts` (KML/GPX y
      firmas 7z/RAR/bzip2/xz/zstd) y normalizar `ATLAS_BASE_PATH` en despliegue.
- [x] Actualizar capturas reales, métricas en `docs/performance/` y documentación.
- [x] Confirmar CI y publicación verificadas (HTTP 200 con favicon inline y CSP).

**Criterio de cierre:** margen de bundle recuperado, bugs visibles de producción
resueltos, controles táctiles y de accesibilidad verificados y CI/publicación
verdes.

### Calidad cartográfica y cámara adaptativa — Oleada 2 — versión anterior

Rama: `fase-1-pulido-oleada-2`. Integrada mediante
[PR #10](https://github.com/alfonsodfernandez/atlas/pull/10) (`f1c7b17`,
[CI](https://github.com/alfonsodfernandez/atlas/actions/runs/51835205556),
[Pages](https://github.com/alfonsodfernandez/atlas/actions/runs/51835411098)).

- [x] Regenerar máscaras SDF con cuantización impar `5/4/5` y distancia de
      frontera combinada (mínimo + media), eliminando islas cuadradas y mesetas
      `0.5` (`22.264 B` base / `63.716 B` detalle).
- [x] Simplificar el fragment shader a una sola lectura uniforme `texture()`
      sin ramas no uniformes, con fronteras interiores continuas y trazo único
      en países resaltados al hacer zoom.
- [x] Subir la malla por defecto a `96 × 48` y calcular el plano `near` dinámico.
- [x] Activar picking a resolución nativa empaquetado a 1 bit (preserva islas
      pequeñas como Canarias y Baleares).
- [x] Añadir arrastre anclado al cursor (respaldo `cos(lat)`), doble clic para
      zoom suave, paso de teclado adaptativo al zoom, encuadre adaptativo
      `countryRange`, deselección al clicar fuera o pulsar `Escape`, y atajos
      `Espacio`, `F`, `T` y `?`.
- [x] Actualizar `docs/cartografia.md`, capturas reales y métricas en
      `docs/performance/`.
- [x] Confirmar CI y publicación verificadas (HTTP 200 con
      `maps/atlas-map.png?v=d17038cb`).

**Criterio de cierre:** costas e islas pequeñas suaves, fronteras continuas en
una sola pasada WebGL uniforme, picking funcional en Canarias, cámara adaptativa
probada y CI/publicación verificadas.

### IDs de país, LUT GPU y modularización — Oleada 3 (revisión actual)

Rama: `fase-1-arquitectura-oleada-3`. Integrada mediante
[PR #11](https://github.com/alfonsodfernandez/atlas/pull/11) (`0afe711`,
[CI](https://github.com/alfonsodfernandez/atlas/actions/runs/51937123072),
[Pages](https://github.com/alfonsodfernandez/atlas/actions/runs/51937307493)).

- [x] Separar cartografía en tierra SDF indexada de 4 bits (`atlas-map*.png`)
      e IDs canónicos `R8` `1..242` (`atlas-ids*.png`) con dilatación Voronoi
      costera de 2 px y relleno oceánico determinista (`22.119 B` base /
      `61.142 B` detalle).
- [x] Mantener IDs canónicos consistentes entre 1:110m y 1:50m (`ESP=67`,
      `MEX=140`, `JPN=111`) y validarlos desde `texts.ts` y `scripts/map.test.ts`.
- [x] Sustituir el canal azul de ejemplo y las bounding boxes hardcodeadas por
      lectura uniforme `2×2` sobre `uIds` (`R8`), fronteras híbridas (analíticas
      de cerca y mipmapeadas en `RG8` de lejos) y LUT GPU `256×1` `RGBA8`
      pre-mezclada en una sola pasada WebGL.
- [x] Exponer `setCountryStyles` en `GlobeHandle` listo para coropletas
      dinámicas de la Fase 3 manteniendo el ejemplo ficticio `ESP`/`MEX`/`JPN`.
- [x] Modularizar el motor en `apps/web/src/globe/camera.ts`, `textures.ts`,
      `input.ts` y `GlobeRenderer.ts` usando funciones libres para mantener
      `38.704 B` bruto / `15.355 B` gzip bajo los límites existentes.
- [x] Añadir pruebas unitarias de capas/LUT/picking (`textures.test.ts`),
      actualizar `map.test.ts`, `check-bundle.mjs`, `e2e/home.spec.ts`,
      capturas reales e informes en `docs/performance/`.
- [x] Confirmar CI y publicación verificadas (HTTP 200 con
      `maps/atlas-map.png?v=fc2b54da` y `maps/atlas-ids.png?v=e64ca5b1`).

**Criterio de cierre:** arquitectura `R8` + LUT `256×1` en una sola pasada
WebGL, motor modularizado, los cuatro presupuestos de compilación verdes,
capturas revisadas en escritorio/móvil/zoom y CI/publicación verificadas.

## Fase 2 — Datos

Rama: `fase-2-datos`. Integrada mediante
[PR #12](https://github.com/alfonsodfernandez/atlas/pull/12) (`bb267f5`,
[CI](https://github.com/alfonsodfernandez/atlas/actions/runs/52736581569),
[Pages](https://github.com/alfonsodfernandez/atlas/actions/runs/52736903276)).

- [x] Investigar documentación y ejemplos actuales de las exportaciones de
      Timeline; guardar fuentes y fecha de consulta antes de programar parsers
      ([docs/formatos-timeline.md](docs/formatos-timeline.md), 2026-12-26).
- [x] Autodetectar Android on-device, iOS, Takeout semántico y Records antiguo.
- [x] Normalizar visitas y movimientos; validar coordenadas, fechas y tipos.
- [x] Leer fichero, carpeta o ZIP (lector isomórfico `DecompressionStream`) y
      deduplicar fuentes con solapes temporales.
- [x] Crear muestras sintéticas inequívocas de 2,5 años y los cuatro formatos:
      base europea (Madrid), viajes por Europa, Asia y América, vuelos y
      trayectos terrestres (`packages/timeline-parser/src/synthetic.ts`).
- [x] Definir cómo generar y revisar fixtures sintéticas sin abrir una excepción
      general al control de privacidad (generación reproducible en memoria en
      TypeScript; cero excepciones añadidas en `scripts/check-privacy.ts`).
- [x] Incorporar países/regiones Natural Earth, ciudades GeoNames y aeropuertos
      OurAirports offline, con licencias y pasos reproducibles
      ([docs/datos-geo.md](docs/datos-geo.md), `scripts/prepare-geo.mjs`).
- [x] Geocodificar país, región, ciudad y continente; probar fronteras y mar.
- [x] Agrupar lugares y ciudades; detectar viajes, escalas y vuelos.
- [x] Definir y validar con Zod v4 el esquema versionado (`v1`) de `atlas.json`.
- [x] Aplicar exclusiones (círculo y polígono), precisión de ciudad y fechas
      reducidas antes de generar la salida; probar que no escapa ningún punto
      excluido (`assertNoExcludedCoordinates`).
- [x] Detectar candidatos a casa/trabajo y emitir avisos solo en el equipo local.
- [x] Implementar CLI `npm run ingest -- <ruta>` con resumen e informe de
      privacidad y generar `public/data/atlas.json` sintético por defecto.
- [x] Probar parsers, normalización, fusión, clustering, viajes, vuelos y saneado.

**Criterio de cierre:** la CLI convierte muestras sintéticas en un `atlas.json`
válido, saneado y con pruebas verdes, sin servicios de geocodificación remotos.
La interfaz visible sigue mostrando únicamente el ejemplo ficticio `ESP`/`MEX`/`JPN`
hasta la Fase 3.

## Fase 3 — Visualización de datos

Rama: `fase-3-visualizacion`. Integrada mediante
[PR #13](https://github.com/alfonsodfernandez/atlas/pull/13) (`b5699a9`,
[CI](https://github.com/alfonsodfernandez/atlas/actions/runs/52741914614),
[Pages](https://github.com/alfonsodfernandez/atlas/actions/runs/52742265904)).

- [x] Colorear países según días visitados (rampa logarítmica en terracota sobre
      la LUT GPU `256×1`, con leyenda e interruptor).
- [x] Puntos por ciudad con tamaño, clustering y niveles de detalle
      (`zoomLodBucket`, anillos concéntricos y ampliación al pulsar).
- [x] Arcos de vuelo animados y trazos terrestres activables (`V`, `G`, `C`, `F`;
      respetan `prefers-reduced-motion`).
- [x] Panel de país/ciudad con fechas, días, ciudades, viajes relacionados y
      conexiones (panel lateral en escritorio, hoja inferior en móvil).
- [x] Vuelos de cámara al seleccionar un lugar y cabecera de estadísticas con
      etiqueta `Sintético`.
- [x] E2E de selección, capas, coropleta, panel de detalle y lista accesible de
      9 países y 13 ciudades (también sin WebGL).

**Criterio de cierre:** el dataset sintético se representa correctamente y sus
lugares se pueden explorar en el globo y en una alternativa accesible de lista.

## Fase 4 — Tiempo y viajes

Rama: `fase-4-tiempo-viajes`.

- [x] Línea de tiempo acumulativa y reproducción mensual (`650 ms`) que
      actualizan países, ciudades y rutas y muestran el viaje activo.
- [x] Lista de viajes en el panel **Explorar** con tarjetas y recorridos de
      cámara guiados entre sus paradas (`←`, reproducir/pausar, `→` y selección
      directa).
- [x] Filtros combinables por año, continente, modo de transporte y tipo de
      lugar (base o destinos), con contador en la cabecera y reinicio.
- [x] Búsqueda sin acentos de países, ciudades y viajes visitados (atajo `/`,
      navegación por teclado y enfoque automático de cámara).
- [x] URLs con estado sincronizadas (`history.replaceState` / `popstate`) por
      país, ciudad, viaje, filtros y mes, más acción **Copiar enlace**.
- [x] E2E del efecto acumulativo de la línea de tiempo, los filtros, tours de
      viaje, búsqueda sin acentos y URLs con estado (escritorio y móvil).

**Criterio de cierre:** filtros, búsqueda, reproducción y enlaces directos muestran
una selección coherente en el globo y los paneles.

## Fase 5 — Carga en navegador

Rama prevista: `fase-5-carga-local`.

- [ ] Arrastrar y soltar JSON/ZIP, con límites y errores comprensibles.
- [ ] Reutilizar parsers isomórficos en Web Worker sin subida a servidores.
- [ ] Configurar exclusiones y mostrar el informe de privacidad antes de descargar.
- [ ] Previsualizar datos procesados y descargar únicamente `atlas.json` saneado.
- [ ] Verificar mediante pruebas que los originales no generan peticiones de red.

**Criterio de cierre:** cualquier visitante puede explorar su propio historial y
descargar su atlas saneado con procesamiento íntegramente local.

## Fase 6 — Extras

Rama prevista: `fase-6-extras`.

- [ ] Estadísticas y gráficos por año, continente, país y transporte.
- [ ] Logros con reglas verificables y tarjeta para compartir.
- [ ] Mapa de calor opcional y fotos por viaje.
- [ ] Lugares manuales, ocultaciones y personalización de viajes en configuración.

**Criterio de cierre:** los extras usan datos agregados y respetan exclusiones y
las preferencias de precisión del usuario.

## Fase 7 — Pulido

Rama prevista: `fase-7-pulido`.

- [ ] Medir y mejorar carga, fluidez del motor propio y rendimiento en móvil.
- [ ] Revisar accesibilidad, teclado, contraste y movimiento reducido.
- [ ] Completar traducción al inglés sobre los textos centralizados.
- [ ] Completar E2E y medir Lighthouse en la parte no WebGL; objetivo ≥90 en
      rendimiento, accesibilidad y buenas prácticas.
- [ ] Documentar exportación actual de Android, iOS y Takeout con fuentes.
- [ ] Añadir capturas/GIF reales y guía final de carga y despliegue.

**Criterio de cierre:** aplicación documentada, accesible y verificada en los
dispositivos objetivo; registrar resultados medidos y sus límites.

## Decisiones / Pendiente de Alfonso

- **Cambio autorizado de arquitectura:** el usuario indica que todo va demasiado
  lento y solicita programar la Tierra a mano y en bajo nivel. Se adopta WebGL
  directo con TypeScript/GLSL y una interfaz DOM/CSS. Esta petición sustituye la
  decisión inicial de Cesium y los frameworks de UI; se conserva Vite como
  herramienta de desarrollo y build.
- **Rendimiento medido antes del cambio:** el build de `9ee8fbf` contiene
  4.615.573 bytes de JS y 1.258.993 bytes con gzip, además de unos 14 MB de archivos
  publicados y 342 assets auxiliares del SDK. Informe exacto en
  [before-bundle.json](docs/performance/before-bundle.json).
- **Método de arranque:** Chromium con SwiftShader, navegador frío, viewport
  1280 × 850 a densidad 1, movimiento reducido y servidor local. La referencia
  registró 3.110 ms hasta el marcador de globo preparado y 3.406 ms hasta el de
  fronteras, 24 solicitudes y 8.312.969 bytes de recursos decodificados. Fuente:
  [before-runtime.json](docs/performance/before-runtime.json). Los marcadores
  miden inicialización de la aplicación, no FPS ni el fin de toda la rasterización.
- **Referencia del primer motor nativo:** su build contiene 41.046 bytes de JS y
  14.920 bytes con gzip, dentro de los límites de 64 KiB y 24 KiB. La estimación
  inicial de JS/CSS con gzip y mapas es de 590.694 bytes, dentro de 700 KiB.
  La reducción de JavaScript bruto es del 99,1 %. Las métricas exactas y los
  límites de la comparación están en [docs/performance/README.md](docs/performance/README.md).
- **Cartografía actual:** pares de tierra SDF de 4 bits (`atlas-map*.png`) e
  IDs canónicos `R8` `1..242` (`atlas-ids*.png`) de Natural Earth 1:110m
  (1024 × 512) y 1:50m (2048 × 1024, cargado al acercarse). Las fuentes locales
  contienen 177 y 242 entidades y tienen licencia de dominio público. Las
  máscaras son de visualización, no un geocodificador. La procedencia y los
  hashes se documentan en [docs/cartografia.md](docs/cartografia.md).
- **Dataset visible:** el visor renderiza `public/data/atlas.json`
  (`synthetic: true`, 20.529 B, 9 países, 13 ciudades, 8 viajes, 12 vuelos y
  9 trayectos terrestres) con la etiqueta `Sintético` y el aviso de que no es el
  historial de Alfonso. La LUT GPU `256×1` colorea esos países con una rampa
  logarítmica cálida en terracota. Se conserva la atribución de Natural Earth y
  se añade la de GeoNames (CC BY 4.0).
- **Presentación actual:** el globo ocupa la escena principal con 1 a 3 pasadas
  WebGL 2 por fotograma (tierra con `depthMask`, cintas de vuelos/trayectos con
  separación de ida/vuelta y marcadores con clustering). La cabecera resume los
  totales y ofrece búsqueda (`/`), panel **Explorar** (viajes con tours y
  filtros combinables) y ayuda; la barra inferior ofrece línea de tiempo
  acumulativa con reproducción mensual; el panel lateral (hoja inferior en
  móvil) muestra país/ciudad/viaje con **Copiar enlace**, y la **Vista
  accesible** permite recorrer los 9 países y 13 ciudades incluso sin WebGL. La
  rotación respeta las preferencias de movimiento y se detiene al interactuar.
- **Presupuestos y medidas:** hasta 96 KiB de JS bruto, 32 KiB de JS con gzip y
  68 KiB de estimación inicial JS/CSS/`data/atlas.json` con gzip más los mapas
  base; el detalle tiene un límite separado de 64 KiB. La Fase 4 registra
  88.065 B de JS bruto (30.661 B gzip), 28.389 B / 5.744 B gzip de CSS,
  20.529 B / 3.022 B gzip de `atlas.json`, y estima 61.546 B de carga inicial.
  [Comparación](docs/performance/README.md).
- **Fases:** las Fases 0, 1 (Oleadas 1–3), 2, 3 y 4 están completadas (con datos
  sintéticos). El siguiente hito es la Fase 5 (carga local en navegador).
- **Privacidad:** se mantienen el `.gitignore`, el hook del índice y el control
  de CI sin ninguna excepción nueva. Los parsers y el saneado de Fase 2
  descartan `wifiScan`, aplican zonas de exclusión y bloquean fugas antes de
  escribir `atlas.json`.
- **Investigación:** formatos actuales de Timeline verificados el 2026-12-26 en
  [docs/formatos-timeline.md](docs/formatos-timeline.md).
- **Datos de desarrollo:** `public/data/atlas.json` (20.529 B) contiene un
  historial sintético inventado generado desde TypeScript; no es el historial de
  Alfonso.
- **Hosting:** GitHub Pages publicó la revisión de la Fase 3 (`b5699a9`,
  [CI `52741914614`](https://github.com/alfonsodfernandez/atlas/actions/runs/52741914614),
  [Pages `52742265904`](https://github.com/alfonsodfernandez/atlas/actions/runs/52742265904))
  y se verificó su carga en vivo (`HTTP 200`, `atlas.json` sintético y CSP).
  Cada publicación usa la revisión actual de `main` con CI correcta.
- **Git:** ramas por fase, commits convencionales y merge con comprobaciones
  verdes. Nunca `push --force` a `main`.
- **Pendiente de Alfonso, más adelante:** exportar su historial en su propio
  equipo y decidir zonas de exclusión y lugares públicos. Ninguno de esos datos
  es necesario para desarrollar el visor.

## Validación de la Fase 4

- `apps/web/src/data/filters.ts` implementa funciones puras para meses
  acumulativos de la línea de tiempo, opciones/conexiones de viaje, filtrado
  combinado (año, continente, transporte, tipo de lugar y mes), búsqueda
  normalizada sin acentos y lectura/serialización de URLs con estado
  (`parseUrlState` / `serializeUrlState`).
- `apps/web/src/ui/panels.ts` modulariza el render HTML de los paneles de
  detalle (país, ciudad y viaje con controles de recorrido y **Copiar enlace**),
  tarjetas de viaje, filtros y resultados de búsqueda sin incorporar Zod en el
  bundle web.
- `apps/web/src/globe/layers.ts` añade selección de tipo `trip`, resaltado de
  la parada activa en tours de cámara, altura de arco contenida y separación
  vertical determinista para vuelos de ida y vuelta.
- `apps/web/src/app.ts` y `apps/web/src/styles.css` integran la barra de línea
  de tiempo con reproducción (`650 ms`), panel **Explorar** (hoja inferior en
  móvil con cierre automático al abrir el detalle de un viaje), búsqueda con
  atajo `/` y sincronización bidireccional de URLs (`history.replaceState` /
  `popstate`), con limpieza explícita de temporizadores.
- Los cuatro presupuestos de Fase 4 permanecen verdes
  ([informe de compilación](docs/performance/fase-4-bundle.json)):
  - JS bruto: **88.065 / 98.304 B** (10.239 B de margen).
  - JS gzip: **30.661 / 32.768 B** (2.107 B de margen).
  - Carga inicial estimada (JS + CSS + `atlas.json` gzip + mapas base):
    **61.546 / 69.632 B** (8.086 B de margen).
  - Mapas de detalle diferidos (1:50m): **61.142 / 65.536 B** (sin precarga).
- Arranque frío en Chromium + SwiftShader (1280 × 850, densidad 1, movimiento
  reducido, servidor local): **380 ms** hasta globo preparado, 2 tareas largas
  (246 ms), 5 subrecursos y **159.102 B** decodificados
  ([muestra](docs/performance/fase-4-runtime.json)). No mide FPS en hardware
  físico.
- 6 capturas WebGL reales revisadas (escritorio general, línea de tiempo en
  `2024-06`, viajes con tour de `Tokyo - Osaka`, búsqueda `japon` con filtros,
  móvil general y cajón móvil de filtros); vistas generales actualizadas en
  `docs/images/globo-atlas.png` y `docs/images/globo-atlas-movil.png`.
- Pruebas locales: **120/120 pruebas Vitest** (12 archivos, incluidos 6 tests de
  filtros y 5 de capas) y **30/30 pruebas E2E Playwright** (15 escritorio +
  15 móvil), verificando línea de tiempo acumulativa y reproducción, filtros por
  año/continente/transporte/tipo, viajes con recorrido, búsqueda sin acentos y
  enlaces con estado.

## Validación de la Fase 3

- `apps/web/src/data/atlas.ts` carga y valida `public/data/atlas.json` con una
  guarda ligera en tiempo de ejecución (sin incluir Zod en el bundle web),
  calcula la coropleta logarítmica en terracota y enlaza los aeropuertos
  periféricos con la ciudad visitada más cercana (< 55 km).
- `apps/web/src/globe/` incorpora capas WebGL 2 de cintas de vuelos/trayectos
  (extrusión en espacio de pantalla, pulsos acotados en `reducedMotion` y
  trazos discontinuos terrestres) y marcadores con clustering (`zoomLodBucket`,
  anillos concéntricos y picking prioritario sobre el picking de país).
- Compactación de identificadores GLSL de rutas y marcadores en
  `apps/web/vite.config.ts` (`glslIds`), manteniendo los cuatro presupuestos de
  Fase 3 verdes ([informe de compilación](docs/performance/fase-3-bundle.json)):
  - JS bruto: **65.045 / 65.536 B** (491 B de margen).
  - JS gzip: **23.931 / 24.576 B** (645 B de margen).
  - Carga inicial estimada (JS + CSS + `atlas.json` gzip + mapas base):
    **53.818 / 57.344 B** (3.526 B de margen).
  - Mapas de detalle diferidos (1:50m): **61.142 / 65.536 B** (sin precarga).
- Arranque frío en Chromium + SwiftShader (1280 × 850, densidad 1, movimiento
  reducido, servidor local): **492 ms** hasta globo preparado, 2 tareas largas
  (330 ms), 5 subrecursos y **128.929 B** decodificados
  ([muestra](docs/performance/fase-3-runtime.json)). No mide FPS en hardware
  físico.
- 6 capturas WebGL reales revisadas (escritorio general, capas desactivadas,
  Japón, Tokyo con `MAD → HND`, móvil general y hoja inferior en España); vistas
  generales actualizadas en `docs/images/globo-atlas.png` y
  `docs/images/globo-atlas-movil.png`.
- Pruebas locales: **113/113 pruebas Vitest** (11 archivos) y **24/24 pruebas
  E2E Playwright** (12 escritorio + 12 móvil), incluyendo coropleta, capas
  `V`/`G`/`C`/`F`, panel de detalle, vuelo a Tokyo, picking en Canarias, lista
  accesible de 9 países y 13 ciudades (también sin WebGL), objetivos móviles
  `>= 44 px` y `320 px` sin desbordamiento.

## Validación de la Fase 2

- `node scripts/prepare-geo.mjs --check` verifica en offline los 5 datasets
  fijados en `packages/geo/data/`: **242 países** (`ESP=67`, `MEX=140`,
  `JPN=111`), **294 regiones** Natural Earth 1:50m Admin 1, **3.803 nombres**
  GeoNames admin1, **34.313 ciudades** y **5.340 aeropuertos** con IATA único
  ([docs/datos-geo.md](docs/datos-geo.md)).
- `npm run ingest -- --synthetic` genera `public/data/atlas.json` (**20.529 B**,
  esquema Zod `v1`, `synthetic: true`): 4 fuentes procesadas + 1 ignorada,
  46 visitas brutas (3 duplicadas), 22 actividades (1 duplicada), **9 países**,
  **13 ciudades**, **8 viajes**, **12 vuelos**, **9 trayectos terrestres**,
  12 visitas excluidas, 1 `wifiScan` descartado y **0 candidatos casa/trabajo
  sin cubrir**.
- `npm run check:privacy` pasa sin añadir ninguna excepción al scanner.
- `node scripts/prepare-map.mjs --check`, `npm run check`, `npm run build` y
  `npm run test:e2e` correctos: **105/105 pruebas Vitest** (9 archivos),
  **24/24 pruebas E2E** y `npm audit --audit-level=low` con **0
  vulnerabilidades** (tras resolver `cross-spawn` y `minimatch` en
  dependencias de desarrollo con `npm audit fix`).
- Los cuatro presupuestos del visor web permanecen intactos
  (`JS 38.704 / 40.960`, `JS gzip 15.355 / 15.360`,
  `carga inicial 40.853 / 45.056`, `detalle combinado 61.142 / 65.536`).

## Validación de la Oleada 3

- `node scripts/prepare-map.mjs --check` reproduce `atlas-map.png` (14.232 B),
  `atlas-ids.png` (7.887 B), `atlas-map-detail.png` (42.393 B) y
  `atlas-ids-detail.png` (18.749 B) byte a byte.
- `npm run check` y `npm run build` correctos. Pasan las 63 pruebas unitarias
  (incluidas las nuevas pruebas de capas, LUT y picking en `textures.test.ts`)
  y las 24 pruebas E2E en escritorio y emulación móvil.
- Los cuatro presupuestos siguen verdes (`JS 38.704 / 40.960`,
  `JS gzip 15.355 / 15.360`, `carga inicial 40.853 / 45.056`,
  `detalle combinado 61.142 / 65.536`).
- Inspección visual completada en escritorio, móvil, zoom de España (fronteras
  ON y OFF), hover y Canarias: fronteras interiores continuas sin huecos en
  zoom, trazo fino en vista global/móvil y sin escalones ni doble línea.
- [Mediciones](docs/performance/README.md),
  [captura de escritorio](docs/images/globo-atlas.png) y
  [captura móvil](docs/images/globo-atlas-movil.png).

## Validación de la Oleada 2

- `node scripts/prepare-map.mjs --check` reproduce `atlas-map.png` (22.264 B) y
  `atlas-map-detail.png` (63.716 B) byte a byte.
- `npm run check` y `npm run build` correctos. Pasan las 59 pruebas unitarias y
  las 24 pruebas E2E en escritorio y emulación móvil.
- Se verifican visualmente en escritorio, móvil y zoom de España/Canarias las
  costas suaves, islas sin bloques cuadrados, fronteras interiores continuas y
  trazo único en España–Portugal/Francia.
- Se verifican picking en Tenerife, atajos `F`, `T`, `?`, `Escape` y doble clic.
- [Mediciones](docs/performance/README.md),
  [captura de escritorio](docs/images/globo-atlas.png) y
  [captura móvil](docs/images/globo-atlas-movil.png).

## Validación de la Oleada 1

- `node scripts/prepare-map.mjs --check` reproduce `atlas-map.png` (22.909 B) y
  `atlas-map-detail.png` (65.459 B) byte a byte.
- `npm run check` y `npm run build` correctos. Pasan las 58 pruebas unitarias y
  las 22 pruebas E2E en escritorio y emulación móvil.
- Se verifican favicon inline, política CSP en build sin errores de consola ni
  404, cierre de diálogo por fondo, hover bidireccional índice ↔ globo,
  objetivos móviles ≥ 44 px sin tooltip pegado tras toque, ausencia de
  desbordamiento a 320 px y aviso accesible ante HTTP 503 en el mapa de detalle.
- `dist/data/README.md` queda excluido del build publicado y comprobado en
  `check-bundle.mjs`. [Mediciones](docs/performance/README.md).
- [Captura de escritorio](docs/images/globo-atlas.png) y
  [captura móvil](docs/images/globo-atlas-movil.png) actualizadas.

## Validación del rediseño del globo

- `node scripts/prepare-map.mjs --check` reproduce ambos niveles cartográficos.
- `npm run check` y `npm run build` correctos. Pasan las 48 pruebas unitarias y
  las 16 pruebas de navegador en escritorio y emulación móvil.
- El globo conserva el mapa base si la petición del detalle responde con error.
  Se comprobó con una respuesta HTTP 503 simulada en Chromium.
- El mapa base se solicita una vez. El detalle llega al acercarse y se conserva
  para recuperar WebGL. [Mediciones](docs/performance/README.md).
- [Captura de escritorio](docs/images/globo-atlas.png) y
  [captura móvil](docs/images/globo-atlas-movil.png). Se revisó también a 320 px,
  en tablet y en horizontal, con el globo y los controles en filas propias.

## Validación histórica del globo cartográfico

- `node scripts/prepare-map.mjs --check` reproduce la máscara de 17.081 bytes.
- `npm run check` y `npm run build` correctos. Pasan las 45 pruebas unitarias.
- Pasan las 14 pruebas de navegador en escritorio y con emulación móvil. Se
  comprueban el dibujo, las fronteras, la recuperación WebGL y los controles.
- La compilación carga 32.757 bytes estimados. [Mediciones](docs/performance/README.md).
- [Captura del visor](docs/images/globo-cartografico.png).
- La revisión `e07fe9e` pasó la
  [CI](https://github.com/alfonsodfernandez/atlas/actions/runs/44263054207) y se
  publicó mediante [Pages](https://github.com/alfonsodfernandez/atlas/actions/runs/44263356579).

## Validación histórica de la primera reescritura nativa

Comprobaciones locales comunicadas para la revisión nativa:

- `npm ci`, `npm run check` y `npm run build`: correctos; 48 pruebas Vitest verdes.
- JavaScript de build: **41.046 bytes brutos / 14.920 bytes gzip** frente a
  **4.615.573 / 1.258.993** anteriores. Reducción del 99,1 % en JS bruto.
- CSS con gzip: 4.011 bytes. NASA: 356.467 bytes. Fronteras: 215.296 bytes.
  Estimación inicial de JS/CSS con gzip y mapas: 590.694 bytes; excluye HTML y
  cabeceras. `check:bundle` cumple los tres presupuestos registrados.
- Una muestra fría por versión con el mismo método dio **3.110 → 247 ms** hasta
  el marcador del globo y **3.406 → 292 ms** hasta el de fronteras. Los subrecursos
  pasaron de 24 a 5; sus bytes decodificados, de 8.312.969 a 627.383. Se observaron
  6 tareas largas / 735 ms antes y 1 / 139 ms después.
- Captura real del visor: [webgl-nativo.png](docs/images/webgl-nativo.png).
- Informes: [before-bundle.json](docs/performance/before-bundle.json),
  [after-bundle.json](docs/performance/after-bundle.json),
  [before-runtime.json](docs/performance/before-runtime.json) y
  [after-runtime.json](docs/performance/after-runtime.json).
  [Método y reproducción](docs/performance/README.md).

La ejecución E2E final pasa los 14 casos en 35,9 segundos, incluidos recuperación
de contexto, gestos táctiles, imagen real y reposo sin dibujar. La CI de `8020fb0`
pasa en [push](https://github.com/alfonsodfernandez/atlas/actions/runs/43900026345)
y [PR](https://github.com/alfonsodfernandez/atlas/actions/runs/43900237582).
La [PR #3](https://github.com/alfonsodfernandez/atlas/pull/3) se integró como
`ffebdb5` y se verificó la versión pública. Las cifras de SwiftShader describen
el entorno de prueba y la disponibilidad inicial del globo.

## Validación histórica de Fase 0

Comprobado en local con Node.js 24 y npm 11:

- `npm ci`: instalación reproducible e instalación del hook correctas.
- `npm run check`: privacidad, formato, ESLint y TypeScript strict correctos;
  34 pruebas Vitest verdes.
- `npm run build`: build estático generado en `apps/web/dist/`.
- `npm run test:e2e`: 4 casos verdes entre escritorio y móvil, incluidos selección
  de fases, teclado, Escape y restauración del foco en el diálogo de privacidad.
- E2E sin errores de consola ni peticiones a servicios externos; sin desbordamiento
  horizontal, también comprobado a 320 px de ancho.
- Captura real de la pantalla inicial en `docs/images/fase-0.png`.
- Una ejecución posterior de CI detectó una carrera al reabrir el diálogo tras
  pulsar Escape. Se reprodujo localmente (5 fallos en 20 repeticiones) y se
  eliminó el evento de cierre nativo que sobrescribía una apertura nueva.
  El E2E ahora repite cierres y reaperturas sin pausas artificiales.
  Tras la corrección pasan 20 repeticiones entre escritorio y móvil, y vuelve a
  pasar la suite completa de 4 E2E. CI conserva trazas y capturas al fallar.
- `npm audit`: ninguna vulnerabilidad tras actualizar la resolución de
  `minimatch` y regenerar el lockfile.

CI completa de GitHub superada el 15 de noviembre de 2026 para `34f5097`:
[ejecución de CI](https://github.com/alfonsodfernandez/atlas/actions/runs/43740197181).
La integración de la Fase 0 se registra en la
[PR #1](https://github.com/alfonsodfernandez/atlas/pull/1), fusionada en `main`
como `bcbb4b4`.

La Fase 0 no tuvo despliegue público. Sus resultados describen el andamiaje de
ese momento, no la verificación del globo de la Fase 1.

## Validación histórica de Fase 1 con Cesium

Comprobado en el entorno de desarrollo:

- `npm ci`, `npm run check` y `npm run build`: correctos; 37 pruebas Vitest verdes.
- `npm run test:e2e`: 10 casos verdes en escritorio y móvil. Cesium se renderiza
  realmente mediante WebGL 2; se comprueban cámara, inclinación, teclado, capas,
  rotación, movimiento reducido, privacidad y alternativa sin WebGL.
- La carga básica no produce errores ni peticiones a servicios externos.
- La cartografía coincide con sus hashes y mantiene anillos cerrados y
  coordenadas válidas. `node scripts/prepare-maps.mjs` reproduce los assets.
- `actionlint` valida los workflows; `npm audit` no detecta vulnerabilidades.
- Captura real con fronteras en `docs/images/fase-1.png`. La geometría de las
  fronteras se prepara de forma asíncrona tras cargar el globo.
- Se corrigió la estructura de copia de `vite-plugin-static-copy` 4: se retira
  el prefijo `node_modules/cesium/Build/Cesium` para servir `/atlas/cesium/`.
- Las pruebas usan SwiftShader y no constituyen una medición de FPS en hardware
  de escritorio o móvil; esa medición corresponde al pulido de la Fase 7.
- El 16 de noviembre se identificó un retraso en los metadatos de cámara bajo
  renderizado por software: la cámara ya había girado, pero el evento del
  siguiente frame aún no había actualizado su descripción. Ahora se lee la
  posición real inmediatamente después de cada comando, sin ampliar los tiempos
  de espera de las pruebas ni modificar el movimiento de la cámara.

CI completa superada para `8e20b0a` el 16 de noviembre de 2026 tanto en
[push](https://github.com/alfonsodfernandez/atlas/actions/runs/43832305994) como en
[PR](https://github.com/alfonsodfernandez/atlas/actions/runs/43832314199).
La integración de este hito se sigue en la
[PR #2](https://github.com/alfonsodfernandez/atlas/pull/2).

En esa verificación histórica faltaba comprobar la publicación. La API de Pages
devolvía 403 y la URL esperada devolvía 404. El navegador compartido tampoco pudo
abrir la configuración en aquella sesión por un error del entorno y se documentó
el paso manual. Después, el usuario mostró la fuente GitHub Actions guardada;
el despliegue actual debe verificarse de nuevo.

En esa revisión no se verificó una URL pública ni el funcionamiento con claves
opcionales de Cesium ion o Google. Esos modos pertenecen a la implementación
anterior y se retiran en la reescritura nativa.
