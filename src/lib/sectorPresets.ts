import type { FirmanteFrecuente, PerfilInstitucionalInput, SectorIndustria } from '../types/ats';

export const NORMATIVA_POR_SECTOR: Record<SectorIndustria, string> = {
  'Agua y Saneamiento':
    'Ley No. 618 (Ley General de Higiene y Seguridad del Trabajo), Decreto No. 96-2007, Normativa MITRAB sobre Excavaciones (>1.20 m), Espacios Confinados y Señalización Vial.',
  'Construcción Civil':
    'Ley No. 618, Decreto No. 96-2007, Resolución Ministerial de Construcción MITRAB (trabajos en altura >1.80 m, andamios, excavaciones y manejo manual de cargas <=55 kg).',
  'Eléctrico y Telecomunicaciones':
    'Ley No. 618, Decreto No. 96-2007, Norma Técnica de Seguridad Eléctrica MITRAB, Procedimientos de Bloqueo y Etiquetado (LOTO), Distancias Mínimas de Seguridad y Trabajo en Altura.',
  'Industrial y Manufactura':
    'Ley No. 618, Decreto No. 96-2007, Disposiciones MITRAB sobre Resguardos Mecánicos, Ruido Ocupacional, Sustancias Químicas, Bloqueo de Energías Peligrosas (LOTO) y Ergonomía.',
  'Agroindustria y Servicios':
    'Ley No. 618, Decreto No. 96-2007, Normativa MITRAB sobre Estrés Térmico e Hidratación, Manejo Seguro de Agroquímicos/Maquinaria Agrícola y Protección Respiratoria.',
};

export const FIRMANTES_EJEMPLO_INICIALES: FirmanteFrecuente[] = [
  {
    nombre: 'Ing. William Bolaños',
    cargo: 'Especialista Ambiental — SOGASA S.A.',
    rol: 'elaborado_por',
    responsabilidad:
      'Seguimiento a la gestión de permisos ambientales y cumplimiento de medidas de higiene y seguridad.',
  },
  {
    nombre: 'Ing. Víctor Lanuza',
    cargo: 'Ingeniero Residente — SOGASA S.A.',
    rol: 'elaborado_por',
    responsabilidad:
      'Responsable directo de la ejecución de obras y cumplimiento operativo en campo.',
  },
  {
    nombre: 'Ing. Fidel Zúñiga',
    cargo: 'Especialista Ambiental — HYTSA Estudios y Proyectos',
    rol: 'revisado_por',
    responsabilidad:
      'Revisión y supervisión ambiental y de seguridad ocupacional.',
  },
  {
    nombre: 'Ing. Nemrod Zepeda',
    cargo: 'Ingeniero Residente de supervisión — HYTSA Estudios y Proyectos',
    rol: 'revisado_por',
    responsabilidad:
      'Revisión técnica y aprobación de los trabajos en campo por parte de la supervisión.',
  },
];

export const PERFIL_INICIAL_EJEMPLO: PerfilInstitucionalInput = {
  nombrePerfil: 'ENACAL — SOGASA S.A. / Supervisión HYTSA (Ejemplo Inicial)',
  institucionCliente: 'EMPRESA NICARAGÜENSE DE ACUEDUCTOS Y ALCANTARILLADOS SANITARIOS',
  gerenciaPrograma:
    'GERENCIA DE PROYECTOS E INVERSIONES\nPROGRAMA INTEGRAL SECTORIAL DE AGUA Y SANEAMIENTO HUMANO - PISASH',
  nombreProyectoDefault:
    'Construcción de Tramos Colectores Principales hacia la nueva PTAR',
  empresaEjecutora: 'SOGASA S.A.',
  supervision: 'HYTSA. Estudios y Proyectos',
  sectorIndustria: 'Agua y Saneamiento',
  codigoFormato: 'Formato N° 9',
  normativaAplicable: NORMATIVA_POR_SECTOR['Agua y Saneamiento'],
  logoIzquierdo: '',
  logoDerecho: '',
  firmantesFrecuentes: FIRMANTES_EJEMPLO_INICIALES.map((f) => ({ ...f })),
  esActivo: true,
};

export interface PlantillaPerfilSector {
  titulo: string;
  descripcion: string;
  datos: PerfilInstitucionalInput;
}

export const PLANTILLAS_PERFIL_SECTOR: PlantillaPerfilSector[] = [
  {
    titulo: 'Agua y Saneamiento (Redes y Zanjas)',
    descripcion:
      'Incluye encabezado oficial Formato N° 9, los 4 firmantes de ejemplo (SOGASA / HYTSA) y normativa de zanjas.',
    datos: {
      ...PERFIL_INICIAL_EJEMPLO,
      firmantesFrecuentes: FIRMANTES_EJEMPLO_INICIALES.map((f) => ({ ...f })),
    },
  },
  {
    titulo: 'Construcción Civil e Infraestructura Vial',
    descripcion:
      'Obras grises, movimientos de tierra, drenaje pluvial, adoquinado y trabajos en altura.',
    datos: {
      nombrePerfil: 'Infraestructura Civil y Vial — Construcción',
      institucionCliente: 'MINISTERIO DE TRANSPORTE E INFRAESTRUCTURA (MTI)',
      gerenciaPrograma: 'DIRECCIÓN GENERAL DE PROYECTOS VIALES',
      nombreProyectoDefault: 'Mejoramiento Vial y Drenaje Pluvial',
      empresaEjecutora: 'Constructora Ejecutora',
      supervision: 'Supervisión de Infraestructura',
      sectorIndustria: 'Construcción Civil',
      codigoFormato: 'Formato N° 9',
      normativaAplicable: NORMATIVA_POR_SECTOR['Construcción Civil'],
      logoIzquierdo: '',
      logoDerecho: '',
      firmantesFrecuentes: FIRMANTES_EJEMPLO_INICIALES.map((f) => ({ ...f })),
      esActivo: true,
    },
  },
  {
    titulo: 'Sector Eléctrico y Telecomunicaciones',
    descripcion:
      'Líneas energizadas/desenergizadas, subestaciones, tendido de fibra y control LOTO.',
    datos: {
      nombrePerfil: 'Redes Eléctricas y Subestaciones — Sector Eléctrico',
      institucionCliente: 'EMPRESA NACIONAL DE TRANSMISIÓN ELÉCTRICA (ENATREL)',
      gerenciaPrograma: 'GERENCIA DE OPERACIONES Y SEGURIDAD ELÉCTRICA',
      nombreProyectoDefault: 'Mantenimiento y Tendido de Red Eléctrica',
      empresaEjecutora: 'Contratista Electromecánico',
      supervision: 'Supervisión de Operaciones',
      sectorIndustria: 'Eléctrico y Telecomunicaciones',
      codigoFormato: 'Formato N° 9',
      normativaAplicable: NORMATIVA_POR_SECTOR['Eléctrico y Telecomunicaciones'],
      logoIzquierdo: '',
      logoDerecho: '',
      firmantesFrecuentes: FIRMANTES_EJEMPLO_INICIALES.map((f) => ({ ...f })),
      esActivo: true,
    },
  },
  {
    titulo: 'Industria, Manufactura y Mantenimiento',
    descripcion:
      'Mantenimiento mecánico en planta, soldadura, calderas, izaje y manejo de químicos.',
    datos: {
      nombrePerfil: 'Operaciones de Planta — Sector Industrial',
      institucionCliente: 'PLANTA INDUSTRIAL / CLIENTE CORPORATIVO',
      gerenciaPrograma: 'GERENCIA DE MANTENIMIENTO Y SEGURIDAD INDUSTRIAL',
      nombreProyectoDefault: 'Mantenimiento Preventivo y Correctivo en Planta',
      empresaEjecutora: 'Área de Mantenimiento / Contratista',
      supervision: 'Gerencia de Seguridad Industrial',
      sectorIndustria: 'Industrial y Manufactura',
      codigoFormato: 'Formato N° 9',
      normativaAplicable: NORMATIVA_POR_SECTOR['Industrial y Manufactura'],
      logoIzquierdo: '',
      logoDerecho: '',
      firmantesFrecuentes: FIRMANTES_EJEMPLO_INICIALES.map((f) => ({ ...f })),
      esActivo: true,
    },
  },
];
