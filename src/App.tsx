import React, { useState, useEffect } from 'react';
import { 
  ClienteComprador, 
  PagoRealizado, 
  MedidasTerreno, 
  SupabaseSettings,
  SistemaConfig 
} from './types';
import { 
  calcularMedidasTerreno, 
  calcularCuotaMensual, 
  formatMoneda,
  actualizarMoraAmortizacion 
} from './utils/calculos';
import { CLIENTES_SEED } from './data/seedData';
import { 
  obtenerSupabaseConfig, 
  guardarSupabaseConfig, 
  cargarClientesDesdeSupabase, 
  guardarClienteEnSupabase, 
  guardarPagoEnSupabase,
  defaultSupabaseSettings
} from './services/supabaseService';

import { QuintaCeliaLogo } from './components/BrandAssets';
import { SimuladorHipotecario } from './components/SimuladorHipotecario';
import { ControlPagosClientes } from './components/ControlPagosClientes';
import { TopografoAgentModal } from './components/TopografoAgentModal';
import { SupabaseConfigModal } from './components/SupabaseConfigModal';
import { NuevoCompradorModal } from './components/NuevoCompradorModal';
import { RegistroPagoModal } from './components/RegistroPagoModal';
import { ReciboPagoModal } from './components/ReciboPagoModal';
import { ExportarEscritorioModal } from './components/ExportarEscritorioModal';
import { BackupModal } from './components/BackupModal';
import { BuscarClienteModal } from './components/BuscarClienteModal';
import { AccesoMovilModal } from './components/AccesoMovilModal';
import { DashboardReportes } from './components/DashboardReportes';

function mezclarClientesPreservandoLocales(locales: ClienteComprador[], remotos: ClienteComprador[]): ClienteComprador[] {
  const normalizar = (texto: string) =>
    (texto || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

  const resultado = [...remotos];
  const clavesRemotas = new Set(
    remotos.flatMap(cliente => [cliente.id, normalizar(cliente.nombre)].filter(Boolean))
  );

  locales.forEach(clienteLocal => {
    const clavesLocal = [clienteLocal.id, normalizar(clienteLocal.nombre)].filter(Boolean);
    if (!clavesLocal.some(clave => clavesRemotas.has(clave))) {
      resultado.push(clienteLocal);
    }
  });

  return resultado;
}

export default function App() {
  // Navigation Tabs
  const [pestañaActiva, setPestañaActiva] = useState<'simulador' | 'clientes' | 'reportes' | 'topografo'>('simulador');

  // Clientes y Almacenamiento
  const [clientes, setClientes] = useState<ClienteComprador[]>(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const saved = localStorage.getItem('quinta_celia_clientes');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            return parsed;
          }
        }
      }
    } catch (e) {
      console.warn('Protección activa: error al leer clientes locales, usando datos semilla.', e);
    }
    return CLIENTES_SEED;
  });

  const [clienteSeleccionadoId, setClienteSeleccionadoId] = useState<string>(
    clientes[0]?.id || ''
  );

  // Supabase Configuration
  const [supabaseConfig, setSupabaseConfig] = useState<SupabaseSettings>(() => {
    try {
      return obtenerSupabaseConfig();
    } catch {
      return defaultSupabaseSettings;
    }
  });

  // Sistema y Divisas Configuration
  const [configSistema, setConfigSistema] = useState<SistemaConfig>(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const saved = localStorage.getItem('quinta_celia_config_sistema');
        if (saved) return JSON.parse(saved);
      }
    } catch {}
    return {
      monedaSimbolo: '$',
      monedaCodigo: 'USD',
      tasaMoraMensual: 5.0, // Regla de negocio Quinta Celia: 3% a 5%
      diasGraciaMora: 5,
    };
  });

  // Guardar configuración del sistema
  useEffect(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        localStorage.setItem('quinta_celia_config_sistema', JSON.stringify(configSistema));
      }
    } catch (e) {
      console.warn('Error al guardar configuración del sistema:', e);
    }
  }, [configSistema]);

  // Actualizar mora en cuotas cuando cambia la configuración o al inicio
  useEffect(() => {
    setClientes(prev => prev.map(c => ({
      ...c,
      amortizacion: actualizarMoraAmortizacion(c.amortizacion || [], configSistema.tasaMoraMensual, configSistema.diasGraciaMora)
    })));
  }, [configSistema.tasaMoraMensual, configSistema.diasGraciaMora]);

  // Medidas topográficas activas en simulador (x1, x2, y1)
  const [medidasActivas, setMedidasActivas] = useState<MedidasTerreno>(() => 
    calcularMedidasTerreno(20, 20, 25)
  );

  // Modals state
  const [isTopografoOpen, setIsTopografoOpen] = useState(false);
  const [topografoClienteNombre, setTopografoClienteNombre] = useState<string | undefined>(undefined);

  const [isSupabaseOpen, setIsSupabaseOpen] = useState(false);
  const [isBackupOpen, setIsBackupOpen] = useState(false);
  const [isNuevoClienteOpen, setIsNuevoClienteOpen] = useState(false);
  const [datosSimulacionPrellenados, setDatosSimulacionPrellenados] = useState<any>(null);
  const [clienteParaEditar, setClienteParaEditar] = useState<ClienteComprador | null>(null);

  const [isRegistroPagoOpen, setIsRegistroPagoOpen] = useState(false);
  const [clienteParaPago, setClienteParaPago] = useState<ClienteComprador | null>(null);
  const [mesParaPago, setMesParaPago] = useState<number | undefined>(undefined);
  const [tipoPagoInicial, setTipoPagoInicial] = useState<'cuota' | 'capital'>('cuota');

  const [isReciboOpen, setIsReciboOpen] = useState(false);
  const [pagoParaRecibo, setPagoParaRecibo] = useState<PagoRealizado | null>(null);
  const [clienteParaRecibo, setClienteParaRecibo] = useState<ClienteComprador | null>(null);

  const [isExportarEscritorioOpen, setIsExportarEscritorioOpen] = useState(false);
  const [isBuscarClienteOpen, setIsBuscarClienteOpen] = useState(false);
  const [isAccesoMovilOpen, setIsAccesoMovilOpen] = useState(false);

  // Atajo global de teclado para abrir búsqueda (Ctrl+K o Ctrl+B)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'b')) {
        e.preventDefault();
        setIsBuscarClienteOpen(prev => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleSeleccionarClienteDesdeBusqueda = (cliente: ClienteComprador) => {
    setClientes(prev => {
      if (!prev.some(c => c.id === cliente.id)) {
        return [cliente, ...prev];
      }
      return prev;
    });
    setClienteSeleccionadoId(cliente.id);
    setPestañaActiva('clientes');
    mostrarNotificacion(`Expediente de "${cliente.nombre}" cargado.`, 'info');
  };


  // Toast Notification
  const [notificacion, setNotificacion] = useState<{ tipo: 'exito' | 'info' | 'warning'; mensaje: string } | null>(null);

  const mostrarNotificacion = (mensaje: string, tipo: 'exito' | 'info' | 'warning' = 'exito') => {
    setNotificacion({ tipo, mensaje });
    setTimeout(() => setNotificacion(null), 4000);
  };

  // Guardar clientes en localStorage de forma resiliente contra QuotaExceededError
  useEffect(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        localStorage.setItem('quinta_celia_clientes', JSON.stringify(clientes));
      }
    } catch (e: any) {
      console.warn('Alerta de cuota en localStorage. Aplicando persistencia resiliente:', e);
      try {
        // Si se supera la cuota del navegador, persistir metadatos esenciales preservando el estado
        const clientesOptimizados = clientes.map(c => ({
          ...c,
          documentos: c.documentos ? {
            ...(c.documentos.copiaDui ? { copiaDui: { ...c.documentos.copiaDui, dataUrl: '' } } : {}),
            ...(c.documentos.promesaVenta ? { promesaVenta: { ...c.documentos.promesaVenta, dataUrl: '' } } : {}),
            ...(c.documentos.escrituraCompraVenta ? { escrituraCompraVenta: { ...c.documentos.escrituraCompraVenta, dataUrl: '' } } : {})
          } : undefined
        }));
        localStorage.setItem('quinta_celia_clientes', JSON.stringify(clientesOptimizados));
        mostrarNotificacion('Almacenamiento local optimizado para proteger todos tus clientes.', 'warning');
      } catch (fallbackErr) {
        console.error('Excepción crítica de persistencia local contenida:', fallbackErr);
      }
    }
  }, [clientes]);


  // Intentar cargar datos de Supabase si está conectado
  useEffect(() => {
    if (supabaseConfig.conectado && supabaseConfig.url && supabaseConfig.anonKey) {
      cargarClientesDesdeSupabase(supabaseConfig).then(clientesRemotos => {
        if (clientesRemotos && clientesRemotos.length > 0) {
          setClientes(prev => mezclarClientesPreservandoLocales(prev, clientesRemotos));
          mostrarNotificacion(`Sincronizados ${clientesRemotos.length} clientes desde Supabase Cloud sin borrar cartera local.`, 'info');
        }
      }).catch(err => console.log('Supabase sync notice:', err));
    }
  }, [supabaseConfig.conectado, supabaseConfig.url, supabaseConfig.accessToken]);

  // Total de pagos registrados en todo el sistema para correlativo de recibos
  const totalPagosHistoricos = clientes.reduce((acc, c) => acc + (c.pagos?.length || 0), 0);

  // Handlers
  const handleGuardarNuevoCliente = async (nuevoCliente: ClienteComprador) => {
    setClientes(prev => {
      const existe = prev.some(c => c.id === nuevoCliente.id);
      return existe
        ? prev.map(c => c.id === nuevoCliente.id ? nuevoCliente : c)
        : [nuevoCliente, ...prev];
    });
    setClienteSeleccionadoId(nuevoCliente.id);
    setPestañaActiva('clientes');
    mostrarNotificacion(clienteParaEditar
      ? `✓ Cliente "${nuevoCliente.nombre}" actualizado exitosamente.`
      : `✓ Comprador "${nuevoCliente.nombre}" registrado exitosamente.`);

    if (supabaseConfig.conectado) {
      const res = await guardarClienteEnSupabase(supabaseConfig, nuevoCliente);
      mostrarNotificacion(res.exito ? `✓ Cliente respaldado en Supabase.` : `⚠️ No se pudo guardar en la nube (Supabase). Quedó solo en este dispositivo: revisa la sesión en Configuración de Supabase.`);
    }

    setClienteParaEditar(null);
  };

  const handleGuardarPago = async (nuevoPago: PagoRealizado, clienteActualizado: ClienteComprador) => {
    setClientes(prev => prev.map(c => c.id === clienteActualizado.id ? clienteActualizado : c));
    mostrarNotificacion(`✓ Pago de Cuota #${nuevoPago.mesNumero} registrado. Recibo: ${nuevoPago.reciboNumero}`);

    // Abrir automáticamente el modal de recibo oficial para visualización y despacho por email
    setPagoParaRecibo(nuevoPago);
    setClienteParaRecibo(clienteActualizado);
    setIsReciboOpen(true);

    if (supabaseConfig.conectado) {
      const resPago = await guardarPagoEnSupabase(supabaseConfig, nuevoPago);
      const resCliente = await guardarClienteEnSupabase(supabaseConfig, clienteActualizado);
      if (!resPago.exito || !resCliente.exito) {
        mostrarNotificacion(`⚠️ No se pudo guardar en la nube (Supabase). Quedó solo en este dispositivo: revisa la sesión en Configuración de Supabase.`);
      }
    }
  };

  const handleActualizarEmailCliente = (nuevoEmail: string) => {
    if (clienteParaRecibo) {
      const clienteAct = { ...clienteParaRecibo, email: nuevoEmail };
      setClientes(prev => prev.map(c => c.id === clienteAct.id ? clienteAct : c));
      setClienteParaRecibo(clienteAct);
      mostrarNotificacion(`Email actualizado para ${clienteAct.nombre}`);
    }
  };

  const handleActualizarDocumentosCliente = async (clienteId: string, documentos: NonNullable<ClienteComprador['documentos']>) => {
    // Se calcula fuera del actualizador de estado: React puede ejecutarlo después,
    // y entonces la variable seguía en null y los documentos no se subían a la nube.
    const actual = clientes.find(c => c.id === clienteId);
    if (!actual) return;
    const clienteActualizado: ClienteComprador = { ...actual, documentos, actualizadoEn: new Date().toISOString() };
    setClientes(prev => prev.map(c => (c.id === clienteId ? { ...c, documentos, actualizadoEn: clienteActualizado.actualizadoEn } : c)));
    mostrarNotificacion(`✓ Bóveda de documentos actualizada en el expediente.`);
    if (supabaseConfig.conectado) {
      const res = await guardarClienteEnSupabase(supabaseConfig, clienteActualizado);
      if (!res.exito) mostrarNotificacion(`⚠️ No se pudo guardar en la nube (Supabase). Quedó solo en este dispositivo: revisa la sesión en Configuración de Supabase.`);
    }
  };

  const handleProcederDesdeSimulador = (datosSim: any) => {
    setDatosSimulacionPrellenados(datosSim);
    setIsNuevoClienteOpen(true);
  };

  const handleAbrirTopografoDesdeMedidas = (medidas: MedidasTerreno, clienteNombre?: string) => {
    setMedidasActivas(medidas);
    setTopografoClienteNombre(clienteNombre);
    setIsTopografoOpen(true);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col selection:bg-emerald-500 selection:text-slate-950 font-sans">
      
      {/* Main Navigation Bar */}
      <nav className="no-print sticky top-0 z-40 bg-slate-900/90 backdrop-blur-md border-b border-slate-800 shadow-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center justify-between gap-2 py-2 min-h-16">
            
            {/* Brand Logo & Tabs */}
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <QuintaCeliaLogo size="sm" variant="light" className="mr-1 hidden sm:inline-flex select-none" />

              <button
                id="btn-tab-simulador"
                onClick={() => setPestañaActiva('simulador')}
                className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 transition-all cursor-pointer ${
                  pestañaActiva === 'simulador'
                    ? 'bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/20 font-bold'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800'
                }`}
              >
                <span>📊</span>
                <span>Módulo Administrativo</span>
              </button>

              <button
                id="btn-tab-clientes"
                onClick={() => setPestañaActiva('clientes')}
                className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 transition-all cursor-pointer ${
                  pestañaActiva === 'clientes'
                    ? 'bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/20 font-bold'
                    : 'text-slate-300 hover:text-white bg-slate-800/80 border border-slate-700/80 hover:bg-slate-700'
                }`}
              >
                <span>👥</span>
                <span className="font-bold text-white">Cartera de Clientes</span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/30 text-emerald-300 font-bold">
                  {clientes.length}
                </span>
              </button>

              <button
                id="btn-tab-reportes"
                onClick={() => setPestañaActiva('reportes')}
                className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 transition-all cursor-pointer ${
                  pestañaActiva === 'reportes'
                    ? 'bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/20 font-bold'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800'
                }`}
              >
                <span>📈</span>
                <span>Dashboard & Reportes</span>
              </button>

              <button
                id="btn-tab-topografo"
                onClick={() => {
                  setTopografoClienteNombre(undefined);
                  setIsTopografoOpen(true);
                }}
                className="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold text-amber-300 hover:text-amber-200 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 flex items-center gap-2 transition-all cursor-pointer"
              >
                <span>📐</span>
                <span className="hidden sm:inline">Topógrafo Senior AI</span>
                <span className="sm:hidden">Topógrafo</span>
              </button>
            </div>

            {/* Right Tools (Mobile QR & Settings) */}
            <div className="flex items-center gap-1.5 sm:gap-2">
              <button
                id="btn-nav-supabase"
                onClick={() => setIsSupabaseOpen(true)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shadow-sm cursor-pointer active:scale-95 border ${
                  supabaseConfig.conectado && supabaseConfig.accessToken
                    ? 'bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 border-sky-500/40'
                    : 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border-amber-500/40'
                }`}
                title="Conectar con Supabase e iniciar sesión para ver los clientes guardados en la nube"
              >
                <span>☁️</span>
                <span>{supabaseConfig.conectado && supabaseConfig.accessToken ? 'Nube conectada' : 'Iniciar sesión'}</span>
              </button>
              <button
                id="btn-nav-acceso-movil"
                onClick={() => setIsAccesoMovilOpen(true)}
                className="px-3 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 hover:text-emerald-200 border border-emerald-500/40 text-xs font-bold flex items-center gap-1.5 transition-all shadow-sm cursor-pointer active:scale-95"
                title="Generar código QR y enlace de acceso directo para celulares en el terreno"
              >
                <span>📱</span>
                <span>Acceso Celular QR</span>
              </button>
            </div>

          </div>
        </div>
      </nav>

      {/* Notification Toast */}
      {notificacion && (
        <div className="fixed bottom-5 right-5 z-50 animate-bounce">
          <div className={`px-4 py-3 rounded-2xl text-xs font-bold shadow-2xl flex items-center gap-2 border ${
            notificacion.tipo === 'exito'
              ? 'bg-emerald-900 border-emerald-500 text-white'
              : notificacion.tipo === 'warning'
              ? 'bg-amber-950 border-amber-500 text-amber-200'
              : 'bg-slate-900 border-slate-700 text-slate-200'
          }`}>
            <span>{notificacion.mensaje}</span>
          </div>
        </div>
      )}

      {/* Main Workspace Body */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        
        {pestañaActiva === 'simulador' && (
          <SimuladorHipotecario
            medidasTopograficas={medidasActivas}
            onAbrirTopografo={() => {
              setTopografoClienteNombre(undefined);
              setIsTopografoOpen(true);
            }}
            onIrACarteraClientes={() => setPestañaActiva('clientes')}
            totalClientes={clientes.length}
            onCrearClienteConSimulacion={handleProcederDesdeSimulador}
          />
        )}

        {pestañaActiva === 'clientes' && (
          <ControlPagosClientes
            clientes={clientes}
            clienteSeleccionadoId={clienteSeleccionadoId}
            onSeleccionarCliente={(id) => setClienteSeleccionadoId(id)}
            onVolverPantallaPrincipal={() => setPestañaActiva('simulador')}
            onNuevoClienteClick={() => {
              setClienteParaEditar(null);
              setDatosSimulacionPrellenados(null);
              setIsNuevoClienteOpen(true);
            }}
            onEditarClienteClick={(cliente) => {
              setClienteParaEditar(cliente);
              setDatosSimulacionPrellenados(null);
              setIsNuevoClienteOpen(true);
            }}
            onBuscarClienteClick={() => setIsBuscarClienteOpen(true)}
            onRegistrarPagoClick={(cliente, mes, tipoPago = 'cuota') => {
              setClienteParaPago(cliente);
              setMesParaPago(mes);
              setTipoPagoInicial(tipoPago);
              setIsRegistroPagoOpen(true);
            }}
            onVerReciboClick={(pago, cliente) => {
              setPagoParaRecibo(pago);
              setClienteParaRecibo(cliente);
              setIsReciboOpen(true);
            }}
            onAbrirTopografoConMedidas={handleAbrirTopografoDesdeMedidas}
            onActualizarDocumentos={handleActualizarDocumentosCliente}
            monedaSimbolo={configSistema.monedaSimbolo}
          />
        )}

        {pestañaActiva === 'reportes' && (
          <DashboardReportes
            clientes={clientes}
            monedaSimbolo={configSistema.monedaSimbolo}
            onVerCliente={(id) => {
              setClienteSeleccionadoId(id);
              setPestañaActiva('clientes');
            }}
            onVerRecibo={(pago, cliente) => {
              setPagoParaRecibo(pago);
              setClienteParaRecibo(cliente);
              setIsReciboOpen(true);
            }}
            onRegistrarPago={(cliente) => {
              setClienteParaPago(cliente);
              setMesParaPago(undefined);
              setTipoPagoInicial('cuota');
              setIsRegistroPagoOpen(true);
            }}
          />
        )}

      </main>

      {/* Footer */}
      <footer className="no-print border-t border-slate-900 py-6 bg-slate-950 text-center text-xs text-slate-500">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="font-display font-bold text-slate-300">Finca Celia</span>
            <span>• Módulo Administrativo Terrenos de Ricardo (120 Meses)</span>
          </div>
          <div className="flex items-center gap-4 text-slate-400 text-[11px]">
            <span>Topografía Oficial: x1, x2, y1</span>
            <span>•</span>
            <span>Amortización Francesa Nivelada</span>
            <span>•</span>
            <span>Supabase Cloud Sync</span>
          </div>
        </div>
      </footer>

      {/* ===================== MODALS ===================== */}

      {/* 1. Topógrafo AI Senior Modal */}
      <TopografoAgentModal
        isOpen={isTopografoOpen}
        onClose={() => setIsTopografoOpen(false)}
        medidasIniciales={medidasActivas}
        clienteNombre={topografoClienteNombre}
        onAplicarMedidas={(nuevasMedidas) => {
          setMedidasActivas(nuevasMedidas);
          mostrarNotificacion(`✓ Medidas finales x1=${nuevasMedidas.x1}m, x2=${nuevasMedidas.x2}m, y1=${nuevasMedidas.y1}m actualizadas con aval del Topógrafo.`);
        }}
      />

      {/* 2. Supabase Configuration Modal */}
      {isSupabaseOpen && <SupabaseConfigModal
        isOpen={isSupabaseOpen}
        onClose={() => setIsSupabaseOpen(false)}
        configActual={supabaseConfig}
        onGuardarConfig={(nueva) => {
          setSupabaseConfig(nueva);
          mostrarNotificacion(nueva.conectado ? '✓ Conexión con Supabase guardada y activa.' : 'Modo local activo.');
        }}
      />}

      {/* 3. Nuevo Comprador / Lead Modal */}
      <NuevoCompradorModal
        isOpen={isNuevoClienteOpen}
        onClose={() => {
          setIsNuevoClienteOpen(false);
          setClienteParaEditar(null);
        }}
        datosIniciales={datosSimulacionPrellenados}
        clienteEditar={clienteParaEditar}
        onGuardarCliente={handleGuardarNuevoCliente}
        onAbrirTopografo={() => {
          setIsTopografoOpen(true);
        }}
      />

      {/* 4. Registro de Pago de Cuota y Abonos Modal */}
      {clienteParaPago && (
        <RegistroPagoModal
          isOpen={isRegistroPagoOpen}
          onClose={() => {
            setIsRegistroPagoOpen(false);
            setClienteParaPago(null);
          }}
          cliente={clienteParaPago}
          mesSugerido={mesParaPago}
          tipoPagoInicial={tipoPagoInicial}
          totalPagosHistoricos={totalPagosHistoricos}
          onGuardarPago={handleGuardarPago}
          monedaSimbolo={configSistema.monedaSimbolo}
        />
      )}

      {/* 5. Recibo Oficial y Despacho por Correo Electrónico Modal */}
      {pagoParaRecibo && clienteParaRecibo && (
        <ReciboPagoModal
          isOpen={isReciboOpen}
          onClose={() => {
            setIsReciboOpen(false);
            setPagoParaRecibo(null);
            setClienteParaRecibo(null);
          }}
          pago={pagoParaRecibo}
          cliente={clienteParaRecibo}
          onActualizarEmailCliente={handleActualizarEmailCliente}
        />
      )}

      {/* 6. Modal Guardar en Escritorio & Exportar Código Fuente */}
      <ExportarEscritorioModal
        isOpen={isExportarEscritorioOpen}
        onClose={() => setIsExportarEscritorioOpen(false)}
      />

      {/* 7. Modal de Copias de Seguridad & Configuración de Divisas */}
      <BackupModal
        isOpen={isBackupOpen}
        onClose={() => setIsBackupOpen(false)}
        clientes={clientes}
        configSistema={configSistema}
        configSupabase={supabaseConfig}
        onActualizarConfigSistema={(nueva) => {
          setConfigSistema(nueva);
          mostrarNotificacion('✓ Configuración financiera y regla de mora guardada.');
        }}
        onRestaurarDatos={(nuevosClientes, nuevaConfig) => {
          setClientes(nuevosClientes);
          if (nuevosClientes.length > 0) {
            setClienteSeleccionadoId(nuevosClientes[0].id);
          }
          if (nuevaConfig) {
            setConfigSistema(nuevaConfig);
          }
          mostrarNotificacion(`✓ Base de datos restaurada: ${nuevosClientes.length} compradores cargados.`);
        }}
      />

      {/* 8. Modal de Búsqueda Avanzada por Nombre o DUI */}
      <BuscarClienteModal
        isOpen={isBuscarClienteOpen}
        onClose={() => setIsBuscarClienteOpen(false)}
        clientes={clientes}
        onSeleccionarCliente={handleSeleccionarClienteDesdeBusqueda}
        onRegistrarPagoCliente={(cliente) => {
          setClienteParaPago(cliente);
          setMesParaPago(undefined);
          setTipoPagoInicial('cuota');
          setIsRegistroPagoOpen(true);
        }}
        onNuevoClienteConDatos={(datos) => {
          setDatosSimulacionPrellenados(datos);
          setIsNuevoClienteOpen(true);
        }}
        supabaseConfig={supabaseConfig}
        monedaSimbolo={configSistema.monedaSimbolo}
      />

      {/* 9. Modal de Acceso Directo Móvil y Código QR */}
      <AccesoMovilModal
        isOpen={isAccesoMovilOpen}
        onClose={() => setIsAccesoMovilOpen(false)}
        urlPublica="https://rick2818.github.io/Quinta-Celia-2026/"
      />

    </div>
  );
}

