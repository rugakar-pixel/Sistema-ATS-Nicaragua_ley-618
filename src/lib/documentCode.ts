import type { EstadoATS } from '../types/ats';

/**
 * Elimina sufijos previos de borrador o fecha (-BORRADOR, -DDMMYYYY, -YYYY-MM-DD)
 * para obtener el correlativo base del documento (ej. "ATS-AYS-001").
 */
export function stripAtsCodeSuffix(rawCode?: string | null): string {
  const trimmed = (rawCode ?? '').trim();
  if (!trimmed) return 'ATS-001';
  const cleaned = trimmed
    .replace(/-(BORRADOR|\d{8}|\d{4}-\d{2}-\d{2})$/i, '')
    .trim();
  return cleaned || 'ATS-001';
}

/**
 * Convierte una fecha (Date, ISO string o Firestore Timestamp) al formato DDMMYYYY.
 */
export function formatFechaAprobacionDDMMYYYY(fecha?: unknown): string {
  let dateObj: Date | null = null;

  if (fecha instanceof Date && !Number.isNaN(fecha.getTime())) {
    dateObj = fecha;
  } else if (
    fecha &&
    typeof fecha === 'object' &&
    'toDate' in fecha &&
    typeof (fecha as { toDate?: unknown }).toDate === 'function'
  ) {
    const parsed = (fecha as { toDate: () => Date }).toDate();
    if (parsed instanceof Date && !Number.isNaN(parsed.getTime())) {
      dateObj = parsed;
    }
  } else if (typeof fecha === 'string' && fecha.trim()) {
    const parsed = new Date(fecha);
    if (!Number.isNaN(parsed.getTime())) {
      dateObj = parsed;
    }
  }

  const target = dateObj ?? new Date();
  const dd = String(target.getDate()).padStart(2, '0');
  const mm = String(target.getMonth() + 1).padStart(2, '0');
  const yyyy = String(target.getFullYear());
  return `${dd}${mm}${yyyy}`;
}

/**
 * Genera el código identificador del ATS según su estado:
 * - Borrador: <CORRELATIVO>-BORRADOR (ej. ATS-AYS-001-BORRADOR)
 * - Aprobado: <CORRELATIVO>-DDMMYYYY (ej. ATS-AYS-001-27112026)
 */
export function formatAtsDocumentCode(
  rawCode: string | undefined | null,
  estado: EstadoATS,
  fechaAprobacion?: unknown
): string {
  const trimmed = (rawCode ?? '').trim();

  if (estado === 'aprobado') {
    const existingDateMatch = trimmed.match(/-(\d{8}|\d{4}-\d{2}-\d{2})$/);
    if (existingDateMatch && !(fechaAprobacion instanceof Date)) {
      return trimmed.slice(0, 60);
    }
    const base = stripAtsCodeSuffix(trimmed);
    const fechaStr = formatFechaAprobacionDDMMYYYY(fechaAprobacion);
    const maxBaseLen = Math.max(2, 60 - (fechaStr.length + 1));
    return `${base.slice(0, maxBaseLen)}-${fechaStr}`;
  }

  const base = stripAtsCodeSuffix(trimmed);
  const suffix = '-BORRADOR';
  const maxBaseLen = Math.max(2, 60 - suffix.length);
  return `${base.slice(0, maxBaseLen)}${suffix}`;
}
