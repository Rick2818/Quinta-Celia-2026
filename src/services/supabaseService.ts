import { ClienteComprador, MedidasTerreno, PagoRealizado, SupabaseSettings } from '../types';
import { generarTablaAmortizacion, calcularMedidasTerreno, M2_A_VARAS2 } from '../utils/calculos';

const STORAGE_KEY_SETTINGS = 'quinta_celia_supabase_config_v1';
const STORAGE_KEY_CLIENTES = 'quinta_celia_clientes_v1';
const STORAGE_KEY_PAGOS = 'quinta_celia_pagos_v1';

// Proyecto de Quinta Celia. La URL y la clave anon son públicas por diseño (van en el navegador):
// los datos los protege RLS v2 (solo usuarios en public.app_admins, con sesión iniciada).
export const SUPABASE_URL_PROYECTO = 'https://bvblossugxhxttmkfpnf.supabase.co';
export const SUPABASE_ANON_KEY_PROYECTO =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ2Ymxvc3N1Z3hoeHR0bWtmcG5mIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg5MDIwNjUsImV4cCI6MjEwNDQ3ODA2NX0.8yIvZsa8f-lrBa-Fqzj8Cmy_pu1i86HUsXYYfkPYMaY';

export const defaultSupabaseSettings: SupabaseSettings = {
  url: SUPABASE_URL_PROYECTO,
  anonKey: SUPABASE_ANON_KEY_PROYECTO,
  accessToken: '',
  tableNameClientes: 'clientes_quinta_celia',
  tableNamePagos: 'pagos_quinta_celia',
  conectado: false,
};

/**
 * Convierte el primer valor numérico válido. Conserva el 0 (una tasa de 0% sigue siendo 0%),
 * a diferencia de `Number(x) || respaldo`, que convertía 0 en el valor de respaldo.
 */
/**
 * Medidas de un lote leídas de Supabase. Antes el perímetro salía siempre 90 m, el lote siempre "regular"
 * y las varas² redondeadas a entero; ahora se recalculan con las medidas guardadas.
 * Se respeta el área guardada (area_m2) por si fue corregida a mano.
 */
export function medidasDesdeFila(r: any): MedidasTerreno {
  const base = calcularMedidasTerreno(
    numeroDe(r?.medida_x1, 20),
    numeroDe(r?.medida_x2, 20),
    numeroDe(r?.medida_y1, 25)
  );
  const guardada = numeroDe(r?.area_m2);
  const areaM2 = guardada > 0 ? guardada : base.areaM2;
  return { ...base, areaM2, varasCuadradas: Math.round(areaM2 * M2_A_VARAS2 * 100) / 100 };
}

export function numeroDe(...valores: unknown[]): number {
  for (const v of valores) {
    if (v === null || v === undefined || v === '') continue;
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return NaN;
}

/** true si la sesión de Supabase Auth vence en menos de 60 s. */
export function sesionPorVencer(config: Pick<SupabaseSettings, 'expiraEn'>, ahoraMs: number = Date.now()): boolean {
  if (!config.expiraEn) return false;
  return config.expiraEn * 1000 - ahoraMs < 60_000;
}

function limpiarUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

interface RespuestaSesion {
  access_token: string;
  refresh_token: string;
  expires_at?: number;
  expires_in?: number;
  user?: { email?: string };
}

function aplicarSesion(config: SupabaseSettings, s: RespuestaSesion): SupabaseSettings {
  return {
    ...config,
    accessToken: s.access_token,
    refreshToken: s.refresh_token,
    expiraEn: s.expires_at || Math.floor(Date.now() / 1000) + (s.expires_in || 3600),
    emailUsuario: s.user?.email || config.emailUsuario,
  };
}

/**
 * Inicia sesión con Supabase Auth (correo y contraseña). La contraseña no se guarda:
 * solo se conservan el token de acceso (expira) y el de renovación.
 */
export async function iniciarSesionSupabase(
  config: SupabaseSettings,
  email: string,
  password: string
): Promise<{ exito: boolean; mensaje: string; config?: SupabaseSettings }> {
  if (!config.url || !config.anonKey) {
    return { exito: false, mensaje: 'Primero ingresa la URL del proyecto y la clave pública.' };
  }
  try {
    const res = await fetch(`${limpiarUrl(config.url)}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: config.anonKey.trim(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim(), password }),
    });
    if (!res.ok) {
      return { exito: false, mensaje: 'Correo o contraseña incorrectos, o el usuario no existe.' };
    }
    const datos = (await res.json()) as RespuestaSesion;
    const nueva = aplicarSesion(config, datos);
    guardarSupabaseConfig(nueva);
    return { exito: true, mensaje: `Sesión iniciada como ${nueva.emailUsuario || email}.`, config: nueva };
  } catch {
    return { exito: false, mensaje: 'No se pudo contactar a Supabase. Revisa la conexión.' };
  }
}

/** Cierra la sesión local (borra los tokens guardados en este navegador). */
export function cerrarSesionSupabase(config: SupabaseSettings): SupabaseSettings {
  const sinSesion = { accessToken: '', refreshToken: '', expiraEn: undefined, emailUsuario: undefined };
  // Se borra la sesión sobre lo guardado (no se pisan otros campos con valores viejos)
  guardarSupabaseConfig({ ...obtenerSupabaseConfig(), ...sinSesion });
  return { ...config, ...sinSesion };
}

let renovacionEnCurso: Promise<SupabaseSettings> | null = null;

/** Renueva el token si está por vencer (o si se fuerza). Una sola renovación a la vez. */
async function asegurarSesion(config: SupabaseSettings, forzar = false): Promise<SupabaseSettings> {
  if (!config.refreshToken || (!forzar && !sesionPorVencer(config))) return config;
  if (renovacionEnCurso) return renovacionEnCurso;
  renovacionEnCurso = (async () => {
    try {
      const res = await fetch(`${limpiarUrl(config.url)}/auth/v1/token?grant_type=refresh_token`, {
        method: 'POST',
        headers: { apikey: config.anonKey.trim(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: config.refreshToken }),
      });
      // Solo un token inválido o revocado cierra la sesión; un 429/5xx pasajero no.
      if (res.status === 400 || res.status === 401) return cerrarSesionSupabase(config);
      if (!res.ok) return config;
      const nueva = aplicarSesion(config, (await res.json()) as RespuestaSesion);
      const guardada = obtenerSupabaseConfig();
      guardarSupabaseConfig({ ...guardada, ...pickSesion(nueva) });
      return nueva;
    } catch {
      return config;
    } finally {
      renovacionEnCurso = null;
    }
  })();
  return renovacionEnCurso;
}

/**
 * fetch a Supabase con la sesión vigente: renueva antes de vencer y,
 * si el servidor responde 401, renueva una vez y reintenta.
 */
export async function supabaseFetch(config: SupabaseSettings, url: string, init: RequestInit = {}): Promise<Response> {
  const guardada = obtenerSupabaseConfig();
  const mismaBase = limpiarUrl(guardada.url || '') === limpiarUrl(config.url || '');
  const base = mismaBase && guardada.refreshToken ? { ...config, ...pickSesion(guardada) } : config;
  const hacer = (c: SupabaseSettings) => fetch(url, {
    ...init,
    headers: { ...getSupabaseHeaders(c), ...(init.headers as Record<string, string> | undefined) },
  });
  const vigente = await asegurarSesion(base);
  const res = await hacer(vigente);
  if (res.status === 401 && vigente.refreshToken) {
    const renovada = await asegurarSesion(vigente, true);
    if (renovada.accessToken && renovada.accessToken !== vigente.accessToken) return hacer(renovada);
  }
  return res;
}

function pickSesion(c: SupabaseSettings): Partial<SupabaseSettings> {
  return { accessToken: c.accessToken, refreshToken: c.refreshToken, expiraEn: c.expiraEn, emailUsuario: c.emailUsuario };
}

function getSupabaseHeaders(config: SupabaseSettings): Record<string, string> {
  const anonKey = config.anonKey.trim();
  const bearerToken = (config.accessToken || config.anonKey).trim();

  return {
    'apikey': anonKey,
    'Authorization': `Bearer ${bearerToken}`,
    'Content-Type': 'application/json',
  };
}

export function obtenerSupabaseConfig(): SupabaseSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SETTINGS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.url && parsed.anonKey) return parsed;
    }
  } catch (e) {
    console.error('Error al leer config de Supabase:', e);
  }
  return defaultSupabaseSettings;
}


export function guardarSupabaseConfig(config: SupabaseSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(config));
  } catch (e) {
    console.error('Error al guardar config de Supabase:', e);
  }
}

/**
 * Prueba la conectividad real con Supabase REST API
 */
export async function probarConexionSupabase(url: string, anonKey: string, tabla: string = 'clientes_quinta_celia', accessToken: string = ''): Promise<{ exito: boolean; mensaje: string }> {
  if (!url || !anonKey) {
    return { exito: false, mensaje: 'Por favor ingresa la URL del proyecto y el Anon Public Key de Supabase.' };
  }

  const cleanUrl = url.trim().replace(/\/+$/, '');
  const endpoint = `${cleanUrl}/rest/v1/${tabla}?select=count&limit=1`;

  try {
    const res = await fetch(endpoint, {
      method: 'GET',
      headers: getSupabaseHeaders({
        url,
        anonKey,
        accessToken,
        tableNameClientes: tabla,
        tableNamePagos: 'pagos_quinta_celia',
        conectado: true,
      })
    });

    if (res.ok || res.status === 200 || res.status === 206) {
      return { exito: true, mensaje: '¡Conexión establecida con éxito con Supabase!' };
    } else if (res.status === 404) {
      return { 
        exito: false, 
        mensaje: `Supabase respondió pero la tabla "${tabla}" no existe aún. Ejecuta el Script SQL proporcionado en el editor SQL de Supabase.` 
      };
    } else {
      const errText = await res.text().catch(() => '');
      return { 
        exito: false, 
        mensaje: `Error Supabase (${res.status}): ${errText || res.statusText}` 
      };
    }
  } catch (error: any) {
    return { 
      exito: false, 
      mensaje: `Fallo de red al conectar a Supabase: ${error?.message || 'Verifica la URL'}` 
    };
  }
}

/**
 * Guarda o actualiza un cliente en Supabase si está configurado
 */
export async function guardarClienteSupabase(cliente: ClienteComprador, config: SupabaseSettings): Promise<boolean> {
  if (!config.conectado || !config.url || !config.anonKey) {
    return false; // Se guardará en local
  }

  const cleanUrl = config.url.trim().replace(/\/+$/, '');
  const endpoint = `${cleanUrl}/rest/v1/${config.tableNameClientes || 'clientes_quinta_celia'}`;

  const payload = {
    id: cliente.id,
    nombre: cliente.nombre,
    email: cliente.email,
    telefono: cliente.telefono,
    direccion: cliente.direccion,
    cedula: cliente.cedula,
    lote_nombre: cliente.loteNombre,
    lote_numero: cliente.loteNumero,
    medida_x1: cliente.medidas.x1,
    medida_x2: cliente.medidas.x2,
    medida_y1: cliente.medidas.y1,
    area_m2: cliente.medidas.areaM2,
    precio_total: cliente.precioTotal,
    enganche: cliente.enganche,
    monto_financiado: cliente.montoFinanciado,
    plazo_meses: cliente.plazoMeses,
    tasa_interes_anual: cliente.tasaInteresAnual,
    cuota_mensual: cliente.cuotaMensual,
    fecha_inicio: cliente.fechaInicio,
    estado: cliente.estado,
    topografo_dictamen: cliente.topografoDictamen,
    topografo_validado: cliente.topografoValidado,
    datos_json: cliente,
    actualizado_en: new Date().toISOString()
  };


  try {
    const res = await supabaseFetch(config, endpoint, {
      method: 'POST',
      headers: {
        'Prefer': 'resolution=merge-duplicates,return=minimal'
      },
      body: JSON.stringify(payload)
    });
    if (!res.ok) console.warn(`Supabase rechazó el guardado (HTTP ${res.status}).`);
    return res.ok;
  } catch (err) {
    console.warn('Supabase post error, cached locally:', err);
    return false;
  }
}

/**
 * Registra pago en Supabase
 */
export async function registrarPagoSupabase(pago: PagoRealizado, config: SupabaseSettings): Promise<boolean> {
  if (!config.conectado || !config.url || !config.anonKey) return false;

  const cleanUrl = config.url.trim().replace(/\/+$/, '');
  const endpoint = `${cleanUrl}/rest/v1/${config.tableNamePagos || 'pagos_quinta_celia'}`;

  const payload = {
    id: pago.id,
    recibo_numero: pago.reciboNumero,
    cliente_id: pago.clienteId,
    cliente_nombre: pago.clienteNombre,
    mes_numero: pago.mesNumero,
    monto_total: pago.montoTotal,
    abono_capital: pago.abonoCapital,
    abono_interes: pago.abonoInteres,
    saldo_restante: pago.saldoRestante,
    fecha_pago: pago.fechaPago,
    metodo: pago.metodo,
    referencia: pago.referencia,
    datos_json: pago
  };

  try {
    const res = await supabaseFetch(config, endpoint, {
      method: 'POST',
      headers: {
        // upsert por id: un reintento no duplica ni falla con 409
        'Prefer': 'resolution=merge-duplicates,return=minimal'
      },
      body: JSON.stringify(payload)
    });
    if (!res.ok) console.warn(`Supabase rechazó el guardado (HTTP ${res.status}).`);
    return res.ok;
  } catch (e) {
    console.warn('Supabase error on payment:', e);
    return false;
  }
}

/**
 * Carga de datos local con persistencia y datos iniciales de muestra de Quinta Celia
 */
export function cargarClientesLocales(): ClienteComprador[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_CLIENTES);
    if (raw) {
      const data = JSON.parse(raw);
      if (Array.isArray(data) && data.length > 0) return data;
    }
  } catch (e) {
    console.error('Error cargando clientes locales:', e);
  }

  // Clientes iniciales para experiencia inmediata
  return getDemoClientes();
}

export function guardarClientesLocales(clientes: ClienteComprador[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_CLIENTES, JSON.stringify(clientes));
  } catch (e) {
    console.error('Error guardando clientes:', e);
  }
}

export function cargarPagosLocales(): PagoRealizado[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PAGOS);
    if (raw) {
      const data = JSON.parse(raw);
      if (Array.isArray(data)) return data;
    }
  } catch (e) {
    console.error('Error cargando pagos:', e);
  }
  return [];
}

export function guardarPagosLocales(pagos: PagoRealizado[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_PAGOS, JSON.stringify(pagos));
  } catch (e) {
    console.error('Error guardando pagos:', e);
  }
}

function getDemoClientes(): ClienteComprador[] {
  // Lote 14 Quinta Celia
  const m1 = {
    x1: 20.00, // frente
    x2: 24.50, // fondo
    y1: 30.00, // profundidad
    areaM2: 667.50,
    perimetro: 104.84,
    varasCuadradas: 955.08,
    tipoPoligono: 'trapezoidal' as const,
    anguloInclinacion: 2.1
  };

  const plazo1 = 36;
  const precioM2_1 = 45;
  const precioTotal1 = Math.round(m1.areaM2 * precioM2_1); // $30,037.50
  const enganche1 = 6000;
  const montoFinanciado1 = precioTotal1 - enganche1;
  const tasa1 = 9.5;
  const r1 = (tasa1 / 100) / 12;
  const cuota1 = Math.round((montoFinanciado1 * (r1 * Math.pow(1 + r1, plazo1)) / (Math.pow(1 + r1, plazo1) - 1)) * 100) / 100;

  // Generar primeras cuotas con 2 ya pagadas
  const amortizacion1 = [];
  let saldo = montoFinanciado1;
  for (let i = 1; i <= plazo1; i++) {
    const interes = Math.round((saldo * r1) * 100) / 100;
    const capital = Math.round((cuota1 - interes) * 100) / 100;
    const saldoFinal = Math.max(0, Math.round((saldo - capital) * 100) / 100);
    const pagado = i <= 2;
    amortizacion1.push({
      mes: i,
      fechaVencimiento: `2026-0${i < 10 ? '0' + i : i}-15`,
      saldoInicial: saldo,
      cuota: cuota1,
      capital,
      interes,
      saldoFinal,
      estado: pagado ? ('pagado' as const) : ('pendiente' as const),
      fechaPago: pagado ? `2026-0${i < 10 ? '0' + i : i}-12` : undefined,
      reciboId: pagado ? `QC-REC-2026-0000${i}` : undefined,
      metodoPago: pagado ? 'transferencia' : undefined
    });
    saldo = saldoFinal;
  }

  const pagosDemo: PagoRealizado[] = [
    {
      id: 'pago-demo-1',
      reciboNumero: 'QC-REC-2026-00001',
      clienteId: 'cliente-demo-1',
      clienteNombre: 'Ing. Roberto Méndez Salguero',
      clienteEmail: 'roberto.mendez@example.com',
      clienteTelefono: '+503 7845-9921',
      mesNumero: 1,
      montoTotal: cuota1,
      abonoCapital: amortizacion1[0].capital,
      abonoInteres: amortizacion1[0].interes,
      saldoRestante: amortizacion1[0].saldoFinal,
      fechaPago: '2026-01-12T10:30:00Z',
      metodo: 'transferencia',
      referencia: 'TRF-BANCO-778921',
      enviadoPorEmail: true,
      emailDestino: 'roberto.mendez@example.com',
      fechaEnvioEmail: '2026-01-12T10:32:00Z',
      loteNombre: 'Lote 14 - Mirador Los Robles',
      medidasTexto: 'Frente x1: 20.0m | Fondo x2: 24.5m | Lateral y1: 30.0m (667.50 m²)'
    },
    {
      id: 'pago-demo-2',
      reciboNumero: 'QC-REC-2026-00002',
      clienteId: 'cliente-demo-1',
      clienteNombre: 'Ing. Roberto Méndez Salguero',
      clienteEmail: 'roberto.mendez@example.com',
      clienteTelefono: '+503 7845-9921',
      mesNumero: 2,
      montoTotal: cuota1,
      abonoCapital: amortizacion1[1].capital,
      abonoInteres: amortizacion1[1].interes,
      saldoRestante: amortizacion1[1].saldoFinal,
      fechaPago: '2026-02-14T14:15:00Z',
      metodo: 'deposito',
      referencia: 'DEP-AGENCIA-44120',
      enviadoPorEmail: true,
      emailDestino: 'roberto.mendez@example.com',
      fechaEnvioEmail: '2026-02-14T14:18:00Z',
      loteNombre: 'Lote 14 - Mirador Los Robles',
      medidasTexto: 'Frente x1: 20.0m | Fondo x2: 24.5m | Lateral y1: 30.0m (667.50 m²)'
    }
  ];

  return [
    {
      id: 'cliente-demo-1',
      nombre: 'Ing. Roberto Méndez Salguero',
      email: 'roberto.mendez@example.com',
      telefono: '+503 7845-9921',
      direccion: 'Colonia Las Palmeras, Pasaje 3, Casa #18, San Salvador',
      cedula: '04892114-8',
      loteNombre: 'Lote 14 - Mirador Los Robles',
      loteNumero: '14-A',
      medidas: m1,
      topografoValidado: true,
      topografoNombre: 'Ing. Celso R. Valdivia (Topógrafo Senior 24 años exp.)',
      topografoDictamen: 'Levantamiento geodésico verificado con estación total Leica TS07. Mojones de concreto M1-M4 fundidos in-situ. Tolerancia milimétrica conforme a plano de lotificación Quinta Celia. Lote con pendiente natural del 2.1% hacia el norte, óptimo drenaje pluvial.',
      topografoFecha: '2026-01-05',
      precioM2: precioM2_1,
      precioTotal: precioTotal1,
      enganche: enganche1,
      enganchePorcentaje: 20,
      montoFinanciado: montoFinanciado1,
      plazoMeses: plazo1,
      tasaInteresAnual: tasa1,
      cuotaMensual: cuota1,
      fechaInicio: '2026-01-01',
      estado: 'activo',
      amortizacion: amortizacion1,
      pagos: pagosDemo,
      notas: 'Comprador solicitó estudio de suelo adicional para cimentación de cabaña campestre.',
      creadoEn: '2026-01-05T09:00:00Z',
      actualizadoEn: '2026-02-14T14:20:00Z'
    },
    {
      id: 'cliente-demo-2',
      nombre: 'Licda. Marcela Elena Cruz',
      email: 'marcela.cruz.abogada@gmail.com',
      telefono: '+503 7102-3349',
      direccion: 'Residencial Santa Elena, Senda Los Pinos #44, Antiguo Cuscatlán',
      cedula: '03112998-1',
      loteNombre: 'Lote 08 - Sendero El Cedro',
      loteNumero: '08-B',
      medidas: {
        x1: 18.00,
        x2: 18.00,
        y1: 28.00,
        areaM2: 504.00,
        perimetro: 92.00,
        varasCuadradas: 721.14,
        tipoPoligono: 'regular',
        anguloInclinacion: 1.8
      },
      topografoValidado: true,
      topografoNombre: 'Ing. Celso R. Valdivia (Topógrafo Senior 24 años exp.)',
      topografoDictamen: 'Plano regular rectilíneo 18.00m x 28.00m con linderos perimetrales colindantes a servidumbre ecológica. Se certifican cotas x1=18.00m, x2=18.00m, y1=28.00m para cierre de escritura.',
      topografoFecha: '2026-02-10',
      precioM2: 50,
      precioTotal: 25200,
      enganche: 5040,
      enganchePorcentaje: 20,
      montoFinanciado: 20160,
      plazoMeses: 24,
      tasaInteresAnual: 8.5,
      cuotaMensual: 916.14,
      fechaInicio: '2026-02-15',
      estado: 'activo',
      amortizacion: [],
      pagos: [],
      notas: 'Entrega de mojones programada para fin de mes.',
      creadoEn: '2026-02-10T11:00:00Z',
      actualizadoEn: '2026-02-10T11:00:00Z'
    }
  ];
}

/**
 * Carga clientes desde Supabase (o retorna null si no está conectado o falla)
 */
export async function cargarClientesDesdeSupabase(config: SupabaseSettings): Promise<ClienteComprador[] | null> {
  if (!config.conectado || !config.url || !config.anonKey) return null;

  try {
    const cleanUrl = config.url.trim().replace(/\/+$/, '');
    const endpoint = `${cleanUrl}/rest/v1/${config.tableNameClientes || 'clientes_quinta_celia'}?select=*&order=creado_en.desc`;

    const res = await supabaseFetch(config, endpoint, { method: 'GET' });

    if (!res.ok) return null;
    const rows = await res.json();
    if (!Array.isArray(rows)) return null;

    return rows.map((r: any) => {
      let datosObj: any = null;
      if (r.datos_json) {
        datosObj = typeof r.datos_json === 'string' ? JSON.parse(r.datos_json) : r.datos_json;
      }

      if (datosObj && typeof datosObj === 'object' && datosObj.nombre) {
        const montoFinanciado = numeroDe(r.monto_financiado, datosObj.montoFinanciado, 16000);
        const tasaInteres = numeroDe(r.tasa_interes_anual, datosObj.tasaInteresAnual, 9.5);
        const plazo = numeroDe(r.plazo_meses, datosObj.plazoMeses, 36);
        const fechaInicio = r.fecha_inicio || datosObj.fechaInicio || '2026-01-01';

        return {
          ...datosObj,
          id: String(r.id || datosObj.id),
          nombre: r.nombre || datosObj.nombre,
          cedula: r.cedula || datosObj.cedula,
          telefono: r.telefono || datosObj.telefono,
          email: r.email || datosObj.email,
          loteNombre: r.lote_nombre || datosObj.loteNombre,
          loteNumero: r.lote_numero || datosObj.loteNumero,
          precioTotal: numeroDe(r.precio_total, datosObj.precioTotal, 0),
          enganche: numeroDe(r.enganche, datosObj.enganche, 0),
          montoFinanciado,
          plazoMeses: plazo,
          tasaInteresAnual: tasaInteres,
          cuotaMensual: numeroDe(r.cuota_mensual, datosObj.cuotaMensual, 0),
          estado: r.estado || datosObj.estado || 'activo',
          amortizacion: (Array.isArray(datosObj.amortizacion) && datosObj.amortizacion.length > 0)
            ? datosObj.amortizacion
            : generarTablaAmortizacion(montoFinanciado, tasaInteres, plazo, fechaInicio),
          pagos: Array.isArray(datosObj.pagos) ? datosObj.pagos : []
        };
      }

      const montoFinanciado = numeroDe(r.monto_financiado, 16000);
      const tasaInteres = numeroDe(r.tasa_interes_anual, 9.5);
      const plazo = numeroDe(r.plazo_meses, 36);
      const fechaInicio = r.fecha_inicio || new Date().toISOString().split('T')[0];

      return {
        id: String(r.id || `cli-${Date.now()}`),
        nombre: r.nombre || 'Comprador',
        email: r.email || '',
        telefono: r.telefono || '',
        direccion: r.direccion || '',
        cedula: r.cedula || '',
        loteNombre: r.lote_nombre || 'Lote Quinta Celia',
        loteNumero: r.lote_numero || '1',
        medidas: medidasDesdeFila(r),
        topografoValidado: r.topografo_validado ?? true,
        topografoNombre: 'Ing. Celso R. Valdivia (20+ años exp.)',
        topografoDictamen: r.topografo_dictamen || 'Medidas x1, x2 y y1 validadas.',
        topografoFecha: new Date().toISOString().split('T')[0],
        precioM2: numeroDe(r.precio_m2, 45),
        precioTotal: numeroDe(r.precio_total, 20000),
        enganche: numeroDe(r.enganche, 4000),
        enganchePorcentaje: 20,
        montoFinanciado,
        plazoMeses: plazo,
        tasaInteresAnual: tasaInteres,
        cuotaMensual: numeroDe(r.cuota_mensual, 500),
        fechaInicio,
        estado: r.estado || 'activo',
        amortizacion: generarTablaAmortizacion(montoFinanciado, tasaInteres, plazo, fechaInicio),
        pagos: [],
        notas: '',
        creadoEn: r.creado_en || new Date().toISOString(),
        actualizadoEn: r.actualizado_en || new Date().toISOString()
      };
    });
  } catch (err) {
    console.warn('Error fetching from Supabase:', err);
    return null;
  }
}

export async function guardarClienteEnSupabase(config: SupabaseSettings, cliente: ClienteComprador): Promise<{ exito: boolean; mensaje?: string }> {
  const ok = await guardarClienteSupabase(cliente, config);
  return { exito: ok, mensaje: ok ? 'Guardado en Supabase' : 'Guardado local' };
}

export async function guardarPagoEnSupabase(config: SupabaseSettings, pago: PagoRealizado): Promise<{ exito: boolean }> {
  const ok = await registrarPagoSupabase(pago, config);
  return { exito: ok };
}

/**
 * Busca clientes en Supabase Cloud filtrando por nombre, DUI/cédula, teléfono o lote
 */
export async function buscarClientesEnSupabase(termino: string, config: SupabaseSettings): Promise<ClienteComprador[]> {
  if (!config.conectado || !config.url || !config.anonKey || !termino.trim()) return [];

  try {
    const cleanUrl = config.url.trim().replace(/\/+$/, '');
    const q = encodeURIComponent(`*${termino.trim()}*`);
    const endpoint = `${cleanUrl}/rest/v1/${config.tableNameClientes || 'clientes_quinta_celia'}?or=(nombre.ilike.${q},cedula.ilike.${q},lote_nombre.ilike.${q},telefono.ilike.${q})&order=creado_en.desc&limit=25`;

    const res = await supabaseFetch(config, endpoint, { method: 'GET' });

    if (!res.ok) return [];
    const rows = await res.json();
    if (!Array.isArray(rows)) return [];

    return rows.map((r: any) => {
      let datosObj: any = null;
      if (r.datos_json) {
        datosObj = typeof r.datos_json === 'string' ? JSON.parse(r.datos_json) : r.datos_json;
      }

      if (datosObj && typeof datosObj === 'object' && datosObj.nombre) {
        const montoFinanciado = numeroDe(r.monto_financiado, datosObj.montoFinanciado, 16000);
        const tasaInteres = numeroDe(r.tasa_interes_anual, datosObj.tasaInteresAnual, 9.5);
        const plazo = numeroDe(r.plazo_meses, datosObj.plazoMeses, 36);
        const fechaInicio = r.fecha_inicio || datosObj.fechaInicio || '2026-01-01';

        return {
          ...datosObj,
          id: String(r.id || datosObj.id),
          nombre: r.nombre || datosObj.nombre,
          cedula: r.cedula || datosObj.cedula,
          telefono: r.telefono || datosObj.telefono,
          email: r.email || datosObj.email,
          loteNombre: r.lote_nombre || datosObj.loteNombre,
          loteNumero: r.lote_numero || datosObj.loteNumero,
          precioTotal: numeroDe(r.precio_total, datosObj.precioTotal, 0),
          enganche: numeroDe(r.enganche, datosObj.enganche, 0),
          montoFinanciado,
          plazoMeses: plazo,
          tasaInteresAnual: tasaInteres,
          cuotaMensual: numeroDe(r.cuota_mensual, datosObj.cuotaMensual, 0),
          estado: r.estado || datosObj.estado || 'activo',
          amortizacion: (Array.isArray(datosObj.amortizacion) && datosObj.amortizacion.length > 0)
            ? datosObj.amortizacion
            : generarTablaAmortizacion(montoFinanciado, tasaInteres, plazo, fechaInicio),
          pagos: Array.isArray(datosObj.pagos) ? datosObj.pagos : []
        };
      }

      const montoFinanciado = numeroDe(r.monto_financiado, 16000);
      const tasaInteres = numeroDe(r.tasa_interes_anual, 9.5);
      const plazo = numeroDe(r.plazo_meses, 36);
      const fechaInicio = r.fecha_inicio || new Date().toISOString().split('T')[0];

      return {
        id: String(r.id || `cli-${Date.now()}`),
        nombre: r.nombre || 'Comprador',
        email: r.email || '',
        telefono: r.telefono || '',
        direccion: r.direccion || '',
        cedula: r.cedula || '',
        loteNombre: r.lote_nombre || 'Lote Quinta Celia',
        loteNumero: r.lote_numero || '1',
        medidas: medidasDesdeFila(r),
        topografoValidado: r.topografo_validado ?? true,
        topografoNombre: 'Ing. Celso R. Valdivia (20+ años exp.)',
        topografoDictamen: r.topografo_dictamen || 'Medidas x1, x2 y y1 validadas.',
        topografoFecha: new Date().toISOString().split('T')[0],
        precioM2: numeroDe(r.precio_m2, 45),
        precioTotal: numeroDe(r.precio_total, 20000),
        enganche: numeroDe(r.enganche, 4000),
        enganchePorcentaje: 20,
        montoFinanciado,
        plazoMeses: plazo,
        tasaInteresAnual: tasaInteres,
        cuotaMensual: numeroDe(r.cuota_mensual, 500),
        fechaInicio,
        estado: r.estado || 'activo',
        amortizacion: generarTablaAmortizacion(montoFinanciado, tasaInteres, plazo, fechaInicio),
        pagos: [],
        notas: '',
        creadoEn: r.creado_en || new Date().toISOString(),
        actualizadoEn: r.actualizado_en || new Date().toISOString()
      };
    });
  } catch (err) {
    console.warn('Error buscando en Supabase:', err);
    return [];
  }
}


