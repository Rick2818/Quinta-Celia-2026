/**
 * Pruebas de regresión de la auditoría 2026-12-13.
 * Cada prueba falla sin su arreglo y pasa con él. Herméticas: sin red.
 * Ejecutar: npx tsx tests/correcciones.test.ts
 */
// Zona horaria de El Salvador (UTC-6): sin ella, el fallo de "un día de más" en la mora no se ve en CI (UTC).
process.env.TZ = 'America/El_Salvador';
import fs from 'fs';
import path from 'path';
import {
  generarTablaAmortizacion,
  actualizarMoraAmortizacion,
  aplicarAbonoCapital,
  sumarMesesISO,
  calcularMedidasTerreno,
  calcularAreaPorLadosYDiagonal,
  calcularAreaPorCoordenadas,
  calcularAreaAproximadaPorLados,
  calcularMedidasPorLados,
} from '../src/utils/calculos';
import { numeroDe, sesionPorVencer, medidasDesdeFila } from '../src/services/supabaseService';
import type { ClienteComprador } from '../src/types';

let fallidas = 0;
let total = 0;
function prueba(nombre: string, fn: () => void) {
  total++;
  try {
    fn();
    console.log(`  ✓ ${nombre}`);
  } catch (e: any) {
    fallidas++;
    console.log(`  ✗ ${nombre}\n      ${e?.message || e}`);
  }
}
function igual(a: unknown, b: unknown, msg = '') {
  if (JSON.stringify(a) !== JSON.stringify(b)) {
    throw new Error(`${msg} esperado ${JSON.stringify(b)}, obtenido ${JSON.stringify(a)}`);
  }
}
function lanza(fn: () => unknown, msg: string) {
  let lanzo = false;
  try { fn(); } catch { lanzo = true; }
  if (!lanzo) throw new Error(msg);
}

const raiz = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

console.log('Fechas de vencimiento (fin de mes)');
prueba('sumarMesesISO no se salta febrero', () => {
  igual(sumarMesesISO('2026-01-31', 1), '2026-02-28');
  igual(sumarMesesISO('2026-01-31', 2), '2026-03-31');
  igual(sumarMesesISO('2026-01-31', 3), '2026-04-30');
  igual(sumarMesesISO('2028-01-31', 1), '2028-02-29', 'año bisiesto');
  igual(sumarMesesISO('2026-11-15', 2), '2027-01-15', 'cambio de año');
});
prueba('generarTablaAmortizacion usa fechas de calendario correctas', () => {
  const t = generarTablaAmortizacion(1200, 0, 3, '2026-01-31');
  igual(t.map(c => c.fechaVencimiento), ['2026-02-28', '2026-03-31', '2026-04-30']);
});

console.log('Mora');
prueba('la fecha de vencimiento se lee como fecha local, sin restar un día', () => {
  const hoy = new Date();
  const iso = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`;
  const [c] = actualizarMoraAmortizacion(
    [{ mes: 1, fechaVencimiento: iso, saldoInicial: 100, cuota: 10, capital: 10, interes: 0, saldoFinal: 90, estado: 'pendiente' }],
    5, 0
  );
  igual(c.estado, 'pendiente', 'vence hoy, no debe estar vencida');
});

console.log('Lectura desde Supabase');
prueba('una tasa de 0% se conserva (no se convierte en 9.5%)', () => {
  igual(numeroDe(0, 12, 9.5), 0);
  igual(numeroDe('0', undefined, 9.5), 0);
});
prueba('valores vacíos o inválidos usan el siguiente respaldo', () => {
  igual(numeroDe(null, 12, 9.5), 12);
  igual(numeroDe('', undefined, 9.5), 9.5);
  igual(numeroDe('abc', NaN, 9.5), 9.5);
});

console.log('Abono a capital');
const clienteBase = (): ClienteComprador => {
  const amortizacion = generarTablaAmortizacion(1000, 12, 12, '2026-01-15');
  return {
    id: 'c1', nombre: 'Prueba', cedula: '', email: '', telefono: '', direccion: '',
    loteNombre: 'L', medidas: { x1: 10, x2: 10, y1: 10, areaM2: 100, perimetro: 40, varasCuadradas: 143, tipoPoligono: 'regular', anguloInclinacion: 0 },
    precioTotal: 1000, prima: 0, montoFinanciado: 1000, tasaInteresAnual: 12, plazoMeses: 12,
    cuotaMensual: amortizacion[0].cuota, fechaInicio: '2026-01-15', estado: 'activo',
    amortizacion, pagos: [], creadoEn: '', actualizadoEn: '',
  } as unknown as ClienteComprador;
};
prueba('rechaza un abono mayor que el saldo', () => {
  lanza(() => aplicarAbonoCapital(clienteBase(), 5000, 'reducir_cuota', '2026-02-01'), 'debió rechazar 5000 sobre saldo 1000');
});
prueba('rechaza un abono cero o negativo', () => {
  lanza(() => aplicarAbonoCapital(clienteBase(), -50, 'reducir_cuota', '2026-02-01'), 'debió rechazar -50');
  lanza(() => aplicarAbonoCapital(clienteBase(), 0, 'reducir_cuota', '2026-02-01'), 'debió rechazar 0');
});
prueba('rechaza reducir plazo si la cuota no cubre el interés (saldo crecería)', () => {
  const c = { ...clienteBase(), cuotaMensual: 5 };
  lanza(() => aplicarAbonoCapital(c, 100, 'reducir_plazo', '2026-02-01'), 'debió rechazar amortización negativa');
});
prueba('un abono válido baja el saldo', () => {
  const { nuevoPago } = aplicarAbonoCapital(clienteBase(), 200, 'reducir_cuota', '2026-02-01');
  igual(nuevoPago.saldoRestante, 800);
});

console.log('Sesión de Supabase');
prueba('detecta un token vencido o por vencer', () => {
  const ahora = 1_000_000;
  igual(sesionPorVencer({ expiraEn: ahora / 1000 + 30 } as any, ahora), true);
  igual(sesionPorVencer({ expiraEn: ahora / 1000 + 3600 } as any, ahora), false);
  igual(sesionPorVencer({} as any, ahora), false, 'sin sesión no hay nada que renovar');
});

console.log('Seguridad (revisión estática)');
prueba('la clave de Gemini no se lee desde el navegador', () => {
  const src = fs.readFileSync(path.join(raiz, 'src/agents/specialists.ts'), 'utf8');
  if (/localStorage\.getItem\(['"]quinta_celia_gemini_api_key/.test(src)) throw new Error('lee la clave desde localStorage');
  if (/__GEMINI_API_KEY__/.test(src)) throw new Error('lee la clave desde window');
  if (/VITE_GEMINI_API_KEY/.test(src)) throw new Error('VITE_ expondría la clave en el bundle');
});
prueba('el build del servidor no va a la carpeta publicada (dist)', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(raiz, 'package.json'), 'utf8'));
  if (/outfile=dist\//.test(pkg.scripts.build)) throw new Error('server.cjs se escribe en dist/');
});
prueba('server.ts escucha solo en localhost por defecto y no ofrece el zip del código', () => {
  const src = fs.readFileSync(path.join(raiz, 'server.ts'), 'utf8');
  if (/listen\([^)]*['"]0\.0\.0\.0['"]/.test(src)) throw new Error('escucha en 0.0.0.0');
  if (/descargar-zip/.test(src)) throw new Error('sigue la ruta /api/descargar-zip');
});
prueba('index.html trae una CSP restrictiva', () => {
  const html = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8');
  for (const d of ["object-src 'none'", "base-uri 'self'", 'connect-src', "frame-ancestors"]) {
    if (d === 'frame-ancestors') continue; // no aplica en <meta>; se documenta
    if (!html.includes(d)) throw new Error(`falta ${d}`);
  }
});
prueba('.gitignore excluye credenciales y respaldos con datos personales', () => {
  const gi = fs.readFileSync(path.join(raiz, '.gitignore'), 'utf8');
  for (const p of ['credentials.json', 'token.json', 'data/', 'respaldos/']) {
    if (!gi.includes(p)) throw new Error(`falta ${p}`);
  }
});

console.log('Área de terrenos');
prueba('rectángulo 20 x 25 = 500 m² = 715.41 v²', () => {
  const m = calcularMedidasTerreno(20, 20, 25);
  igual([m.areaM2, m.varasCuadradas, m.perimetro], [500, 715.41, 90]);
});
prueba('trapecio 22/26 con fondo 32 = 768 m²', () => {
  igual(calcularMedidasTerreno(22, 26, 32).areaM2, 768);
});
prueba('4 lados + diagonal da lo mismo que el rectángulo', () => {
  const r = calcularAreaPorLadosYDiagonal(20, 25, 20, 25, Math.hypot(20, 25));
  igual(r && [r.areaM2, r.perimetro], [500, 90]);
});
prueba('4 lados + diagonal en lote irregular coincide con coordenadas', () => {
  // Esquinas A(0,0) B(22,0) C(26,31) D(-3,30): ningún lado es paralelo
  const pts = [{ x: 0, y: 0 }, { x: 22, y: 0 }, { x: 26, y: 31 }, { x: -3, y: 30 }];
  const d = (i: number, j: number) => Math.hypot(pts[j].x - pts[i].x, pts[j].y - pts[i].y);
  const porLados = calcularAreaPorLadosYDiagonal(d(0, 1), d(1, 2), d(2, 3), d(3, 0), d(0, 2));
  const porCoord = calcularAreaPorCoordenadas(pts);
  igual(porCoord?.areaM2, 777.5);
  igual(porLados?.areaM2, porCoord?.areaM2);
});
prueba('lote cóncavo: con la diagonal interior coincide con coordenadas', () => {
  // A(0,0) B(1,1) C(4,0) D(0,4): la diagonal A→C pasa por fuera; la interior es B→D
  const pts = [{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 4, y: 0 }, { x: 0, y: 4 }];
  const d = (i: number, j: number) => Math.hypot(pts[j].x - pts[i].x, pts[j].y - pts[i].y);
  igual(calcularAreaPorCoordenadas(pts)?.areaM2, 6);
  igual(calcularAreaPorLadosYDiagonal(d(1, 2), d(2, 3), d(3, 0), d(0, 1), d(1, 3))?.areaM2, 6);
});
prueba('solo 4 lados (sin diagonal) se acerca a menos de 0.1 % en lote irregular', () => {
  const pts = [{ x: 0, y: 0 }, { x: 22, y: 0 }, { x: 26, y: 31 }, { x: -3, y: 30 }];
  const d = (i: number, j: number) => Math.hypot(pts[j].x - pts[i].x, pts[j].y - pts[i].y);
  const aprox = calcularAreaAproximadaPorLados(d(0, 1), d(1, 2), d(2, 3), d(3, 0))!.areaM2;
  if (Math.abs(aprox - 777.5) / 777.5 > 0.001) throw new Error(`aprox ${aprox}`);
  igual(calcularAreaAproximadaPorLados(20, 25, 20, 25)?.areaM2, 500);
  igual(calcularAreaAproximadaPorLados(1, 1, 1, 10), null);
});
prueba('formulario de 4 linderos: aproximado sin diagonal, exacto con diagonal', () => {
  const pts = [{ x: 0, y: 0 }, { x: 22, y: 0 }, { x: 26, y: 31 }, { x: -3, y: 30 }];
  const d = (i: number, j: number) => Math.hypot(pts[j].x - pts[i].x, pts[j].y - pts[i].y);
  const sin = calcularMedidasPorLados(d(0, 1), d(1, 2), d(2, 3), d(3, 0));
  igual([sin.metodoArea, sin.tipoPoligono, sin.areaM2], ['cuatroLados', 'irregular', 777.89]);
  const con = calcularMedidasPorLados(d(0, 1), d(1, 2), d(2, 3), d(3, 0), d(0, 2));
  igual([con.metodoArea, con.areaM2], ['diagonal', 777.5]);
  const rect = calcularMedidasPorLados(20, 25, 20, 25);
  igual([rect.areaM2, rect.tipoPoligono, rect.perimetro], [500, 'regular', 90]);
});
prueba('diagonal que no cuadra cae a la aproximación de 4 lados', () => {
  igual(calcularMedidasPorLados(20, 25, 20, 25, 80).metodoArea, 'cuatroLados');
});
prueba('medidas que no cierran un triángulo se rechazan', () => {
  igual(calcularAreaPorLadosYDiagonal(10, 10, 10, 10, 25), null);
});
prueba('al leer de Supabase el perímetro ya no sale fijo en 90 m', () => {
  const m = medidasDesdeFila({ medida_x1: 22, medida_x2: 26, medida_y1: 32, area_m2: 768 });
  igual([m.areaM2, m.varasCuadradas, m.tipoPoligono], [768, 1098.88, 'trapezoidal']);
  if (m.perimetro === 90) throw new Error('perímetro fijo');
});
prueba('área 0 guardada en Supabase se recalcula con las medidas', () => {
  igual(medidasDesdeFila({ medida_x1: 20, medida_x2: 20, medida_y1: 25, area_m2: 0 }).areaM2, 500);
});

console.log(`\n${total - fallidas}/${total} pruebas de correcciones aprobadas`);
if (fallidas > 0) process.exit(1);
