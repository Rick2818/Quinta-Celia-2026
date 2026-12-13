# Mantenimiento — que la app siga funcionando

El workflow **Mantenimiento** (`.github/workflows/mantenimiento.yml`) corre lunes y jueves a las 8:00 am (El Salvador):

1. Comprueba que la web publicada responde. Si no, GitHub te envía un correo.
2. Llama a `public.ping()` en Supabase para que el plan gratis no pause el proyecto (se pausa tras ~7 días sin uso).
3. Se reactiva a sí mismo para que GitHub no lo apague tras 60 días sin cambios en el repositorio.

## Configuración (una sola vez)

1. Supabase → **SQL Editor** → pega y ejecuta `scripts/keepalive_ping.sql` (después de `harden_supabase_rls_v2.sql`).
2. GitHub → repositorio → **Settings → Secrets and variables → Actions → New repository secret**, crea dos:
   - `SUPABASE_URL`: la URL del proyecto (Supabase → Project Settings → API), por ejemplo `https://xxxx.supabase.co`.
   - `SUPABASE_ANON_KEY`: la clave pública *anon* (misma página). Nunca la clave `service_role`.
3. GitHub → **Actions → Mantenimiento → Run workflow** y comprueba que termina en verde.

Mientras falten los secretos, el paso de Supabase solo deja un aviso y no falla.

## Si llega un correo de fallo

- **La web no responde:** revisa Actions → "Publicar en GitHub Pages". Para volver atrás: `docs/ops/ROLLBACK.md`.
- **Supabase no responde:** entra a supabase.com; si el proyecto está en pausa, pulsa **Restore**. Los datos no se pierden.

## Respaldos

El repositorio es público, así que **no** se guardan respaldos de datos en GitHub (cualquiera podría descargarlos). Haz el respaldo desde la app (botón de respaldo) una vez al mes y guárdalo fuera del repositorio, por ejemplo en tu Google Drive.
