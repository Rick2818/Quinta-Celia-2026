# Auditoría Quinta Celia 2026 — 13 dic. 2026

Guía: Prompt Maestro v2.4, sección 7 (modo revisión). Rama: `claude/project-thread-b1xq3n`.

## Punto de partida (antes de cambiar nada)

| Comprobación | Resultado |
|---|---|
| `npm ci` | OK (dependencias exactas del lock) |
| `npm run lint` (tsc) | OK |
| `npm test` | 525/525 en verde, pero 350 eran tautológicas y el script nunca devolvía error (ver L-Tests) |
| `npm run build` | OK, JS 951 kB (218 kB gzip) en un solo archivo |
| `npm audit --omit=dev` | 6 vulnerabilidades: 1 crítica (proxy-addr), 4 altas (body-parser, vite, ws, source-map-js), 1 moderada (qs) |
| Protección de rama main | No tiene |
| Visibilidad del repositorio | **Público** |

## Inventario de lo publicado

| Dónde | Qué responde | Protección |
|---|---|---|
| `https://rick2818.github.io/Quinta-Celia-2026/` (GitHub Pages) | App, `404.html`, `Terrenos Ricardo.html`, `Terrenos-Ricardo-120-Meses.html`, `manifest.json`, `assets/`, **`server.cjs` y `server.cjs.map`** | Ninguna propia (Pages no permite cabeceras ni límites) |
| API REST de Supabase (proyecto `bvblo…`) | Tablas de clientes, pagos, lotes, prospectos, mensajes y visitas | Solo RLS + clave pública |
| `server.ts` (Express) | Solo en local (`npm run dev`); no está publicado | Límite en memoria, sin autenticación |

**Comprobación en vivo** (GET, sin gastar ni enviar nada): `GET /Quinta-Celia-2026/server.cjs.map` devolvió el código fuente completo del servidor → confirmado. La prueba de lectura anónima de Supabase (`GET /rest/v1/clientes_quinta_celia` con la clave pública) quedó **bloqueada por la política del entorno**; queda en "Falta comprobar".

## Equipo de auditoría

| Área | Subagente | Qué encontró (resumen) |
|---|---|---|
| Rendimiento y memoria | auditor-rendimiento (sonnet) | HTML de 1 MB servido como página principal; bundle único de 951 kB; DUI en base64 dentro de localStorage |
| Lógica | auditor-logica (sonnet) | Tasa 0 % → 9,5 % al leer de la nube; fechas fin de mes; abono sin tope; errores de guardado silenciados; pruebas tautológicas; accesibilidad |
| Legal | auditor-legal (sonnet) | Perito topógrafo con nombre propio presentado como real; "sin intereses" vs. cálculo con tasa; sin aviso de privacidad ni sociedad responsable |
| Publicación | auditor-publicacion (sonnet) | Se publicaba `server.cjs.map`; CI sin pruebas, `npm install`, acciones sin SHA; sin rollback ni monitor |
| Repositorio | auditor-repositorio (sonnet) | Artefactos de 1 MB y zip versionados; dos lockfiles; `.gitignore` sin credenciales ni respaldos; sin CHANGELOG |
| Seguridad | auditor-seguridad (opus) | Sin inicio de sesión real; RLS incompleto y `USING (true)`; clave de Gemini leíble desde el navegador; dependencias vulnerables; CSP vacía |
| Ronda cruzada | auditor-logica + publicación (sonnet) | La CSP nueva rompía la vista previa de PDF y el QR → corregido |
| Revisión independiente | revisor-independiente (opus) | Ver al final |

## Hallazgos por gravedad

### Críticos
| # | Hallazgo | Evidencia | Estándar | Estado |
|---|---|---|---|---|
| S-C1 | No había inicio de sesión: el acceso a la base dependía de pegar un JWT (vence en 1 h) o de la clave pública | `src/services/supabaseService.ts:17-24` | ASVS V6/V8, Top10 A01, API1/API2 | **Corregido**: login con Supabase Auth y renovación automática |
| S-C2 | 4 tablas con datos personales sin RLS en los scripts | `scripts/supabase_schema_v2.sql:55-110` | A01, API1 | **Corregido en código** (`harden_supabase_rls_v2.sql`); **requiere al dueño** ejecutarlo |
| S-C3 | Políticas `USING (true)`: cualquier cuenta ve todo | `scripts/harden_supabase_rls.sql:22-32` | A01 | Igual que S-C2 |
| S-C4 | URL y clave pública de Supabase en el historial público, con una etapa en que `anon` tenía acceso total | commits 0db49d5…145cca8 | A05 | **Requiere al dueño**: comprobar en vivo; rotar es opcional |
| L-C1 | Tasa 0 % se convertía en 9,5 % (y otros `0` en valores inventados) al leer de Supabase | `supabaseService.ts:429-431, 457-459…` | ISO 25010 corrección | **Corregido** (`numeroDe`) + prueba |
| L-C2 | Abono a capital sin tope ni validación | `calculos.ts` `aplicarAbonoCapital` | ISO 25010 | **Corregido** + prueba (función hoy no se usa en la UI) |
| L-C3 | "Reducir plazo" con cuota menor que el interés: saldo crecía 600 meses | `calculos.ts` | ISO 25010 | **Corregido** + prueba |
| LEG-C1 | Nombre de un perito topógrafo presentado como real y "certificado" en documentos al comprador | README:56; `specialists.ts:77`; `TopografoAgentModal.tsx` | Ley de Protección al Consumidor, Código Penal | **Requiere al dueño** (decisión de negocio, abogado) |

### Altos
| # | Hallazgo | Evidencia | Estado |
|---|---|---|---|
| S-A1 | Se publicaba `server.cjs` y su `.map` en Pages (confirmado en vivo) | `package.json` build, `deploy.yml path: dist` | **Corregido**: servidor a `dist-server/`; Pages publica `_site/` con lista de permitidos que falla ante `.map`, `server.*`, claves o correos no permitidos |
| S-A2 | Clave de Gemini leíble desde localStorage/`window`/`VITE_` | `specialists.ts:28-30` | **Corregido** + prueba |
| S-A3 | `server.ts` en 0.0.0.0, ruta que entrega el zip del código, cuerpo de 10 MB, `err.message` y datos personales en registros | `server.ts:38,131,293,373` | **Corregido** |
| S-A4 | Dependencias vulnerables (1 crítica, 4 altas) | `npm audit` | **Corregido**: `npm audit` = 0 |
| S-A5 | Inyección de prompt: contexto del cliente sin validar | `server.ts:222-243` | **Corregido** (límites y forma) |
| S-A6 | DUI y documentos en base64 en localStorage | `App.tsx:193`, `types.ts:92` | Pendiente: requiere Supabase Storage privado (cambio de diseño) |
| P-A1 | CI sin pruebas, `npm install`, acciones sin SHA, permisos amplios | `deploy.yml` | **Corregido**: `ci.yml` + `deploy.yml` con `npm ci`, lint, pruebas, audit, SHA y permisos por job; Dependabot |
| P-A2 | `Actualizar-Celular.bat` / `deploy:celular` hacen `git add .` y push directo a main | `.bat`, `package.json` | **Requiere al dueño** (cambia su forma de trabajar). Mitigado con `.gitignore` |
| L-A1 | Fechas de vencimiento: 31-ene → 3-mar (se saltaba febrero) | `calculos.ts` `generarTablaAmortizacion` | **Corregido** + prueba |
| L-A3 | Mora con un día de más en El Salvador (fecha leída como UTC) | `calculos.ts` `actualizarMoraAmortizacion` | **Corregido** + prueba (TZ El Salvador) |
| L-A4 | Fallos al guardar en la nube silenciados | `App.tsx:246,265` | **Corregido**: aviso visible; pagos con upsert (reintento sin 409) |
| L-A5 | Ids `Date.now()` podían repetirse | varios | **Corregido** (`generarId`) |
| L-Tests | 350 de 525 pruebas no llamaban al código; el script no fallaba nunca | `scripts/run-500-tests.ts` | **Corregido** parcialmente: ahora falla con código 1 y hay 15 pruebas de regresión reales |
| L-A2 | La mora se calcula pero no se cobra ni se guarda en el pago | `RegistroPagoModal` | Pendiente: decisión del dueño (cómo cobrar mora) |
| L-A6 | El pago de cuota es 100 % manual (permite pagar dos veces un mes) | `RegistroPagoModal` | Pendiente: aprobación del dueño |
| R-A1 | HTML de 1 MB y zip de código versionados | raíz y `public/` | Pendiente: borrar requiere permiso |
| PERF-A1/A2 | Página principal de 1 MB y bundle único | `generate-single-html.js` | Pendiente: aprobación del dueño |
| LEG-A | Faltan aviso de privacidad, términos, sociedad responsable, DTE; "sin intereses" vs. tasa | varios | **Requiere al dueño + abogado/contador** |

### Medios y bajos (anotados)
CSP casi vacía (**corregida**: CSP estricta en `<meta>`), `.gitignore` sin credenciales ni respaldos (**corregido**), dos lockfiles, `tsconfig` no estricto, accesibilidad de modales (sin `role="dialog"`, etiquetas sin `htmlFor`), `select=*` sin límite, mezcla local/nube gana siempre el remoto, CSV sin neutralizar fórmulas, `target="_blank"` sin `noopener`, fechas UTC en el Dashboard, `user-scalable=no`.

## Seguridad: correcciones aplicadas
1. Login con correo y contraseña (Supabase Auth), sin guardar la contraseña; renovación del token con una sola petición a la vez; reintento ante 401.
2. `harden_supabase_rls_v2.sql`: RLS en las 6 tablas, `anon` sin acceso, solo `app_admins`; se detiene si la lista queda vacía. Probado por el revisor en Postgres 16 local (anon denegado, no-admin 0 filas, admin lee y escribe, idempotente).
3. Gemini: la clave solo en el servidor.
4. `server.ts`: 127.0.0.1 por defecto (0.0.0.0 en Cloud Run o con `HOST`), cuerpo 200 kB, sin ruta del zip, nombre de descarga saneado, sin datos personales ni `err.message` en respuestas/registros, validación de entradas a la IA.
5. Publicación por lista de permitidos (`scripts/preparar-sitio.js`); el servidor nunca entra a `dist/`.
6. CSP en `<meta>` (Pages no permite cabeceras): `default-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `connect-src` solo Supabase. `'unsafe-inline'` es necesario por el HTML autónomo.
7. CI: `npm ci`, tipos, pruebas, `npm audit` (alto/crítico bloquea), acciones fijadas por SHA, permisos mínimos por job, Dependabot.
8. Dependencias: `npm audit fix` + express 4.22.3 → 0 vulnerabilidades.

## Firewall de borde (sección 8.1)
GitHub Pages es estático y no permite límites ni cabeceras; la única ruta que gasta o escribe es la API de Supabase, protegida por RLS + sesión. No hay rutas públicas que gasten dinero (la IA solo corre en el servidor local). Si algún día se publica `server.ts` o un proxy de IA, debe ir detrás de Cloudflare (límite por IP, bloqueo de rutas, cabeceras, tiempo máximo) → **requiere al dueño** (cuenta de Cloudflare).

## Lo que está bien
Sin claves secretas (`service_role`, `sb_secret`, `AIza…`) en código, historial ni sitio. Sin `dangerouslySetInnerHTML`/`eval`. Enlaces de WhatsApp y correo con `encodeURIComponent`. ErrorBoundary. Manejo de `QuotaExceededError`. Amortización francesa correcta (saldo 0 al final).

## Falta comprobar (requiere al dueño)
1. En Supabase (panel): que `anon` no lea `clientes_quinta_celia` ni `pagos_quinta_celia`; Security Advisor; usuarios de Auth; registro público desactivado.
2. Que los nombres, DUI y teléfonos de `src/data/seedData.ts` sean inventados.
3. Si `fincacelia.com` es un dominio del negocio (está en la lista de correos permitidos).

## Revisión independiente
Revisor: revisor-independiente (opus, solo lectura). Primer veredicto: **cambios pedidos** (CSP bloqueaba PDF y QR; HOST rompía Cloud Run; la prueba de mora no fallaba en UTC; un 5xx cerraba la sesión; renovaciones en paralelo; visitas sin renovar token; SQL sin aviso si la lista de admins quedaba vacía; README desactualizado). Todos corregidos y verificados (`lint`, `test`, `build`, `site`). Segunda vuelta: **aprobado con notas** (puerto fijo 3000 → ahora `PORT`; cierre de sesión pisaba la configuración guardada; comentario del SQL). Notas aplicadas y verificadas.
