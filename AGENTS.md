# ATLAS — instrucciones para agentes

## Alcance y decisión vigente

El hito vigente es la **Fase 4 — Tiempo y viajes**: el globo WebGL 2 propio en
TypeScript/CSS nativos muestra únicamente `public/data/atlas.json` sintético
(`synthetic: true`: 9 países, 13 ciudades, 8 viajes, 12 vuelos y 9 trayectos
terrestres) con coropleta por días, marcadores con clustering, arcos de vuelo
separados en ida y vuelta, trazos terrestres, línea de tiempo acumulativa con
reproducción, panel **Explorar** (viajes con tours de cámara y filtros por año,
continente, transporte y tipo de lugar), búsqueda sin acentos (`/`), URLs con
estado, panel de detalle y lista accesible. Mantén la etiqueta `Sintético` y el
aviso junto a sus cifras y paneles; nunca lo presentes como el historial de
Alfonso.

Mantén separados los datos sintéticos de desarrollo y los futuros datos
personales agregados que el usuario genere en local.

## Arranque y comandos

- Node.js 24 LTS y npm 11; monorepo con npm workspaces.
- `npm ci`: instalación según lockfile e instalación del hook Husky.
- `npm run dev`: Vite en `http://localhost:5173/atlas/`.
- `npm run check`: privacidad, formato, lint, tipos y pruebas unitarias.
- `npm run build`: build estático en `apps/web/dist/` y control del presupuesto.
- `npm run check:bundle`: comprueba JS bruto, gzip, recursos iniciales y ausencia
  de los assets anteriores; debe ejecutarse sobre un build existente.
- `npm run measure:runtime -- <url> <informe.json>`: mide el arranque con el método
  documentado en `docs/performance/README.md`.
- `npm run preview`: sirve el build.
- `npm run test:e2e`: Playwright; instala Chromium una vez con
  `npx playwright install chromium`.
- `npm run check:privacy`: ficheros versionados y nuevos no ignorados;
  `npm run check:privacy -- --staged`: blobs exactos del índice.
- `ATLAS_BASE_PATH=/ npm run build`: build para la raíz de un dominio.
- `node scripts/prepare-map.mjs [--check]`: genera las máscaras cartográficas
  inicial y de detalle, o comprueba que coinciden con las versiones guardadas.
- `node scripts/prepare-geo.mjs [--fetch|--check]`: genera o verifica en
  offline los datasets de `packages/geo/data/`.
- `npm run ingest -- [ruta|--synthetic] [--config <ruta>] [--out <ruta>]`:
  procesa Timeline en local o regenera `public/data/atlas.json` sintético.

El visor nativo no utiliza claves de mapas ni requiere `.env.local`.

## Estructura y convenciones

- `apps/web/`: TypeScript strict, DOM/CSS nativos y motor WebGL propio.
- `apps/web/src/globe/`: matemáticas, geometría, shaders, cámara (`camera.ts`),
  texturas/LUT (`textures.ts`), entrada (`input.ts`) y orquestador GPU
  (`GlobeRenderer.ts`).
- `apps/web/src/data/`: validación ligera `atlas.ts` (sin Zod) y motor puro de
  filtros, línea de tiempo, búsqueda sin acentos y estado URL (`filters.ts`).
- `apps/web/src/ui/`: plantillas y helpers DOM puros para paneles de detalle,
  viajes, filtros y resultados de búsqueda (`panels.ts`).
- `packages/timeline-parser/`: lógica isomórfica (sin APIs de Node) para
  parsers de los 4 formatos, ZIP con `DecompressionStream`, Zod v4, saneado y
  generador sintético (`src/synthetic.ts`).
- `packages/geo/`: geocodificación offline y datasets fijados en `data/`
  (Natural Earth 1:50m, GeoNames y OurAirports), sin llamadas de red.
- `scripts/`: calidad, generación reproducible, CLI `ingest.ts` y mediciones.
- `public/data/`: `atlas.json` sintético saneado y validado con Zod (`v1`).
- `public/maps/`: capas iniciales (`atlas-map.png`, `atlas-ids.png`) y de
  detalle (`atlas-map-detail.png`, `atlas-ids-detail.png`) bajo demanda.
- `scripts/geo/`: fuente Natural Earth fijada; no se publica con la web.
- `docs/cartografia.md`: procedencia, licencia y generación de las capas.
- `docs/formatos-timeline.md`: formatos verificados de Google Timeline.
- `docs/datos-geo.md`: procedencia, licencias y hashes de `packages/geo/data/`.
- UI y documentación en español; conserva los textos centralizados para i18n.
- Usa eventos con limpieza explícita y conserva el foco y el teclado en diálogos.
- Valida entradas de buffers y límites antes de crear vistas o reservar memoria.
- Reutiliza geometría, buffers, texturas y matrices; evita asignaciones por frame.
- Dibuja al cambiar la escena. La rotación puede programar frames mientras está
  activa; suspéndelos si el documento o el visor dejan de estar visibles.
- Respeta movimiento reducido y los límites de resolución del renderizador.
- Respeta los presupuestos de `scripts/check-bundle.mjs`: 96 KiB de JS bruto,
  32 KiB de JS con gzip, 68 KiB de estimación inicial JS/CSS/`data/atlas.json`
  con gzip más los mapas base y 64 KiB adicionales para los mapas de detalle.
  Registra los pesos reales de la revisión. Separa la descarga inicial de las
  capas de detalle; un recurso de zoom diferido no debe contarse como una
  descarga inicial.
- Conserva los informes anteriores como históricos. Un rediseño necesita sus
  propias medidas de tamaño, arranque y respuesta de los controles.
- Los informes de arranque comparan muestras frías por versión con SwiftShader.
  No los presentes como FPS ni como tiempos garantizados en hardware físico.
- Vitest comprueba matemáticas, geometría, decodificación, capas, datos y
  privacidad. Playwright debe renderizar el WebGL real para verificar el globo.
  Un mock solo es apropiado para probar un fallo de contexto concreto.

## Privacidad obligatoria

Los originales de Timeline se procesarán únicamente en el ordenador del usuario.
Nunca solicites ni incorpores exportaciones reales, coordenadas de casa, trabajo
ni rutinas. `data/raw/`, `atlas.config.json` y los nombres de exportación están
ignorados. Mantén esos archivos fuera del índice; nunca uses `git add -f` para
incluirlos ni desactives el hook de privacidad.

El pre-commit inspecciona los blobs del índice y CI revisa el árbol. Los fallos
no deben imprimir contenido sensible. El scanner no sustituye el saneado de la
Fase 2. Las muestras crudas se generarán en memoria o como fixtures de código
inequívocamente sintéticas y acotadas. Cualquier excepción necesita una
justificación concreta y pruebas; nunca excluyas una carpeta completa para
permitir datos crudos.

## Git y despliegue

Ramas por fase, commits convencionales y cambios lógicos pequeños. Fusiona en
`main` con controles verdes; nunca fuerces la rama. Conserva las ediciones del
usuario y actualiza `PLAN.md` al cerrar cada hito.

El destino solicitado es GitHub Pages con base `/atlas/`. El workflow publica
la revisión actual de `main` después de una CI correcta, o se ejecuta manualmente
desde `main`; comprueba de nuevo que la revisión siga vigente antes de publicar.
Sube únicamente `apps/web/dist/`. No registres otro hosting ni cambies la
visibilidad del repositorio para resolver su configuración.

El usuario ha mostrado **Source: GitHub Actions** guardado en Pages. Comprueba el
resultado real del workflow y la web antes de afirmar que se ha publicado. Los
403/404 anteriores forman parte del historial, no prueban su estado actual.

## Trampas conocidas

- El dataset visible actual (`public/data/atlas.json`) es **sintético**
  (`synthetic: true`); sus contadores no son el historial personal de Alfonso.
- Las fronteras simplificadas son para visualización; no prometen precisión
  topológica o legal. La geocodificación usa `packages/geo` offline.
- Conserva los créditos y licencias de Natural Earth y GeoNames (CC BY 4.0). Las
  fuentes 1:110m y 1:50m tienen 177 y 242 entidades; no son países visitados ni
  el total mundial.
- `atlas-map.png` (1024 × 512, 1:110m) y `atlas-map-detail.png` (2048 × 1024,
  1:50m) son PNG indexados de 4 bits con el SDF impar de tierra (`0..5`).
  `atlas-ids.png` y `atlas-ids-detail.png` son PNG `R8` de escala de grises
  con IDs canónicos `1..242` (`ESP=67`, `MEX=140`, `JPN=111`) consistentes
  entre escalas, dilatación costera de 2 px y relleno oceánico determinista.
- Al cargar un nivel, `textures.ts` deriva una textura `RG8` mipmapeada (tierra
  SDF + máscara simétrica de fronteras interiores) y una LUT GPU `256×1`
  `RGBA8` pre-mezclada con el color de tierra. Los IDs solo sustentan la
  visualización y el picking aproximado del visor; no sustituyen un
  geocodificador exacto.
- Mantén el mismo contrato de canales e IDs entre el nivel inicial y el de
  detalle. Evita formatos de textura que alteren los canales sin verificar el
  resultado.
- El globo usa **1 a 3 pasadas WebGL 2** por fotograma (tierra con `depthMask`,
  cintas de vuelos/trayectos y marcadores con clustering). Mantén los atajos
  `/` (búsqueda), `V` (vuelos), `G` (terrestre), `C` (ciudades), `F`
  (fronteras), `T` (inclinación), `Espacio`, `Esc` e `Inicio`. No importes
  `zod` en `apps/web`: usa la guarda ligera `parseAtlasData`.
- Al compactar GLSL en `apps/web/vite.config.ts` (`glslIds`), verifica siempre
  que no haya colisiones entre shaders ni se renombren uniforms (`uMvp`, `uEye`,
  etc.) o `.rgb`.
- No precargues `atlas-map-detail.png` ni `atlas-ids-detail.png` antes de la
  primera vista por comodidad (`data/atlas.json` sí se precarga).
- Los PNG son recursos de visualización generados; las fuentes de Natural Earth
  quedan en `scripts/geo/` y no deben copiarse al directorio público.
- Los eventos de pérdida/restauración de WebGL y el reintento deben liberar y
  reconstruir los tres programas y buffers sin volver a descargar mapas ni datos;
  también aborta descargas pendientes al destruir el visor.
- Los metadatos de cámara deben leer el estado real al ejecutar un comando,
  además de acompañar movimientos animados; un frame retrasado no debe dejar
  descripciones obsoletas.
- Evita la realimentación de eventos de cierre diferidos en los diálogos. Conserva
  el disparador original y restaura el foco en cada cierre/reapertura.
- Vite sirve `public/` desde la raíz mediante `publicDir` y todas las URLs de
  recursos deben respetar la base configurada.
- Una medición con SwiftShader no es una medición de FPS en un móvil físico.
- Un build local correcto no acredita una CI ni un despliegue público correctos.
