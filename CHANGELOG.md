# Changelog

Formato: [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/). Versionado: [SemVer](https://semver.org/lang/es/).

## [Unreleased]
### Added
- Formulario de comprador: ahora pide los 4 linderos (frente, lado derecho, fondo, lado izquierdo) y una diagonal opcional. Sin diagonal el área es aproximada (4 lados); con diagonal es exacta.
- `calcularAreaPorLadosYDiagonal`: área de cualquier lote de 4 lados con cinta métrica (4 linderos + 1 diagonal, fórmula de Herón).
- `calcularAreaAproximadaPorLados`: área aproximada con solo los 4 linderos (Brahmagupta), para cuando no se mide la diagonal.
- `calcularAreaPorCoordenadas`: área de un lote de cualquier forma a partir de las esquinas del plano (fórmula de Gauss).
### Fixed
- Al cargar desde Supabase, el perímetro salía siempre 90 m, el lote siempre "regular" y las v² redondeadas a entero; ahora se recalculan. Un área guardada en 0 se recalcula con las medidas.

## [2.1.0] - 2026-12-13
### Security
- Inicio de sesión con Supabase Auth (correo y contraseña) con renovación automática; se elimina el campo para pegar un JWT.
- `scripts/harden_supabase_rls_v2.sql`: RLS en las 6 tablas, sin acceso para `anon`, solo administradores (`app_admins`).
- La clave de Gemini ya no se lee desde el navegador.
- `server.ts`: escucha en 127.0.0.1 por defecto, cuerpo máximo 200 kB, se elimina `/api/descargar-zip`, sin datos personales en registros, validación de entradas a la IA.
- GitHub Pages publica solo una lista de archivos permitidos; ya no se publica `server.cjs` ni su `.map`.
- CSP estricta en `index.html`.
- CI con `npm ci`, tipos, pruebas y `npm audit`; acciones fijadas por SHA; permisos mínimos; Dependabot.
- Dependencias sin vulnerabilidades conocidas (`npm audit fix`, express 4.22.3).
### Fixed
- Una tasa de 0 % ya no se convierte en 9,5 % al leer clientes de Supabase.
- Fechas de vencimiento correctas a fin de mes (31-ene → 28-feb).
- La mora ya no suma un día de más en El Salvador.
- Abono a capital validado (mayor que 0, no mayor que el saldo, sin amortización negativa).
- Aviso visible cuando falla el guardado en la nube; pagos con upsert.
- Documentos de la bóveda se suben a la nube (antes podían no subirse).
- Ids únicos para pagos, clientes y documentos.
- Descarga de "Terrenos Ricardo.html" desde el sitio publicado.
### Changed
- `npm test` ahora falla si alguna prueba falla e incluye `tests/correcciones.test.ts`.
- El servidor compilado va a `dist-server/`.
