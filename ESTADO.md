# ESTADO

Tarea en curso: **Auditoría 2026-12-13 y correcciones de seguridad/bugs (PR desde `claude/project-thread-b1xq3n`)**

## Etapa
Proyecto existente → modo revisión (Prompt Maestro v2.4 §7). Informe: `docs/AUDITORIA-2026-12-13.md`.

## Siguiente paso
1. Dueño revisa el PR y autoriza la fusión a `main` (eso publica en GitHub Pages).
2. Tras publicar: comprobar el sitio en vivo; si algo crítico falla, revertir (`docs/ops/ROLLBACK.md`).
3. Dueño ejecuta `scripts/harden_supabase_rls_v2.sql` (crear su usuario y desactivar registro antes).

## Bloqueos / requiere al dueño
- Aplicar RLS v2 en Supabase (panel). Comprobar que `anon` no lee datos.
- Decidir si el repositorio pasa a privado (GitHub Pages en repos privados requiere plan de pago).
- Legal: nombre del perito en la app, "sin intereses" vs. tasa, sociedad responsable, aviso de privacidad (abogado).
- Borrar artefactos versionados (HTML de 1 MB, zip, `.lnk`, `bun.lock`) — requiere permiso.
- Cambiar `Actualizar-Celular.bat` (`git add .` + push a main) por un flujo con PR.
- Proteger la rama `main` (solo PR con comprobaciones en verde) — el dueño lo hace en Settings → Branches (el agente no tiene permiso para cambiar ajustes del repositorio).
- Mantenimiento: ejecutar `scripts/keepalive_ping.sql` y crear los secretos `SUPABASE_URL` y `SUPABASE_ANON_KEY` (ver `docs/ops/MANTENIMIENTO.md`).

## Decisiones
- 2026-12-13: login con Supabase Auth en lugar de JWT pegado a mano (seguridad Crítica, se corrige en la auditoría).
- 2026-12-13: la publicación en Pages usa lista de permitidos `_site/`; el servidor se compila a `dist-server/`.
- 2026-12-13: CSP en `<meta>` mantiene `'unsafe-inline'` porque el HTML autónomo lleva el JS en línea.
- 2026-12-13: el dueño pidió además "buscar bugs y configurar las soluciones" → se corrigieron también los bugs Críticos/Altos de cálculo (fechas, tasa 0 %, abono).
- 2026-12-13: PR #1 fusionado. Se añade workflow de mantenimiento (web viva + ping a Supabase); sin respaldos de datos en GitHub porque el repo es público.

## Autorizaciones generales del dueño
(ninguna registrada)

## Errores abiertos
Ver "Pendiente" en `docs/AUDITORIA-2026-12-13.md` (mora no cobrada, pago manual sin validar, documentos en localStorage, rendimiento, accesibilidad).

## Cola de pedidos
(vacía)

## Librerías
- 2026-12-13: express 4.22.2 → 4.22.3 (parche de seguridad, MIT). `npm audit fix` actualizó dependencias transitivas. Sin librerías nuevas.
- LECCIONES.md compartido: no se encontró en la carpeta del proyecto ni en el repo.
