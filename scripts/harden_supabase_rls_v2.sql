-- ================================================================
-- QUINTA CELIA - ENDURECIMIENTO RLS v2 (auditoría 2026-12-13)
-- Ejecutar UNA vez en Supabase > SQL Editor (rol owner). Es idempotente.
--
-- Qué cambia respecto a v1:
--  * Solo los usuarios de la lista public.app_admins ven y modifican datos
--    (antes: cualquier usuario autenticado, con USING (true)).
--  * RLS también en inventario_lotes, prospectos_leads, mensajes_whatsapp
--    y visitas_terreno (antes quedaban sin RLS si existían).
--  * anon (clave pública) sin acceso a ninguna tabla.
--
-- ANTES de ejecutarlo:
--  1. Authentication > Users > "Add user": crea tu usuario (correo + contraseña).
--  2. Authentication > Sign In / Providers: desactiva "Allow new users to sign up".
--  3. Cambia el correo de la línea marcada con <<< por el tuyo.
-- ================================================================

CREATE TABLE IF NOT EXISTS public.app_admins (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  creado_en TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.app_admins ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_admins FROM anon, authenticated;

-- <<< Cambia este correo por el del administrador (puedes repetir la línea para otra persona)
INSERT INTO public.app_admins (user_id)
SELECT id FROM auth.users WHERE email = 'CAMBIA-ESTE-CORREO@ejemplo.com'
ON CONFLICT DO NOTHING;

-- Si no quedó ningún administrador, se detiene aquí (si no, nadie podría ver los datos)
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.app_admins) THEN
    RAISE EXCEPTION 'app_admins está vacía: cambia el correo de la línea marcada con <<< por el de un usuario existente';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.es_admin()
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT EXISTS (SELECT 1 FROM public.app_admins WHERE user_id = auth.uid()); $$;
REVOKE ALL ON FUNCTION public.es_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.es_admin() TO authenticated;

DO $$
DECLARE
  t TEXT;
  pol RECORD;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'clientes_quinta_celia', 'pagos_quinta_celia', 'inventario_lotes',
    'prospectos_leads', 'mensajes_whatsapp', 'visitas_terreno'
  ] LOOP
    IF to_regclass('public.' || t) IS NULL THEN CONTINUE; END IF;
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    -- Quitar TODAS las políticas anteriores (incluidas las abiertas a anon o USING (true))
    FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = t LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.policyname, t);
    END LOOP;
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING ((SELECT public.es_admin())) WITH CHECK ((SELECT public.es_admin()))',
      'solo_admins_' || t, t
    );
  END LOOP;
END $$;

-- Comprobación: hasta 7 filas (6 tablas + app_admins), todas con rowsecurity = true
SELECT tablename, rowsecurity FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN ('clientes_quinta_celia','pagos_quinta_celia','inventario_lotes','prospectos_leads','mensajes_whatsapp','visitas_terreno','app_admins');
