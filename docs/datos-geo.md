# Datos geográficos offline (`@atlas/geo`)

El geocodificador de ATLAS funciona 100 % en local, sin consultas a APIs
externas ni claves. Sus conjuntos de datos se generan de forma reproducible
mediante [`scripts/prepare-geo.mjs`](../scripts/prepare-geo.mjs) y se guardan en
`packages/geo/data/`. Quedan fuera del bundle inicial de `apps/web/dist/`.

## Fuentes fijadas y licencias

| Conjunto                        | Licencia                                                                                          | Versión / commit fijado                                  | Archivo generado                        | Bytes     | Registros       |
| ------------------------------- | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | --------------------------------------- | --------- | --------------- |
| Natural Earth 1:50m Admin 0     | Dominio público ([condiciones](https://www.naturalearthdata.com/about/terms-of-use/))             | `f1890d9f152c896d250a77557a5751a93d494776`               | `packages/geo/data/countries-meta.json` | 40.486    | 242 entidades   |
| Natural Earth 1:50m Admin 1     | Dominio público ([condiciones](https://www.naturalearthdata.com/about/terms-of-use/))             | `f1890d9f152c896d250a77557a5751a93d494776`               | `packages/geo/data/ne-50m-admin1.json`  | 535.500   | 294 regiones    |
| GeoNames `admin1CodesASCII.txt` | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)                                         | Descarga fijada el 2026-12-26                            | `packages/geo/data/admin1-names.json`   | 87.604    | 3.803 nombres   |
| GeoNames `cities15000.zip`      | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)                                         | Descarga fijada el 2026-12-26 (descomprimido en memoria) | `packages/geo/data/cities.json`         | 1.817.907 | 34.313 ciudades |
| OurAirports `airports.csv`      | Dominio público ([LICENSE](https://github.com/davidmegginson/ourairports-data/blob/main/LICENSE)) | `2dcbf5ce719c477e73aaa4b1c6013bbd73fa0bc4`               | `packages/geo/data/airports.json`       | 421.151   | 5.340 aerop.    |

Los polígonos de países 1:50m reutilizan directamente
`scripts/geo/ne-50m-countries.json` (ver [docs/cartografia.md](cartografia.md)),
manteniendo los **IDs canónicos `1..242`** (`ESP = 67`, `MEX = 140`,
`JPN = 111`) sincronizados con la LUT GPU `256×1` del globo.

## Hashes SHA-256 de las fuentes descargadas

- Natural Earth 1:50m Admin 0 (`ne_50m_admin_0_countries.geojson`):
  `3e458fc036ad0a66411f2c1e6cac49c5d7bfb81cb1123bc513b22511a2b7fdeb`
- Natural Earth 1:50m Admin 1 (`ne_50m_admin_1_states_provinces.geojson`):
  `69a0e06e640b2d505858ae1cb63034e4677f3000b35a98e16312932b98c426b9`
- GeoNames `admin1CodesASCII.txt`:
  `f8f097f17c62ce2d751a235be3cae5ca5d099c5794d8eab3afb0385f08f05813`
- GeoNames `cities15000.zip`:
  `1fc54d0179faf83f29f344ff4ec863e2285c899ea65e7ff4525a84faaeccd070`
- OurAirports `airports.csv`:
  `ed64faa610eb4897fc6f0a2cd4b825221d78147a727b8c71f0d3c784132e9024`

## Atribución

- Países y regiones de primer nivel: Made with Natural Earth (public domain).
- Ciudades y nombres administrativos: GeoNames (`https://www.geonames.org/`, CC BY 4.0).
- Aeropuertos: OurAirports (`https://ourairports.com/`, public domain).

## Decisiones de compactación y consistencia

- `cities15000.zip` se descomprime exclusivamente en memoria para no guardar
  archivos comprimidos en el repositorio (bloqueados por `check-privacy.ts`).
- `cities.json` almacena `[id, name, iso2, admin1, latE4, lngE4, pop]` ordenado
  por población descendente e ID ascendente.
- `ne-50m-admin1.json` codifica polígonos con diferencias enteras (`scale: 1000`)
  para los 9 países cubiertos por Natural Earth 1:50m (`AUS`, `BRA`, `CAN`,
  `CHN`, `IDN`, `IND`, `RUS`, `USA`, `ZAF`). Para el resto del mundo el
  geocodificador resuelve la región mediante `admin1-names.json` de GeoNames.
- `countries-meta.json` aplica `ISO_A2_EH` cuando `ISO_A2` es `"-99"` (p. ej.
  `FRA → FR`, `NOR → NO`, `KOS → XK`) y un mapa de respaldo explícito para
  territorios especiales (`SOL → XS`, `CYN → XC`).
- `airports.json` conserva únicamente aeropuertos con código IATA válido de tres
  letras (`large_airport`, `medium_airport` o `small_airport` con
  `scheduled_service = "yes"`). Los 5.340 registros tienen IATA único.

## Reproducción y verificación

```sh
# Regenerar desde las fuentes remotas fijadas
node scripts/prepare-geo.mjs --fetch

# Verificar integridad, hashes, licencias e invariantes en offline
node scripts/prepare-geo.mjs --check
```
