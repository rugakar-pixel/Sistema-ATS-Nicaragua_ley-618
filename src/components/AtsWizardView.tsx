import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  Database,
  Loader2,
  Plus,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { activarPerfilInstitucional } from '../lib/firestoreService';
import { generarAtsConGemini, type RagReferencia } from '../lib/geminiService';
import type {
  AtsDocumentoStructurado,
  FirmanteFrecuente,
  FirmantePair,
  PerfilInstitucional,
  RegistroATS,
  SectorIndustria,
  SolicitudGeneracionATS,
} from '../types/ats';

interface AtsWizardViewProps {
  perfiles: PerfilInstitucional[];
  perfilActivo: PerfilInstitucional | null;
  historial: RegistroATS[];
  onGoToSettings: () => void;
  onGenerated: (doc: AtsDocumentoStructurado, perfil: PerfilInstitucional) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const SUGERENCIAS_PERSONAL_POR_SECTOR: Record<SectorIndustria, string[]> = {
  'Agua y Saneamiento': [
    'Maestro de obra',
    'Operador de retroexcavadora',
    'Fontaneros / Tuberos',
    'Ayudantes de obra',
    'Vigía / Banderillero vial',
  ],
  'Construcción Civil': [
    'Maestro de obra',
    'Albañiles / Armadores',
    'Operador de maquinaria pesada',
    'Ayudantes generales',
    'Vigía de seguridad',
  ],
  'Eléctrico y Telecomunicaciones': [
    'Jefe de cuadrilla eléctrica',
    'Linieros certificados',
    'Técnico de empalmes / fibra',
    'Operador de grúa canasta',
    'Vigía de zona energizada',
  ],
  'Industrial y Manufactura': [
    'Técnico mecánico industrial',
    'Soldador calificado',
    'Electricista de planta',
    'Ayudante de mantenimiento',
    'Vigía contra incendios',
  ],
  'Agroindustria y Servicios': [
    'Supervisor de campo',
    'Operador de tractor / equipo',
    'Aplicadores certificados',
    'Cuadrilla de apoyo',
    'Encargado de hidratación',
  ],
};

const SUGERENCIAS_EQUIPO_POR_SECTOR: Record<SectorIndustria, string[]> = {
  'Agua y Saneamiento': [
    'Retroexcavadora',
    'Ademado metálico / Placas Saymos',
    'Escalera portátil de acceso',
    'Bomba achicadora',
    'Conos y cinta de señalización vial',
    'Radios de comunicación',
  ],
  'Construcción Civil': [
    'Compactadora tipo canguro',
    'Andamio certificado multidireccional',
    'Mezcladora de concreto',
    'Cortadora de disco',
    'Extintor PQS 10 lb',
    'Conos y malla naranja',
  ],
  'Eléctrico y Telecomunicaciones': [
    'Camión grúa con canasta aislada',
    'Pértiga dieléctrica y detector de tensión',
    'Kit de bloqueo y etiquetado (LOTO)',
    'Puesta a tierra temporal',
    'Arnés dieléctrico con línea de vida',
    'Conos viales reflectivos',
  ],
  'Industrial y Manufactura': [
    'Candados y tarjetas LOTO',
    'Equipo de soldadura / esmeril con guarda',
    'Detector portátil de gases',
    'Extintor CO2 / PQS',
    'Ventilador extractor portátil',
    'Señalética de área restringida',
  ],
  'Agroindustria y Servicios': [
    'Tractor con cabina ROPS',
    'Bomba de aspersión calibrada',
    'Termo de agua potable e hidratación',
    'Botiquín de primeros auxilios',
    'Kit antiderrames',
    'Conos de delimitación',
  ],
};

function getTodayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

export function AtsWizardView({
  perfiles,
  perfilActivo,
  historial,
  onGoToSettings,
  onGenerated,
  onNotify,
}: AtsWizardViewProps) {
  const [paso, setPaso] = useState<1 | 2 | 3 | 4>(1);
  const [nombreProyecto, setNombreProyecto] = useState(
    () => perfilActivo?.nombreProyectoDefault ?? ''
  );
  const [esRevision, setEsRevision] = useState(false);
  const [actividad, setActividad] = useState('');
  const [tramos, setTramos] = useState('');
  const [profundidad, setProfundidad] = useState('');
  const [municipio, setMunicipio] = useState('');
  const [fechaInicio, setFechaInicio] = useState(getTodayISO());
  const [fechaFin, setFechaFin] = useState(getTodayISO());
  const [horario, setHorario] = useState('07:00 a.m. - 04:00 p.m.');
  const [observaciones, setObservaciones] = useState('');

  const [personalCampo, setPersonalCampo] = useState<string[]>([]);
  const [nuevoPersonal, setNuevoPersonal] = useState('');
  const [equipos, setEquipos] = useState<string[]>([]);
  const [nuevoEquipo, setNuevoEquipo] = useState('');

  const [equipoDesarrollo, setEquipoDesarrollo] = useState<FirmantePair[]>([]);
  const [revisadoPorLista, setRevisadoPorLista] = useState<FirmantePair[]>([]);
  const [nuevoDevNombre, setNuevoDevNombre] = useState('');
  const [nuevoDevCargo, setNuevoDevCargo] = useState('');
  const [nuevoRevNombre, setNuevoRevNombre] = useState('');
  const [nuevoRevCargo, setNuevoRevCargo] = useState('');

  const [ragSeleccionados, setRagSeleccionados] = useState<string[]>([]);
  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const sectorActual: SectorIndustria = perfilActivo?.sectorIndustria ?? 'Construcción Civil';

  const antecedentesSector = useMemo(() => {
    try {
      if (!perfilActivo || !Array.isArray(historial)) return [];
      return historial
        .filter((item) => item && item.sectorIndustria === perfilActivo.sectorIndustria)
        .slice(0, 6);
    } catch (err) {
      console.warn('No se pudieron filtrar los antecedentes de Firestore:', err);
      return [];
    }
  }, [historial, perfilActivo]);

  const firmantesElabora = useMemo(
    () => (perfilActivo?.firmantesFrecuentes ?? []).filter((f) => f.rol === 'elaborado_por'),
    [perfilActivo]
  );

  const firmantesRevisa = useMemo(
    () => (perfilActivo?.firmantesFrecuentes ?? []).filter((f) => f.rol === 'revisado_por'),
    [perfilActivo]
  );

  async function handleSwitchPerfil(perfilId: string) {
    try {
      if (perfilId !== 'perfil_temporal_local') {
        await activarPerfilInstitucional(perfilId, perfiles);
      }
      const nextPerfil = perfiles.find((p) => p.id === perfilId);
      if (nextPerfil?.nombreProyectoDefault) {
        setNombreProyecto(nextPerfil.nombreProyectoDefault);
      }
      setEquipoDesarrollo([]);
      setRevisadoPorLista([]);
      onNotify('Perfil institucional cambiado.', 'success');
    } catch {
      onNotify('No se pudo cambiar el perfil activo.', 'error');
    }
  }

  function addItem(
    value: string,
    list: string[],
    setList: (next: string[]) => void,
    clearInput: () => void
  ) {
    const clean = value.trim();
    if (!clean) return;
    if (!list.includes(clean) && list.length < 25) {
      setList([...list, clean]);
    }
    clearInput();
  }

  function toggleSuggestedItem(item: string, list: string[], setList: (next: string[]) => void) {
    if (list.includes(item)) {
      setList(list.filter((x) => x !== item));
    } else if (list.length < 25) {
      setList([...list, item]);
    }
  }

  function isFirmanteSelected(f: FirmanteFrecuente, list: FirmantePair[]): boolean {
    return list.some((item) => item.nombre === f.nombre && item.cargo === f.cargo);
  }

  function toggleFirmanteFrecuente(f: FirmanteFrecuente) {
    const targetList = f.rol === 'elaborado_por' ? equipoDesarrollo : revisadoPorLista;
    const setter = f.rol === 'elaborado_por' ? setEquipoDesarrollo : setRevisadoPorLista;

    if (isFirmanteSelected(f, targetList)) {
      setter(targetList.filter((item) => !(item.nombre === f.nombre && item.cargo === f.cargo)));
    } else if (targetList.length < 10) {
      setter([
        ...targetList,
        {
          nombre: f.nombre,
          cargo: f.cargo,
          responsabilidad: f.responsabilidad ?? '',
        },
      ]);
    }
  }

  function seleccionarTodosLosFirmantesDelPerfil() {
    if (!perfilActivo) return;
    setEquipoDesarrollo(
      firmantesElabora.map((f) => ({
        nombre: f.nombre,
        cargo: f.cargo,
        responsabilidad: f.responsabilidad ?? '',
      }))
    );
    setRevisadoPorLista(
      firmantesRevisa.map((f) => ({
        nombre: f.nombre,
        cargo: f.cargo,
        responsabilidad: f.responsabilidad ?? '',
      }))
    );
    onNotify('Se seleccionaron todos los firmantes del perfil institucional.', 'success');
  }

  function addCustomSigner(rol: 'elaborado_por' | 'revisado_por') {
    if (rol === 'elaborado_por') {
      if (!nuevoDevNombre.trim() || !nuevoDevCargo.trim()) return;
      setEquipoDesarrollo((prev) => [
        ...prev,
        { nombre: nuevoDevNombre.trim(), cargo: nuevoDevCargo.trim(), responsabilidad: '' },
      ]);
      setNuevoDevNombre('');
      setNuevoDevCargo('');
    } else {
      if (!nuevoRevNombre.trim() || !nuevoRevCargo.trim()) return;
      setRevisadoPorLista((prev) => [
        ...prev,
        { nombre: nuevoRevNombre.trim(), cargo: nuevoRevCargo.trim(), responsabilidad: '' },
      ]);
      setNuevoRevNombre('');
      setNuevoRevCargo('');
    }
  }

  function toggleRagId(id: string) {
    setRagSeleccionados((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function validarPasoActual(targetStep: number): boolean {
    setErrorMsg(null);
    if (targetStep >= 2 && !perfilActivo) {
      setErrorMsg('Debes crear o seleccionar un perfil institucional activo antes de continuar.');
      return false;
    }
    if (paso === 2 && targetStep > 2) {
      if (actividad.trim().length < 5) {
        setErrorMsg('Describe la actividad principal a ejecutar (mínimo 5 caracteres).');
        return false;
      }
      if (municipio.trim().length < 2) {
        setErrorMsg('Indica el municipio o ubicación del proyecto.');
        return false;
      }
    }
    return true;
  }

  function irAPaso(siguiente: 1 | 2 | 3 | 4) {
    if (siguiente > paso && !validarPasoActual(siguiente)) {
      return;
    }
    if (siguiente === 3 && perfilActivo) {
      if (equipoDesarrollo.length === 0 && firmantesElabora.length > 0) {
        setEquipoDesarrollo(
          firmantesElabora.map((f) => ({
            nombre: f.nombre,
            cargo: f.cargo,
            responsabilidad: f.responsabilidad ?? '',
          }))
        );
      }
      if (revisadoPorLista.length === 0 && firmantesRevisa.length > 0) {
        setRevisadoPorLista(
          firmantesRevisa.map((f) => ({
            nombre: f.nombre,
            cargo: f.cargo,
            responsabilidad: f.responsabilidad ?? '',
          }))
        );
      }
    }
    if (siguiente === 4 && ragSeleccionados.length === 0 && antecedentesSector.length > 0) {
      setRagSeleccionados(antecedentesSector.slice(0, 2).map((a) => a.id));
    }
    setPaso(siguiente);
  }

  async function handleGenerarATS() {
    if (!perfilActivo) return;
    if (actividad.trim().length < 5) {
      setErrorMsg('La actividad principal es obligatoria para generar el ATS.');
      return;
    }

    setErrorMsg(null);
    setGenerating(true);

    const equipoFinal: FirmantePair[] =
      equipoDesarrollo.length > 0
        ? equipoDesarrollo
        : firmantesElabora.length > 0
          ? firmantesElabora.map((f) => ({
              nombre: f.nombre,
              cargo: f.cargo,
              responsabilidad: f.responsabilidad ?? '',
            }))
          : [{ nombre: 'Por asignar', cargo: 'Responsable SST', responsabilidad: '' }];

    const revisadoFinal: FirmantePair[] =
      revisadoPorLista.length > 0
        ? revisadoPorLista
        : firmantesRevisa.length > 0
          ? firmantesRevisa.map((f) => ({
              nombre: f.nombre,
              cargo: f.cargo,
              responsabilidad: f.responsabilidad ?? '',
            }))
          : [{ nombre: 'Por asignar', cargo: 'Supervisor de Área', responsabilidad: '' }];

    const proyectoFinal =
      nombreProyecto.trim() ||
      perfilActivo.nombreProyectoDefault?.trim() ||
      perfilActivo.nombrePerfil;

    const solicitud: SolicitudGeneracionATS = {
      nombre_proyecto: proyectoFinal,
      es_revision: esRevision,
      actividad_principal: actividad.trim(),
      tramos_estaciones: tramos.trim() || 'Área operativa general',
      profundidad_altura: profundidad.trim() || 'Nivel de superficie / estándar',
      ubicacion_municipio: municipio.trim() || 'Managua, Nicaragua',
      fecha_inicio: fechaInicio,
      fecha_fin: fechaFin,
      horario_jornada: horario.trim() || '07:00 a.m. - 04:00 p.m.',
      personal_campo:
        personalCampo.length > 0 ? personalCampo : ['Cuadrilla operativa asignada'],
      equipos_herramientas:
        equipos.length > 0 ? equipos : ['Herramienta manual básica y señalización'],
      elaborado_por: equipoFinal[0],
      revisado_por: revisadoFinal[0],
      equipo_desarrollo: equipoFinal,
      revisado_por_lista: revisadoFinal,
      observaciones_adicionales: observaciones.trim(),
    };

    let antecedentesRag: RagReferencia[] = [];
    try {
      antecedentesRag = antecedentesSector
        .filter((a) => ragSeleccionados.includes(a.id))
        .map((a) => ({
          tipoActividad: String(a.tipoActividad ?? ''),
          epp_requerido: Array.isArray(a.epp_requerido) ? a.epp_requerido.slice(0, 8) : [],
          controles_ingenieria: Array.isArray(
            a.controles_especificos_entorno?.controles_ingenieria_adicionales
          )
            ? a.controles_especificos_entorno.controles_ingenieria_adicionales.slice(0, 6)
            : [],
          pasos_clave: Array.isArray(a.matriz_ats)
            ? a.matriz_ats.slice(0, 6).map((m) => `${m.paso_tarea}: ${m.acciones_criticas}`)
            : [],
        }));
    } catch (ragErr) {
      console.warn('Error preparando antecedentes RAG desde Firestore; continuando sin RAG:', ragErr);
      antecedentesRag = [];
    }

    try {
      const documentoGenerado = await generarAtsConGemini({
        perfil: {
          institucionCliente: perfilActivo.institucionCliente,
          gerenciaPrograma: perfilActivo.gerenciaPrograma ?? '',
          empresaEjecutora: perfilActivo.empresaEjecutora,
          supervision: perfilActivo.supervision,
          sectorIndustria: perfilActivo.sectorIndustria,
          codigoFormato: perfilActivo.codigoFormato,
          normativaAplicable: perfilActivo.normativaAplicable,
        },
        solicitud,
        antecedentesRag,
      });

      onGenerated(documentoGenerado, perfilActivo);
      onNotify(
        'ATS generado con éxito bajo normativa Ley 618. Revisa o edita la tabla antes de guardar.',
        'success'
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Error al generar el ATS con Gemini.';
      setErrorMsg(message);
      onNotify('No se pudo generar el ATS.', 'error');
    } finally {
      setGenerating(false);
    }
  }

  if (perfiles.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-2xl mx-auto space-y-4">
        <Building2 className="w-10 h-10 text-slate-400 mx-auto" />
        <h1 className="text-xl font-bold text-slate-900">
          Configura tu primer perfil institucional
        </h1>
        <p className="text-sm text-slate-600 leading-relaxed">
          Para adaptar el Análisis de Tarea Segura a tu institución contratante, empresa ejecutora, sector industrial y firmantes frecuentes, crea o carga una plantilla en Ajustes.
        </p>
        <button
          type="button"
          onClick={onGoToSettings}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-700 text-white text-sm font-medium hover:bg-emerald-800 transition-colors"
        >
          Ir a Ajustes y Perfiles
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    );
  }

  const pasosMeta = [
    { num: 1 as const, titulo: 'Perfil Institucional' },
    { num: 2 as const, titulo: 'Actividad y Ubicación' },
    { num: 3 as const, titulo: 'Recursos y Firmantes' },
    { num: 4 as const, titulo: 'Memoria RAG y Generación' },
  ];

  const totalPreviewRows = Math.max(equipoDesarrollo.length, revisadoPorLista.length, 1);

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Nuevo Análisis de Tarea Segura (ATS)
          </h1>
          <p className="text-sm text-slate-600">
            Completa los 4 pasos guiados para estructurar los riesgos y controles conforme a la Ley No. 618 y Decreto No. 96-2007.
          </p>
        </div>
        {perfilActivo && (
          <div className="text-xs text-slate-600 text-left sm:text-right">
            <div className="font-semibold text-slate-900">{perfilActivo.institucionCliente}</div>
            <div>
              {perfilActivo.sectorIndustria} · <span className="font-mono">{perfilActivo.codigoFormato}</span>
            </div>
          </div>
        )}
      </div>

      {/* Stepper horizontal */}
      <nav aria-label="Progreso del formulario ATS" className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {pasosMeta.map((item) => {
          const activo = paso === item.num;
          const completado = paso > item.num;
          return (
            <button
              key={item.num}
              type="button"
              onClick={() => {
                if (item.num <= paso) setPaso(item.num);
              }}
              className={`text-left px-4 py-3 rounded-xl border transition-colors flex items-center gap-3 ${
                activo
                  ? 'bg-slate-900 border-slate-900 text-white'
                  : completado
                    ? 'bg-white border-emerald-600 text-slate-900 hover:bg-emerald-50/40'
                    : 'bg-white border-slate-200 text-slate-500'
              }`}
            >
              <span
                className={`w-6 h-6 rounded-md text-xs font-mono tabular-nums flex items-center justify-center shrink-0 ${
                  activo
                    ? 'bg-white/15 text-white'
                    : completado
                      ? 'bg-emerald-700 text-white'
                      : 'bg-slate-100 text-slate-600'
                }`}
              >
                {completado ? <Check className="w-3.5 h-3.5" /> : item.num}
              </span>
              <span className="text-xs font-medium truncate">{item.titulo}</span>
            </button>
          );
        })}
      </nav>

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2.5 p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Contenido del paso activo */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
        {paso === 1 && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  1. Selecciona el Perfil Institucional Activo
                </h2>
                <p className="text-sm text-slate-600">
                  Determina el encabezado del documento, el sector MITRAB y la lista de firmantes disponibles.
                </p>
              </div>
              <button
                type="button"
                onClick={onGoToSettings}
                className="text-sm font-medium text-emerald-700 hover:text-emerald-800 whitespace-nowrap shrink-0"
              >
                Administrar perfiles
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {perfiles.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleSwitchPerfil(p.id)}
                  className={`text-left p-5 rounded-xl border transition-colors space-y-2 ${
                    p.esActivo
                      ? 'border-emerald-600 bg-emerald-50/30'
                      : 'border-slate-200 bg-white hover:border-slate-400'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-500">
                      {p.sectorIndustria} · <span className="font-mono">{p.codigoFormato}</span>
                    </span>
                    {p.esActivo && (
                      <span className="text-xs font-semibold text-emerald-700 inline-flex items-center gap-1">
                        <Check className="w-3.5 h-3.5" />
                        Activo
                      </span>
                    )}
                  </div>
                  <div className="text-base font-semibold text-slate-900">{p.nombrePerfil}</div>
                  <div className="text-xs text-slate-600">
                    Cliente: {p.institucionCliente} · Ejecuta: {p.empresaEjecutora} · Supervisa: {p.supervision}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {paso === 2 && (
          <div className="space-y-6">
            <div className="border-b border-slate-100 pb-4">
              <h2 className="text-lg font-semibold text-slate-900">
                2. Descripción Técnica de la Actividad y Entorno
              </h2>
              <p className="text-sm text-slate-600">
                Detalla la tarea operativa, tramos, profundidad o altura para aplicar la jerarquía de controles de la Ley 618.
              </p>
            </div>

            <div className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                <div className="md:col-span-2 space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700">
                    Nombre del proyecto (Encabezado oficial del ATS)
                  </label>
                  <input
                    type="text"
                    maxLength={300}
                    value={nombreProyecto || perfilActivo?.nombreProyectoDefault || ''}
                    onChange={(e) => setNombreProyecto(e.target.value)}
                    placeholder="Ej. Construcción de Tramos Colectores Principales hacia la nueva PTAR"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700">
                    Estado de emisión del formato
                  </label>
                  <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setEsRevision(false)}
                      className={`py-2 text-xs font-medium rounded-md transition-colors ${
                        !esRevision
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      ☑ Nuevo
                    </button>
                    <button
                      type="button"
                      onClick={() => setEsRevision(true)}
                      className={`py-2 text-xs font-medium rounded-md transition-colors ${
                        esRevision
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      ☑ Revisado
                    </button>
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700">
                  Descripción de la actividad principal *
                </label>
                <textarea
                  rows={3}
                  maxLength={300}
                  value={actividad}
                  onChange={(e) => setActividad(e.target.value)}
                  placeholder="Ej. Excavación de zanja para instalación de tubería PVC de 8 pulgadas, relleno y compactación manual/mecánica."
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700">
                    Municipio y ubicación exacta *
                  </label>
                  <input
                    type="text"
                    maxLength={160}
                    value={municipio}
                    onChange={(e) => setMunicipio(e.target.value)}
                    placeholder="Ej. Distrito IV, Managua / León / Matagalpa"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700">
                    Tramos, estaciones o área específica
                  </label>
                  <input
                    type="text"
                    maxLength={200}
                    value={tramos}
                    onChange={(e) => setTramos(e.target.value)}
                    placeholder="Ej. Estación 0+000 a 0+140, Pozo PV-12 a PV-15"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700">
                    Profundidad de excavación, altura o nivel de tensión
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={profundidad}
                    onChange={(e) => setProfundidad(e.target.value)}
                    placeholder="Ej. 2.10 m de profundidad / 6.0 m de altura / Línea 13.8 kV"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                  <p className="text-xs text-slate-500">
                    Excavaciones &ge; 1.20 m exigen entibado y acopio a 0.80 m; alturas &ge; 1.80 m exigen arnés y línea de vida.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700">
                    Horario de jornada
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={horario}
                    onChange={(e) => setHorario(e.target.value)}
                    placeholder="Ej. 07:00 a.m. - 04:00 p.m."
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700">
                    Fecha de inicio
                  </label>
                  <input
                    type="date"
                    value={fechaInicio}
                    onChange={(e) => setFechaInicio(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700">
                    Fecha de finalización
                  </label>
                  <input
                    type="date"
                    value={fechaFin}
                    onChange={(e) => setFechaFin(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {paso === 3 && (
          <div className="space-y-8">
            <div className="border-b border-slate-100 pb-4">
              <h2 className="text-lg font-semibold text-slate-900">
                3. Personal en Campo, Maquinaria y Firmantes
              </h2>
              <p className="text-sm text-slate-600">
                Agrega el recurso humano, los equipos involucrados y selecciona con un clic los firmantes frecuentes para la tabla de 4 columnas.
              </p>
            </div>

            {/* Personal en campo */}
            <div className="space-y-3">
              <label className="block text-xs font-medium text-slate-700">Personal en campo</label>
              <div className="flex flex-wrap gap-2">
                {SUGERENCIAS_PERSONAL_POR_SECTOR[sectorActual].map((sug) => {
                  const selected = personalCampo.includes(sug);
                  return (
                    <button
                      key={sug}
                      type="button"
                      onClick={() => toggleSuggestedItem(sug, personalCampo, setPersonalCampo)}
                      className={`px-3 py-1.5 text-xs rounded-lg border transition-colors whitespace-nowrap ${
                        selected
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-400'
                      }`}
                    >
                      {selected ? `✓ ${sug}` : `+ ${sug}`}
                    </button>
                  );
                })}
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={200}
                  value={nuevoPersonal}
                  onChange={(e) => setNuevoPersonal(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addItem(nuevoPersonal, personalCampo, setPersonalCampo, () =>
                        setNuevoPersonal('')
                      );
                    }
                  }}
                  placeholder="Agregar otro rol o cuadrilla (ej. 2 Topógrafos)"
                  className="flex-1 px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                />
                <button
                  type="button"
                  onClick={() =>
                    addItem(nuevoPersonal, personalCampo, setPersonalCampo, () =>
                      setNuevoPersonal('')
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-800 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  Agregar
                </button>
              </div>

              {personalCampo.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {personalCampo.map((p) => (
                    <span
                      key={p}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs bg-emerald-50 text-emerald-900 border border-emerald-200 rounded-md"
                    >
                      <span>{p}</span>
                      <button
                        type="button"
                        onClick={() => setPersonalCampo(personalCampo.filter((x) => x !== p))}
                        aria-label={`Quitar ${p}`}
                        className="text-emerald-700 hover:text-emerald-950"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Equipos y maquinaria */}
            <div className="space-y-3 pt-4 border-t border-slate-100">
              <label className="block text-xs font-medium text-slate-700">
                Maquinaria, equipos y herramientas
              </label>
              <div className="flex flex-wrap gap-2">
                {SUGERENCIAS_EQUIPO_POR_SECTOR[sectorActual].map((sug) => {
                  const selected = equipos.includes(sug);
                  return (
                    <button
                      key={sug}
                      type="button"
                      onClick={() => toggleSuggestedItem(sug, equipos, setEquipos)}
                      className={`px-3 py-1.5 text-xs rounded-lg border transition-colors whitespace-nowrap ${
                        selected
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-400'
                      }`}
                    >
                      {selected ? `✓ ${sug}` : `+ ${sug}`}
                    </button>
                  );
                })}
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={200}
                  value={nuevoEquipo}
                  onChange={(e) => setNuevoEquipo(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addItem(nuevoEquipo, equipos, setEquipos, () => setNuevoEquipo(''));
                    }
                  }}
                  placeholder="Agregar otra maquinaria o herramienta"
                  className="flex-1 px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                />
                <button
                  type="button"
                  onClick={() =>
                    addItem(nuevoEquipo, equipos, setEquipos, () => setNuevoEquipo(''))
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-800 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  Agregar
                </button>
              </div>

              {equipos.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {equipos.map((eq) => (
                    <span
                      key={eq}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs bg-slate-100 text-slate-800 border border-slate-200 rounded-md"
                    >
                      <span>{eq}</span>
                      <button
                        type="button"
                        onClick={() => setEquipos(equipos.filter((x) => x !== eq))}
                        aria-label={`Quitar ${eq}`}
                        className="text-slate-500 hover:text-slate-900"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Selección de Firmantes en 1 clic */}
            <div className="space-y-5 pt-4 border-t border-slate-100">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Firmantes Frecuentes (Selección con un clic)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Haz clic sobre los registros precargados en Ajustes para incluirlos automáticamente en la tabla de 4 columnas.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={seleccionarTodosLosFirmantesDelPerfil}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors whitespace-nowrap shrink-0"
                >
                  <Users className="w-3.5 h-3.5" />
                  Seleccionar todos los del perfil
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Columna Equipo de desarrollo */}
                <div className="space-y-3">
                  <div className="text-xs font-semibold text-slate-800">
                    Equipo de desarrollo (Elaborado por)
                  </div>
                  <div className="space-y-2">
                    {firmantesElabora.map((f, idx) => {
                      const active = isFirmanteSelected(f, equipoDesarrollo);
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => toggleFirmanteFrecuente(f)}
                          className={`w-full text-left p-3 rounded-lg border transition-colors space-y-1 ${
                            active
                              ? 'border-emerald-600 bg-emerald-50/40'
                              : 'border-slate-200 bg-white hover:border-slate-400'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-slate-900">{f.nombre}</span>
                            {active && (
                              <span className="text-emerald-700 font-semibold inline-flex items-center gap-1">
                                <Check className="w-3.5 h-3.5" />
                                Incluido
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-700">{f.cargo}</div>
                          {f.responsabilidad && (
                            <div className="text-xs text-slate-500 leading-snug">
                              {f.responsabilidad}
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Agregar otro manual */}
                  <div className="flex gap-2 pt-1">
                    <input
                      type="text"
                      maxLength={120}
                      value={nuevoDevNombre}
                      onChange={(e) => setNuevoDevNombre(e.target.value)}
                      placeholder="Otro nombre"
                      className="flex-1 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                    />
                    <input
                      type="text"
                      maxLength={160}
                      value={nuevoDevCargo}
                      onChange={(e) => setNuevoDevCargo(e.target.value)}
                      placeholder="Posición / Título"
                      className="flex-1 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                    />
                    <button
                      type="button"
                      onClick={() => addCustomSigner('elaborado_por')}
                      className="px-3 py-1.5 text-xs font-medium bg-slate-100 text-slate-800 rounded-md hover:bg-slate-200 whitespace-nowrap"
                    >
                      + Añadir
                    </button>
                  </div>
                </div>

                {/* Columna Revisado Por */}
                <div className="space-y-3">
                  <div className="text-xs font-semibold text-slate-800">
                    Revisado Por (Supervisión)
                  </div>
                  <div className="space-y-2">
                    {firmantesRevisa.map((f, idx) => {
                      const active = isFirmanteSelected(f, revisadoPorLista);
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => toggleFirmanteFrecuente(f)}
                          className={`w-full text-left p-3 rounded-lg border transition-colors space-y-1 ${
                            active
                              ? 'border-emerald-600 bg-emerald-50/40'
                              : 'border-slate-200 bg-white hover:border-slate-400'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-slate-900">{f.nombre}</span>
                            {active && (
                              <span className="text-emerald-700 font-semibold inline-flex items-center gap-1">
                                <Check className="w-3.5 h-3.5" />
                                Incluido
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-700">{f.cargo}</div>
                          {f.responsabilidad && (
                            <div className="text-xs text-slate-500 leading-snug">
                              {f.responsabilidad}
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Agregar otro manual */}
                  <div className="flex gap-2 pt-1">
                    <input
                      type="text"
                      maxLength={120}
                      value={nuevoRevNombre}
                      onChange={(e) => setNuevoRevNombre(e.target.value)}
                      placeholder="Otro nombre"
                      className="flex-1 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                    />
                    <input
                      type="text"
                      maxLength={160}
                      value={nuevoRevCargo}
                      onChange={(e) => setNuevoRevCargo(e.target.value)}
                      placeholder="Posición / Título"
                      className="flex-1 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                    />
                    <button
                      type="button"
                      onClick={() => addCustomSigner('revisado_por')}
                      className="px-3 py-1.5 text-xs font-medium bg-slate-100 text-slate-800 rounded-md hover:bg-slate-200 whitespace-nowrap"
                    >
                      + Añadir
                    </button>
                  </div>
                </div>
              </div>

              {/* Previsualización instantánea de la tabla de 4 columnas */}
              <div className="space-y-2 pt-2">
                <div className="text-xs font-semibold text-slate-800">
                  Vista previa de tabla de firmantes (4 columnas)
                </div>
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-900 text-white">
                        <th className="px-3 py-2 font-semibold">Equipo de desarrollo</th>
                        <th className="px-3 py-2 font-semibold">Posición / Título</th>
                        <th className="px-3 py-2 font-semibold">Revisado Por</th>
                        <th className="px-3 py-2 font-semibold">Posición / Título</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {Array.from({ length: totalPreviewRows }).map((_, idx) => {
                        const dev = equipoDesarrollo[idx];
                        const rev = revisadoPorLista[idx];
                        return (
                          <tr key={idx} className="bg-white">
                            <td className="px-3 py-2 font-medium text-slate-900">
                              <div className="flex items-center justify-between gap-2">
                                <span>{dev?.nombre || '—'}</span>
                                {dev && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setEquipoDesarrollo((prev) =>
                                        prev.filter((_, i) => i !== idx)
                                      )
                                    }
                                    aria-label="Quitar de equipo de desarrollo"
                                    className="text-slate-400 hover:text-red-600"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                            <td className="px-3 py-2 text-slate-700 border-r border-slate-200">
                              {dev?.cargo || '—'}
                            </td>
                            <td className="px-3 py-2 font-medium text-slate-900">
                              <div className="flex items-center justify-between gap-2">
                                <span>{rev?.nombre || '—'}</span>
                                {rev && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setRevisadoPorLista((prev) =>
                                        prev.filter((_, i) => i !== idx)
                                      )
                                    }
                                    aria-label="Quitar de revisado por"
                                    className="text-slate-400 hover:text-red-600"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                            <td className="px-3 py-2 text-slate-700">{rev?.cargo || '—'}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}

        {paso === 4 && (
          <div className="space-y-6">
            <div className="border-b border-slate-100 pb-4">
              <h2 className="text-lg font-semibold text-slate-900">
                4. Memoria Técnica (RAG en Firestore) y Generación Ley 618
              </h2>
              <p className="text-sm text-slate-600">
                El sistema consulta tu historial en Firestore del sector{' '}
                <strong className="text-slate-900">{sectorActual}</strong> para mantener coherencia técnica y reutilizar controles probados.
              </p>
            </div>

            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                <Database className="w-4 h-4 text-emerald-700" />
                <span>Antecedentes encontrados en Firestore ({antecedentesSector.length})</span>
              </div>

              {antecedentesSector.length === 0 ? (
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 text-xs text-slate-600">
                  Aún no tienes ATS previos guardados para el sector {sectorActual}. Al guardar o aprobar este documento, quedará disponible como memoria técnica para futuras obras.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {antecedentesSector.map((ant) => {
                    const checked = ragSeleccionados.includes(ant.id);
                    return (
                      <label
                        key={ant.id}
                        className={`flex items-start gap-3 p-3.5 rounded-lg border cursor-pointer transition-colors ${
                          checked ? 'border-emerald-600 bg-emerald-50/30' : 'border-slate-200 bg-white'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleRagId(ant.id)}
                          className="mt-0.5 w-4 h-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
                        />
                        <div className="space-y-1 text-xs">
                          <div className="font-semibold text-slate-900">{ant.tipoActividad}</div>
                          <div className="text-slate-500">
                            {ant.estado === 'aprobado' ? 'Aprobado' : 'Borrador'} · {ant.matriz_ats.length} pasos · {ant.datos_generales?.ubicacion_municipio}
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700">
                Condiciones especiales del sitio u observaciones adicionales (opcional)
              </label>
              <textarea
                rows={2}
                maxLength={400}
                value={observaciones}
                onChange={(e) => setObservaciones(e.target.value)}
                placeholder="Ej. Tráfico pesado en hora pico, presencia de red de agua potable existente, terreno arcilloso húmedo o trabajo nocturno."
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
              />
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2 text-xs text-slate-700">
              <div className="font-semibold text-slate-900">Resumen antes de generar</div>
              <div>
                <span className="text-slate-500">Perfil:</span> {perfilActivo?.nombrePerfil} ({perfilActivo?.institucionCliente})
              </div>
              <div>
                <span className="text-slate-500">Actividad:</span> {actividad || '—'}
              </div>
              <div>
                <span className="text-slate-500">Firmantes seleccionados:</span>{' '}
                {equipoDesarrollo.length} en Equipo de desarrollo · {revisadoPorLista.length} en Revisado Por
              </div>
            </div>
          </div>
        )}

        {/* Navegación inferior del wizard */}
        <div className="flex items-center justify-between pt-4 border-t border-slate-200">
          <button
            type="button"
            onClick={() => setPaso((prev) => (prev > 1 ? ((prev - 1) as 1 | 2 | 3 | 4) : 1))}
            disabled={paso === 1 || generating}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 transition-colors whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" />
            Anterior
          </button>

          {paso < 4 ? (
            <button
              type="button"
              onClick={() => irAPaso((paso + 1) as 1 | 2 | 3 | 4)}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              Siguiente paso
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleGenerarATS}
              disabled={generating}
              className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              {generating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Generando ATS con Ley 618...
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  Generar ATS ahora
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
