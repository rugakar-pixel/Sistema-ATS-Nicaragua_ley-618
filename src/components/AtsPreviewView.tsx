import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Copy,
  Download,
  FileJson,
  FileText,
  Lock,
  Plus,
  Save,
  Trash2,
  CopyPlus,
} from 'lucide-react';
import { formatAtsDocumentCode } from '../lib/documentCode';
import { descargarDocxATS, descargarJsonATS } from '../lib/exportDocx';
import { actualizarBorradorATS, actualizarYAprobarATS, guardarNuevoATS } from '../lib/firestoreService';
import { sanitizeAtsDocumento } from '../lib/validators';
import { ConfirmDialog } from './ConfirmDialog';
import type {
  AtsDocumentoStructurado,
  EstadoATS,
  FilaMatrizATS,
  FirmantePair,
  PerfilInstitucional,
  SectorIndustria,
} from '../types/ats';

interface AtsPreviewViewProps {
  uid: string;
  documento: AtsDocumentoStructurado | null;
  registroId: string | null;
  estado: EstadoATS;
  perfilId: string | null;
  sectorIndustria: SectorIndustria;
  perfiles: PerfilInstitucional[];
  onChangeDocumento: (next: AtsDocumentoStructurado) => void;
  onSavedRecord: (id: string, estado: EstadoATS) => void;
  onDuplicateAsDraft: () => void;
  onGoToGenerate: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function AtsPreviewView({
  uid,
  documento,
  registroId,
  estado,
  perfilId,
  sectorIndustria,
  perfiles,
  onChangeDocumento,
  onSavedRecord,
  onDuplicateAsDraft,
  onGoToGenerate,
  onNotify,
}: AtsPreviewViewProps) {
  const [saving, setSaving] = useState(false);
  const [approving, setApproving] = useState(false);
  const [confirmApproveOpen, setConfirmApproveOpen] = useState(false);
  const [exportingDocx, setExportingDocx] = useState(false);
  const [showJsonPanel, setShowJsonPanel] = useState(false);

  if (!documento) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-2xl mx-auto space-y-4">
        <FileText className="w-10 h-10 text-slate-400 mx-auto" />
        <h1 className="text-xl font-bold text-slate-900">
          No hay un ATS abierto en la vista previa
        </h1>
        <p className="text-sm text-slate-600">
          Genera un nuevo Análisis de Tarea Segura desde el asistente guiado o abre un registro desde el historial.
        </p>
        <button
          type="button"
          onClick={onGoToGenerate}
          className="px-5 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors"
        >
          Generar nuevo ATS
        </button>
      </div>
    );
  }

  const soloLectura = estado === 'aprobado';
  const perfilAsociado =
    (perfilId ? perfiles.find((p) => p.id === perfilId) : undefined) ??
    perfiles.find((p) => p.esActivo) ??
    perfiles[0];
  const targetPerfilId = perfilAsociado?.id ?? '';
  const codigoMostrado = formatAtsDocumentCode(
    documento.configuracion_institucional.codigo_formato,
    estado
  );

  const equipoDesarrollo: FirmantePair[] =
    documento.firmantes.equipo_desarrollo && documento.firmantes.equipo_desarrollo.length > 0
      ? documento.firmantes.equipo_desarrollo
      : [documento.firmantes.elaborado_por];

  const revisadoLista: FirmantePair[] =
    documento.firmantes.revisado_por_lista && documento.firmantes.revisado_por_lista.length > 0
      ? documento.firmantes.revisado_por_lista
      : [documento.firmantes.revisado_por];

  const totalFirmanteRows = Math.max(equipoDesarrollo.length, revisadoLista.length, 1);

  function updateField<K extends keyof AtsDocumentoStructurado>(
    key: K,
    value: AtsDocumentoStructurado[K]
  ) {
    if (soloLectura || !documento) return;
    onChangeDocumento({ ...documento, [key]: value });
  }

  function updateFirmanteRow(
    side: 'equipo_desarrollo' | 'revisado_por_lista',
    index: number,
    patch: Partial<FirmantePair>
  ) {
    if (soloLectura || !documento) return;
    const baseList = side === 'equipo_desarrollo' ? [...equipoDesarrollo] : [...revisadoLista];
    while (baseList.length <= index) {
      baseList.push({ nombre: '', cargo: '', responsabilidad: '' });
    }
    baseList[index] = { ...baseList[index], ...patch };

    const nextEquipo = side === 'equipo_desarrollo' ? baseList : equipoDesarrollo;
    const nextRevisado = side === 'revisado_por_lista' ? baseList : revisadoLista;

    updateField('firmantes', {
      elaborado_por: nextEquipo[0] ?? documento.firmantes.elaborado_por,
      revisado_por: nextRevisado[0] ?? documento.firmantes.revisado_por,
      equipo_desarrollo: nextEquipo,
      revisado_por_lista: nextRevisado,
    });
  }

  function addFirmanteRow() {
    if (soloLectura || !documento) return;
    if (totalFirmanteRows >= 10) return;
    const nextEquipo = [...equipoDesarrollo, { nombre: '', cargo: '', responsabilidad: '' }];
    const nextRevisado = [...revisadoLista, { nombre: '', cargo: '', responsabilidad: '' }];
    updateField('firmantes', {
      elaborado_por: nextEquipo[0] ?? documento.firmantes.elaborado_por,
      revisado_por: nextRevisado[0] ?? documento.firmantes.revisado_por,
      equipo_desarrollo: nextEquipo,
      revisado_por_lista: nextRevisado,
    });
  }

  function removeFirmanteRow(index: number) {
    if (soloLectura || !documento || totalFirmanteRows <= 1) return;
    const nextEquipo = equipoDesarrollo.filter((_, i) => i !== index);
    const nextRevisado = revisadoLista.filter((_, i) => i !== index);
    updateField('firmantes', {
      elaborado_por: nextEquipo[0] ?? { nombre: 'Por asignar', cargo: 'Responsable SST' },
      revisado_por: nextRevisado[0] ?? { nombre: 'Por asignar', cargo: 'Supervisor' },
      equipo_desarrollo: nextEquipo.length > 0 ? nextEquipo : [{ nombre: '', cargo: '' }],
      revisado_por_lista: nextRevisado.length > 0 ? nextRevisado : [{ nombre: '', cargo: '' }],
    });
  }

  function updateMatrizRow(index: number, patch: Partial<FilaMatrizATS>) {
    if (soloLectura || !documento) return;
    const next = documento.matriz_ats.map((row, idx) =>
      idx === index ? { ...row, ...patch } : row
    );
    updateField('matriz_ats', next);
  }

  function addMatrizRow() {
    if (soloLectura || !documento) return;
    if (documento.matriz_ats.length >= 15) {
      onNotify('Se admite un máximo de 15 pasos en la matriz ATS.', 'error');
      return;
    }
    const next: FilaMatrizATS[] = [
      ...documento.matriz_ats,
      {
        paso_numero: documento.matriz_ats.length + 1,
        paso_tarea: 'Nuevo paso operativo',
        peligro_potencial: 'Describir peligro y riesgo asociado',
        acciones_criticas: 'Especificar control de ingeniería, administrativo y EPP',
      },
    ];
    updateField('matriz_ats', next);
  }

  function removeMatrizRow(index: number) {
    if (soloLectura || !documento) return;
    if (documento.matriz_ats.length <= 1) {
      onNotify('La matriz debe mantener al menos 1 paso.', 'error');
      return;
    }
    const next = documento.matriz_ats
      .filter((_, idx) => idx !== index)
      .map((row, idx) => ({ ...row, paso_numero: idx + 1 }));
    updateField('matriz_ats', next);
  }

  function moveMatrizRow(index: number, direction: -1 | 1) {
    if (soloLectura || !documento) return;
    const target = index + direction;
    if (target < 0 || target >= documento.matriz_ats.length) return;
    const copy = [...documento.matriz_ats];
    const temp = copy[index];
    copy[index] = copy[target];
    copy[target] = temp;
    const renumbered = copy.map((row, idx) => ({ ...row, paso_numero: idx + 1 }));
    updateField('matriz_ats', renumbered);
  }

  function updateStringList(
    items: string[],
    index: number,
    value: string,
    setter: (next: string[]) => void
  ) {
    if (soloLectura) return;
    const next = items.map((item, idx) => (idx === index ? value : item));
    setter(next);
  }

  function addStringListItem(items: string[], setter: (next: string[]) => void) {
    if (soloLectura || items.length >= 20) return;
    setter([...items, 'Nuevo control o elemento']);
  }

  function removeStringListItem(
    items: string[],
    index: number,
    setter: (next: string[]) => void
  ) {
    if (soloLectura) return;
    setter(items.filter((_, idx) => idx !== index));
  }

  function distributeEppColumns(items: string[]): { item: string; index: number }[][] {
    const cols: { item: string; index: number }[][] = [[], [], [], []];
    const total = items.length;
    if (total === 0) return cols;

    const base = Math.floor(total / 4);
    const extra = total % 4;
    let offset = 0;

    for (let c = 0; c < 4; c++) {
      const count = base + (c < extra ? 1 : 0);
      for (let i = 0; i < count; i++) {
        const idx = offset + i;
        cols[c].push({ item: items[idx], index: idx });
      }
      offset += count;
    }
    return cols;
  }

  async function handleGuardarBorrador(): Promise<string | null> {
    if (!documento) return null;
    if (!targetPerfilId) {
      onNotify('Se requiere un perfil institucional en Ajustes para guardar en Firestore.', 'error');
      return null;
    }
    setSaving(true);
    try {
      const sanitized = sanitizeAtsDocumento(documento);
      const clean: AtsDocumentoStructurado = {
        ...sanitized,
        configuracion_institucional: {
          ...sanitized.configuracion_institucional,
          codigo_formato: formatAtsDocumentCode(
            sanitized.configuracion_institucional.codigo_formato,
            'borrador'
          ),
        },
      };
      onChangeDocumento(clean);
      if (registroId) {
        await actualizarBorradorATS({
          atsId: registroId,
          sectorIndustria,
          tipoActividad: clean.datos_generales.actividad_principal,
          documento: clean,
        });
        onSavedRecord(registroId, 'borrador');
        onNotify('Borrador actualizado en Firestore.', 'success');
        return registroId;
      } else {
        const newId = await guardarNuevoATS({
          uid,
          perfilId: targetPerfilId,
          sectorIndustria,
          tipoActividad: clean.datos_generales.actividad_principal,
          documento: clean,
          estado: 'borrador',
        });
        onSavedRecord(newId, 'borrador');
        onNotify('ATS guardado en tu historial de Firestore.', 'success');
        return newId;
      }
    } catch {
      onNotify('Error al guardar el ATS en Firestore.', 'error');
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmAprobar() {
    if (!documento) return;
    if (!registroId && !targetPerfilId) {
      onNotify('Se requiere un perfil institucional en Ajustes para aprobar en Firestore.', 'error');
      return;
    }
    setApproving(true);
    try {
      const sanitized = sanitizeAtsDocumento(documento);
      const codigoAprobado = formatAtsDocumentCode(
        sanitized.configuracion_institucional.codigo_formato,
        'aprobado',
        new Date()
      );
      const clean: AtsDocumentoStructurado = {
        ...sanitized,
        configuracion_institucional: {
          ...sanitized.configuracion_institucional,
          codigo_formato: codigoAprobado,
        },
      };
      onChangeDocumento(clean);
      let targetId = registroId;
      if (!targetId) {
        targetId = await guardarNuevoATS({
          uid,
          perfilId: targetPerfilId,
          sectorIndustria,
          tipoActividad: clean.datos_generales.actividad_principal,
          documento: clean,
          estado: 'aprobado',
        });
      } else {
        await actualizarYAprobarATS({
          atsId: targetId,
          sectorIndustria,
          tipoActividad: clean.datos_generales.actividad_principal,
          documento: clean,
        });
      }
      onSavedRecord(targetId, 'aprobado');
      setConfirmApproveOpen(false);
      onNotify(
        `ATS aprobado (${codigoAprobado}) y bloqueado en Firestore (${clean.datos_generales.es_revision ? '☑ Revisado' : '☑ Nuevo'}).`,
        'success'
      );
    } catch {
      onNotify('No se pudo aprobar el ATS.', 'error');
    } finally {
      setApproving(false);
    }
  }

  function buildExportPayload(): AtsDocumentoStructurado {
    const clean = sanitizeAtsDocumento(documento!);
    return {
      ...clean,
      configuracion_institucional: {
        ...clean.configuracion_institucional,
        codigo_formato: formatAtsDocumentCode(
          clean.configuracion_institucional.codigo_formato,
          estado
        ),
      },
    };
  }

  async function handleCopyJson() {
    if (!documento) return;
    const clean = buildExportPayload();
    try {
      await navigator.clipboard.writeText(JSON.stringify(clean, null, 2));
      onNotify('JSON estructurado copiado al portapapeles.', 'success');
    } catch {
      onNotify('No se pudo copiar al portapapeles.', 'error');
    }
  }

  async function handleExportDocx() {
    if (!documento) return;
    setExportingDocx(true);
    try {
      const clean = buildExportPayload();
      await descargarDocxATS(clean, clean.configuracion_institucional.codigo_formato, {
        logoIzquierdo: perfilAsociado?.logoIzquierdo,
        logoDerecho: perfilAsociado?.logoDerecho,
        gerenciaPrograma: perfilAsociado?.gerenciaPrograma,
        nombreProyectoDefault: perfilAsociado?.nombreProyectoDefault,
      });
      onNotify('Documento Word (.docx) descargado con formato oficial.', 'success');
    } catch {
      onNotify('Error al generar el archivo Word (.docx).', 'error');
    } finally {
      setExportingDocx(false);
    }
  }

  const jsonPreview = JSON.stringify(buildExportPayload(), null, 2);

  return (
    <div className="space-y-6">
      {/* Barra superior de acciones */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 no-print">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span className="font-mono font-semibold text-slate-700">{codigoMostrado}</span>
            <span aria-hidden="true">·</span>
            <span>{documento.configuracion_institucional.sector_industria}</span>
            <span aria-hidden="true">·</span>
            {soloLectura ? (
              <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                <Lock className="w-3.5 h-3.5" />
                Aprobado y bloqueado
              </span>
            ) : (
              <span className="font-semibold text-amber-700">
                {registroId ? 'Borrador guardado (editable)' : 'Vista previa sin guardar'}
              </span>
            )}
          </div>
          <h1 className="text-lg font-bold text-slate-900">Vista Previa Editable del ATS</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {soloLectura ? (
            <button
              type="button"
              onClick={onDuplicateAsDraft}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap"
            >
              <CopyPlus className="w-4 h-4" />
              Crear nueva revisión
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={handleGuardarBorrador}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-60 whitespace-nowrap"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Guardando...' : registroId ? 'Guardar cambios' : 'Guardar borrador'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmApproveOpen(true)}
                disabled={saving || approving}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors disabled:opacity-60 whitespace-nowrap"
              >
                <CheckCircle2 className="w-4 h-4" />
                Aprobar ATS
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setShowJsonPanel((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <FileJson className="w-4 h-4" />
            {showJsonPanel ? 'Ocultar JSON' : 'Ver JSON'}
          </button>

          <button
            type="button"
            onClick={() => {
              const payload = buildExportPayload();
              descargarJsonATS(payload, payload.configuracion_institucional.codigo_formato);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            Exportar JSON
          </button>

          <button
            type="button"
            onClick={handleExportDocx}
            disabled={exportingDocx}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors disabled:opacity-60 whitespace-nowrap"
          >
            <FileText className="w-4 h-4" />
            {exportingDocx ? 'Generando...' : 'Exportar Word (.docx)'}
          </button>
        </div>
      </div>

      {/* Panel JSON inspeccionable */}
      {showJsonPanel && (
        <section className="bg-slate-900 text-slate-100 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono text-slate-300">
              Estructura JSON compatible con Firestore y docxtpl
            </span>
            <button
              type="button"
              onClick={handleCopyJson}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white/10 hover:bg-white/20 text-white rounded-md transition-colors"
            >
              <Copy className="w-3.5 h-3.5" />
              Copiar JSON
            </button>
          </div>
          <pre className="text-xs font-mono overflow-x-auto max-h-80 leading-relaxed text-emerald-200">
            {jsonPreview}
          </pre>
        </section>
      )}

      {/* Documento estructurado en tablas editables */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {/* Encabezado oficial replicado (Logos + Título + Franja verde oliva + Bloque Proyecto) */}
        <div className="px-6 pt-5 pb-4 border-b border-slate-200 space-y-3 bg-white">
          <div className="grid grid-cols-[22%_56%_22%] items-center gap-2">
            <div className="flex items-center justify-start min-h-[55px]">
              {perfilAsociado?.logoIzquierdo && (
                <img
                  src={perfilAsociado.logoIzquierdo}
                  alt="Logo institucional izquierdo"
                  className="max-w-[115px] max-h-[55px] w-auto h-auto object-contain"
                />
              )}
            </div>

            <div className="text-center space-y-1 px-2">
              <div className="text-sm font-bold text-black uppercase leading-snug">
                {documento.configuracion_institucional.institucion_cliente}
              </div>
              {(documento.configuracion_institucional.gerencia_programa ||
                perfilAsociado?.gerenciaPrograma) && (
                <div className="text-[11px] font-bold text-black uppercase whitespace-pre-line leading-tight">
                  {documento.configuracion_institucional.gerencia_programa ||
                    perfilAsociado?.gerenciaPrograma}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end min-h-[55px]">
              {perfilAsociado?.logoDerecho && (
                <img
                  src={perfilAsociado.logoDerecho}
                  alt="Logo institucional derecho"
                  className="max-w-[115px] max-h-[55px] w-auto h-auto object-contain"
                />
              )}
            </div>
          </div>

          <div className="w-full bg-[#A9D08E] border border-black py-1 px-3 text-center text-xs font-bold text-black uppercase tracking-wide">
            PLAN DE HIGIENE Y SEGURIDAD
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch pt-1">
            <div className="lg:col-span-8 space-y-1.5 text-xs">
              <div className="grid grid-cols-12 items-end gap-2">
                <span className="col-span-4 font-bold text-black">Nombre del Proyecto:</span>
                <span className="col-span-8 border-b border-black pb-0.5 font-bold text-black">
                  {documento.datos_generales.nombre_proyecto ||
                    perfilAsociado?.nombreProyectoDefault ||
                    '—'}
                </span>
              </div>
              <div className="grid grid-cols-12 items-end gap-2">
                <span className="col-span-4 font-bold text-black">Ubicación del Proyecto:</span>
                <span className="col-span-8 border-b border-black pb-0.5 font-bold text-black text-center">
                  {documento.datos_generales.ubicacion_municipio || '—'}
                </span>
              </div>
              <div className="grid grid-cols-12 items-end gap-2">
                <span className="col-span-4 font-bold text-black">Empresa Constructora:</span>
                <span className="col-span-8 border-b border-black pb-0.5 font-bold text-black text-center">
                  {documento.configuracion_institucional.empresa_ejecutora || '—'}
                </span>
              </div>
              <div className="grid grid-cols-12 items-end gap-2">
                <span className="col-span-4 font-bold text-black">Supervisión Externa:</span>
                <span className="col-span-8 border-b border-black pb-0.5 font-bold text-black text-center">
                  {documento.configuracion_institucional.supervision || '—'}
                </span>
              </div>
            </div>

            <div className="lg:col-span-4 bg-[#29ABE2] border border-black px-3 py-2.5 flex flex-col justify-center text-xs font-bold text-black">
              <div>{codigoMostrado}:</div>
              <div>Análisis de Tarea Segura (ATS)</div>
            </div>
          </div>

          {/* Tira de control replicada del formato Word (incluye ☑ Nuevo / ☑ Revisado) */}
          <div className="grid grid-cols-1 md:grid-cols-12 border border-black text-xs text-black">
            <div className="md:col-span-5 px-3 py-2 border-b md:border-b-0 md:border-r border-black">
              <div className="text-[11px]">Empresa / Localización (Municipio)</div>
              <div className="font-bold uppercase">
                {documento.configuracion_institucional.empresa_ejecutora} —{' '}
                {documento.datos_generales.ubicacion_municipio}
              </div>
            </div>
            <div className="md:col-span-4 px-3 py-2 border-b md:border-b-0 md:border-r border-black">
              <div>
                Fecha:{' '}
                {documento.datos_generales.fecha_inicio &&
                documento.datos_generales.fecha_fin &&
                documento.datos_generales.fecha_inicio !== documento.datos_generales.fecha_fin
                  ? `${documento.datos_generales.fecha_inicio} al ${documento.datos_generales.fecha_fin}`
                  : documento.datos_generales.fecha_inicio ||
                    documento.datos_generales.fecha_fin ||
                    'Por definir'}
              </div>
              {documento.datos_generales.horario_jornada && (
                <div>Jornada: {documento.datos_generales.horario_jornada}</div>
              )}
            </div>
            <div className="md:col-span-2 px-3 py-2 border-b md:border-b-0 md:border-r border-black flex flex-col justify-center font-medium">
              <div>{!documento.datos_generales.es_revision ? '☑ Nuevo' : '☐ Nuevo'}</div>
              <div>{documento.datos_generales.es_revision ? '☑ Revisado' : '☐ Revisado'}</div>
            </div>
            <div className="md:col-span-1 px-2 py-2 flex items-center justify-center text-center text-[11px]">
              Total páginas: (auto)
            </div>
          </div>
        </div>

        <div className="p-6 space-y-6">
          {/* Tabla 1: Configuración Institucional y Datos Generales */}
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse text-sm">
              <tbody>
                <tr className="border-b border-slate-200">
                  <th className="w-48 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-700 border-r border-slate-200">
                    Nombre del Proyecto
                  </th>
                  <td className="px-4 py-2">
                    <input
                      type="text"
                      disabled={soloLectura}
                      value={
                        documento.datos_generales.nombre_proyecto ||
                        perfilAsociado?.nombreProyectoDefault ||
                        ''
                      }
                      onChange={(e) =>
                        updateField('datos_generales', {
                          ...documento.datos_generales,
                          nombre_proyecto: e.target.value,
                        })
                      }
                      placeholder="Nombre del proyecto para el encabezado Word"
                      className="w-full text-sm text-slate-900 bg-transparent focus:outline-none disabled:text-slate-700"
                    />
                  </td>
                  <th className="w-40 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-700 border-x border-slate-200">
                    Estado del Formato
                  </th>
                  <td className="px-4 py-2">
                    <div className="inline-flex items-center gap-2 text-xs">
                      <button
                        type="button"
                        disabled={soloLectura}
                        onClick={() =>
                          updateField('datos_generales', {
                            ...documento.datos_generales,
                            es_revision: false,
                          })
                        }
                        className={`px-2.5 py-1 rounded border font-medium transition-colors ${
                          !documento.datos_generales.es_revision
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-600 border-slate-200'
                        }`}
                      >
                        {!documento.datos_generales.es_revision ? '☑ Nuevo' : '☐ Nuevo'}
                      </button>
                      <button
                        type="button"
                        disabled={soloLectura}
                        onClick={() =>
                          updateField('datos_generales', {
                            ...documento.datos_generales,
                            es_revision: true,
                          })
                        }
                        className={`px-2.5 py-1 rounded border font-medium transition-colors ${
                          documento.datos_generales.es_revision
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-600 border-slate-200'
                        }`}
                      >
                        {documento.datos_generales.es_revision ? '☑ Revisado' : '☐ Revisado'}
                      </button>
                    </div>
                  </td>
                </tr>
                <tr className="border-b border-slate-200">
                  <th className="w-48 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-700 border-r border-slate-200">
                    Empresa Ejecutora
                  </th>
                  <td className="px-4 py-2">
                    <input
                      type="text"
                      disabled={soloLectura}
                      value={documento.configuracion_institucional.empresa_ejecutora}
                      onChange={(e) =>
                        updateField('configuracion_institucional', {
                          ...documento.configuracion_institucional,
                          empresa_ejecutora: e.target.value,
                        })
                      }
                      className="w-full text-sm text-slate-900 bg-transparent focus:outline-none disabled:text-slate-700"
                    />
                  </td>
                  <th className="w-40 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-700 border-x border-slate-200">
                    Supervisión
                  </th>
                  <td className="px-4 py-2">
                    <input
                      type="text"
                      disabled={soloLectura}
                      value={documento.configuracion_institucional.supervision}
                      onChange={(e) =>
                        updateField('configuracion_institucional', {
                          ...documento.configuracion_institucional,
                          supervision: e.target.value,
                        })
                      }
                      className="w-full text-sm text-slate-900 bg-transparent focus:outline-none disabled:text-slate-700"
                    />
                  </td>
                </tr>
                <tr className="border-b border-slate-200">
                  <th className="bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-700 border-r border-slate-200">
                    Actividad Principal
                  </th>
                  <td colSpan={3} className="px-4 py-2">
                    <input
                      type="text"
                      disabled={soloLectura}
                      value={documento.datos_generales.actividad_principal}
                      onChange={(e) =>
                        updateField('datos_generales', {
                          ...documento.datos_generales,
                          actividad_principal: e.target.value,
                        })
                      }
                      className="w-full text-sm font-medium text-slate-900 bg-transparent focus:outline-none"
                    />
                  </td>
                </tr>
                <tr className="border-b border-slate-200">
                  <th className="bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-700 border-r border-slate-200">
                    Ubicación / Municipio
                  </th>
                  <td className="px-4 py-2">
                    <input
                      type="text"
                      disabled={soloLectura}
                      value={documento.datos_generales.ubicacion_municipio}
                      onChange={(e) =>
                        updateField('datos_generales', {
                          ...documento.datos_generales,
                          ubicacion_municipio: e.target.value,
                        })
                      }
                      className="w-full text-sm text-slate-900 bg-transparent focus:outline-none"
                    />
                  </td>
                  <th className="bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-700 border-x border-slate-200">
                    Tramos / Estaciones
                  </th>
                  <td className="px-4 py-2">
                    <input
                      type="text"
                      disabled={soloLectura}
                      value={documento.datos_generales.tramos_estaciones}
                      onChange={(e) =>
                        updateField('datos_generales', {
                          ...documento.datos_generales,
                          tramos_estaciones: e.target.value,
                        })
                      }
                      className="w-full text-sm text-slate-900 bg-transparent focus:outline-none"
                    />
                  </td>
                </tr>
                <tr>
                  <th className="bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-700 border-r border-slate-200">
                    Profundidad / Altura
                  </th>
                  <td className="px-4 py-2">
                    <input
                      type="text"
                      disabled={soloLectura}
                      value={documento.datos_generales.profundidad_altura}
                      onChange={(e) =>
                        updateField('datos_generales', {
                          ...documento.datos_generales,
                          profundidad_altura: e.target.value,
                        })
                      }
                      className="w-full text-sm text-slate-900 bg-transparent focus:outline-none"
                    />
                  </td>
                  <th className="bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-700 border-x border-slate-200">
                    Periodo y Horario
                  </th>
                  <td className="px-4 py-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <input
                        type="date"
                        disabled={soloLectura}
                        aria-label="Fecha de inicio"
                        value={documento.datos_generales.fecha_inicio}
                        onChange={(e) =>
                          updateField('datos_generales', {
                            ...documento.datos_generales,
                            fecha_inicio: e.target.value,
                          })
                        }
                        className="font-mono tabular-nums text-slate-900 bg-transparent border border-slate-200 rounded px-2 py-1 focus:outline-none focus:border-slate-500 disabled:border-transparent"
                      />
                      <span className="text-slate-500">al</span>
                      <input
                        type="date"
                        disabled={soloLectura}
                        aria-label="Fecha de finalización"
                        value={documento.datos_generales.fecha_fin}
                        onChange={(e) =>
                          updateField('datos_generales', {
                            ...documento.datos_generales,
                            fecha_fin: e.target.value,
                          })
                        }
                        className="font-mono tabular-nums text-slate-900 bg-transparent border border-slate-200 rounded px-2 py-1 focus:outline-none focus:border-slate-500 disabled:border-transparent"
                      />
                      <input
                        type="text"
                        disabled={soloLectura}
                        aria-label="Horario de jornada"
                        placeholder="07:00 a.m. - 04:00 p.m."
                        value={documento.datos_generales.horario_jornada}
                        onChange={(e) =>
                          updateField('datos_generales', {
                            ...documento.datos_generales,
                            horario_jornada: e.target.value,
                          })
                        }
                        className="flex-1 min-w-[140px] text-slate-900 bg-transparent border border-slate-200 rounded px-2 py-1 focus:outline-none focus:border-slate-500 disabled:border-transparent"
                      />
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Tabla 2: EPP distribuido equitativamente en 4 columnas */}
          <div className="border border-slate-300 rounded-lg overflow-hidden">
            <div className="bg-slate-50 px-4 py-2 border-b border-slate-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="text-center sm:text-left flex-1">
                <h2 className="text-xs font-bold text-slate-900 uppercase tracking-tight">
                  El mínimo requerimiento de Equipo de Protección Personal
                </h2>
                <p className="text-[11px] font-semibold text-slate-600 uppercase">
                  (Véase las acciones críticas para los requerimientos específicos para cada tarea)
                </p>
              </div>
              {!soloLectura && (
                <button
                  type="button"
                  onClick={() =>
                    addStringListItem(documento.epp_requerido, (next) =>
                      updateField('epp_requerido', next)
                    )
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800 shrink-0 self-end sm:self-center"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Agregar EPP
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
              {distributeEppColumns(documento.epp_requerido).map((colItems, colIdx) => (
                <div key={colIdx} className="px-3 py-2 space-y-1 min-h-[2.25rem]">
                  {colItems.map(({ item, index }) => (
                    <div key={index} className="flex items-start gap-1.5 group">
                      <span className="text-xs font-bold text-slate-900 leading-tight mt-0.5 select-none">
                        ✓
                      </span>
                      <input
                        type="text"
                        disabled={soloLectura}
                        value={item}
                        onChange={(e) =>
                          updateStringList(documento.epp_requerido, index, e.target.value, (next) =>
                            updateField('epp_requerido', next)
                          )
                        }
                        className="flex-1 min-w-0 text-xs text-slate-800 leading-snug bg-transparent focus:outline-none focus:bg-slate-50 rounded px-1 py-0.5"
                      />
                      {!soloLectura && (
                        <button
                          type="button"
                          onClick={() =>
                            removeStringListItem(documento.epp_requerido, index, (next) =>
                              updateField('epp_requerido', next)
                            )
                          }
                          aria-label="Eliminar EPP"
                          className="text-slate-300 hover:text-red-600 p-0.5 shrink-0"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>

          {/* Controles de Área (4 columnas unificadas en UPPERCASE igual que en Word) */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            {/* 1. SEÑALIZACIÓN PREVENTIVA */}
            <div className="border border-slate-300 rounded-lg overflow-hidden">
              <div className="bg-slate-50 px-3 py-2.5 border-b border-slate-300 flex items-center justify-between gap-2">
                <h2 className="text-[11px] font-bold text-slate-900 uppercase tracking-tight">
                  SEÑALIZACIÓN PREVENTIVA
                </h2>
                {!soloLectura && (
                  <button
                    type="button"
                    onClick={() =>
                      addStringListItem(
                        documento.controles_especificos_entorno.senalizacion_preventiva,
                        (next) =>
                          updateField('controles_especificos_entorno', {
                            ...documento.controles_especificos_entorno,
                            senalizacion_preventiva: next,
                          })
                      )
                    }
                    className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800 shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Agregar
                  </button>
                )}
              </div>
              <ul className="divide-y divide-slate-100">
                {documento.controles_especificos_entorno.senalizacion_preventiva.map((item, idx) => (
                  <li key={idx} className="px-3 py-2 flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-900 select-none">✓</span>
                    <input
                      type="text"
                      disabled={soloLectura}
                      value={item}
                      onChange={(e) =>
                        updateStringList(
                          documento.controles_especificos_entorno.senalizacion_preventiva,
                          idx,
                          e.target.value,
                          (next) =>
                            updateField('controles_especificos_entorno', {
                              ...documento.controles_especificos_entorno,
                              senalizacion_preventiva: next,
                            })
                        )
                      }
                      className="flex-1 min-w-0 text-xs text-slate-800 bg-transparent focus:outline-none focus:bg-slate-50 rounded px-1 py-0.5"
                    />
                    {!soloLectura && (
                      <button
                        type="button"
                        onClick={() =>
                          removeStringListItem(
                            documento.controles_especificos_entorno.senalizacion_preventiva,
                            idx,
                            (next) =>
                              updateField('controles_especificos_entorno', {
                                ...documento.controles_especificos_entorno,
                                senalizacion_preventiva: next,
                              })
                          )
                        }
                        aria-label="Eliminar señalización"
                        className="text-slate-400 hover:text-red-600 p-1 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>

            {/* 2. TIPOS DE ADEME */}
            <div className="border border-slate-300 rounded-lg overflow-hidden">
              <div className="bg-slate-50 px-3 py-2.5 border-b border-slate-300 flex items-center justify-between gap-2">
                <h2 className="text-[11px] font-bold text-slate-900 uppercase tracking-tight">
                  TIPOS DE ADEME
                </h2>
                {!soloLectura && (
                  <button
                    type="button"
                    onClick={() =>
                      addStringListItem(
                        documento.controles_especificos_entorno.controles_ingenieria_adicionales,
                        (next) =>
                          updateField('controles_especificos_entorno', {
                            ...documento.controles_especificos_entorno,
                            controles_ingenieria_adicionales: next,
                          })
                      )
                    }
                    className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800 shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Agregar
                  </button>
                )}
              </div>
              <ul className="divide-y divide-slate-100">
                {documento.controles_especificos_entorno.controles_ingenieria_adicionales.map(
                  (item, idx) => (
                    <li key={idx} className="px-3 py-2 flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-900 select-none">✓</span>
                      <input
                        type="text"
                        disabled={soloLectura}
                        value={item}
                        onChange={(e) =>
                          updateStringList(
                            documento.controles_especificos_entorno.controles_ingenieria_adicionales,
                            idx,
                            e.target.value,
                            (next) =>
                              updateField('controles_especificos_entorno', {
                                ...documento.controles_especificos_entorno,
                                controles_ingenieria_adicionales: next,
                              })
                          )
                        }
                        className="flex-1 min-w-0 text-xs text-slate-800 bg-transparent focus:outline-none focus:bg-slate-50 rounded px-1 py-0.5"
                      />
                      {!soloLectura && (
                        <button
                          type="button"
                          onClick={() =>
                            removeStringListItem(
                              documento.controles_especificos_entorno
                                .controles_ingenieria_adicionales,
                              idx,
                              (next) =>
                                updateField('controles_especificos_entorno', {
                                  ...documento.controles_especificos_entorno,
                                  controles_ingenieria_adicionales: next,
                                })
                            )
                          }
                          aria-label="Eliminar control de ingeniería"
                          className="text-slate-400 hover:text-red-600 p-1 shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </li>
                  )
                )}
              </ul>
            </div>

            {/* 3. LIMPIEZA AL FINALIZAR LAS OBRAS */}
            <div className="border border-slate-300 rounded-lg overflow-hidden">
              <div className="bg-slate-50 px-3 py-2.5 border-b border-slate-300 flex items-center justify-between gap-2">
                <h2 className="text-[11px] font-bold text-slate-900 uppercase tracking-tight">
                  LIMPIEZA AL FINALIZAR LAS OBRAS
                </h2>
                {!soloLectura && (
                  <button
                    type="button"
                    onClick={() =>
                      addStringListItem(
                        documento.controles_especificos_entorno.plan_limpieza_y_cierre,
                        (next) =>
                          updateField('controles_especificos_entorno', {
                            ...documento.controles_especificos_entorno,
                            plan_limpieza_y_cierre: next,
                          })
                      )
                    }
                    className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800 shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Agregar
                  </button>
                )}
              </div>
              <ul className="divide-y divide-slate-100">
                {documento.controles_especificos_entorno.plan_limpieza_y_cierre.map((item, idx) => (
                  <li key={idx} className="px-3 py-2 flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-900 select-none">✓</span>
                    <input
                      type="text"
                      disabled={soloLectura}
                      value={item}
                      onChange={(e) =>
                        updateStringList(
                          documento.controles_especificos_entorno.plan_limpieza_y_cierre,
                          idx,
                          e.target.value,
                          (next) =>
                            updateField('controles_especificos_entorno', {
                              ...documento.controles_especificos_entorno,
                              plan_limpieza_y_cierre: next,
                            })
                        )
                      }
                      className="flex-1 min-w-0 text-xs text-slate-800 bg-transparent focus:outline-none focus:bg-slate-50 rounded px-1 py-0.5"
                    />
                    {!soloLectura && (
                      <button
                        type="button"
                        onClick={() =>
                          removeStringListItem(
                            documento.controles_especificos_entorno.plan_limpieza_y_cierre,
                            idx,
                            (next) =>
                              updateField('controles_especificos_entorno', {
                                ...documento.controles_especificos_entorno,
                                plan_limpieza_y_cierre: next,
                              })
                          )
                        }
                        aria-label="Eliminar acción de cierre"
                        className="text-slate-400 hover:text-red-600 p-1 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>

            {/* 4. EQUIPOS EN EL ÁREA */}
            <div className="border border-slate-300 rounded-lg overflow-hidden">
              <div className="bg-slate-50 px-3 py-2.5 border-b border-slate-300 flex items-center justify-between gap-2">
                <h2 className="text-[11px] font-bold text-slate-900 uppercase tracking-tight">
                  EQUIPOS EN EL ÁREA
                </h2>
                {!soloLectura && (
                  <button
                    type="button"
                    onClick={() =>
                      addStringListItem(
                        documento.controles_especificos_entorno.equipos_y_recursos_area,
                        (next) =>
                          updateField('controles_especificos_entorno', {
                            ...documento.controles_especificos_entorno,
                            equipos_y_recursos_area: next,
                          })
                      )
                    }
                    className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800 shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Agregar
                  </button>
                )}
              </div>
              <ul className="divide-y divide-slate-100">
                {documento.controles_especificos_entorno.equipos_y_recursos_area.map((item, idx) => (
                  <li key={idx} className="px-3 py-2 flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-900 select-none">✓</span>
                    <input
                      type="text"
                      disabled={soloLectura}
                      value={item}
                      onChange={(e) =>
                        updateStringList(
                          documento.controles_especificos_entorno.equipos_y_recursos_area,
                          idx,
                          e.target.value,
                          (next) =>
                            updateField('controles_especificos_entorno', {
                              ...documento.controles_especificos_entorno,
                              equipos_y_recursos_area: next,
                            })
                        )
                      }
                      className="flex-1 min-w-0 text-xs text-slate-800 bg-transparent focus:outline-none focus:bg-slate-50 rounded px-1 py-0.5"
                    />
                    {!soloLectura && (
                      <button
                        type="button"
                        onClick={() =>
                          removeStringListItem(
                            documento.controles_especificos_entorno.equipos_y_recursos_area,
                            idx,
                            (next) =>
                              updateField('controles_especificos_entorno', {
                                ...documento.controles_especificos_entorno,
                                equipos_y_recursos_area: next,
                              })
                          )
                        }
                        aria-label="Eliminar equipo en el área"
                        className="text-slate-400 hover:text-red-600 p-1 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Tabla Principal: Matriz ATS */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">
                Matriz Cronológica de Análisis de Tarea Segura ({documento.matriz_ats.length} pasos)
              </h2>
              {!soloLectura && (
                <button
                  type="button"
                  onClick={addMatrizRow}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Agregar paso
                </button>
              )}
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-900 text-white text-xs">
                    <th className="px-3 py-3 font-semibold w-14 text-center">Paso</th>
                    <th className="px-4 py-3 font-semibold w-1/4">Etapa de la Tarea</th>
                    <th className="px-4 py-3 font-semibold w-1/4">Peligro y Riesgo Potencial</th>
                    <th className="px-4 py-3 font-semibold">
                      Acciones Críticas y Controles (Jerarquía Ley 618)
                    </th>
                    {!soloLectura && <th className="px-3 py-3 font-semibold w-24 text-center">Orden</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {documento.matriz_ats.map((fila, idx) => (
                    <tr key={idx} className="align-top hover:bg-slate-50/70">
                      <td className="px-3 py-3 text-center font-mono tabular-nums font-semibold text-slate-700 border-r border-slate-100">
                        {fila.paso_numero}
                      </td>
                      <td className="px-3 py-2 border-r border-slate-100">
                        <textarea
                          rows={4}
                          disabled={soloLectura}
                          value={fila.paso_tarea}
                          onChange={(e) => updateMatrizRow(idx, { paso_tarea: e.target.value })}
                          className="w-full bg-transparent text-xs font-medium text-slate-900 leading-relaxed focus:outline-none focus:bg-white rounded p-1 resize-y"
                        />
                      </td>
                      <td className="px-3 py-2 border-r border-slate-100">
                        <textarea
                          rows={4}
                          disabled={soloLectura}
                          value={fila.peligro_potencial}
                          onChange={(e) =>
                            updateMatrizRow(idx, { peligro_potencial: e.target.value })
                          }
                          className="w-full bg-transparent text-xs text-slate-700 leading-relaxed focus:outline-none focus:bg-white rounded p-1 resize-y"
                        />
                      </td>
                      <td className="px-3 py-2 border-r border-slate-100">
                        <textarea
                          rows={4}
                          disabled={soloLectura}
                          value={fila.acciones_criticas}
                          onChange={(e) =>
                            updateMatrizRow(idx, { acciones_criticas: e.target.value })
                          }
                          className="w-full bg-transparent text-xs text-slate-800 leading-relaxed focus:outline-none focus:bg-white rounded p-1 resize-y"
                        />
                      </td>
                      {!soloLectura && (
                        <td className="px-2 py-2.5">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => moveMatrizRow(idx, -1)}
                              disabled={idx === 0}
                              aria-label="Subir paso"
                              className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveMatrizRow(idx, 1)}
                              disabled={idx === documento.matriz_ats.length - 1}
                              aria-label="Bajar paso"
                              className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => removeMatrizRow(idx)}
                              aria-label="Eliminar paso"
                              className="p-1 text-slate-400 hover:text-red-600"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Resumen de recursos editable en borrador */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="bg-slate-50 px-4 py-2.5 border-b border-slate-200 flex items-center justify-between">
                <h2 className="text-xs font-semibold text-slate-900 uppercase">
                  Personal de Campo
                </h2>
                {!soloLectura && (
                  <button
                    type="button"
                    onClick={() =>
                      addStringListItem(documento.resumen_recursos.personal_campo, (next) =>
                        updateField('resumen_recursos', {
                          ...documento.resumen_recursos,
                          personal_campo: next,
                        })
                      )
                    }
                    className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Agregar
                  </button>
                )}
              </div>
              <ul className="divide-y divide-slate-100">
                {documento.resumen_recursos.personal_campo.map((item, idx) => (
                  <li key={idx} className="px-4 py-2 flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-900 select-none">✓</span>
                    <input
                      type="text"
                      disabled={soloLectura}
                      value={item}
                      onChange={(e) =>
                        updateStringList(
                          documento.resumen_recursos.personal_campo,
                          idx,
                          e.target.value,
                          (next) =>
                            updateField('resumen_recursos', {
                              ...documento.resumen_recursos,
                              personal_campo: next,
                            })
                        )
                      }
                      className="flex-1 min-w-0 text-xs text-slate-800 bg-transparent focus:outline-none focus:bg-slate-50 rounded px-1 py-0.5"
                    />
                    {!soloLectura && (
                      <button
                        type="button"
                        onClick={() =>
                          removeStringListItem(
                            documento.resumen_recursos.personal_campo,
                            idx,
                            (next) =>
                              updateField('resumen_recursos', {
                                ...documento.resumen_recursos,
                                personal_campo: next,
                              })
                          )
                        }
                        aria-label="Eliminar personal"
                        className="text-slate-400 hover:text-red-600 p-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>

            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="bg-slate-50 px-4 py-2.5 border-b border-slate-200 flex items-center justify-between">
                <h2 className="text-xs font-semibold text-slate-900 uppercase">
                  Equipos y Herramientas
                </h2>
                {!soloLectura && (
                  <button
                    type="button"
                    onClick={() =>
                      addStringListItem(documento.resumen_recursos.equipos_herramientas, (next) =>
                        updateField('resumen_recursos', {
                          ...documento.resumen_recursos,
                          equipos_herramientas: next,
                        })
                      )
                    }
                    className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Agregar
                  </button>
                )}
              </div>
              <ul className="divide-y divide-slate-100">
                {documento.resumen_recursos.equipos_herramientas.map((item, idx) => (
                  <li key={idx} className="px-4 py-2 flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-900 select-none">✓</span>
                    <input
                      type="text"
                      disabled={soloLectura}
                      value={item}
                      onChange={(e) =>
                        updateStringList(
                          documento.resumen_recursos.equipos_herramientas,
                          idx,
                          e.target.value,
                          (next) =>
                            updateField('resumen_recursos', {
                              ...documento.resumen_recursos,
                              equipos_herramientas: next,
                            })
                        )
                      }
                      className="flex-1 min-w-0 text-xs text-slate-800 bg-transparent focus:outline-none focus:bg-slate-50 rounded px-1 py-0.5"
                    />
                    {!soloLectura && (
                      <button
                        type="button"
                        onClick={() =>
                          removeStringListItem(
                            documento.resumen_recursos.equipos_herramientas,
                            idx,
                            (next) =>
                              updateField('resumen_recursos', {
                                ...documento.resumen_recursos,
                                equipos_herramientas: next,
                              })
                          )
                        }
                        aria-label="Eliminar equipo o herramienta"
                        className="text-slate-400 hover:text-red-600 p-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Tabla de Firmantes de 4 columnas */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">
                Equipo de Desarrollo y Supervisión (Firmantes)
              </h2>
              {!soloLectura && (
                <button
                  type="button"
                  onClick={addFirmanteRow}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Agregar fila
                </button>
              )}
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-900 text-white">
                    <th className="px-4 py-2.5 font-semibold w-1/5">Equipo de desarrollo</th>
                    <th className="px-4 py-2.5 font-semibold w-[30%]">Posición / Título</th>
                    <th className="px-4 py-2.5 font-semibold w-1/5">Revisado Por</th>
                    <th className="px-4 py-2.5 font-semibold w-[30%]">Posición / Título</th>
                    {!soloLectura && <th className="px-2 py-2.5 w-10"></th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {Array.from({ length: totalFirmanteRows }).map((_, idx) => {
                    const dev = equipoDesarrollo[idx];
                    const rev = revisadoLista[idx];
                    return (
                      <tr key={idx} className="align-top min-h-[68px]">
                        <td className="px-3 py-2 border-r border-slate-200 h-[68px] align-top">
                          <input
                            type="text"
                            disabled={soloLectura}
                            placeholder="Nombre"
                            value={dev?.nombre ?? ''}
                            onChange={(e) =>
                              updateFirmanteRow('equipo_desarrollo', idx, {
                                nombre: e.target.value,
                              })
                            }
                            className="w-full font-semibold text-slate-900 bg-transparent focus:outline-none p-1"
                          />
                        </td>
                        <td className="px-3 py-2 border-r border-slate-200 space-y-1">
                          <input
                            type="text"
                            disabled={soloLectura}
                            placeholder="Posición / Título — Empresa"
                            value={dev?.cargo ?? ''}
                            onChange={(e) =>
                              updateFirmanteRow('equipo_desarrollo', idx, {
                                cargo: e.target.value,
                              })
                            }
                            className="w-full text-slate-800 bg-transparent focus:outline-none p-1"
                          />
                          {(dev?.responsabilidad || !soloLectura) && (
                            <input
                              type="text"
                              disabled={soloLectura}
                              placeholder="Responsabilidad"
                              value={dev?.responsabilidad ?? ''}
                              onChange={(e) =>
                                updateFirmanteRow('equipo_desarrollo', idx, {
                                  responsabilidad: e.target.value,
                                })
                              }
                              className="w-full text-[11px] text-slate-500 bg-transparent focus:outline-none px-1"
                            />
                          )}
                        </td>
                        <td className="px-3 py-2 border-r border-slate-200">
                          <input
                            type="text"
                            disabled={soloLectura}
                            placeholder="Nombre"
                            value={rev?.nombre ?? ''}
                            onChange={(e) =>
                              updateFirmanteRow('revisado_por_lista', idx, {
                                nombre: e.target.value,
                              })
                            }
                            className="w-full font-semibold text-slate-900 bg-transparent focus:outline-none p-1"
                          />
                        </td>
                        <td className="px-3 py-2 space-y-1">
                          <input
                            type="text"
                            disabled={soloLectura}
                            placeholder="Posición / Título — Empresa"
                            value={rev?.cargo ?? ''}
                            onChange={(e) =>
                              updateFirmanteRow('revisado_por_lista', idx, {
                                cargo: e.target.value,
                              })
                            }
                            className="w-full text-slate-800 bg-transparent focus:outline-none p-1"
                          />
                          {(rev?.responsabilidad || !soloLectura) && (
                            <input
                              type="text"
                              disabled={soloLectura}
                              placeholder="Responsabilidad"
                              value={rev?.responsabilidad ?? ''}
                              onChange={(e) =>
                                updateFirmanteRow('revisado_por_lista', idx, {
                                  responsabilidad: e.target.value,
                                })
                              }
                              className="w-full text-[11px] text-slate-500 bg-transparent focus:outline-none px-1"
                            />
                          )}
                        </td>
                        {!soloLectura && (
                          <td className="px-2 py-2.5 text-center">
                            <button
                              type="button"
                              onClick={() => removeFirmanteRow(idx)}
                              disabled={totalFirmanteRows <= 1}
                              aria-label="Eliminar fila de firmantes"
                              className="p-1 text-slate-400 hover:text-red-600 disabled:opacity-30"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmApproveOpen}
        title="Aprobar y bloquear Análisis de Tarea Segura"
        description="Al aprobar este ATS quedará registrado como versión oficial en Firestore y no podrá modificarse directamente (podrás duplicarlo como nuevo borrador si necesitas variantes). ¿Deseas aprobarlo ahora?"
        confirmLabel="Aprobar ATS"
        busy={approving}
        onConfirm={handleConfirmAprobar}
        onCancel={() => setConfirmApproveOpen(false)}
      />
    </div>
  );
}
