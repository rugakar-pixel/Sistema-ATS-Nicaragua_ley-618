import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  BLUEPRINT_LIMITS,
  clampString,
  isValidSector,
  sanitizeAtsDocumento,
  sanitizePerfilInput,
} from './validators';
import type {
  AtsDocumentoStructurado,
  EstadoATS,
  PerfilInstitucional,
  PerfilInstitucionalInput,
  RegistroATS,
  SectorIndustria,
} from '../types/ats';

const PERFILES_COL = 'perfiles_institucionales';
const HISTORIAL_COL = 'historial_ats';

function makeSafeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}_${Date.now()}_${rand}`;
}

export function subscribePerfiles(
  uid: string,
  onData: (perfiles: PerfilInstitucional[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  try {
    const q = query(
      collection(db, PERFILES_COL),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc')
    );

    return onSnapshot(
      q,
      (snapshot) => {
        try {
          const items: PerfilInstitucional[] = [];
          for (const d of snapshot.docs) {
            try {
              const data = d.data();
              items.push({
                id: d.id,
                ownerId: String(data.ownerId ?? uid),
                nombrePerfil: String(data.nombrePerfil ?? ''),
                institucionCliente: String(data.institucionCliente ?? ''),
                gerenciaPrograma:
                  typeof data.gerenciaPrograma === 'string' ? data.gerenciaPrograma : '',
                nombreProyectoDefault:
                  typeof data.nombreProyectoDefault === 'string' ? data.nombreProyectoDefault : '',
                empresaEjecutora: String(data.empresaEjecutora ?? ''),
                supervision: String(data.supervision ?? ''),
                sectorIndustria: (data.sectorIndustria ?? 'Construcción Civil') as SectorIndustria,
                codigoFormato: String(data.codigoFormato ?? 'Formato N° 9'),
                normativaAplicable: String(data.normativaAplicable ?? ''),
                logoIzquierdo: typeof data.logoIzquierdo === 'string' ? data.logoIzquierdo : '',
                logoDerecho: typeof data.logoDerecho === 'string' ? data.logoDerecho : '',
                firmantesFrecuentes: Array.isArray(data.firmantesFrecuentes)
                  ? data.firmantesFrecuentes
                  : [],
                esActivo: Boolean(data.esActivo),
                createdAt: data.createdAt,
                updatedAt: data.updatedAt,
              });
            } catch (docErr) {
              console.warn('Documento de perfil omitido por formato inválido:', d.id, docErr);
            }
          }
          onData(items);
        } catch (mapErr) {
          console.warn('Error procesando snapshot de perfiles:', mapErr);
          onData([]);
        }
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, PERFILES_COL);
        } catch (wrapped) {
          if (onError && wrapped instanceof Error) {
            onError(wrapped);
          }
        }
      }
    );
  } catch (setupError) {
    console.warn('Error inicializando suscripción de perfiles en Firestore:', setupError);
    if (onError) {
      onError(setupError instanceof Error ? setupError : new Error(String(setupError)));
    }
    return () => {};
  }
}

export function subscribeHistorialATS(
  uid: string,
  onData: (registros: RegistroATS[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  try {
    const q = query(
      collection(db, HISTORIAL_COL),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc')
    );

    return onSnapshot(
      q,
      (snapshot) => {
        try {
          const items: RegistroATS[] = [];
          for (const d of snapshot.docs) {
            try {
              const data = d.data();
              items.push({
                id: d.id,
                ownerId: String(data.ownerId ?? uid),
                perfilId: String(data.perfilId ?? ''),
                sectorIndustria: (data.sectorIndustria ?? 'Construcción Civil') as SectorIndustria,
                tipoActividad: String(data.tipoActividad ?? ''),
                estado: (data.estado === 'aprobado' ? 'aprobado' : 'borrador') as EstadoATS,
                configuracion_institucional: data.configuracion_institucional,
                datos_generales: data.datos_generales,
                firmantes: data.firmantes,
                epp_requerido: Array.isArray(data.epp_requerido) ? data.epp_requerido : [],
                controles_especificos_entorno: data.controles_especificos_entorno,
                matriz_ats: Array.isArray(data.matriz_ats) ? data.matriz_ats : [],
                resumen_recursos: data.resumen_recursos,
                createdAt: data.createdAt,
                updatedAt: data.updatedAt,
              });
            } catch (docErr) {
              console.warn('Registro ATS omitido por formato inválido:', d.id, docErr);
            }
          }
          onData(items);
        } catch (mapErr) {
          console.warn('Error procesando snapshot de historial ATS:', mapErr);
          onData([]);
        }
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, HISTORIAL_COL);
        } catch (wrapped) {
          if (onError && wrapped instanceof Error) {
            onError(wrapped);
          }
        }
      }
    );
  } catch (setupError) {
    console.warn('Error inicializando suscripción de historial ATS en Firestore:', setupError);
    if (onError) {
      onError(setupError instanceof Error ? setupError : new Error(String(setupError)));
    }
    return () => {};
  }
}

/**
 * Consulta no bloqueante de antecedentes RAG en Firestore.
 * Si Firestore no tiene documentos, falla o tarda más de `timeoutMs`, devuelve []
 * para que la generación del ATS con Gemini continúe sin interrupciones.
 */
export async function consultarAntecedentesSectorSeguro(
  uid: string,
  sectorIndustria: SectorIndustria,
  timeoutMs = 2500
): Promise<RegistroATS[]> {
  try {
    const q = query(
      collection(db, HISTORIAL_COL),
      where('ownerId', '==', uid),
      where('sectorIndustria', '==', sectorIndustria),
      limit(6)
    );

    const snapshot = await Promise.race([
      getDocs(q),
      new Promise<null>((resolve) => {
        setTimeout(() => resolve(null), timeoutMs);
      }),
    ]);

    if (!snapshot) {
      console.warn('Consulta RAG a Firestore superó el tiempo límite; continuando sin antecedentes.');
      return [];
    }

    const resultados: RegistroATS[] = [];
    for (const d of snapshot.docs) {
      try {
        const data = d.data();
        resultados.push({
          id: d.id,
          ownerId: String(data.ownerId ?? uid),
          perfilId: String(data.perfilId ?? ''),
          sectorIndustria: (data.sectorIndustria ?? sectorIndustria) as SectorIndustria,
          tipoActividad: String(data.tipoActividad ?? ''),
          estado: (data.estado === 'aprobado' ? 'aprobado' : 'borrador') as EstadoATS,
          configuracion_institucional: data.configuracion_institucional,
          datos_generales: data.datos_generales,
          firmantes: data.firmantes,
          epp_requerido: Array.isArray(data.epp_requerido) ? data.epp_requerido : [],
          controles_especificos_entorno: data.controles_especificos_entorno,
          matriz_ats: Array.isArray(data.matriz_ats) ? data.matriz_ats : [],
          resumen_recursos: data.resumen_recursos,
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
        });
      } catch (docErr) {
        console.warn('Antecedente RAG omitido por formato inválido:', d.id, docErr);
      }
    }
    return resultados;
  } catch (error) {
    console.warn('Consulta RAG en Firestore falló; continuando generación con Gemini:', error);
    return [];
  }
}

export async function crearPerfilInstitucional(
  uid: string,
  input: PerfilInstitucionalInput,
  perfilesExistentes: PerfilInstitucional[]
): Promise<string> {
  const perfilId = makeSafeId('perfil');
  const path = `${PERFILES_COL}/${perfilId}`;
  const clean = sanitizePerfilInput(input);

  try {
    const batch = writeBatch(db);
    if (clean.esActivo) {
      for (const p of perfilesExistentes) {
        if (p.esActivo) {
          batch.update(doc(db, PERFILES_COL, p.id), {
            esActivo: false,
            updatedAt: serverTimestamp(),
          });
        }
      }
    }

    batch.set(doc(db, PERFILES_COL, perfilId), {
      ownerId: uid,
      nombrePerfil: clean.nombrePerfil,
      institucionCliente: clean.institucionCliente,
      gerenciaPrograma: clean.gerenciaPrograma ?? '',
      nombreProyectoDefault: clean.nombreProyectoDefault ?? '',
      empresaEjecutora: clean.empresaEjecutora,
      supervision: clean.supervision,
      sectorIndustria: clean.sectorIndustria,
      codigoFormato: clean.codigoFormato,
      normativaAplicable: clean.normativaAplicable,
      logoIzquierdo: clean.logoIzquierdo ?? '',
      logoDerecho: clean.logoDerecho ?? '',
      firmantesFrecuentes: clean.firmantesFrecuentes,
      esActivo: clean.esActivo || perfilesExistentes.length === 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    return perfilId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function actualizarPerfilInstitucional(
  perfilId: string,
  input: PerfilInstitucionalInput,
  perfilesExistentes: PerfilInstitucional[]
): Promise<void> {
  const path = `${PERFILES_COL}/${perfilId}`;
  const clean = sanitizePerfilInput(input);

  try {
    const batch = writeBatch(db);
    if (clean.esActivo) {
      for (const p of perfilesExistentes) {
        if (p.id !== perfilId && p.esActivo) {
          batch.update(doc(db, PERFILES_COL, p.id), {
            esActivo: false,
            updatedAt: serverTimestamp(),
          });
        }
      }
    }

    batch.update(doc(db, PERFILES_COL, perfilId), {
      nombrePerfil: clean.nombrePerfil,
      institucionCliente: clean.institucionCliente,
      gerenciaPrograma: clean.gerenciaPrograma ?? '',
      nombreProyectoDefault: clean.nombreProyectoDefault ?? '',
      empresaEjecutora: clean.empresaEjecutora,
      supervision: clean.supervision,
      sectorIndustria: clean.sectorIndustria,
      codigoFormato: clean.codigoFormato,
      normativaAplicable: clean.normativaAplicable,
      logoIzquierdo: clean.logoIzquierdo ?? '',
      logoDerecho: clean.logoDerecho ?? '',
      firmantesFrecuentes: clean.firmantesFrecuentes,
      esActivo: clean.esActivo,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function activarPerfilInstitucional(
  perfilId: string,
  perfilesExistentes: PerfilInstitucional[]
): Promise<void> {
  const path = `${PERFILES_COL}/${perfilId}`;
  try {
    const batch = writeBatch(db);
    for (const p of perfilesExistentes) {
      if (p.id === perfilId && !p.esActivo) {
        batch.update(doc(db, PERFILES_COL, p.id), {
          esActivo: true,
          updatedAt: serverTimestamp(),
        });
      } else if (p.id !== perfilId && p.esActivo) {
        batch.update(doc(db, PERFILES_COL, p.id), {
          esActivo: false,
          updatedAt: serverTimestamp(),
        });
      }
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function eliminarPerfilInstitucional(perfilId: string): Promise<void> {
  const path = `${PERFILES_COL}/${perfilId}`;
  try {
    await deleteDoc(doc(db, PERFILES_COL, perfilId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function guardarNuevoATS(params: {
  uid: string;
  perfilId: string;
  sectorIndustria: SectorIndustria;
  tipoActividad: string;
  documento: AtsDocumentoStructurado;
  estado?: EstadoATS;
}): Promise<string> {
  const atsId = makeSafeId('ats');
  const path = `${HISTORIAL_COL}/${atsId}`;
  const cleanDoc = sanitizeAtsDocumento(params.documento);
  const sectorIndustria: SectorIndustria = isValidSector(params.sectorIndustria)
    ? params.sectorIndustria
    : isValidSector(cleanDoc.configuracion_institucional.sector_industria)
      ? cleanDoc.configuracion_institucional.sector_industria
      : 'Construcción Civil';
  const tipoActividad = clampString(
    params.tipoActividad,
    BLUEPRINT_LIMITS.TIPO_ACTIVIDAD_MAX,
    cleanDoc.datos_generales.actividad_principal || 'Análisis de Tarea Segura',
    BLUEPRINT_LIMITS.TIPO_ACTIVIDAD_MIN
  );

  try {
    await setDoc(doc(db, HISTORIAL_COL, atsId), {
      ownerId: params.uid,
      perfilId: params.perfilId,
      sectorIndustria,
      tipoActividad,
      estado: params.estado === 'aprobado' ? 'aprobado' : 'borrador',
      configuracion_institucional: cleanDoc.configuracion_institucional,
      datos_generales: cleanDoc.datos_generales,
      firmantes: cleanDoc.firmantes,
      epp_requerido: cleanDoc.epp_requerido,
      controles_especificos_entorno: cleanDoc.controles_especificos_entorno,
      matriz_ats: cleanDoc.matriz_ats,
      resumen_recursos: cleanDoc.resumen_recursos,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return atsId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function actualizarBorradorATS(params: {
  atsId: string;
  sectorIndustria: SectorIndustria;
  tipoActividad: string;
  documento: AtsDocumentoStructurado;
}): Promise<void> {
  const path = `${HISTORIAL_COL}/${params.atsId}`;
  const cleanDoc = sanitizeAtsDocumento(params.documento);
  const sectorIndustria: SectorIndustria = isValidSector(params.sectorIndustria)
    ? params.sectorIndustria
    : isValidSector(cleanDoc.configuracion_institucional.sector_industria)
      ? cleanDoc.configuracion_institucional.sector_industria
      : 'Construcción Civil';
  const tipoActividad = clampString(
    params.tipoActividad,
    BLUEPRINT_LIMITS.TIPO_ACTIVIDAD_MAX,
    cleanDoc.datos_generales.actividad_principal || 'Análisis de Tarea Segura',
    BLUEPRINT_LIMITS.TIPO_ACTIVIDAD_MIN
  );

  try {
    await updateDoc(doc(db, HISTORIAL_COL, params.atsId), {
      sectorIndustria,
      tipoActividad,
      estado: 'borrador',
      configuracion_institucional: cleanDoc.configuracion_institucional,
      datos_generales: cleanDoc.datos_generales,
      firmantes: cleanDoc.firmantes,
      epp_requerido: cleanDoc.epp_requerido,
      controles_especificos_entorno: cleanDoc.controles_especificos_entorno,
      matriz_ats: cleanDoc.matriz_ats,
      resumen_recursos: cleanDoc.resumen_recursos,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function actualizarYAprobarATS(params: {
  atsId: string;
  sectorIndustria: SectorIndustria;
  tipoActividad: string;
  documento: AtsDocumentoStructurado;
}): Promise<void> {
  const path = `${HISTORIAL_COL}/${params.atsId}`;
  const cleanDoc = sanitizeAtsDocumento(params.documento);
  const sectorIndustria: SectorIndustria = isValidSector(params.sectorIndustria)
    ? params.sectorIndustria
    : isValidSector(cleanDoc.configuracion_institucional.sector_industria)
      ? cleanDoc.configuracion_institucional.sector_industria
      : 'Construcción Civil';
  const tipoActividad = clampString(
    params.tipoActividad,
    BLUEPRINT_LIMITS.TIPO_ACTIVIDAD_MAX,
    cleanDoc.datos_generales.actividad_principal || 'Análisis de Tarea Segura',
    BLUEPRINT_LIMITS.TIPO_ACTIVIDAD_MIN
  );

  try {
    await updateDoc(doc(db, HISTORIAL_COL, params.atsId), {
      sectorIndustria,
      tipoActividad,
      estado: 'aprobado',
      configuracion_institucional: cleanDoc.configuracion_institucional,
      datos_generales: cleanDoc.datos_generales,
      firmantes: cleanDoc.firmantes,
      epp_requerido: cleanDoc.epp_requerido,
      controles_especificos_entorno: cleanDoc.controles_especificos_entorno,
      matriz_ats: cleanDoc.matriz_ats,
      resumen_recursos: cleanDoc.resumen_recursos,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function aprobarATS(atsId: string): Promise<void> {
  const path = `${HISTORIAL_COL}/${atsId}`;
  try {
    await updateDoc(doc(db, HISTORIAL_COL, atsId), {
      estado: 'aprobado',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function eliminarATS(atsId: string): Promise<void> {
  const path = `${HISTORIAL_COL}/${atsId}`;
  try {
    await deleteDoc(doc(db, HISTORIAL_COL, atsId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
