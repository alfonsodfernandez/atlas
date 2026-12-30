# ATLAS

Un atlas personal para recorrer, en un globo terráqueo 3D, los lugares que has
visitado. El proyecto se construye por fases a partir de exportaciones de Google
Maps Timeline, con el tratamiento de datos en tu propio ordenador.

El globo es la escena principal de ATLAS. La interfaz nativa en TypeScript y CSS
agrupa los controles alrededor de una Tierra dibujada con WebGL 2. La cartografía
usa colores planos y fronteras simplificadas de Natural Earth junto con nombres
y coordenadas de ciudades de GeoNames.

**Datos sintéticos:** la interfaz actual visualiza `public/data/atlas.json`, un
archivo **sintético e inventado** de 9 países, 13 ciudades, 8 viajes, 12 vuelos
y 9 trayectos terrestres generado desde TypeScript. No representa el historial
personal de Alfonso.

La hoja de ruta y las instrucciones de desarrollo están en [PLAN.md](PLAN.md)
y [AGENTS.md](AGENTS.md).

![ATLAS con el globo centrado mostrando el dataset sintético, coropleta, arcos de vuelo y agrupaciones de ciudades](docs/images/globo-atlas.png)

[Vista móvil](docs/images/globo-atlas-movil.png).

## Arrancar en local

Necesitas **Node.js 24 LTS**, **npm 11** y Git.

```sh
git clone https://github.com/alfonsodfernandez/atlas.git
cd atlas
npm ci
npm run dev
```

Abre [http://localhost:5173/atlas/](http://localhost:5173/atlas/). No necesitas
cuentas de mapas, claves API ni datos de Timeline.

```sh
npm run check       # privacidad, formato, lint, tipos y pruebas unitarias
npm run build       # build estático y comprobación del presupuesto de descarga
npm run preview     # servir apps/web/dist/
npm run check:bundle # volver a comprobar el tamaño del build
```

Las pruebas de navegador usan Chromium:

```sh
npx playwright install chromium
npm run test:e2e
```

GitHub Actions comprueba cada push y pull request. Los resultados del hito se
registran en [PLAN.md](PLAN.md); las medidas de rendimiento conservan su método
y revisión de origen en [docs/performance/](docs/performance/).

## Explorar el globo

Arrastra para girar la Tierra y usa la rueda o los controles de zoom para
acercarte. En móvil puedes usar los gestos táctiles. Los controles permiten
volver a la vista inicial, cambiar la inclinación, pausar/reanudar la rotación
y activar o desactivar las capas de **Vuelos**, **Terrestre**, **Ciudades** y
**Fronteras**.

La cabecera muestra el resumen (**«9 países · 13 ciudades · 8 viajes»**) junto
con la etiqueta **«Sintético»**, además de los botones de **Búsqueda**,
**Explorar** (con indicador numérico de filtros activos) y **Ayuda**. Desde el
índice lateral, el panel **Explorar** (pestañas **Viajes** y **Filtros**), la
búsqueda, el diálogo de resumen o pulsando directamente sobre el globo puedes
inspeccionar un país, una ciudad o un viaje: el panel lateral (hoja inferior en
móvil) muestra días, visitas, periodo, ciudades, viajes relacionados, conexiones
aéreas o terrestres, **Recorrido de cámara** entre paradas en los viajes y la
acción **Copiar enlace** para compartir URLs con estado. Las agrupaciones de
ciudades se amplían al pulsarlas. El control **Colorear países por días**
activa o desactiva la escala coroplética de terracota.

La barra de **línea de tiempo** inferior permite filtrar de forma acumulativa
mes a mes o reproducir la evolución del historial sintético, mostrando el viaje
activo en cada etapa. En el panel **Explorar → Filtros** puedes combinar año,
continente, modo de transporte y tipo de lugar (base o destinos).

Puedes enfocar el globo con Tab: las flechas mueven la cámara, `+` y `−` controlan
el zoom, `/` abre la búsqueda sin acentos, `V` vuelos, `G` terrestre, `C`
ciudades, `F` fronteras, `T` inclinación, `Espacio` rotación, `Esc` cierra el
panel/diálogo/búsqueda y `Home` recupera la vista inicial. La rotación lenta se
detiene al interactuar y respeta `prefers-reduced-motion`. Desde **Ayuda** se
accede a las instrucciones, la privacidad y la **Vista accesible**, que lista
los 9 países y 13 ciudades incluso sin WebGL.

La primera vista carga dos recursos locales de 1024 × 512 píxeles derivados de
Natural Earth 1:110m: tierra SDF (`atlas-map.png`, 14.232 bytes) e IDs canónicos
(`atlas-ids.png`, 7.887 bytes), además de `data/atlas.json` (20.529 bytes bruto,
3.022 bytes con gzip). Al acercarte, el visor solicita el par de detalle de
2048 × 1024 procedente de la fuente 1:50m (`atlas-map-detail.png`, 42.393 bytes
y `atlas-ids-detail.png`, 18.749 bytes) para reconstruir costas, fronteras
híbridas y relleno por LUT GPU. Los polígonos se procesan al generar los
recursos; el navegador utiliza los PNG.
[Procedencia, licencia y generación](docs/cartografia.md).

Estas máscaras son para visualización. No prometen precisión topológica ni
sirven para decidir el país de una visita junto a una frontera o en el mar.
Las 177 y 242 entidades de las fuentes cartográficas son distintas de los 9
países sintéticos del dataset actual.

## Rendimiento

El globo utiliza WebGL 2 nativo con prueba de profundidad y entre **1 y 3
llamadas de dibujo** por fotograma (tierra, cintas de vuelos/trayectos y
marcadores con clustering según las capas activas), a resolución HiDPI hasta
`devicePixelRatio` 2. Las capas de tierra SDF e IDs canónicos se generan de
antemano; el detalle adicional se solicita al hacer zoom, en lugar de
precargarlo en la primera vista.

La escena se dibuja bajo demanda cuando cambia, durante inercia/vuelos en arco o
mientras está activa la rotación. La animación se pausa cuando el visor no está
visible y se respetan las preferencias de movimiento reducido. Los controles y
paneles usan el DOM nativo.

La primera vista estima **61.546 bytes** de descarga inicial (JS, CSS y
`data/atlas.json` con gzip más los dos mapas base; 88.065 bytes de JS bruto y
30.661 bytes con gzip). `npm run build` comprueba los límites de 96 KiB de
JavaScript bruto, 32 KiB de JavaScript con gzip, 68 KiB de carga inicial y
64 KiB para el detalle diferido. [Mediciones y método](docs/performance/).

## Privacidad

**Las exportaciones crudas nunca deben subirse al repositorio, a un chat ni a un
servidor.** El historial puede revelar tu casa, tu trabajo y tus rutinas. Guarda
los originales únicamente en tu equipo, dentro de `data/raw/`, que Git ignora.

Desde el primer commit se ignoran también `Timeline.json`, `*.Timeline.json`,
`location-history.json`, `Records.json`, las carpetas `Semantic Location History/`
y `Takeout/`, los ZIP de `data/`, el archivo local `atlas.config.json` y las
variables de entorno privadas.

Husky instala un hook de pre-commit al ejecutar `npm ci`. Comprueba los blobs
preparados en el índice de Git; CI vuelve a comprobar el árbol del repositorio.
Los controles buscan nombres de exportación y firmas del formato crudo, y
bloquean el commit si los detectan. Puedes ejecutarlos con
`npm run check:privacy`. Mantén los archivos ignorados fuera del índice y el
hook activo.

Estas barreras evitan errores comunes, pero **no convierten cualquier JSON en
datos publicables**. El pipeline de saneado aún no está implementado. Todo lo
que contenga `public/` formará parte del build publicado.

El contrato previsto para la Fase 2 es publicar únicamente
`public/data/atlas.json`, validado y agregado:

- Precisión de ciudad por defecto; la ubicación exacta de un lugar requerirá
  marcarlo como público de forma explícita.
- Zonas de exclusión para casa, trabajo y otros lugares privados.
- Fechas sin horas exactas, con opción de conservar solo mes o año.
- Sin trazas GPS detalladas junto a zonas excluidas.
- Avisos locales sobre posibles ubicaciones de casa y trabajo y un informe de
  lo que se publicaría antes de guardar el resultado.

## Cargar tus datos

La CLI offline de la **Fase 2** ya está operativa en local y el visor de la
**Fase 4** renderiza `public/data/atlas.json` (actualmente sintético) con
línea de tiempo, viajes, filtros, búsqueda y enlaces con estado. El formulario
local en navegador llegará en la Fase 5.

1. Consulta los formatos actuales y sus fuentes en
   [docs/formatos-timeline.md](docs/formatos-timeline.md) y guarda tu JSON o ZIP
   en `data/raw/` en tu ordenador.
2. Copia `atlas.config.example.json` a `atlas.config.json` y define las zonas de
   exclusión (círculos o polígonos) para casa, trabajo y lugares privados.
3. Ejecuta la CLI en local y revisa el informe de privacidad:

```sh
npm run ingest -- --synthetic              # regenera public/data/atlas.json sintético
npm run ingest -- data/raw/Timeline.json   # procesa un fichero, carpeta o ZIP local
```

4. Revisa y versiona únicamente el `public/data/atlas.json` saneado y validado
   con Zod (`v1`).

## Estructura

```text
apps/web/                 Interfaz TypeScript/CSS, filtros, paneles y motor WebGL propio
packages/timeline-parser/ Parsers isomórficos, ZIP, Zod, saneado y muestras sintéticas
packages/geo/             Geocodificación offline y datasets fijados en data/
scripts/                  Calidad, mapas, datos geo, CLI ingest y mediciones
data/sample/              Notas del generador sintético en TypeScript
data/raw/                 Exportaciones locales, ignoradas por Git
public/data/              Salida agregada y saneada (atlas.json sintético por defecto)
public/maps/              Capas cartográficas inicial y de detalle (tierra + IDs)
docs/performance/         Informes de tamaño y arranque
.github/workflows/        CI y publicación
```

Para comprobar las capas cartográficas y los datos geográficos offline:

```sh
node scripts/prepare-map.mjs --check
node scripts/prepare-geo.mjs --check
```

El generador prepara `public/maps/atlas-map.png`, `public/maps/atlas-ids.png`,
`public/maps/atlas-map-detail.png` y `public/maps/atlas-ids-detail.png`. Los
polígonos fuente se guardan bajo `scripts/geo/` y quedan fuera del sitio
publicado. La generación utiliza las fuentes locales fijadas y no necesita
descargarlas de nuevo.

## Desplegar

El destino es **GitHub Pages**. `.github/workflows/deploy.yml` publica la revisión
actual de `main` tras una CI correcta y también admite ejecución manual desde
`main`. Comprueba calidad y privacidad, prepara el build y sube únicamente
`apps/web/dist/`. La base local es `/atlas/`; la publicación utiliza la base
proporcionada por Pages.

La fuente de Pages debe ser **Settings → Pages → Build and deployment → Source:
GitHub Actions**. El usuario ya ha mostrado esa selección guardada. El estado
del despliegue y la URL pública se verifican por separado; consulta el registro
actual en [PLAN.md](PLAN.md). Para ejecutar la publicación, abre
[Publicar en GitHub Pages](https://github.com/alfonsodfernandez/atlas/actions/workflows/deploy.yml),
pulsa **Run workflow**, elige **main** y espera a que `build` y `deploy` terminen
en verde. El build nativo no requiere secrets de mapas.

Para un **dominio propio**, añade `public/CNAME` con tu dominio y compila con
`ATLAS_BASE_PATH=/ npm run build`. Configura los DNS según GitHub Pages y
comprueba HTTPS antes de compartir el enlace.

Para un **VPS con Nginx**, ejecuta `npm ci && npm run build` y copia el contenido
de `apps/web/dist/` al directorio servido. Con la base actual:

```nginx
server {
    listen 80;
    server_name atlas.example.com;
    root /var/www/html;

    location /atlas/ {
        try_files $uri $uri/ /atlas/index.html;
    }
}
```

Para servir en la raíz del dominio, compila con base `/` y adapta la ruta de
Nginx. Publica únicamente el build estático.

## Próximo hito

Tras completar la Fase 4, la **Fase 5** permitirá arrastrar y soltar JSON/ZIP de
Timeline en el navegador para procesarlos localmente en un Web Worker, revisar
exclusiones y el informe de privacidad, y descargar únicamente el `atlas.json`
saneado sin subir datos a ningún servidor. Explorar el globo actual utiliza
únicamente datos sintéticos.
