# Cartografía de ATLAS

El globo usa Natural Earth Admin 0 – Countries en dos escalas: 1:110 millones
para el mapa inicial y 1:50 millones para el detalle que se solicita al acercar.
Las fuentes contienen 177 y 242 entidades cartográficas, respectivamente;
incluyen territorios y áreas disputadas, no una lista de países visitados.
Los límites reflejan el criterio de Natural Earth y siguen siendo generalizados.
Algunas islas pequeñas y enclaves quedan por debajo de la resolución del mapa.
[Conjunto de 110m](https://www.naturalearthdata.com/downloads/110m-cultural-vectors/110m-admin-0-countries/).
[Conjunto de 50m](https://www.naturalearthdata.com/downloads/50m-cultural-vectors/50m-admin-0-countries-2/).
[Condiciones de uso, dominio público](https://www.naturalearthdata.com/about/terms-of-use/).

Ambos GeoJSON están fijados al commit
`f1890d9f152c896d250a77557a5751a93d494776` del repositorio de Natural Earth.
La [fuente de 110m](https://raw.githubusercontent.com/nvkelso/natural-earth-vector/f1890d9f152c896d250a77557a5751a93d494776/geojson/ne_110m_admin_0_countries.geojson)
tiene SHA-256
`6866c877d39cba9c357620878839b336d569f8c662d3cfab4cb1dbe2d39c977f`.
La [fuente de 50m](https://raw.githubusercontent.com/nvkelso/natural-earth-vector/f1890d9f152c896d250a77557a5751a93d494776/geojson/ne_50m_admin_0_countries.geojson)
tiene SHA-256
`3e458fc036ad0a66411f2c1e6cac49c5d7bfb81cb1123bc513b22511a2b7fdeb`.

Las copias locales compactas conservan el orden de entidades, su campo
`ADM0_A3` y todos los anillos de cada polígono. Las coordenadas se redondean a
cuatro decimales y se guardan como enteros y diferencias entre puntos consecutivos.
Solo se utilizan para regenerar los PNG y quedan fuera de la web publicada.

- [Copia de 110m](../scripts/geo/ne-110m-countries.json), SHA-256
  `575780ac48578f66f4eefe661b6b7dd3ae1166c8e7e7984239a9835f0c261206`.
- [Copia de 50m](../scripts/geo/ne-50m-countries.json), SHA-256
  `4e7768a3f63f471573274f44acb48bf0e0cdccfa108adac79b8094690e03ace7`.

## Generación

El generador construye primero una tabla canónica de identificadores `1..242`
ordenando lexicográficamente los códigos `ADM0_A3` únicos de la fuente 1:50m
(y comprueba que las 177 entidades de 1:110m existen en esa misma tabla). Así,
cada entidad conserva exactamente el mismo ID en el mapa inicial y en el de
detalle. Para el ejemplo visible: `ESP = 67`, `MEX = 140` y `JPN = 111`.

Cada nivel se rasteriza en una cuadrícula doble (`2×`) en cada eje con los IDs
canónicos y genera dos PNG independientes:

1. **Tierra SDF (`atlas-map.png` / `atlas-map-detail.png`)**: PNG indexado de
   4 bits (6 niveles impares `0..5`: `[0, 51, 102, 153, 204, 255]`,
   `LAND_SPREAD = 0.72`, sin meseta en `0.5`) con envoltura horizontal en el
   antimeridiano (±180°). El polo sur conserva el relleno antártico de la fuente.
2. **IDs de país (`atlas-ids.png` / `atlas-ids-detail.png`)**: PNG de escala de
   grises de 8 bits (`R8`) a resolución 1:1. Se reduce con la moda no nula de
   cada bloque `2×2` para conservar islas pequeñas (Canarias, Baleares), se
   aplica una dilatación Voronoi costera de 2 píxeles priorizando vecinos
   4-conectados (para que cualquier consulta `2×2` en costa vea el ID exacto del
   país) y se rellena el océano profundo restante de forma determinista por
   tramos alineados a la fila anterior o a una rejilla de 64 columnas para
   mejorar la compresión DEFLATE.

Al cargar el par en el navegador (`apps/web/src/globe/textures.ts`), el motor
combina el SDF de tierra y los IDs en:

- Una textura `RG8` mipmapeada (`uMap`, unidad 0): rojo = tierra SDF, verde =
  máscara simétrica 4-conectada de fronteras interiores.
- Una textura `R8` sin filtrado (`uIds`, unidad 1) con IDs canónicos `1..242`.
- Una LUT GPU `256×1` `RGBA8` (`uPalette`, unidad 2), pre-mezclada contra el
  color base de tierra (`[237, 232, 221]`), que colorea cualquier país o
  resaltado hover en una sola pasada WebGL sin `if` ni bounding boxes
  hardcodeadas en GLSL.
- Un buffer CPU `pick` (`land >= 128 ? id : 0`) para hover y selección exactos.

En la interfaz actual solo se colorean `ESP`, `MEX` y `JPN` como demostración
ficticia, pero la LUT soporta las 242 entidades de forma dinámica.

| Archivo                | Dimensiones | Formato    | Fuente             | Bytes  | Uso                       |
| ---------------------- | ----------- | ---------- | ------------------ | ------ | ------------------------- |
| `atlas-map.png`        | 1024 × 512  | Indexado 4 | Natural Earth 110m | 14.232 | Carga inicial             |
| `atlas-ids.png`        | 1024 × 512  | Gris 8     | Natural Earth 110m | 7.887  | Carga inicial             |
| `atlas-map-detail.png` | 2048 × 1024 | Indexado 4 | Natural Earth 50m  | 42.393 | Carga diferida al acercar |
| `atlas-ids-detail.png` | 2048 × 1024 | Gris 8     | Natural Earth 50m  | 18.749 | Carga diferida al acercar |

Combinado inicial: **22.119 bytes** (presupuesto 24 KiB). Combinado de detalle:
**61.142 bytes** (presupuesto 64 KiB). La versión detallada conserva islas y
trazados que no aparecen en 110m, pero sigue siendo cartografía de
visualización; no es una fuente para geocodificar visitas.

```sh
node scripts/prepare-map.mjs
node scripts/prepare-map.mjs --check
```

El segundo comando comprueba la reproducción de los cuatro PNG byte a byte sin
modificarlos. La regeneración habitual es local y no hace peticiones de red. El
script verifica los hashes de las fuentes compactas antes de procesarlas.

- SHA-256 de `atlas-map.png`:
  `fc2b54da82c7c827f9363af5d6f45a20e39fda2046be94e64c635c9a4bb36924`.
- SHA-256 de `atlas-ids.png`:
  `e64ca5b1584dfc8d6abbb9d532a8e8549c1d57a3fdf7a279e49331ca7ce71fb0`.
- SHA-256 de `atlas-map-detail.png`:
  `a9f0e2f8ea8ea4f024491bc1225631eac59d90cea9a1d882979796f7feda996a`.
- SHA-256 de `atlas-ids-detail.png`:
  `8260bb41b323d750b6ccf74d49b8bf7d7dc5405d01b7b5bb604d0ca5e62ec9b7`.
