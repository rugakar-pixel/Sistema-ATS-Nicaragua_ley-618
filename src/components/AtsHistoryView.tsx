import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  CopyPlus,
  Download,
  ExternalLink,
  FileSearch,
  FileText,
  Search,
  Trash2,
} from 'lucide-react';
import { formatAtsDocumentCode } from '../lib/documentCode';
import { descargarDocxATS, descargarJsonATS } from '../lib/exportDocx';
import { eliminarATS } from '../lib/firestoreService';
import { ConfirmDialog } from './ConfirmDialog';
import {
  SECTORES_INDUSTRIA,
  type PerfilInstitucional,
  type RegistroATS,
  type SectorIndustria,
} from '../types/ats';

interface AtsHistoryViewProps {
  historial: RegistroATS[];
  perfiles: PerfilInstitucional[];
  onOpenRecord: (registro: RegistroATS) => void;
  onDuplicateRecord: (registro: RegistroATS) => void;
  onGoToGenerate: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function AtsHistoryView({
  historial,
  perfiles,
  onOpenRecord,
  onDuplicateRecord,
  onGoToGenerate,
  onNotify,
}: AtsHistoryViewProps) {
  const [busqueda, setBusqueda] = useState('');
  const [filtroSector, setFiltroSector] = useState<'todos' | SectorIndustria>('todos');
  const [filtroEstado, setFiltroEstado] = useState<'todos' | 'borrador' | 'aprobado'>('todos');
  const [deleteTarget, setDeleteTarget] = useState<RegistroATS | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return historial.filter((item) => {
      if (filtroSector !== 'todos' && item.sectorIndustria !== filtroSector) return false;
      if (filtroEstado !== 'todos' && item.estado !== filtroEstado) return false;
      if (!q) return true;
      const codigoFormateado = formatAtsDocumentCode(
        item.configuracion_institucional?.codigo_formato,
        item.estado,
        item.updatedAt
      );
      const texto = [
        item.tipoActividad,
        item.configuracion_institucional?.institucion_cliente,
        codigoFormateado,
        item.datos_generales?.ubicacion_municipio,
      ]
        .join(' ')
        .toLowerCase();
      return texto.includes(q);
    });
  }, [historial, busqueda, filtroSector, filtroEstado]);

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await eliminarATS(deleteTarget.id);
      onNotify('Registro ATS eliminado del historial.', 'success');
      setDeleteTarget(null);
    } catch {
      onNotify('No se pudo eliminar el registro ATS.', 'error');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Historial y Base de Conocimiento ATS
          </h1>
          <p className="text-sm text-slate-600">
            Consulta los ATS guardados y aprobados en Cloud Firestore. Estos registros sirven como memoria técnica (RAG) por sector industrial.
          </p>
        </div>
        <button
          type="button"
          onClick={onGoToGenerate}
          className="px-4 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
        >
          Nuevo ATS
        </button>
      </div>

      {/* Filtros y búsqueda */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row gap-4 lg:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar por actividad, institución, código o municipio..."
            className="w-full pl-9 pr-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-slate-900"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Filtrar por sector"
            value={filtroSector}
            onChange={(e) => setFiltroSector(e.target.value as 'todos' | SectorIndustria)}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
          >
            <option value="todos">Todos los sectores</option>
            {SECTORES_INDUSTRIA.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['todos', 'borrador', 'aprobado'] as const).map((est) => (
              <button
                key={est}
                type="button"
                onClick={() => setFiltroEstado(est)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  filtroEstado === est
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {est === 'todos' ? 'Todos' : est === 'borrador' ? 'Borradores' : 'Aprobados'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Tabla de resultados */}
      {filtrados.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <FileSearch className="w-9 h-9 text-slate-400 mx-auto" />
          <h2 className="text-base font-semibold text-slate-900">
            {historial.length === 0
              ? 'Tu base de conocimiento ATS está vacía'
              : 'No hay resultados con los filtros actuales'}
          </h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            {historial.length === 0
              ? 'Genera tu primer ATS y guárdalo desde la vista previa para construir tu historial técnico por industria.'
              : 'Ajusta el término de búsqueda o selecciona otro sector industrial.'}
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <th className="px-4 py-3 font-semibold">Código / Institución</th>
                  <th className="px-4 py-3 font-semibold">Actividad y Ubicación</th>
                  <th className="px-4 py-3 font-semibold">Sector</th>
                  <th className="px-4 py-3 font-semibold text-right">Pasos</th>
                  <th className="px-4 py-3 font-semibold">Estado</th>
                  <th className="px-4 py-3 font-semibold text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtrados.map((item) => {
                  const codigoFormateado = formatAtsDocumentCode(
                    item.configuracion_institucional?.codigo_formato,
                    item.estado,
                    item.updatedAt
                  );
                  const itemConCodigo: RegistroATS = {
                    ...item,
                    configuracion_institucional: {
                      ...item.configuracion_institucional,
                      codigo_formato: codigoFormateado,
                    },
                  };
                  return (
                  <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="px-4 py-3 align-top">
                      <div className="font-mono text-xs text-slate-600 font-semibold tabular-nums">
                        {codigoFormateado}
                      </div>
                      <div className="font-medium text-slate-900 text-xs mt-0.5">
                        {item.configuracion_institucional?.institucion_cliente}
                      </div>
                    </td>
                    <td className="px-4 py-3 align-top max-w-sm">
                      <div className="font-medium text-slate-900 line-clamp-2 text-xs">
                        {item.tipoActividad}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {item.datos_generales?.ubicacion_municipio} ·{' '}
                        <span className="font-mono tabular-nums">
                          {item.datos_generales?.fecha_inicio}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3 align-top text-xs text-slate-700 whitespace-nowrap">
                      {item.sectorIndustria}
                    </td>
                    <td className="px-4 py-3 align-top text-right font-mono tabular-nums text-xs text-slate-700">
                      {item.matriz_ats.length}
                    </td>
                    <td className="px-4 py-3 align-top whitespace-nowrap">
                      {item.estado === 'aprobado' ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Aprobado
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
                          <Clock className="w-3.5 h-3.5" />
                          Borrador
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 align-top text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenRecord(item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 rounded-md hover:bg-slate-200 transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          Abrir
                        </button>
                        <button
                          type="button"
                          onClick={() => onDuplicateRecord(item)}
                          title={item.estado === 'aprobado' ? 'Crear nueva revisión' : 'Duplicar como borrador'}
                          aria-label={item.estado === 'aprobado' ? 'Crear nueva revisión' : 'Duplicar como borrador'}
                          className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md transition-colors"
                        >
                          <CopyPlus className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const perfil =
                              perfiles.find((p) => p.id === item.perfilId) ??
                              perfiles.find((p) => p.esActivo) ??
                              perfiles[0];
                            try {
                              await descargarDocxATS(
                                itemConCodigo,
                                codigoFormateado,
                                {
                                  logoIzquierdo: perfil?.logoIzquierdo,
                                  logoDerecho: perfil?.logoDerecho,
                                  gerenciaPrograma: perfil?.gerenciaPrograma,
                                  nombreProyectoDefault: perfil?.nombreProyectoDefault,
                                }
                              );
                              onNotify('Documento Word (.docx) descargado.', 'success');
                            } catch {
                              onNotify('Error al exportar el documento Word (.docx).', 'error');
                            }
                          }}
                          title="Descargar Word (.docx)"
                          aria-label="Descargar Word (.docx)"
                          className="p-1.5 text-slate-500 hover:text-emerald-700 rounded-md transition-colors"
                        >
                          <FileText className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => descargarJsonATS(itemConCodigo, codigoFormateado)}
                          title="Descargar JSON"
                          aria-label="Descargar JSON"
                          className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md transition-colors"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(item)}
                          title="Eliminar registro"
                          aria-label="Eliminar registro"
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded-md transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Eliminar registro ATS"
        description={`¿Deseas eliminar "${deleteTarget?.tipoActividad ?? ''}" de tu historial? Esta acción no se puede deshacer.`}
        confirmLabel="Eliminar ATS"
        variant="danger"
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
