# Datos publicables

Esta carpeta se copia al build público. **Nunca guardes aquí exportaciones de
Timeline ni configuración con coordenadas privadas.**

Contiene `atlas.json` (esquema versionado `v1`, validado con Zod), generado por
defecto con datos **sintéticos e inventados** mediante:

```sh
npm run ingest -- --synthetic
```

La interfaz actual de la Fase 1 sigue mostrando únicamente el ejemplo ficticio
integrado (`ESP`/`MEX`/`JPN`); la visualización de `public/data/atlas.json` en
el globo corresponde a la Fase 3.

Revisa siempre el informe de privacidad local antes de sustituir la muestra por
datos propios. Los originales pertenecen únicamente a `data/raw/` en tu ordenador
y la configuración privada a `atlas.config.json`; ambos están ignorados por Git.
