export type SectorIndustria =
  | 'Agua y Saneamiento'
  | 'Construcción Civil'
  | 'Eléctrico y Telecomunicaciones'
  | 'Industrial y Manufactura'
  | 'Agroindustria y Servicios';

export const SECTORES_INDUSTRIA: readonly SectorIndustria[] = [
  'Agua y Saneamiento',
  'Construcción Civil',
  'Eléctrico y Telecomunicaciones',
  'Industrial y Manufactura',
  'Agroindustria y Servicios',
] as const;

export interface FirmanteFrecuente {
  nombre: string;
  cargo: string;
  rol: 'elaborado_por' | 'revisado_por';
  responsabilidad?: string;
}

export interface PerfilInstitucional {
  id: string;
  ownerId: string;
  nombrePerfil: string;
  institucionCliente: string;
  gerenciaPrograma?: string;
  nombreProyectoDefault?: string;
  empresaEjecutora: string;
  supervision: string;
  sectorIndustria: SectorIndustria;
  codigoFormato: string;
  normativaAplicable: string;
  logoIzquierdo?: string;
  logoDerecho?: string;
  firmantesFrecuentes: FirmanteFrecuente[];
  esActivo: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PerfilInstitucionalInput {
  nombrePerfil: string;
  institucionCliente: string;
  gerenciaPrograma?: string;
  nombreProyectoDefault?: string;
  empresaEjecutora: string;
  supervision: string;
  sectorIndustria: SectorIndustria;
  codigoFormato: string;
  normativaAplicable: string;
  logoIzquierdo?: string;
  logoDerecho?: string;
  firmantesFrecuentes: FirmanteFrecuente[];
  esActivo: boolean;
}

export interface ConfiguracionInstitucionalATS {
  institucion_cliente: string;
  gerencia_programa?: string;
  empresa_ejecutora: string;
  supervision: string;
  sector_industria: string;
  codigo_formato: string;
  normativa_aplicable: string;
}

export interface DatosGeneralesATS {
  nombre_proyecto?: string;
  es_revision?: boolean;
  actividad_principal: string;
  ubicacion_municipio: string;
  tramos_estaciones: string;
  profundidad_altura: string;
  fecha_inicio: string;
  fecha_fin: string;
  horario_jornada: string;
}

export interface FirmantePair {
  nombre: string;
  cargo: string;
  responsabilidad?: string;
}

export interface FirmantesATS {
  elaborado_por: FirmantePair;
  revisado_por: FirmantePair;
  equipo_desarrollo?: FirmantePair[];
  revisado_por_lista?: FirmantePair[];
}

export interface ControlesEspecificosEntorno {
  senalizacion_preventiva: string[];
  controles_ingenieria_adicionales: string[];
  plan_limpieza_y_cierre: string[];
  equipos_y_recursos_area: string[];
}

export interface FilaMatrizATS {
  paso_numero: number;
  paso_tarea: string;
  peligro_potencial: string;
  acciones_criticas: string;
}

export interface ResumenRecursosATS {
  personal_campo: string[];
  equipos_herramientas: string[];
}

export interface AtsDocumentoStructurado {
  configuracion_institucional: ConfiguracionInstitucionalATS;
  datos_generales: DatosGeneralesATS;
  firmantes: FirmantesATS;
  epp_requerido: string[];
  controles_especificos_entorno: ControlesEspecificosEntorno;
  matriz_ats: FilaMatrizATS[];
  resumen_recursos: ResumenRecursosATS;
}

export type EstadoATS = 'borrador' | 'aprobado';

export interface RegistroATS extends AtsDocumentoStructurado {
  id: string;
  ownerId: string;
  perfilId: string;
  sectorIndustria: SectorIndustria;
  tipoActividad: string;
  estado: EstadoATS;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SolicitudGeneracionATS {
  nombre_proyecto: string;
  es_revision: boolean;
  actividad_principal: string;
  tramos_estaciones: string;
  profundidad_altura: string;
  ubicacion_municipio: string;
  fecha_inicio: string;
  fecha_fin: string;
  horario_jornada: string;
  personal_campo: string[];
  equipos_herramientas: string[];
  elaborado_por: FirmantePair;
  revisado_por: FirmantePair;
  equipo_desarrollo: FirmantePair[];
  revisado_por_lista: FirmantePair[];
  observaciones_adicionales: string;
}

export type VistaActiva = 'generar' | 'preview' | 'historial' | 'ajustes';
