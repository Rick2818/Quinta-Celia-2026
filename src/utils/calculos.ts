import { 
  MedidasTerreno, 
  AmortizacionItem, 
  ClienteComprador, 
  PagoRealizado, 
  BackupData, 
  SistemaConfig 
} from '../types';

/** Vara cuadrada salvadoreña: 1 v² = 0.698896 m² (vara de 0.836 m), o sea 1 m² = 1.430828 v². */
export const M2_A_VARAS2 = 1.430828;

const redondear2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Calcula las medidas geométricas del terreno basado en x1 (frente), x2 (fondo) y y1 (profundidad)
 * Modelo trapezoidal estándar en lotificación y topografía de terrenos campestres.
 *
 * OJO: la fórmula ((x1 + x2) / 2) * y1 solo es exacta si el frente y el fondo son paralelos
 * y y1 es la distancia en ángulo recto entre ellos (no el largo del lindero lateral).
 * Para lotes con 4 lados distintos usa calcularAreaPorLadosYDiagonal o calcularAreaPorCoordenadas.
 */
export function calcularMedidasTerreno(x1: number, x2: number, y1: number): MedidasTerreno {
  const safeX1 = Math.min(10000, Math.max(0.1, Number(x1) || 20));
  const safeX2 = Math.min(10000, Math.max(0.1, Number(x2) || 20));
  const safeY1 = Math.min(10000, Math.max(0.1, Number(y1) || 30));

  // Área por fórmula de trapecio: Area = ((x1 + x2) / 2) * y1
  const areaM2 = Math.round(((safeX1 + safeX2) / 2) * safeY1 * 100) / 100;
  
  // Cálculo de lados laterales usando Pitágoras si x1 != x2
  const diferenciaSemibases = Math.abs(safeX2 - safeX1) / 2;
  const ladoInclinado = Math.sqrt(Math.pow(safeY1, 2) + Math.pow(diferenciaSemibases, 2));
  const perimetro = Math.round((safeX1 + safeX2 + (2 * ladoInclinado)) * 100) / 100;
  
  // Conversión habitual en Centroamérica/Latinoamérica: 1 m² = ~1.4308 varas cuadradas (v²)
  const varasCuadradas = redondear2(areaM2 * M2_A_VARAS2);

  let tipoPoligono: 'regular' | 'trapezoidal' | 'irregular' = 'regular';
  if (Math.abs(safeX1 - safeX2) > 0.05) {
    tipoPoligono = 'trapezoidal';
  }

  return {
    x1: safeX1,
    x2: safeX2,
    y1: safeY1,
    areaM2,
    perimetro,
    varasCuadradas,
    tipoPoligono,
    anguloInclinacion: 2.5 // Pendiente suave campestre típica
  };
}

/** Área de un triángulo por sus 3 lados (fórmula de Herón). Devuelve NaN si los lados no cierran un triángulo. */
export function areaTrianguloPorLados(a: number, b: number, c: number): number {
  const s = (a + b + c) / 2;
  const producto = s * (s - a) * (s - b) * (s - c);
  if (!(a > 0 && b > 0 && c > 0) || producto < -1e-9) return NaN;
  return Math.sqrt(Math.max(0, producto));
}

/**
 * Forma fácil con cinta métrica, para cualquier lote de 4 lados (aunque ningún lado sea paralelo):
 * se miden los 4 linderos en orden (frente, lado derecho, fondo, lado izquierdo) y UNA diagonal,
 * la que va de la esquina frente-izquierda a la esquina fondo-derecha.
 * La diagonal parte el lote en dos triángulos y se suma el área de cada uno (Herón).
 *
 *   frente: esquina A→B, ladoDerecho: B→C, fondo: C→D, ladoIzquierdo: D→A, diagonal: A→C
 *
 * IMPORTANTE: la diagonal tiene que pasar por DENTRO del lote. Con 5 medidas no se puede saber si
 * pasa por fuera, y en ese caso el área sale de más. Si el lote tiene una esquina "hundida" (cóncavo),
 * mide la otra diagonal (B→D) y pasa los lados empezando en B: (B→C, C→D, D→A, A→B, B→D).
 * Para lotes de formas raras es más seguro calcularAreaPorCoordenadas.
 */
export function calcularAreaPorLadosYDiagonal(
  frente: number,
  ladoDerecho: number,
  fondo: number,
  ladoIzquierdo: number,
  diagonal: number
): { areaM2: number; varasCuadradas: number; perimetro: number } | null {
  const t1 = areaTrianguloPorLados(frente, ladoDerecho, diagonal);
  const t2 = areaTrianguloPorLados(fondo, ladoIzquierdo, diagonal);
  if (Number.isNaN(t1) || Number.isNaN(t2)) return null; // medidas que no cierran: revisar en el terreno
  const areaM2 = redondear2(t1 + t2);
  return {
    areaM2,
    varasCuadradas: redondear2(areaM2 * M2_A_VARAS2),
    perimetro: redondear2(frente + ladoDerecho + fondo + ladoIzquierdo),
  };
}

/**
 * Área APROXIMADA con solo los 4 linderos (sin diagonal), fórmula de Brahmagupta.
 * Con 4 lados el área exacta no se puede saber (el lote se puede "deformar"); esta fórmula da el
 * máximo posible, que en lotes casi rectangulares queda muy cerca del real (normalmente < 1 %).
 * Es mejor que promediar lados opuestos. Si se mide la diagonal, usar calcularAreaPorLadosYDiagonal.
 */
export function calcularAreaAproximadaPorLados(
  frente: number,
  ladoDerecho: number,
  fondo: number,
  ladoIzquierdo: number
): { areaM2: number; varasCuadradas: number; perimetro: number } | null {
  const lados = [frente, ladoDerecho, fondo, ladoIzquierdo];
  if (!lados.every((l) => Number.isFinite(l) && l > 0)) return null;
  const s = lados.reduce((t, l) => t + l, 0) / 2;
  if (lados.some((l) => l >= s)) return null; // un lado más largo que los otros tres juntos: no cierra
  const areaM2 = redondear2(Math.sqrt(lados.reduce((t, l) => t * (s - l), 1)));
  return { areaM2, varasCuadradas: redondear2(areaM2 * M2_A_VARAS2), perimetro: redondear2(2 * s) };
}

/**
 * Medidas de un lote irregular a partir de sus 4 linderos y, si se tiene, una diagonal interior.
 * Con diagonal el área es exacta; sin ella es la aproximación de 4 lados (Brahmagupta).
 * y1 se usa como lado derecho para seguir siendo compatible con los datos guardados.
 */
export function calcularMedidasPorLados(
  frente: number,
  ladoDerecho: number,
  fondo: number,
  ladoIzquierdo: number,
  diagonal?: number
): MedidasTerreno {
  const limpiar = (v: number, porDefecto: number) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? Math.min(10000, n) : porDefecto;
  };
  const x1 = limpiar(frente, 20);
  const y1 = limpiar(ladoDerecho, 30);
  const x2 = limpiar(fondo, x1);
  const izq = limpiar(ladoIzquierdo, y1);
  const diag = Number(diagonal) > 0 ? Number(diagonal) : 0;

  const conDiagonal = diag > 0 ? calcularAreaPorLadosYDiagonal(x1, y1, x2, izq, diag) : null;
  const resultado = conDiagonal || calcularAreaAproximadaPorLados(x1, y1, x2, izq);
  if (!resultado) {
    // Lados que no cierran: se usa el cálculo de trapecio de siempre
    return { ...calcularMedidasTerreno(x1, x2, y1), ladoIzquierdo: izq, diagonal: diag || undefined, metodoArea: 'trapecio' };
  }

  const ladosIguales = Math.abs(x1 - x2) <= 0.05 && Math.abs(y1 - izq) <= 0.05;
  return {
    x1,
    x2,
    y1,
    ladoIzquierdo: izq,
    diagonal: diag || undefined,
    metodoArea: conDiagonal ? 'diagonal' : 'cuatroLados',
    areaM2: resultado.areaM2,
    perimetro: resultado.perimetro,
    varasCuadradas: resultado.varasCuadradas,
    tipoPoligono: ladosIguales ? 'regular' : Math.abs(y1 - izq) <= 0.05 ? 'trapezoidal' : 'irregular',
    anguloInclinacion: 2.5,
  };
}

/**
 * Área de un lote de cualquier forma a partir de las coordenadas de sus esquinas (fórmula de Gauss / "cordones de zapato").
 * Los puntos van en orden alrededor del lote, en metros (por ejemplo, los del plano del topógrafo).
 */
export function calcularAreaPorCoordenadas(puntos: Array<{ x: number; y: number }>): {
  areaM2: number;
  varasCuadradas: number;
  perimetro: number;
} | null {
  if (!Array.isArray(puntos) || puntos.length < 3) return null;
  let doble = 0;
  let perimetro = 0;
  for (let i = 0; i < puntos.length; i++) {
    const p = puntos[i];
    const q = puntos[(i + 1) % puntos.length];
    if (![p.x, p.y].every(Number.isFinite)) return null;
    doble += p.x * q.y - q.x * p.y;
    perimetro += Math.hypot(q.x - p.x, q.y - p.y);
  }
  const areaM2 = redondear2(Math.abs(doble) / 2);
  return { areaM2, varasCuadradas: redondear2(areaM2 * M2_A_VARAS2), perimetro: redondear2(perimetro) };
}

/**
 * Calcula la cuota mensual fija (Fórmula de amortización francesa / cuota nivelada)
 */
export function calcularCuotaMensual(monto: number, tasaAnual: number, plazoMeses: number): number {
  const safeMonto = Math.max(0, Number(monto) || 0);
  const safePlazo = Math.max(1, Math.round(Number(plazoMeses) || 1));
  const safeTasa = Math.max(0, Number(tasaAnual) || 0);

  if (safeMonto <= 0) return 0;
  
  // Si no hay intereses (0% de interés promocional Quinta Celia)
  if (safeTasa <= 0) {
    return Math.round((safeMonto / safePlazo) * 100) / 100;
  }

  const r = (safeTasa / 100) / 12; // Tasa mensual
  const n = safePlazo;
  
  const factor = Math.pow(1 + r, n);
  if (!isFinite(factor) || (factor - 1) === 0) {
    return Math.round((safeMonto / safePlazo) * 100) / 100;
  }

  const cuota = safeMonto * (r * factor) / (factor - 1);
  return isFinite(cuota) ? Math.round(cuota * 100) / 100 : 0;
}

/** Id único para pagos, documentos y clientes (evita choques en el mismo milisegundo). */
export function generarId(prefijo: string): string {
  const c: any = (globalThis as any).crypto;
  const unico = c && typeof c.randomUUID === 'function'
    ? c.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefijo}-${unico}`;
}

/**
 * Suma meses a una fecha 'YYYY-MM-DD' sin desbordar al mes siguiente
 * (31 de enero + 1 mes = 28/29 de febrero) y sin depender de la zona horaria.
 */
export function sumarMesesISO(fechaISO: string, meses: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(fechaISO || '');
  const base = m ? { y: +m[1], mo: +m[2] - 1, d: +m[3] } : (() => {
    const h = new Date();
    return { y: h.getFullYear(), mo: h.getMonth(), d: h.getDate() };
  })();
  const total = base.mo + Math.round(Number(meses) || 0);
  const y = base.y + Math.floor(total / 12);
  const mo = ((total % 12) + 12) % 12;
  const ultimoDia = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate();
  const d = Math.min(base.d, ultimoDia);
  return `${y}-${String(mo + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Fecha local de hoy en formato 'YYYY-MM-DD'. */
export function hoyISO(): string {
  const h = new Date();
  return `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, '0')}-${String(h.getDate()).padStart(2, '0')}`;
}

/** Interpreta 'YYYY-MM-DD' como medianoche local (new Date('YYYY-MM-DD') la toma como UTC). */
function fechaLocal(fechaISO: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(fechaISO || '');
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(NaN);
}

/**
 * Genera la tabla completa de amortización mes a mes
 */
export function generarTablaAmortizacion(
  monto: number,
  tasaAnual: number,
  plazoMeses: number,
  fechaInicioStr: string
): AmortizacionItem[] {
  const tabla: AmortizacionItem[] = [];
  const safeMonto = Math.max(0, Number(monto) || 0);
  const safePlazo = Math.min(600, Math.max(1, Math.round(Number(plazoMeses) || 1)));
  const safeTasa = Math.max(0, Number(tasaAnual) || 0);

  if (safeMonto <= 0) return tabla;

  const cuota = calcularCuotaMensual(safeMonto, safeTasa, safePlazo);
  const r = (safeTasa / 100) / 12;
  
  let saldoActual = safeMonto;
  
  const fechaBaseISO = /^\d{4}-\d{2}-\d{2}/.test(fechaInicioStr || '') ? fechaInicioStr : hoyISO();

  for (let mes = 1; mes <= safePlazo; mes++) {

    const interes = safeTasa > 0 ? Math.round((saldoActual * r) * 100) / 100 : 0;
    let capital = Math.round((cuota - interes) * 100) / 100;
    
    // Ajuste en el último mes por redondeo de centavos
    if (mes === safePlazo || capital > saldoActual) {
      capital = saldoActual;
    }

    const saldoFinal = Math.max(0, Math.round((saldoActual - capital) * 100) / 100);

    const fechaVencIso = sumarMesesISO(fechaBaseISO, mes);

    tabla.push({
      mes,
      fechaVencimiento: fechaVencIso,
      saldoInicial: saldoActual,
      cuota: mes === safePlazo ? Math.round((capital + interes) * 100) / 100 : cuota,
      capital,
      interes,
      saldoFinal,
      estado: 'pendiente'
    });

    saldoActual = saldoFinal;
    if (saldoActual <= 0) break;
  }

  return tabla;
}

/**
 * Formato de moneda profesional
 */
export function formatMoneda(valor: number, moneda: string = '$'): string {
  if (isNaN(valor) || !isFinite(valor)) return `${moneda} 0.00`;
  return `${moneda} ${valor.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/**
 * Formato de fecha estándar
 */
export function formatFecha(fechaStr?: string): string {
  if (!fechaStr) return '-';
  try {
    const d = new Date(fechaStr);
    if (isNaN(d.getTime())) return fechaStr;
    return d.toLocaleDateString('es-ES', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  } catch {
    return fechaStr;
  }
}


/**
 * Generador de número de recibo consecutivo
 */
export function generarNumeroRecibo(indice: number): string {
  const anio = new Date().getFullYear();
  const pad = String(indice).padStart(5, '0');
  return `QC-REC-${anio}-${pad}`;
}

/**
 * Generador de script SQL para Supabase
 */
export function generarSupabaseSQL(): string {
  return `-- ====================================================
-- ESQUEMA OFICIAL SUPABASE PARA QUINTA CELIA HIPOTECAS
-- ====================================================

-- 1. Tabla de Clientes y Terrenos
CREATE TABLE IF NOT EXISTS public.clientes_quinta_celia (
  id TEXT PRIMARY KEY,
  nombre TEXT NOT NULL,
  email TEXT,
  telefono TEXT,
  direccion TEXT,
  cedula TEXT,
  lote_nombre TEXT,
  lote_numero TEXT,
  medida_x1 NUMERIC(10,2) DEFAULT 0,
  medida_x2 NUMERIC(10,2) DEFAULT 0,
  medida_y1 NUMERIC(10,2) DEFAULT 0,
  area_m2 NUMERIC(10,2) DEFAULT 0,
  precio_total NUMERIC(14,2) NOT NULL,
  enganche NUMERIC(14,2) NOT NULL,
  monto_financiado NUMERIC(14,2) NOT NULL,
  plazo_meses INT NOT NULL,
  tasa_interes_anual NUMERIC(5,2) NOT NULL,
  cuota_mensual NUMERIC(12,2) NOT NULL,
  fecha_inicio DATE DEFAULT CURRENT_DATE,
  estado TEXT DEFAULT 'activo',
  topografo_dictamen TEXT,
  topografo_validado BOOLEAN DEFAULT true,
  datos_json JSONB,
  creado_en TIMESTAMPTZ DEFAULT NOW(),
  actualizado_en TIMESTAMPTZ DEFAULT NOW()
);

-- Si la tabla ya existía, asegurar la columna datos_json
ALTER TABLE public.clientes_quinta_celia ADD COLUMN IF NOT EXISTS datos_json JSONB;

-- 2. Tabla de Pagos de Cuotas y Recibos
CREATE TABLE IF NOT EXISTS public.pagos_quinta_celia (
  id TEXT PRIMARY KEY,
  recibo_numero TEXT UNIQUE NOT NULL,
  cliente_id TEXT REFERENCES public.clientes_quinta_celia(id) ON DELETE CASCADE,
  cliente_nombre TEXT NOT NULL,
  mes_numero INT NOT NULL,
  monto_total NUMERIC(12,2) NOT NULL,
  abono_capital NUMERIC(12,2) NOT NULL,
  abono_interes NUMERIC(12,2) NOT NULL,
  saldo_restante NUMERIC(14,2) NOT NULL,
  fecha_pago TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  metodo TEXT NOT NULL DEFAULT 'transferencia',
  referencia TEXT,
  datos_json JSONB,
  creado_en TIMESTAMPTZ DEFAULT NOW()
);

-- 3. Seguridad RLS (solo administradores; ver scripts/harden_supabase_rls_v2.sql)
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
`;
}

/**
 * Evalúa y calcula la mora y días de retraso en la tabla de amortización
 * Regla de negocio Quinta Celia: Multa por mora entre el 3% y el 5% de la cuota vencida
 */
export function actualizarMoraAmortizacion(
  cuotas: AmortizacionItem[], 
  tasaMoraMensual: number = 5.0, 
  diasGracia: number = 5
): AmortizacionItem[] {
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);

  // Asegurar que la tasa esté entre el rango reglamentario de 3% y 5%
  const tasaEfectiva = Math.min(5.0, Math.max(3.0, Number(tasaMoraMensual) || 5.0));

  return cuotas.map(item => {
    if (item.estado === 'pagado') {
      return { ...item, diasAtraso: 0, montoMora: 0 };
    }

    const fechaVenc = fechaLocal(item.fechaVencimiento);

    if (isNaN(fechaVenc.getTime())) {
      return item;
    }

    const diffTiempo = hoy.getTime() - fechaVenc.getTime();
    const diasDiff = Math.floor(diffTiempo / (1000 * 60 * 60 * 24));

    if (diasDiff > diasGracia) {
      // Multa oficial entre 3% y 5% sobre el valor de la cuota vencida
      const moraCalculada = Math.round((item.cuota * (tasaEfectiva / 100)) * 100) / 100;
      return {
        ...item,
        estado: 'vencido',
        diasAtraso: diasDiff,
        montoMora: Math.max(1, moraCalculada)
      };
    } else {
      return {
        ...item,
        estado: 'pendiente',
        diasAtraso: 0,
        montoMora: 0
      };
    }
  });
}


/**
 * Aplica un Abono Extraordinario directo a Capital y recalcula la amortización
 */
export function aplicarAbonoCapital(
  cliente: ClienteComprador,
  montoAbono: number,
  efecto: 'reducir_plazo' | 'reducir_cuota',
  fechaPagoStr: string,
  metodo: 'transferencia' | 'efectivo' | 'tarjeta' | 'deposito' = 'transferencia',
  referencia: string = ''
): { clienteActualizado: ClienteComprador; nuevoPago: PagoRealizado } {
  const safeAbono = Math.round(Number(montoAbono) * 100) / 100;
  const cuotasPagadas = (cliente.amortizacion || []).filter(c => c.estado === 'pagado');
  const cuotasPendientes = (cliente.amortizacion || []).filter(c => c.estado !== 'pagado');

  const saldoActual = cuotasPagadas.length > 0 
    ? cuotasPagadas[cuotasPagadas.length - 1].saldoFinal 
    : cliente.montoFinanciado;

  if (!Number.isFinite(safeAbono) || safeAbono <= 0) {
    throw new Error('El abono a capital debe ser mayor que cero.');
  }
  if (safeAbono > saldoActual + 0.005) {
    throw new Error(`El abono (${safeAbono.toFixed(2)}) supera el saldo pendiente (${saldoActual.toFixed(2)}).`);
  }
  const saldoTrasAbono = Math.round((saldoActual - safeAbono) * 100) / 100;
  const interesMensual = Math.round(saldoTrasAbono * (cliente.tasaInteresAnual / 100 / 12) * 100) / 100;
  if (efecto === 'reducir_plazo' && saldoTrasAbono > 0 && cliente.cuotaMensual <= interesMensual) {
    throw new Error('La cuota actual no cubre el interés mensual: el saldo crecería. Use "reducir cuota".');
  }

  const nuevoSaldo = Math.max(0, Math.round((saldoActual - safeAbono) * 100) / 100);
  const nuevoReciboNumero = generarNumeroRecibo((cliente.pagos || []).length + 1);
  const fechaEfectiva = fechaPagoStr || hoyISO();

  const nuevoPago: PagoRealizado = {
    id: generarId('pago-cap'),
    reciboNumero: nuevoReciboNumero,
    clienteId: cliente.id,
    clienteNombre: cliente.nombre,
    clienteEmail: cliente.email,
    clienteTelefono: cliente.telefono,
    mesNumero: cuotasPagadas.length + 1,
    montoTotal: safeAbono,
    abonoCapital: safeAbono,
    abonoInteres: 0,
    saldoRestante: nuevoSaldo,
    fechaPago: fechaEfectiva,
    metodo,
    referencia: referencia || `Abono Extra a Capital (${efecto === 'reducir_plazo' ? 'Reducción de Plazo' : 'Reducción de Cuota'})`,
    enviadoPorEmail: false,
    emailDestino: cliente.email || '',
    loteNombre: cliente.loteNombre,
    medidasTexto: `${cliente.medidas.x1}m x ${cliente.medidas.x2}m x ${cliente.medidas.y1}m (${cliente.medidas.areaM2} m²)`,
    tipoPago: 'abono_capital_extra',
    efectoAbono: efecto,
    diasMora: 0,
    recargoMora: 0
  };

  let nuevaAmortizacion: AmortizacionItem[] = [...cuotasPagadas];
  let nuevaCuotaMensual = cliente.cuotaMensual;
  let nuevoEstado: 'activo' | 'liquidado' | 'en_mora' = cliente.estado;

  if (nuevoSaldo <= 0) {
    // Liquidación total de la deuda
    nuevoEstado = 'liquidado';
  } else {
    // Base de fecha para las cuotas restantes
    const primerFechaFutura = cuotasPendientes[0]?.fechaVencimiento || fechaEfectiva;
    const r = (cliente.tasaInteresAnual / 100) / 12;

    if (efecto === 'reducir_plazo') {
      // Mantiene la cuota mensual intacta y reduce la cantidad de meses
      let saldoEnProceso = nuevoSaldo;
      let mesIndex = cuotasPagadas.length + 1;

      while (saldoEnProceso > 0 && mesIndex <= 600) {
        const fechaCuota = sumarMesesISO(primerFechaFutura, mesIndex - (cuotasPagadas.length + 1));

        const interes = cliente.tasaInteresAnual > 0 
          ? Math.round((saldoEnProceso * r) * 100) / 100 
          : 0;
        
        let capital = Math.round((cliente.cuotaMensual - interes) * 100) / 100;
        let cuotaMes = cliente.cuotaMensual;

        if (capital >= saldoEnProceso || saldoEnProceso - capital < 0.05) {
          capital = saldoEnProceso;
          cuotaMes = Math.round((capital + interes) * 100) / 100;
        }

        const saldoFinalMes = Math.max(0, Math.round((saldoEnProceso - capital) * 100) / 100);

        nuevaAmortizacion.push({
          mes: mesIndex,
          fechaVencimiento: fechaCuota,
          saldoInicial: saldoEnProceso,
          cuota: cuotaMes,
          capital,
          interes,
          saldoFinal: saldoFinalMes,
          estado: 'pendiente'
        });

        saldoEnProceso = saldoFinalMes;
        mesIndex++;
        if (saldoEnProceso <= 0) break;
      }
    } else {
      // Reducir la cuota mensual manteniendo el número de meses pendientes restantes
      const mesesRestantes = Math.max(1, cuotasPendientes.length);
      nuevaCuotaMensual = calcularCuotaMensual(nuevoSaldo, cliente.tasaInteresAnual, mesesRestantes);

      let saldoEnProceso = nuevoSaldo;
      let mesIndex = cuotasPagadas.length + 1;

      for (let i = 0; i < mesesRestantes; i++) {
        const fechaCuota = sumarMesesISO(primerFechaFutura, i);

        const interes = cliente.tasaInteresAnual > 0 
          ? Math.round((saldoEnProceso * r) * 100) / 100 
          : 0;
        
        let capital = Math.round((nuevaCuotaMensual - interes) * 100) / 100;
        let cuotaMes = nuevaCuotaMensual;

        if (i === mesesRestantes - 1 || capital > saldoEnProceso) {
          capital = saldoEnProceso;
          cuotaMes = Math.round((capital + interes) * 100) / 100;
        }

        const saldoFinalMes = Math.max(0, Math.round((saldoEnProceso - capital) * 100) / 100);

        nuevaAmortizacion.push({
          mes: mesIndex,
          fechaVencimiento: fechaCuota,
          saldoInicial: saldoEnProceso,
          cuota: cuotaMes,
          capital,
          interes,
          saldoFinal: saldoFinalMes,
          estado: 'pendiente'
        });

        saldoEnProceso = saldoFinalMes;
        mesIndex++;
        if (saldoEnProceso <= 0) break;
      }
    }
  }

  const clienteActualizado: ClienteComprador = {
    ...cliente,
    cuotaMensual: nuevaCuotaMensual,
    estado: nuevoEstado,
    amortizacion: nuevaAmortizacion,
    pagos: [nuevoPago, ...(cliente.pagos || [])],
    actualizadoEn: new Date().toISOString()
  };

  return { clienteActualizado, nuevoPago };
}

/**
 * Exporta toda la base de datos a un archivo JSON descargable
 */
export function exportarBaseDeDatosJSON(
  clientes: ClienteComprador[],
  configSistema?: SistemaConfig,
  configSupabase?: any
): void {
  const backup: BackupData = {
    version: '2.0-2026',
    fechaExportacion: new Date().toISOString(),
    sistema: 'Quinta Celia - Terrenos Ricardo Hipotecas & Cobranzas',
    clientes,
    configuracion: {
      sistema: configSistema,
      supabase: configSupabase
    }
  };

  const jsonStr = JSON.stringify(backup, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const fechaCorta = new Date().toISOString().split('T')[0];
  a.href = url;
  a.download = `quinta_celia_backup_${fechaCorta}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Valida y procesa el contenido de un archivo JSON de respaldo
 */
export function validarArchivoBackupJSON(contenidoTexto: string): BackupData {
  const data = JSON.parse(contenidoTexto);
  if (!data || typeof data !== 'object') {
    throw new Error('El archivo no contiene un formato JSON válido.');
  }
  if (!Array.isArray(data.clientes)) {
    throw new Error('El respaldo no contiene un listado de clientes válido.');
  }
  return data as BackupData;
}

/**
 * Exporta el consolidado de clientes a un archivo CSV compatible con Microsoft Excel
 */
export function exportarCarteraClientesCSV(clientes: ClienteComprador[], moneda: string = '$'): void {
  const encabezados = [
    'ID',
    'Cliente',
    'Email',
    'Teléfono',
    'Cédula',
    'Lote',
    'Área m²',
    `Precio Total (${moneda})`,
    `Enganche (${moneda})`,
    `Monto Financiado (${moneda})`,
    'Plazo Meses',
    'Tasa Anual %',
    `Cuota Mensual (${moneda})`,
    `Capital Pagado (${moneda})`,
    `Interés Pagado (${moneda})`,
    `Saldo Restante (${moneda})`,
    'Cuotas Pagadas',
    'Estado',
    'Fecha Inicio'
  ];

  const filas = clientes.map(c => {
    const amort = c.amortizacion || [];
    const pagadas = amort.filter(a => a.estado === 'pagado');
    const capPagado = pagadas.reduce((acc, a) => acc + a.capital, 0);
    const intPagado = pagadas.reduce((acc, a) => acc + a.interes, 0);
    const saldoPendiente = pagadas.length > 0 
      ? pagadas[pagadas.length - 1].saldoFinal 
      : c.montoFinanciado;

    return [
      `"${c.id}"`,
      `"${c.nombre.replace(/"/g, '""')}"`,
      `"${c.email.replace(/"/g, '""')}"`,
      `"${c.telefono.replace(/"/g, '""')}"`,
      `"${c.cedula.replace(/"/g, '""')}"`,
      `"${c.loteNombre.replace(/"/g, '""')} #${c.loteNumero}"`,
      c.medidas?.areaM2 || 0,
      c.precioTotal,
      c.enganche,
      c.montoFinanciado,
      c.plazoMeses,
      c.tasaInteresAnual,
      c.cuotaMensual,
      Math.round(capPagado * 100) / 100,
      Math.round(intPagado * 100) / 100,
      Math.round(saldoPendiente * 100) / 100,
      `${pagadas.length}/${amort.length}`,
      `"${c.estado}"`,
      `"${c.fechaInicio}"`
    ].join(';');
  });

  const csvCompleto = '\uFEFF' + [encabezados.join(';'), ...filas].join('\r\n');
  const blob = new Blob([csvCompleto], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const fechaCorta = new Date().toISOString().split('T')[0];
  a.href = url;
  a.download = `cartera_clientes_quinta_celia_${fechaCorta}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Exporta la tabla de amortización de un cliente a CSV
 */
export function exportarAmortizacionClienteCSV(cliente: ClienteComprador, moneda: string = '$'): void {
  const encabezados = [
    'Mes',
    'Fecha Vencimiento',
    `Saldo Inicial (${moneda})`,
    `Cuota (${moneda})`,
    `Abono Capital (${moneda})`,
    `Interés (${moneda})`,
    `Mora (${moneda})`,
    `Saldo Final (${moneda})`,
    'Estado',
    'Fecha de Pago',
    'Recibo N°'
  ];

  const filas = (cliente.amortizacion || []).map(c => [
    c.mes,
    `"${c.fechaVencimiento}"`,
    c.saldoInicial,
    c.cuota,
    c.capital,
    c.interes,
    c.montoMora || 0,
    c.saldoFinal,
    `"${c.estado}"`,
    `"${c.fechaPago || '-'}"`,
    `"${c.reciboId || '-'}"`
  ].join(';'));

  const csvCompleto = '\uFEFF' + [
    `"Estado de Cuenta y Tabla de Amortización - ${cliente.nombre} (${cliente.loteNombre})"`,
    encabezados.join(';'),
    ...filas
  ].join('\r\n');

  const blob = new Blob([csvCompleto], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const seguroNombre = cliente.nombre.toLowerCase().replace(/[^a-z0-9]/g, '_');
  a.href = url;
  a.download = `amortizacion_${seguroNombre}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

