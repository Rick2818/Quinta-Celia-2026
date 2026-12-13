-- ================================================================
-- QUINTA CELIA - FUNCIÓN "PING" PARA MANTENER SUPABASE ACTIVO
-- Ejecutar UNA vez en Supabase > SQL Editor, DESPUÉS de harden_supabase_rls_v2.sql.
-- Es idempotente y no lee ni expone datos de clientes: solo devuelve la hora.
--
-- Por qué: el plan gratis de Supabase pausa el proyecto tras ~7 días sin
-- actividad en la base de datos. El workflow .github/workflows/mantenimiento.yml
-- llama a esta función dos veces por semana para que eso no ocurra.
-- ================================================================

CREATE OR REPLACE FUNCTION public.ping()
RETURNS TIMESTAMPTZ
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$ SELECT now(); $$;

REVOKE ALL ON FUNCTION public.ping() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ping() TO anon, authenticated;

-- Comprobación: debe devolver la hora actual
SELECT public.ping();
