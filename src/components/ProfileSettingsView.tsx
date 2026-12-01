import { useState } from 'react';
import {
  Building2,
  Check,
  Edit3,
  Plus,
  Trash2,
  UserPlus,
  AlertCircle,
  Sparkles,
  Users,
  ImagePlus,
} from 'lucide-react';
import {
  activarPerfilInstitucional,
  actualizarPerfilInstitucional,
  crearPerfilInstitucional,
  eliminarPerfilInstitucional,
} from '../lib/firestoreService';
import {
  FIRMANTES_EJEMPLO_INICIALES,
  NORMATIVA_POR_SECTOR,
  PLANTILLAS_PERFIL_SECTOR,
} from '../lib/sectorPresets';
import { validatePerfilInput } from '../lib/validators';
import { ConfirmDialog } from './ConfirmDialog';
import type {
  FirmanteFrecuente,
  PerfilInstitucional,
  PerfilInstitucionalInput,
  SectorIndustria,
} from '../types/ats';
import { SECTORES_INDUSTRIA } from '../types/ats';

interface ProfileSettingsViewProps {
  uid: string;
  perfiles: PerfilInstitucional[];
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onIrAGenerar: () => void;
}

function buildEmptyForm(esActivo: boolean): PerfilInstitucionalInput {
  return {
    nombrePerfil: '',
    institucionCliente: '',
    gerenciaPrograma: '',
    nombreProyectoDefault: '',
    empresaEjecutora: '',
    supervision: '',
    sectorIndustria: 'Agua y Saneamiento',
    codigoFormato: 'Formato N° 9',
    normativaAplicable: NORMATIVA_POR_SECTOR['Agua y Saneamiento'],
    logoIzquierdo: '',
    logoDerecho: '',
    firmantesFrecuentes: FIRMANTES_EJEMPLO_INICIALES.map((f) => ({ ...f })),
    esActivo,
  };
}

const LOGO_FORMAT_HINT =
  'Formato PNG (con fondo transparente) o JPG. Tamaño recomendado: 300 × 150 px (proporción 2:1), peso máximo 2 MB';

async function compressLogoFile(
  file: File
): Promise<{ dataUrl: string; lowResolutionWarning: boolean }> {
  const allowedTypes = ['image/png', 'image/jpeg', 'image/jpg'];
  if (!allowedTypes.includes(file.type.toLowerCase())) {
    throw new Error('Formato no permitido. Sube únicamente archivos PNG o JPG/JPEG.');
  }
  if (file.size > 2 * 1024 * 1024) {
    throw new Error('El archivo supera el peso máximo permitido de 2 MB.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('No se pudo leer la imagen seleccionada.'));
      el.src = objectUrl;
    });

    const lowResolutionWarning = img.naturalWidth < 300 || img.naturalHeight < 150;
    const widthSteps = [
      Math.min(img.naturalWidth, 600),
      Math.min(img.naturalWidth, 450),
      Math.min(img.naturalWidth, 340),
      Math.min(img.naturalWidth, 260),
    ];

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No se pudo procesar la imagen en el navegador.');

    const preferPng = file.type.toLowerCase() === 'image/png';
    let dataUrl = '';

    for (const targetW of widthSteps) {
      const scale = targetW / img.naturalWidth;
      const targetH = Math.max(1, Math.round(img.naturalHeight * scale));
      canvas.width = targetW;
      canvas.height = targetH;
      ctx.clearRect(0, 0, targetW, targetH);

      if (preferPng) {
        ctx.drawImage(img, 0, 0, targetW, targetH);
        dataUrl = canvas.toDataURL('image/png');
        if (dataUrl.length <= 116000) {
          return { dataUrl, lowResolutionWarning };
        }
      } else {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);
        dataUrl = canvas.toDataURL('image/jpeg', 0.88);
        if (dataUrl.length <= 116000) {
          return { dataUrl, lowResolutionWarning };
        }
      }
    }

    // Respaldo JPEG optimizado si un PNG fotográfico supera el límite de documento de Firestore
    const fallbackW = Math.min(img.naturalWidth, 420);
    const fallbackH = Math.max(1, Math.round((img.naturalHeight * fallbackW) / img.naturalWidth));
    canvas.width = fallbackW;
    canvas.height = fallbackH;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, fallbackW, fallbackH);
    ctx.drawImage(img, 0, 0, fallbackW, fallbackH);
    dataUrl = canvas.toDataURL('image/jpeg', 0.8);

    if (dataUrl.length > 119000) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.65);
    }
    if (dataUrl.length > 119000) {
      throw new Error('La imagen sigue siendo demasiado pesada tras optimizarla. Usa una imagen más ligera.');
    }

    return { dataUrl, lowResolutionWarning };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function ProfileSettingsView({
  uid,
  perfiles,
  onNotify,
  onIrAGenerar,
}: ProfileSettingsViewProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<PerfilInstitucionalInput>(() => buildEmptyForm(true));
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PerfilInstitucional | null>(null);
  const [deleting, setDeleting] = useState(false);

  function startNewProfile() {
    setEditingId(null);
    setForm(buildEmptyForm(perfiles.length === 0));
    setFormError(null);
    setShowForm(true);
  }

  function applyTemplate(datos: PerfilInstitucionalInput) {
    setEditingId(null);
    setForm({
      ...datos,
      gerenciaPrograma: datos.gerenciaPrograma ?? '',
      nombreProyectoDefault: datos.nombreProyectoDefault ?? '',
      logoIzquierdo: datos.logoIzquierdo ?? '',
      logoDerecho: datos.logoDerecho ?? '',
      firmantesFrecuentes: datos.firmantesFrecuentes.map((f) => ({ ...f })),
      esActivo: true,
    });
    setFormError(null);
    setShowForm(true);
    onNotify(
      'Plantilla cargada con los 4 firmantes frecuentes. Personaliza los datos y guarda.',
      'success'
    );
  }

  function startEditProfile(perfil: PerfilInstitucional) {
    setEditingId(perfil.id);
    setForm({
      nombrePerfil: perfil.nombrePerfil,
      institucionCliente: perfil.institucionCliente,
      gerenciaPrograma: perfil.gerenciaPrograma ?? '',
      nombreProyectoDefault: perfil.nombreProyectoDefault ?? '',
      empresaEjecutora: perfil.empresaEjecutora,
      supervision: perfil.supervision,
      sectorIndustria: perfil.sectorIndustria,
      codigoFormato: perfil.codigoFormato,
      normativaAplicable: perfil.normativaAplicable,
      logoIzquierdo: perfil.logoIzquierdo ?? '',
      logoDerecho: perfil.logoDerecho ?? '',
      firmantesFrecuentes:
        perfil.firmantesFrecuentes.length > 0
          ? perfil.firmantesFrecuentes.map((f) => ({
              ...f,
              responsabilidad: f.responsabilidad ?? '',
            }))
          : FIRMANTES_EJEMPLO_INICIALES.map((f) => ({ ...f })),
      esActivo: perfil.esActivo,
    });
    setFormError(null);
    setShowForm(true);
  }

  async function handleLogoUpload(
    side: 'logoIzquierdo' | 'logoDerecho',
    file: File | undefined
  ) {
    if (!file) return;
    setFormError(null);
    try {
      const { dataUrl, lowResolutionWarning } = await compressLogoFile(file);
      setForm((prev) => ({ ...prev, [side]: dataUrl }));
      onNotify(
        lowResolutionWarning
          ? 'Logotipo cargado. Nota: la resolución es menor a 300 × 150 px; si se ve borroso en Word, usa una imagen de mayor calidad.'
          : 'Logotipo cargado y optimizado para el encabezado Word.',
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo cargar la imagen.';
      setFormError(msg);
      onNotify(msg, 'error');
    }
  }

  async function handleCardLogoUpdate(
    perfil: PerfilInstitucional,
    side: 'logoIzquierdo' | 'logoDerecho',
    file: File | undefined | null
  ) {
    try {
      let nextValue = '';
      let lowRes = false;
      if (file) {
        const res = await compressLogoFile(file);
        nextValue = res.dataUrl;
        lowRes = res.lowResolutionWarning;
      }

      await actualizarPerfilInstitucional(
        perfil.id,
        {
          nombrePerfil: perfil.nombrePerfil,
          institucionCliente: perfil.institucionCliente,
          gerenciaPrograma: perfil.gerenciaPrograma ?? '',
          nombreProyectoDefault: perfil.nombreProyectoDefault ?? '',
          empresaEjecutora: perfil.empresaEjecutora,
          supervision: perfil.supervision,
          sectorIndustria: perfil.sectorIndustria,
          codigoFormato: perfil.codigoFormato,
          normativaAplicable: perfil.normativaAplicable,
          logoIzquierdo: side === 'logoIzquierdo' ? nextValue : perfil.logoIzquierdo ?? '',
          logoDerecho: side === 'logoDerecho' ? nextValue : perfil.logoDerecho ?? '',
          firmantesFrecuentes: perfil.firmantesFrecuentes,
          esActivo: perfil.esActivo,
        },
        perfiles
      );

      onNotify(
        file
          ? lowRes
            ? 'Logo guardado en el perfil (resolución menor a 300 × 150 px recomendada).'
            : 'Logotipo guardado en el perfil institucional.'
          : 'Logotipo eliminado del perfil institucional.',
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo actualizar el logotipo.';
      onNotify(msg, 'error');
    }
  }

  function handleSectorChange(sector: SectorIndustria) {
    setForm((prev) => ({
      ...prev,
      sectorIndustria: sector,
      normativaAplicable: NORMATIVA_POR_SECTOR[sector],
    }));
  }

  function addFirmante() {
    if (form.firmantesFrecuentes.length >= 12) {
      setFormError('Se permite un máximo de 12 firmantes frecuentes por perfil.');
      return;
    }
    setForm((prev) => ({
      ...prev,
      firmantesFrecuentes: [
        ...prev.firmantesFrecuentes,
        { nombre: '', cargo: '', rol: 'elaborado_por', responsabilidad: '' },
      ],
    }));
  }

  function loadDefault4SignersInForm() {
    setForm((prev) => ({
      ...prev,
      firmantesFrecuentes: FIRMANTES_EJEMPLO_INICIALES.map((f) => ({ ...f })),
    }));
    onNotify('Se cargaron los 4 firmantes iniciales de ejemplo.', 'success');
  }

  function updateFirmante(index: number, patch: Partial<FirmanteFrecuente>) {
    setForm((prev) => ({
      ...prev,
      firmantesFrecuentes: prev.firmantesFrecuentes.map((f, i) =>
        i === index ? { ...f, ...patch } : f
      ),
    }));
  }

  function removeFirmante(index: number) {
    setForm((prev) => ({
      ...prev,
      firmantesFrecuentes: prev.firmantesFrecuentes.filter((_, i) => i !== index),
    }));
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const validationErr = validatePerfilInput(form);
    if (validationErr) {
      setFormError(validationErr);
      return;
    }

    setSaving(true);
    try {
      if (editingId) {
        await actualizarPerfilInstitucional(editingId, form, perfiles);
        onNotify('Perfil institucional y firmantes actualizados correctamente.', 'success');
      } else {
        await crearPerfilInstitucional(uid, form, perfiles);
        onNotify('Perfil institucional guardado y listo para generar ATS.', 'success');
      }
      setShowForm(false);
      setEditingId(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo guardar el perfil.';
      setFormError(msg);
      onNotify('Error al guardar el perfil institucional.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleActivate(perfilId: string) {
    try {
      await activarPerfilInstitucional(perfilId, perfiles);
      onNotify('Perfil institucional activo actualizado.', 'success');
    } catch {
      onNotify('No se pudo activar el perfil seleccionado.', 'error');
    }
  }

  async function handleRestoreExampleSignersOnProfile(perfil: PerfilInstitucional) {
    try {
      await actualizarPerfilInstitucional(
        perfil.id,
        {
          nombrePerfil: perfil.nombrePerfil,
          institucionCliente: perfil.institucionCliente,
          gerenciaPrograma: perfil.gerenciaPrograma ?? '',
          nombreProyectoDefault: perfil.nombreProyectoDefault ?? '',
          empresaEjecutora: perfil.empresaEjecutora,
          supervision: perfil.supervision,
          sectorIndustria: perfil.sectorIndustria,
          codigoFormato: perfil.codigoFormato,
          normativaAplicable: perfil.normativaAplicable,
          logoIzquierdo: perfil.logoIzquierdo ?? '',
          logoDerecho: perfil.logoDerecho ?? '',
          firmantesFrecuentes: FIRMANTES_EJEMPLO_INICIALES.map((f) => ({ ...f })),
          esActivo: perfil.esActivo,
        },
        perfiles
      );
      onNotify('Los 4 firmantes de ejemplo se guardaron en el perfil.', 'success');
    } catch {
      onNotify('No se pudieron actualizar los firmantes del perfil.', 'error');
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await eliminarPerfilInstitucional(deleteTarget.id);
      onNotify('Perfil eliminado correctamente.', 'success');
      setDeleteTarget(null);
    } catch {
      onNotify('Error al eliminar el perfil.', 'error');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Ajustes y Perfiles Institucionales
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl">
            Configura instituciones, empresas ejecutoras, supervisiones y firmantes frecuentes. Puedes editar los firmantes precargados, eliminarlos o agregar nuevos en cualquier momento.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={startNewProfile}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Nuevo perfil
          </button>
        </div>
      </div>

      {/* Plantillas rápidas por sector */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">
            Plantillas de inicio rápido por sector
          </h2>
          <span className="text-xs text-slate-500">
            Prellenan un perfil editable con los 4 firmantes frecuentes base
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {PLANTILLAS_PERFIL_SECTOR.map((tpl) => (
            <button
              key={tpl.titulo}
              type="button"
              onClick={() => applyTemplate(tpl.datos)}
              className="text-left bg-white border border-slate-200 rounded-xl p-4 hover:border-slate-400 transition-colors flex flex-col justify-between gap-3"
            >
              <div className="space-y-1">
                <div className="text-xs font-medium text-emerald-700">
                  {tpl.datos.sectorIndustria}
                </div>
                <div className="text-sm font-semibold text-slate-900">{tpl.titulo}</div>
                <p className="text-xs text-slate-600 leading-relaxed">{tpl.descripcion}</p>
              </div>
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-900">
                <Sparkles className="w-3.5 h-3.5 text-emerald-700" />
                <span>Usar plantilla</span>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Formulario de creación / edición */}
      {showForm && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
          <div className="flex items-center justify-between border-b border-slate-200 pb-4">
            <h2 className="text-lg font-semibold text-slate-900">
              {editingId ? 'Editar perfil institucional' : 'Crear perfil institucional'}
            </h2>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="text-sm text-slate-500 hover:text-slate-900 transition-colors"
            >
              Cerrar
            </button>
          </div>

          {formError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <span>{formError}</span>
            </div>
          )}

          <form onSubmit={handleSave} className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700">
                  Nombre identificador del perfil *
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={form.nombrePerfil}
                  onChange={(e) => setForm({ ...form, nombrePerfil: e.target.value })}
                  placeholder="Ej. Proyecto Alcantarillado Managua Sur"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700">
                  Sector / Industria (MITRAB) *
                </label>
                <select
                  value={form.sectorIndustria}
                  onChange={(e) => handleSectorChange(e.target.value as SectorIndustria)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                >
                  {SECTORES_INDUSTRIA.map((sector) => (
                    <option key={sector} value={sector}>
                      {sector}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700">
                  Institución / Cliente Contratante *
                </label>
                <input
                  type="text"
                  required
                  maxLength={140}
                  value={form.institucionCliente}
                  onChange={(e) => setForm({ ...form, institucionCliente: e.target.value })}
                  placeholder="Ej. ENACAL, MTI, ENATREL o Empresa Privada"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700">
                  Empresa Ejecutora / Contratista *
                </label>
                <input
                  type="text"
                  required
                  maxLength={140}
                  value={form.empresaEjecutora}
                  onChange={(e) => setForm({ ...form, empresaEjecutora: e.target.value })}
                  placeholder="Ej. SOGASA S.A."
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700">
                  Supervisión / Ente Fiscalizador *
                </label>
                <input
                  type="text"
                  required
                  maxLength={140}
                  value={form.supervision}
                  onChange={(e) => setForm({ ...form, supervision: e.target.value })}
                  placeholder="Ej. HYTSA Estudios y Proyectos"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700">
                  Código de Formato Documental *
                </label>
                <input
                  type="text"
                  required
                  maxLength={60}
                  value={form.codigoFormato}
                  onChange={(e) => setForm({ ...form, codigoFormato: e.target.value })}
                  placeholder="Ej. ATS-AYS-001"
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700">
                  Gerencia / Programa institucional (Encabezado Word)
                </label>
                <textarea
                  rows={2}
                  maxLength={300}
                  value={form.gerenciaPrograma ?? ''}
                  onChange={(e) => setForm({ ...form, gerenciaPrograma: e.target.value })}
                  placeholder="Ej. GERENCIA DE PROYECTOS E INVERSIONES&#10;PROGRAMA INTEGRAL SECTORIAL..."
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700">
                  Nombre del Proyecto predeterminado
                </label>
                <textarea
                  rows={2}
                  maxLength={300}
                  value={form.nombreProyectoDefault ?? ''}
                  onChange={(e) => setForm({ ...form, nombreProyectoDefault: e.target.value })}
                  placeholder="Ej. Construcción de Tramos Colectores Principales hacia la nueva PTAR"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                />
              </div>
            </div>

            {/* Carga de logotipos izquierdo y derecho para el encabezado Word */}
            <div className="space-y-3 pt-3 border-t border-slate-100">
              <div className="space-y-0.5">
                <h3 className="text-sm font-semibold text-slate-900">
                  Logos del Encabezado del Documento
                </h3>
                <p className="text-xs text-slate-500">{LOGO_FORMAT_HINT}</p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {(
                  [
                    {
                      key: 'logoIzquierdo' as const,
                      label: 'Logo Izquierdo (Institución / Empresa Rectora)',
                      hint: 'Ejemplo: Logo de ENACAL, MTI o cliente contratante.',
                    },
                    {
                      key: 'logoDerecho' as const,
                      label: 'Logo Derecho (Programa / Gobierno / Supervisión)',
                      hint: 'Ejemplo: Logo institucional derecho o programa.',
                    },
                  ] as const
                ).map((slot) => {
                  const value = form[slot.key];
                  return (
                    <div key={slot.key} className="space-y-2">
                      <span className="block text-xs font-medium text-slate-700">{slot.label}</span>
                      <div className="flex items-center gap-3 p-3 rounded-lg border border-slate-200 bg-slate-50/70">
                        <div className="w-28 h-14 rounded-md border border-dashed border-slate-300 bg-white flex items-center justify-center overflow-hidden shrink-0">
                          {value ? (
                            <img
                              src={value}
                              alt={slot.label}
                              className="max-w-full max-h-full object-contain"
                            />
                          ) : (
                            <ImagePlus className="w-4 h-4 text-slate-400" />
                          )}
                        </div>
                        <div className="flex-1 min-w-0 space-y-1.5">
                          <p className="text-[11px] text-slate-500">{slot.hint}</p>
                          <div className="flex items-center gap-2">
                            <label className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-100 cursor-pointer transition-colors">
                              <span>{value ? 'Reemplazar' : 'Subir logo'}</span>
                              <input
                                type="file"
                                accept="image/png,image/jpeg"
                                className="sr-only"
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  void handleLogoUpload(slot.key, file);
                                  e.target.value = '';
                                }}
                              />
                            </label>
                            {value && (
                              <button
                                type="button"
                                onClick={() => setForm((prev) => ({ ...prev, [slot.key]: '' }))}
                                className="text-xs text-red-600 hover:text-red-700 font-medium"
                              >
                                Eliminar
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700">
                Normativa Técnica y Legal Aplicable *
              </label>
              <textarea
                rows={2}
                required
                maxLength={400}
                value={form.normativaAplicable}
                onChange={(e) => setForm({ ...form, normativaAplicable: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
              />
            </div>

            {/* Firmantes frecuentes */}
            <div className="space-y-3 pt-2 border-t border-slate-200">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Firmantes Frecuentes ({form.firmantesFrecuentes.length})
                  </h3>
                  <p className="text-xs text-slate-500">
                    Define el Equipo de desarrollo (Elaborado por) y Revisado Por (Supervisión) con su posición, empresa y responsabilidad.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={loadDefault4SignersInForm}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors whitespace-nowrap"
                  >
                    <Users className="w-3.5 h-3.5" />
                    Cargar 4 de ejemplo
                  </button>
                  <button
                    type="button"
                    onClick={addFirmante}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    Agregar firmante
                  </button>
                </div>
              </div>

              <div className="space-y-3">
                {form.firmantesFrecuentes.map((firmante, idx) => (
                  <div
                    key={idx}
                    className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-2.5"
                  >
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                      <input
                        type="text"
                        maxLength={120}
                        placeholder="Nombre completo (ej. Ing. William Bolaños)"
                        value={firmante.nombre}
                        onChange={(e) => updateFirmante(idx, { nombre: e.target.value })}
                        className="md:col-span-4 px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                      />
                      <input
                        type="text"
                        maxLength={160}
                        placeholder="Posición / Título — Empresa"
                        value={firmante.cargo}
                        onChange={(e) => updateFirmante(idx, { cargo: e.target.value })}
                        className="md:col-span-4 px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                      />
                      <select
                        value={firmante.rol}
                        onChange={(e) =>
                          updateFirmante(idx, {
                            rol: e.target.value as 'elaborado_por' | 'revisado_por',
                          })
                        }
                        className="md:col-span-3 px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                      >
                        <option value="elaborado_por">Equipo de desarrollo (Elaborado por)</option>
                        <option value="revisado_por">Revisado Por (Supervisión)</option>
                      </select>
                      <div className="md:col-span-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() => removeFirmante(idx)}
                          aria-label="Quitar firmante"
                          className="p-2 text-slate-400 hover:text-red-600 rounded-md transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    <input
                      type="text"
                      maxLength={300}
                      placeholder="Responsabilidad en el formato ATS (opcional)"
                      value={firmante.responsabilidad ?? ''}
                      onChange={(e) => updateFirmante(idx, { responsabilidad: e.target.value })}
                      className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-700 focus:outline-none focus:border-slate-900"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between pt-4 border-t border-slate-200">
              <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.esActivo}
                  onChange={(e) => setForm({ ...form, esActivo: e.target.checked })}
                  className="w-4 h-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
                />
                <span>Establecer como perfil activo predeterminado</span>
              </label>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors disabled:opacity-60 whitespace-nowrap"
                >
                  {saving ? 'Guardando...' : editingId ? 'Guardar cambios' : 'Guardar perfil'}
                </button>
              </div>
            </div>
          </form>
        </section>
      )}

      {/* Lista de perfiles guardados */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">
            Perfiles configurados ({perfiles.length})
          </h2>
          {perfiles.length > 0 && (
            <button
              type="button"
              onClick={onIrAGenerar}
              className="text-sm font-medium text-emerald-700 hover:text-emerald-800 transition-colors"
            >
              Ir al generador ATS
            </button>
          )}
        </div>

        {perfiles.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
            <Building2 className="w-8 h-8 text-slate-400 mx-auto" />
            <h3 className="text-base font-semibold text-slate-900">
              Aún no tienes perfiles institucionales guardados
            </h3>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              Selecciona una de las plantillas de arriba o crea tu primer perfil institucional para comenzar a generar Análisis de Tarea Segura.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5">
            {perfiles.map((perfil) => (
              <article
                key={perfil.id}
                className={`bg-white rounded-xl p-6 border transition-colors space-y-5 ${
                  perfil.esActivo ? 'border-emerald-600' : 'border-slate-200'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span>{perfil.sectorIndustria}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{perfil.codigoFormato}</span>
                      {perfil.esActivo && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-emerald-700 inline-flex items-center gap-1">
                            <Check className="w-3.5 h-3.5" />
                            Perfil activo
                          </span>
                        </>
                      )}
                    </div>
                    <h3 className="text-base font-semibold text-slate-900">
                      {perfil.nombrePerfil}
                    </h3>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {!perfil.esActivo && (
                      <button
                        type="button"
                        onClick={() => handleActivate(perfil.id)}
                        className="px-3 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors whitespace-nowrap"
                      >
                        Activar
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => startEditProfile(perfil)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(perfil)}
                      aria-label={`Eliminar ${perfil.nombrePerfil}`}
                      className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs pt-3 border-t border-slate-100">
                  <div>
                    <dt className="text-slate-500">Institución / Cliente</dt>
                    <dd className="font-medium text-slate-900 mt-0.5">{perfil.institucionCliente}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Empresa Ejecutora</dt>
                    <dd className="font-medium text-slate-900 mt-0.5">{perfil.empresaEjecutora}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Supervisión</dt>
                    <dd className="font-medium text-slate-900 mt-0.5">{perfil.supervision}</dd>
                  </div>
                </dl>

                {perfil.nombreProyectoDefault && (
                  <div className="text-xs text-slate-600 pt-1">
                    <span className="text-slate-500">Proyecto predeterminado: </span>
                    <span className="font-medium text-slate-800">{perfil.nombreProyectoDefault}</span>
                  </div>
                )}

                {/* Administración directa de los dos logos del encabezado */}
                <div className="pt-3 border-t border-slate-100 space-y-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <span className="text-xs font-semibold text-slate-800">
                      Logos del Encabezado del Documento
                    </span>
                    <span className="text-[11px] text-slate-500">{LOGO_FORMAT_HINT}</span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {(
                      [
                        {
                          key: 'logoIzquierdo' as const,
                          label: 'Logo Izquierdo (Institución / Empresa Rectora)',
                        },
                        {
                          key: 'logoDerecho' as const,
                          label: 'Logo Derecho (Programa / Gobierno / Supervisión)',
                        },
                      ] as const
                    ).map((slot) => {
                      const imgSrc = perfil[slot.key];
                      return (
                        <div
                          key={slot.key}
                          className="flex items-center gap-3 p-2.5 rounded-lg border border-slate-200 bg-slate-50/70"
                        >
                          <div className="w-24 h-12 rounded border border-dashed border-slate-300 bg-white flex items-center justify-center overflow-hidden shrink-0">
                            {imgSrc ? (
                              <img
                                src={imgSrc}
                                alt={slot.label}
                                className="max-w-full max-h-full object-contain"
                              />
                            ) : (
                              <ImagePlus className="w-4 h-4 text-slate-400" />
                            )}
                          </div>
                          <div className="flex-1 min-w-0 space-y-1.5">
                            <div className="text-xs font-medium text-slate-800 truncate">
                              {slot.label}
                            </div>
                            <div className="flex items-center gap-2">
                              <label className="inline-flex items-center px-2.5 py-1 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-100 cursor-pointer transition-colors">
                                <span>{imgSrc ? 'Reemplazar' : 'Subir logo'}</span>
                                <input
                                  type="file"
                                  accept="image/png,image/jpeg"
                                  className="sr-only"
                                  onChange={(e) => {
                                    const file = e.target.files?.[0];
                                    void handleCardLogoUpdate(perfil, slot.key, file);
                                    e.target.value = '';
                                  }}
                                />
                              </label>
                              {imgSrc && (
                                <button
                                  type="button"
                                  onClick={() => void handleCardLogoUpdate(perfil, slot.key, null)}
                                  className="text-xs font-medium text-red-600 hover:text-red-700"
                                >
                                  Eliminar
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Lista visible de Firmantes Frecuentes */}
                <div className="pt-3 border-t border-slate-100 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800">
                      Firmantes Frecuentes ({perfil.firmantesFrecuentes.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRestoreExampleSignersOnProfile(perfil)}
                      className="text-xs font-medium text-emerald-700 hover:text-emerald-800"
                    >
                      Precargar los 4 firmantes de ejemplo
                    </button>
                  </div>

                  {perfil.firmantesFrecuentes.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      Sin firmantes registrados. Edita el perfil o haz clic en precargar los 4 firmantes de ejemplo.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {perfil.firmantesFrecuentes.map((f, idx) => (
                        <div
                          key={idx}
                          className="border border-slate-200 rounded-lg p-3 bg-slate-50/70 space-y-1 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-900">{f.nombre}</span>
                            <span
                              className={`font-medium ${
                                f.rol === 'elaborado_por' ? 'text-emerald-700' : 'text-slate-600'
                              }`}
                            >
                              {f.rol === 'elaborado_por'
                                ? 'Equipo de desarrollo'
                                : 'Revisado Por'}
                            </span>
                          </div>
                          <div className="text-slate-700">{f.cargo}</div>
                          {f.responsabilidad && (
                            <p className="text-slate-500 leading-relaxed">{f.responsabilidad}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Eliminar perfil institucional"
        description={`¿Deseas eliminar "${deleteTarget?.nombrePerfil ?? ''}"? Los ATS ya guardados en el historial conservarán su encabezado original.`}
        confirmLabel="Eliminar perfil"
        variant="danger"
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
