# Formatos de exportación de Google Maps Timeline

Fecha de consulta de fuentes externas: **2026-12-26**.

Antes de implementar cualquier parser en `@atlas/timeline-parser`, este
documento recoge la estructura real de las cuatro generaciones de exportación de
Google Maps Timeline observadas en documentación comunitaria y guías
actualizadas, ya que Google no publica un esquema oficial estable. Los ejemplos
incluidos usan exclusivamente coordenadas ficticias o referencias públicas de
la documentación citada; nunca se incorpora historial personal.

## Fuentes consultadas

- [Location History Format — Semantic Location History](https://locationhistoryformat.com/reference/semantic/)
  (definición comunitaria derivada de `Semantic.schema.json`, act. 2024-03-24).
- [Location History Format — Records.json](https://locationhistoryformat.com/reference/records/)
  (definición comunitaria derivada de `Records.schema.json`, act. 2024-03-24).
- [LarchTools — Google Timeline Converter](https://larchtools.com/maps/google-timeline-converter/)
  (ejemplos comparados y peculiaridades de los cuatro formatos, rev.
  2026-12-15).
- [There I Went — Google Maps Timeline files explained](https://thereiwent.com/guides/google-maps-timeline-files-explained/)
  (comparativa entre exportaciones desde móvil y Takeout, rev. 2026-11-15).
- [Dawarich — What's Inside Your Google Timeline Export](https://dawarich.app/blog/whats-inside-your-google-timeline-export/)
  (revisión campo por campo de `Records.json`, `Semantic Location History`,
  `semanticSegments`, `rawSignals`, `wifiScan` y `userLocationProfile`,
  rev. 2026-03-28).
- [Google Maps Timeline Visualizer — Timeline.json Viewer](https://www.googlemapstimeline.com/timeline-json-viewer)
  (resumen estructural de Android `Timeline.json` e iOS `location-history.json`).

## Resumen de detección estructural

La detección no depende del nombre del archivo (Google lo traduce o el usuario
puede renombrarlo), sino de la forma JSON tras retirar un posible BOM UTF-8
(`\uFEFF`):

| Identificador (`SourceKind`) | Nombre habitual                          | Estructura raíz                                                                       | Codificación de coordenadas              |
| ---------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------- | ---------------------------------------- |
| `android-timeline`           | `Timeline.json`                          | Objeto con `semanticSegments`, `rawSignals` o ambos                                   | Texto con grados `"lat°, lng°"`          |
| `ios-location-history`       | `location-history.json`                  | Array de segmentos con `startTime`, `endTime` y `visit` / `activity` / `timelinePath` | URI `"geo:lat,lng"`                      |
| `takeout-semantic`           | `YYYY_MONTH.json`                        | Objeto con `timelineObjects[]` (`placeVisit` / `activitySegment`)                     | Enteros E7 (`latitudeE7` / `latE7`)      |
| `takeout-records`            | `Records.json` / `Location History.json` | Objeto con `locations[]` (`latitudeE7`, `longitudeE7`)                                | Enteros E7 (`latitudeE7`, `longitudeE7`) |

---

## 1. Android en dispositivo (`android-timeline`, 2024–2026)

Exportado desde **Ajustes → Ubicación → Servicios de ubicación → Cronología →
Exportar datos de la cronología** (`Timeline.json`).

- **Objeto raíz**: `{ semanticSegments?: Segment[], rawSignals?: RawSignal[], userLocationProfile?: { frequentPlaces?: FrequentPlace[] } }`.
- **Visitas (`segment.visit`)**:
  - `startTime`, `endTime` (ISO 8601 con offset horario del dispositivo o UTC).
  - `startTimeTimezoneUtcOffsetMinutes` / `endTimeTimezoneUtcOffsetMinutes` (opcionales, p. ej. `60`, `120`, `-360`).
  - `visit.probability` (número `0..1`), `visit.hierarchyLevel` (entero).
  - `visit.topCandidate`: `{ placeId, semanticType, probability, placeLocation: { latLng } }`.
  - Valores frecuentes de `semanticType`: `HOME`, `WORK`, `TYPE_HOME`, `TYPE_WORK`, `INFERRED_HOME`, `INFERRED_WORK`, `SEARCHED_ADDRESS`, `UNKNOWN`.
- **Actividades (`segment.activity`)**:
  - `activity.start.latLng`, `activity.end.latLng`.
  - `activity.distanceMeters` (número).
  - `activity.topCandidate`: `{ type, probability }` (p. ej. `FLYING`, `IN_TRAIN`, `IN_PASSENGER_VEHICLE`, `IN_BUS`, `WALKING`, `CYCLING`).
- **Trazas (`segment.timelinePath`)**:
  - Lista `{ point: "lat°, lng°", time: "ISO-8601" }` (algunas variantes incluyen `durationMinutesOffsetFromStartTime`).
- **Formato de coordenadas**: texto con grados, p. ej. `"38.7692996°, -9.1287999°"`. Los parsers deben tolerar el mojibake `"Â°"` y la ausencia del símbolo de grado.
- **`rawSignals`**:
  - `position.LatLng` (nótese la **`L` mayúscula**), `accuracyMeters`, `altitudeMeters`, `speedMetersPerSecond`, `source`, `timestamp`. Solo se usa como respaldo si el archivo carece de `semanticSegments`.
  - `wifiScan` (`devicesRecords` con MAC y RSSI): **se cuenta y descarta inmediatamente** por privacidad; nunca se conserva ni se publica.
  - `activityRecord.probableActivities`: confidencias en rango `0..1`.
- **`userLocationProfile.frequentPlaces`**:
  - Entradas `{ placeId?, placeLocation: "lat°, lng°", label: "HOME" | "WORK" | ... }`.
  - Se utilizan únicamente en memoria local para emitir avisos de posibles candidatos a casa o trabajo si no están cubiertos por `exclusionZones`.

## 2. iOS en dispositivo (`ios-location-history`, 2024–2026)

Exportado desde **Google Maps → foto de perfil → Ajustes / Tu cronología →
Ubicación y privacidad → Exportar datos de la cronología**
(`location-history.json`).

- **Raíz**: array JSON plano de segmentos; no hay objeto envoltorio.
- **Particularidades**:
  - Casi todos los números vienen serializados como **strings** (`probability`, `distanceMeters`, `hierarchyLevel`, `durationMinutesOffsetFromStartTime`).
  - Coordenadas en formato URI `"geo:37.375163,-122.046013"`.
  - `visit.topCandidate.placeID` usa **`ID` en mayúsculas** (frente a `placeId` en Android).
  - `visit.topCandidate.semanticType` aparece capitalizado (`"Home"`, `"Work"`).
  - `activity.start` y `activity.end` son directamente strings `"geo:lat,lng"` (no objetos `{ latLng }`).
  - `activity.topCandidate.type` aparece en minúsculas con espacios (`"in passenger vehicle"`, `"walking"`, `"flying"`, `"in train"`).
  - `timelinePath[]`: `{ point: "geo:lat,lng", durationMinutesOffsetFromStartTime: "109" }` relativo a `startTime`.
- No incluye nombres legibles de lugares, altitud, precisión ni velocidad.

## 3. Google Takeout — Historial semántico (`takeout-semantic`, pre-2024)

Archivos mensuales bajo `Takeout/Location History/Semantic Location History/YYYY/YYYY_MONTH.json`.

- **Objeto raíz**: `{ timelineObjects: [{ placeVisit } | { activitySegment }] }`.
- **Visitas (`placeVisit`)**:
  - `duration`: `{ startTimestamp, endTimestamp }` o variantes antiguas `{ startTimestampMs, endTimestampMs }` (strings en ms Unix).
  - `location`: `{ latitudeE7, longitudeE7, placeId?, name?, address?, semanticType?, accuracyMetres? }`.
  - Respaldos de coordenadas si faltan en `location`: `centerLatE7`/`centerLngE7` en el propio `placeVisit`, o el primer elemento válido de `otherCandidateLocations[]`.
  - Coordenadas E7: dividir entre `10^7` para obtener grados decimales WGS84.
  - `childVisits[]`: se ignoran o se conservan solo las visitas principales para no duplicar estancias.
- **Actividades (`activitySegment`)**:
  - `startLocation` y `endLocation` en E7.
  - `duration` con `startTimestamp`/`endTimestamp` o `*TimestampMs`.
  - `distance` en metros (entero), `activityType` en mayúsculas (`FLYING`, `IN_TRAIN`, `IN_BUS`, `IN_PASSENGER_VEHICLE`, `WALKING`, etc.), `confidence` (`LOW`, `MEDIUM`, `HIGH`).
  - Rutas opcionales: `waypointPath.waypoints[]` y `simplifiedRawPath.points[]` usan **`latE7`/`lngE7`** (no `latitudeE7`/`longitudeE7`); `transitPath.transitStops[]` usa `latitudeE7`/`longitudeE7`.
- Es el único formato que suele incluir `name` y `address`. Por privacidad, el pipeline **no publica direcciones** en `atlas.json` y descarta cualquier campo personal antes de agregar.

## 4. Google Takeout — `Records.json` (`takeout-records`, pre-2024)

Archivo plano `Records.json` (o antiguo `Location History.json`) con todos los pings registrados.

- **Objeto raíz**: `{ locations: LocationRecord[] }`.
- **Campos principales**:
  - `latitudeE7`, `longitudeE7` (grados × `10^7`).
  - `timestamp` (ISO 8601) o legacy `timestampMs` (string Unix en ms).
  - `accuracy` (metros; lecturas `> 2000 m` suelen corresponder a triangulación celular muy imprecisa y se filtran antes de segmentar).
  - `deviceTag` (identificador numérico del dispositivo para separar trazas de varios teléfonos simultáneos).
  - `velocity` (m/s), `source` (`GPS`, `WIFI`, `CELL`, `UNKNOWN`), `platformType` (`ANDROID`, `IOS`).
  - `activity[]`: snapshots con `timestampMs` y `activity: [{ type, confidence (0..100) }]`.
- No contiene visitas ni viajes precalculados: el parser agrupa pings estacionarios consecutivos en estancias y convierte los saltos entre estancias en segmentos de movimiento.

## 5. Archivos auxiliares y peculiaridades transversales

- **`Settings.json` y `Timeline Edits.json`**: aparecen habitualmente dentro del ZIP de Google Takeout. No contienen historial usable por sí solos; el detector los clasifica como ignorados (`settings`, `timeline-edits`) para informar al usuario sin lanzar errores.
- **BOM UTF-8**: algunos editores o exportadores anteponen `\uFEFF` al inicio del JSON; el decodificador lo elimina antes de `JSON.parse`.
- **Solapes y múltiples dispositivos**: al migrar o usar dos teléfonos pueden solaparse meses entre Takeout, Android e iOS. La fase de fusión deduplica estancias y actividades por solape temporal y distancia, priorizando fuentes semánticas sobre pings crudos (`takeout-semantic` > `android-timeline` > `ios-location-history` > `takeout-records`).
- **Zonas horarias**: las exportaciones móviles aportan offset UTC (`startTimeTimezoneUtcOffsetMinutes` o sufijo ISO), mientras que Takeout suele guardar UTC (`Z`). El día local de calendario se calcula con el offset del segmento cuando existe y con UTC en caso contrario.
- **Privacidad local**: el nombre del formato nunca justifica publicar sus datos. Ningún archivo crudo entra en el repositorio; los tests y el dataset por defecto se generan sintéticamente en TypeScript desde `@atlas/timeline-parser`.
