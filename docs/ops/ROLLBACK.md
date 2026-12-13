# Vuelta atrás (rollback) — GitHub Pages

Objetivo: volver a la versión anterior en menos de 10 minutos.

1. En GitHub → *Pull requests* → el PR fusionado → **Revert** → fusionar el PR de reversión. El workflow "Publicar en GitHub Pages" vuelve a publicar la versión anterior.
2. Alternativa sin PR: *Actions* → "Publicar en GitHub Pages" → **Run workflow** eligiendo el commit/rama anterior.
3. Verificar: abrir https://rick2818.github.io/Quinta-Celia-2026/ en una ventana privada, recargar y comprobar que abre la cartera.
4. Supabase: `harden_supabase_rls_v2.sql` no borra datos. Para volver a la política anterior, ejecutar `scripts/harden_supabase_rls.sql` (v1, menos segura) — solo como emergencia.
5. Login: si nadie puede entrar, los datos siguen en el navegador de cada dispositivo (modo local); revisar en Supabase → Authentication que el usuario exista y esté en `app_admins`.
