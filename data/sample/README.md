# Muestras sintéticas

Las muestras de desarrollo de la Fase 2 se generan de forma reproducible en
memoria desde
[`packages/timeline-parser/src/synthetic.ts`](../../packages/timeline-parser/src/synthetic.ts).
No se versionan JSON crudos ni archivos comprimidos en esta carpeta, por lo que
no se abre ninguna excepción al control de privacidad (`scripts/check-privacy.ts`).

La muestra sintética cubre **2,5 años (`2024-01` a `2026-06`)** y los cuatro
formatos de Google Maps Timeline (`takeout-semantic`, `takeout-records`,
`android-timeline` e `ios-location-history`), además de un `Settings.json`
ignorado y registros `wifiScan` sintéticos que el pipeline descarta:

- Base ficticia en **Madrid** (con una zona de exclusión para casa y trabajo
  inventados y visitas de ocio repartidas en distintos puntos públicos).
- Viajes europeos: **Barcelona** (tren), **Lisboa** (coche), **París y
  Ámsterdam** (vuelo + tren + vuelo), **Roma** (vuelo) y **Londres** (vuelo).
- Viaje a Asia: **Tokio, Kioto y Osaka** (vuelos `MAD → HND`, `KIX → MAD` y
  trenes).
- Viajes a América: **Ciudad de México y Oaxaca** (vuelos y autobús) y **Nueva
  York** (`MAD → JFK`).

Todos los registros son inequívocamente ficticios y **no representan el
historial personal de Alfonso**. Para regenerar `public/data/atlas.json` a
partir de esta muestra ejecuta:

```sh
npm run ingest -- --synthetic
```
