import type {
  AtsDocumentoStructurado,
  FirmanteFrecuente,
  FirmantePair,
  PerfilInstitucionalInput,
  SectorIndustria,
} from '../types/ats';
import { SECTORES_INDUSTRIA } from '../types/ats';

/**
 * Límites y patrones sincronizados literalmente con firebase-blueprint.json y firestore.rules
 */
export const BLUEPRINT_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  ID_MAX: 128,
  NOMBRE_PERFIL_MIN: 2,
  NOMBRE_PERFIL_MAX: 120,
  INSTITUCION_MAX: 140,
  GERENCIA_MAX: 300,
  PROYECTO_MAX: 300,
  LOGO_MAX: 120000,
  EMPRESA_MAX: 140,
  SUPERVISION_MAX: 140,
  SECTOR_MAX: 80,
  CODIGO_FORMATO_MIN: 2,
  CODIGO_FORMATO_MAX: 60,
  NORMATIVA_MIN: 3,
  NORMATIVA_MAX: 400,
  FIRMANTES_LIST_MAX: 12,
  FIRMANTE_NOMBRE_MAX: 120,
  FIRMANTE_CARGO_MAX: 160,
  FIRMANTE_RESP_MAX: 300,
  TIPO_ACTIVIDAD_MIN: 3,
  TIPO_ACTIVIDAD_MAX: 160,
  ACTIVIDAD_PRINCIPAL_MAX: 300,
  UBICACION_MAX: 160,
  TRAMOS_MAX: 200,
  PROFUNDIDAD_MAX: 120,
  FECHA_MAX: 40,
  HORARIO_MAX: 80,
  LIST_ITEMS_MAX: 20,
  RECURSOS_LIST_MAX: 25,
  LIST_STRING_MAX: 300,
  EPP_STRING_MAX: 160,
  RECURSO_STRING_MAX: 200,
  MATRIZ_MAX_ROWS: 15,
  PASO_TAREA_MAX: 300,
  PELIGRO_MAX: 600,
  ACCIONES_MAX: 1500,
} as const;

export function clampString(
  value: unknown,
  maxLen: number,
  fallback = '',
  minLen = 0
): string {
  const trimmedFallback = fallback.trim();
  const raw = typeof value === 'string' ? value.trim() : trimmedFallback;
  const clean = raw.length >= minLen ? raw : trimmedFallback;
  if (clean.length <= maxLen) return clean;
  return clean.slice(0, maxLen).trim();
}

export function clampStringArray(
  arr: unknown,
  maxItems: number,
  maxItemLen: number
): string[] {
  if (!Array.isArray(arr)) return [];
  const result: string[] = [];
  for (const item of arr) {
    if (typeof item === 'string') {
      const trimmed = item.trim();
      if (trimmed.length > 0) {
        result.push(trimmed.slice(0, maxItemLen));
      }
    }
    if (result.length >= maxItems) break;
  }
  return result;
}

export function isValidSector(sector: string): sector is SectorIndustria {
  return (SECTORES_INDUSTRIA as readonly string[]).includes(sector);
}

export function sanitizePerfilInput(input: PerfilInstitucionalInput): PerfilInstitucionalInput {
  const firmantes: FirmanteFrecuente[] = [];
  for (const f of input.firmantesFrecuentes || []) {
    const nombre = clampString(f.nombre, BLUEPRINT_LIMITS.FIRMANTE_NOMBRE_MAX);
    const cargo = clampString(f.cargo, BLUEPRINT_LIMITS.FIRMANTE_CARGO_MAX);
    const responsabilidad = clampString(
      f.responsabilidad ?? '',
      BLUEPRINT_LIMITS.FIRMANTE_RESP_MAX
    );
    if (nombre.length >= 1 && cargo.length >= 1) {
      firmantes.push({
        nombre,
        cargo,
        rol: f.rol === 'revisado_por' ? 'revisado_por' : 'elaborado_por',
        responsabilidad,
      });
    }
    if (firmantes.length >= BLUEPRINT_LIMITS.FIRMANTES_LIST_MAX) break;
  }

  const sector: SectorIndustria = isValidSector(input.sectorIndustria)
    ? input.sectorIndustria
    : 'Construcción Civil';

  return {
    nombrePerfil: clampString(
      input.nombrePerfil,
      BLUEPRINT_LIMITS.NOMBRE_PERFIL_MAX,
      'Perfil Institucional',
      BLUEPRINT_LIMITS.NOMBRE_PERFIL_MIN
    ),
    institucionCliente: clampString(
      input.institucionCliente,
      BLUEPRINT_LIMITS.INSTITUCION_MAX,
      'Institución',
      2
    ),
    gerenciaPrograma: clampString(input.gerenciaPrograma ?? '', BLUEPRINT_LIMITS.GERENCIA_MAX),
    nombreProyectoDefault: clampString(
      input.nombreProyectoDefault ?? '',
      BLUEPRINT_LIMITS.PROYECTO_MAX
    ),
    empresaEjecutora: clampString(
      input.empresaEjecutora,
      BLUEPRINT_LIMITS.EMPRESA_MAX,
      'Empresa Ejecutora',
      2
    ),
    supervision: clampString(
      input.supervision,
      BLUEPRINT_LIMITS.SUPERVISION_MAX,
      'Supervisión Técnica',
      1
    ),
    sectorIndustria: sector,
    codigoFormato: clampString(
      input.codigoFormato,
      BLUEPRINT_LIMITS.CODIGO_FORMATO_MAX,
      'Formato N° 9',
      BLUEPRINT_LIMITS.CODIGO_FORMATO_MIN
    ),
    normativaAplicable: clampString(
      input.normativaAplicable,
      BLUEPRINT_LIMITS.NORMATIVA_MAX,
      'Ley No. 618 y Decreto No. 96-2007 (MITRAB Nicaragua)',
      BLUEPRINT_LIMITS.NORMATIVA_MIN
    ),
    logoIzquierdo: clampString(input.logoIzquierdo ?? '', BLUEPRINT_LIMITS.LOGO_MAX),
    logoDerecho: clampString(input.logoDerecho ?? '', BLUEPRINT_LIMITS.LOGO_MAX),
    firmantesFrecuentes: firmantes,
    esActivo: Boolean(input.esActivo),
  };
}

export function validatePerfilInput(input: PerfilInstitucionalInput): string | null {
  if (input.nombrePerfil.trim().length < BLUEPRINT_LIMITS.NOMBRE_PERFIL_MIN) {
    return 'El nombre del perfil debe tener al menos 2 caracteres.';
  }
  if (input.institucionCliente.trim().length < 2) {
    return 'Debe indicar la institución o cliente contratante.';
  }
  if (input.empresaEjecutora.trim().length < 2) {
    return 'Debe indicar la empresa ejecutora.';
  }
  if (input.supervision.trim().length < 1) {
    return 'Debe indicar la entidad o responsable de supervisión.';
  }
  if (input.codigoFormato.trim().length < BLUEPRINT_LIMITS.CODIGO_FORMATO_MIN) {
    return 'El código de formato debe tener al menos 2 caracteres.';
  }
  if (input.normativaAplicable.trim().length < BLUEPRINT_LIMITS.NORMATIVA_MIN) {
    return 'Debe especificar la normativa técnica aplicable.';
  }
  return null;
}

function sanitizeFirmantePair(pair: Partial<FirmantePair> | undefined, defaultCargo: string): FirmantePair {
  return {
    nombre: clampString(pair?.nombre, BLUEPRINT_LIMITS.FIRMANTE_NOMBRE_MAX, 'Por asignar'),
    cargo: clampString(pair?.cargo, BLUEPRINT_LIMITS.FIRMANTE_CARGO_MAX, defaultCargo),
    responsabilidad: clampString(pair?.responsabilidad ?? '', BLUEPRINT_LIMITS.FIRMANTE_RESP_MAX),
  };
}

function sanitizeFirmanteList(
  list: unknown,
  fallback: FirmantePair,
  defaultCargo: string
): FirmantePair[] {
  if (!Array.isArray(list) || list.length === 0) {
    return [fallback];
  }
  const clean: FirmantePair[] = [];
  for (const item of list.slice(0, 10)) {
    if (item && typeof item === 'object') {
      const p = sanitizeFirmantePair(item as Partial<FirmantePair>, defaultCargo);
      if (p.nombre || p.cargo) {
        clean.push(p);
      }
    }
  }
  return clean.length > 0 ? clean : [fallback];
}

export function sanitizeAtsDocumento(doc: AtsDocumentoStructurado): AtsDocumentoStructurado {
  const matrizRaw = Array.isArray(doc.matriz_ats) ? doc.matriz_ats : [];
  const matriz = matrizRaw
    .slice(0, BLUEPRINT_LIMITS.MATRIZ_MAX_ROWS)
    .map((row, index) => ({
      paso_numero: index + 1,
      paso_tarea: clampString(
        row.paso_tarea,
        BLUEPRINT_LIMITS.PASO_TAREA_MAX,
        `Paso ${index + 1}`,
        2
      ),
      peligro_potencial: clampString(
        row.peligro_potencial,
        BLUEPRINT_LIMITS.PELIGRO_MAX,
        'Riesgo mecánico, ergonómico o del entorno de trabajo.',
        2
      ),
      acciones_criticas: clampString(
        row.acciones_criticas,
        BLUEPRINT_LIMITS.ACCIONES_MAX,
        'Aplicar controles de ingeniería, administrativos y EPP conforme a Ley 618.',
        2
      ),
    }));

  if (matriz.length === 0) {
    matriz.push({
      paso_numero: 1,
      paso_tarea: 'Inspección pre-operacional del área y señalización preventiva',
      peligro_potencial: 'Condiciones inseguras en superficie, tránsito vehicular o interferencias.',
      acciones_criticas: 'Delimitar zona de trabajo, verificar herramientas y realizar charla de 5 minutos.',
    });
  }

  const elaboradoBase = sanitizeFirmantePair(doc.firmantes?.elaborado_por, 'Responsable SST');
  const revisadoBase = sanitizeFirmantePair(doc.firmantes?.revisado_por, 'Supervisor de Obra');
  const equipoDesarrollo = sanitizeFirmanteList(
    doc.firmantes?.equipo_desarrollo,
    elaboradoBase,
    'Responsable SST'
  );
  const revisadoLista = sanitizeFirmanteList(
    doc.firmantes?.revisado_por_lista,
    revisadoBase,
    'Supervisor de Obra'
  );

  return {
    configuracion_institucional: {
      institucion_cliente: clampString(
        doc.configuracion_institucional?.institucion_cliente,
        BLUEPRINT_LIMITS.INSTITUCION_MAX,
        'N/A'
      ),
      gerencia_programa: clampString(
        doc.configuracion_institucional?.gerencia_programa ?? '',
        BLUEPRINT_LIMITS.GERENCIA_MAX
      ),
      empresa_ejecutora: clampString(
        doc.configuracion_institucional?.empresa_ejecutora,
        BLUEPRINT_LIMITS.EMPRESA_MAX,
        'N/A'
      ),
      supervision: clampString(
        doc.configuracion_institucional?.supervision,
        BLUEPRINT_LIMITS.SUPERVISION_MAX,
        'N/A'
      ),
      sector_industria: clampString(
        doc.configuracion_institucional?.sector_industria,
        BLUEPRINT_LIMITS.SECTOR_MAX,
        'Construcción Civil'
      ),
      codigo_formato: clampString(
        doc.configuracion_institucional?.codigo_formato,
        BLUEPRINT_LIMITS.CODIGO_FORMATO_MAX,
        'Formato N° 9'
      ),
      normativa_aplicable: clampString(
        doc.configuracion_institucional?.normativa_aplicable,
        BLUEPRINT_LIMITS.NORMATIVA_MAX,
        'Ley No. 618 y Decreto No. 96-2007'
      ),
    },
    datos_generales: {
      nombre_proyecto: clampString(
        doc.datos_generales?.nombre_proyecto ?? '',
        BLUEPRINT_LIMITS.PROYECTO_MAX
      ),
      es_revision: Boolean(doc.datos_generales?.es_revision),
      actividad_principal: clampString(
        doc.datos_generales?.actividad_principal,
        BLUEPRINT_LIMITS.ACTIVIDAD_PRINCIPAL_MAX,
        'Actividad operativa en campo',
        BLUEPRINT_LIMITS.TIPO_ACTIVIDAD_MIN
      ),
      ubicacion_municipio: clampString(
        doc.datos_generales?.ubicacion_municipio,
        BLUEPRINT_LIMITS.UBICACION_MAX,
        'Nicaragua'
      ),
      tramos_estaciones: clampString(
        doc.datos_generales?.tramos_estaciones,
        BLUEPRINT_LIMITS.TRAMOS_MAX,
        'Área general'
      ),
      profundidad_altura: clampString(
        doc.datos_generales?.profundidad_altura,
        BLUEPRINT_LIMITS.PROFUNDIDAD_MAX,
        'Nivel de superficie'
      ),
      fecha_inicio: clampString(doc.datos_generales?.fecha_inicio, BLUEPRINT_LIMITS.FECHA_MAX, ''),
      fecha_fin: clampString(doc.datos_generales?.fecha_fin, BLUEPRINT_LIMITS.FECHA_MAX, ''),
      horario_jornada: clampString(
        doc.datos_generales?.horario_jornada,
        BLUEPRINT_LIMITS.HORARIO_MAX,
        '07:00 - 16:00'
      ),
    },
    firmantes: {
      elaborado_por: equipoDesarrollo[0] ?? elaboradoBase,
      revisado_por: revisadoLista[0] ?? revisadoBase,
      equipo_desarrollo: equipoDesarrollo,
      revisado_por_lista: revisadoLista,
    },
    epp_requerido: clampStringArray(doc.epp_requerido, BLUEPRINT_LIMITS.LIST_ITEMS_MAX, BLUEPRINT_LIMITS.EPP_STRING_MAX),
    controles_especificos_entorno: {
      senalizacion_preventiva: clampStringArray(
        doc.controles_especificos_entorno?.senalizacion_preventiva,
        BLUEPRINT_LIMITS.LIST_ITEMS_MAX,
        BLUEPRINT_LIMITS.LIST_STRING_MAX
      ),
      controles_ingenieria_adicionales: clampStringArray(
        doc.controles_especificos_entorno?.controles_ingenieria_adicionales,
        BLUEPRINT_LIMITS.LIST_ITEMS_MAX,
        BLUEPRINT_LIMITS.LIST_STRING_MAX
      ),
      plan_limpieza_y_cierre: clampStringArray(
        doc.controles_especificos_entorno?.plan_limpieza_y_cierre,
        BLUEPRINT_LIMITS.LIST_ITEMS_MAX,
        BLUEPRINT_LIMITS.LIST_STRING_MAX
      ),
      equipos_y_recursos_area: clampStringArray(
        doc.controles_especificos_entorno?.equipos_y_recursos_area,
        BLUEPRINT_LIMITS.LIST_ITEMS_MAX,
        BLUEPRINT_LIMITS.LIST_STRING_MAX
      ),
    },
    matriz_ats: matriz,
    resumen_recursos: {
      personal_campo: clampStringArray(
        doc.resumen_recursos?.personal_campo,
        BLUEPRINT_LIMITS.RECURSOS_LIST_MAX,
        BLUEPRINT_LIMITS.RECURSO_STRING_MAX
      ),
      equipos_herramientas: clampStringArray(
        doc.resumen_recursos?.equipos_herramientas,
        BLUEPRINT_LIMITS.RECURSOS_LIST_MAX,
        BLUEPRINT_LIMITS.RECURSO_STRING_MAX
      ),
    },
  };
}
