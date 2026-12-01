import { GoogleGenAI, Type } from '@google/genai';
import { formatAtsDocumentCode } from './documentCode';
import { sanitizeAtsDocumento } from './validators';
import type {
  AtsDocumentoStructurado,
  PerfilInstitucional,
  SectorIndustria,
  SolicitudGeneracionATS,
} from '../types/ats';

declare const process: { env: Record<string, string | undefined> };

export interface RagReferencia {
  tipoActividad: string;
  epp_requerido: string[];
  controles_ingenieria: string[];
  pasos_clave: string[];
}

export interface GenerarAtsParams {
  perfil: Pick<
    PerfilInstitucional,
    | 'institucionCliente'
    | 'gerenciaPrograma'
    | 'empresaEjecutora'
    | 'supervision'
    | 'sectorIndustria'
    | 'codigoFormato'
    | 'normativaAplicable'
  >;
  solicitud: SolicitudGeneracionATS;
  antecedentesRag?: RagReferencia[];
}

const GEMINI_MODEL = 'gemini-4-hydrogen';

const atsResponseSchema = {
  type: Type.OBJECT,
  properties: {
    configuracion_institucional: {
      type: Type.OBJECT,
      properties: {
        institucion_cliente: { type: Type.STRING },
        gerencia_programa: { type: Type.STRING },
        empresa_ejecutora: { type: Type.STRING },
        supervision: { type: Type.STRING },
        sector_industria: { type: Type.STRING },
        codigo_formato: { type: Type.STRING },
        normativa_aplicable: { type: Type.STRING },
      },
      required: [
        'institucion_cliente',
        'empresa_ejecutora',
        'supervision',
        'sector_industria',
        'codigo_formato',
        'normativa_aplicable',
      ],
    },
    datos_generales: {
      type: Type.OBJECT,
      properties: {
        nombre_proyecto: { type: Type.STRING },
        es_revision: { type: Type.BOOLEAN },
        actividad_principal: { type: Type.STRING },
        ubicacion_municipio: { type: Type.STRING },
        tramos_estaciones: { type: Type.STRING },
        profundidad_altura: { type: Type.STRING },
        fecha_inicio: { type: Type.STRING },
        fecha_fin: { type: Type.STRING },
        horario_jornada: { type: Type.STRING },
      },
      required: [
        'actividad_principal',
        'ubicacion_municipio',
        'tramos_estaciones',
        'profundidad_altura',
        'fecha_inicio',
        'fecha_fin',
        'horario_jornada',
      ],
    },
    firmantes: {
      type: Type.OBJECT,
      properties: {
        elaborado_por: {
          type: Type.OBJECT,
          properties: {
            nombre: { type: Type.STRING },
            cargo: { type: Type.STRING },
            responsabilidad: { type: Type.STRING },
          },
          required: ['nombre', 'cargo'],
        },
        revisado_por: {
          type: Type.OBJECT,
          properties: {
            nombre: { type: Type.STRING },
            cargo: { type: Type.STRING },
            responsabilidad: { type: Type.STRING },
          },
          required: ['nombre', 'cargo'],
        },
        equipo_desarrollo: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              nombre: { type: Type.STRING },
              cargo: { type: Type.STRING },
              responsabilidad: { type: Type.STRING },
            },
            required: ['nombre', 'cargo'],
          },
        },
        revisado_por_lista: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              nombre: { type: Type.STRING },
              cargo: { type: Type.STRING },
              responsabilidad: { type: Type.STRING },
            },
            required: ['nombre', 'cargo'],
          },
        },
      },
      required: ['elaborado_por', 'revisado_por', 'equipo_desarrollo', 'revisado_por_lista'],
    },
    epp_requerido: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'EPP mínimo estrictamente filtrado a los riesgos de la tarea.',
    },
    controles_especificos_entorno: {
      type: Type.OBJECT,
      properties: {
        senalizacion_preventiva: { type: Type.ARRAY, items: { type: Type.STRING } },
        controles_ingenieria_adicionales: { type: Type.ARRAY, items: { type: Type.STRING } },
        plan_limpieza_y_cierre: { type: Type.ARRAY, items: { type: Type.STRING } },
        equipos_y_recursos_area: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
      required: [
        'senalizacion_preventiva',
        'controles_ingenieria_adicionales',
        'plan_limpieza_y_cierre',
        'equipos_y_recursos_area',
      ],
    },
    matriz_ats: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          paso_numero: { type: Type.INTEGER },
          paso_tarea: { type: Type.STRING },
          peligro_potencial: { type: Type.STRING },
          acciones_criticas: { type: Type.STRING },
        },
        required: ['paso_numero', 'paso_tarea', 'peligro_potencial', 'acciones_criticas'],
      },
      description: 'Secuencia cronológica de 5 a 8 pasos desde inspección pre-operacional hasta limpieza final.',
    },
    resumen_recursos: {
      type: Type.OBJECT,
      properties: {
        personal_campo: { type: Type.ARRAY, items: { type: Type.STRING } },
        equipos_herramientas: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
      required: ['personal_campo', 'equipos_herramientas'],
    },
  },
  required: [
    'configuracion_institucional',
    'datos_generales',
    'firmantes',
    'epp_requerido',
    'controles_especificos_entorno',
    'matriz_ats',
    'resumen_recursos',
  ],
};

const SYSTEM_INSTRUCTION = `Eres un Especialista Senior en Higiene y Seguridad Laboral de Nicaragua (Ley No. 618, Reglamento Decreto No. 96-2007 y Normativas Técnicas del MITRAB).
Tu función es redactar un Análisis de Tarea Segura (ATS) técnicamente impecable, en español formal sin errores ortográficos, adaptado estrictamente al sector industrial y perfil institucional proporcionado.

REGLAS OBLIGATORIAS DE INGENIERÍA Y NORMATIVA NICARAGÜENSE:
1. Aplica estrictamente la jerarquía de control de la Ley 618 en cada paso de la matriz ATS:
   - Controles de Ingeniería: Según el sector y profundidad/altura indicada. En excavaciones >= 1.20 m exige ademado o entibado (banqueo, placas Saymos, madera o barul según estabilidad del suelo), escalera de acceso cada 7.5 m sobresaliendo 1.0 m, y acopio de material excavado a una distancia mínima de 0.80 m del borde de la zanja. En trabajos eléctricos exige desenergización, verificación de ausencia de tensión, puesta a tierra temporal y bloqueo/etiquetado (LOTO). En industria exige resguardos mecánicos, ventilación forzada o paro de emergencia. En alturas >= 1.80 m exige líneas de vida certificadas y puntos de anclaje independientes.
   - Controles Administrativos: Vigías/banderilleros con paletas PARE/SIGA, contacto visual permanente con operadores de maquinaria, radios de comunicación bidireccionales, señalización vial preventiva (conos, cinta reflectiva, rótulos a distancia reglamentaria), pausas de hidratación y sombra, letrinas portátiles, permisos de trabajo de alto riesgo e iluminación nocturna si aplica.
   - EPP Mínimo: Filtra estrictamente según los peligros reales de la tarea (ej. casco dieléctrico/tipo I, gafas de seguridad con protección UV, guantes de cuero/nitrilo/dieléctricos según riesgo, botas punta metálica o hule con puntera, protección auditiva para maquinaria pesada, faja lumbar o ayuda mecánica para cargas >55 kg según Decreto 96-2007, arnés de cuerpo completo, respirador con filtro específico).
2. Secuencia Lógica y Redacción en Viñetas: Desglosa "matriz_ats" en exactamente 5 a 8 pasos cronológicos: desde (1) charla de seguridad e inspección pre-operacional y señalización del área, pasando por las fases operativas centrales, hasta el último paso de orden, limpieza, retiro de señalización y cierre de jornada. En "acciones_criticas", separa cada medida de control individual en su propia línea usando saltos de línea (\\n) sin viñetas ni guiones iniciales (la plantilla Word colocará automáticamente la marca ✓ al inicio de cada línea). Cuida escrupulosamente la ortografía, acentuación y concordancia gramatical en español.
3. Coherencia con Memoria Técnica (RAG): Si se proporcionan antecedentes previos de ATS aprobados o guardados del mismo sector, reutiliza sus controles probados y mantén la coherencia terminológica sin copiar datos de ubicación ajenos.
4. Respeta exactamente la institución, gerencia/programa, nombre del proyecto, empresa ejecutora, supervisión, código de formato y firmantes enviados por el usuario sin inventar ni alterar nombres institucionales.`;

/**
 * Obtiene la clave configurada en VITE_GEMINI_API_KEY o, como alternativa,
 * la clave guardada localmente por el usuario.
 */
function resolveGeminiApiKey(): string {
  const viteKey =
    typeof import.meta !== 'undefined' && import.meta.env
      ? import.meta.env.VITE_GEMINI_API_KEY
      : '';

  let localKey = '';
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      localKey = window.localStorage.getItem('gemini_api_key') ?? '';
    }
  } catch {
    localKey = '';
  }

  const candidate = (viteKey || localKey || '').trim();
  if (!candidate || candidate === 'MY_GEMINI_API_KEY') {
    return '';
  }
  return candidate;
}

/**
 * Limpia delimitadores markdown (```json ... ```) antes de ejecutar JSON.parse.
 */
function stripMarkdownCodeFences(raw: string): string {
  let clean = raw.trim();
  if (clean.startsWith('```')) {
    clean = clean.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  }
  return clean;
}

function formatGeminiErrorMessage(error: unknown): string {
  const rawMessage = error instanceof Error ? error.message : String(error);
  if (
    rawMessage.includes('API_KEY_INVALID') ||
    rawMessage.includes('PERMISSION_DENIED') ||
    rawMessage.includes('403') ||
    rawMessage.includes('401')
  ) {
    return 'La clave de API de Gemini es inválida o no tiene permisos. Verifica VITE_GEMINI_API_KEY en el archivo .env.';
  }
  if (rawMessage.includes('RESOURCE_EXHAUSTED') || rawMessage.includes('429')) {
    return 'Se alcanzó el límite de solicitudes de Gemini. Espera unos segundos e intenta nuevamente.';
  }
  if (rawMessage.includes('NOT_FOUND') || rawMessage.includes('404')) {
    return `El modelo ${GEMINI_MODEL} no se encuentra disponible temporalmente para esta clave.`;
  }
  return rawMessage || 'Error inesperado al generar el ATS con Gemini.';
}

export async function generarAtsConGemini(
  params: GenerarAtsParams
): Promise<AtsDocumentoStructurado> {
  const { perfil, solicitud, antecedentesRag = [] } = params;

  if (!solicitud.actividad_principal || solicitud.actividad_principal.trim().length < 3) {
    throw new Error('Describe la actividad principal con al menos 3 caracteres.');
  }

  const apiKey = resolveGeminiApiKey();
  if (!apiKey) {
    throw new Error(
      'No se encontró una clave de API de Gemini configurada. Define VITE_GEMINI_API_KEY en el archivo .env.'
    );
  }

  const ai = new GoogleGenAI({ apiKey });

  const promptUsuario = JSON.stringify(
    {
      perfil_institucional_activo: perfil,
      datos_de_campo: solicitud,
      memoria_tecnica_rag_sector: antecedentesRag,
    },
    null,
    2
  );

  let rawText = '';
  try {
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: `Genera el Análisis de Tarea Segura (ATS) completo conforme a la Ley No. 618 de Nicaragua para los siguientes datos:\n\n${promptUsuario}`,
      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        responseMimeType: 'application/json',
        responseSchema: atsResponseSchema,
      },
    });
    rawText = (response.text ?? '').trim();
  } catch (apiError) {
    console.error('Error al invocar Gemini (@google/genai):', apiError);
    throw new Error(formatGeminiErrorMessage(apiError));
  }

  if (!rawText) {
    throw new Error('El modelo Gemini devolvió una respuesta vacía. Intenta nuevamente.');
  }

  const cleanedText = stripMarkdownCodeFences(rawText);

  let parsedRaw: Partial<AtsDocumentoStructurado>;
  try {
    parsedRaw = JSON.parse(cleanedText) as Partial<AtsDocumentoStructurado>;
  } catch (parseError) {
    console.error('Fallo al parsear JSON de Gemini. Texto real recibido:', rawText);
    console.error('Detalle del error de parseo JSON:', parseError);
    throw new Error(
      'La respuesta de Gemini no tuvo un formato JSON válido. Revisa la consola del navegador para ver el texto real recibido.'
    );
  }

  const equipoDev =
    solicitud.equipo_desarrollo && solicitud.equipo_desarrollo.length > 0
      ? solicitud.equipo_desarrollo
      : [solicitud.elaborado_por];

  const revisadoList =
    solicitud.revisado_por_lista && solicitud.revisado_por_lista.length > 0
      ? solicitud.revisado_por_lista
      : [solicitud.revisado_por];

  const merged: AtsDocumentoStructurado = {
    configuracion_institucional: {
      institucion_cliente: perfil.institucionCliente,
      gerencia_programa:
        perfil.gerenciaPrograma ?? parsedRaw.configuracion_institucional?.gerencia_programa ?? '',
      empresa_ejecutora: perfil.empresaEjecutora,
      supervision: perfil.supervision,
      sector_industria: (perfil.sectorIndustria ||
        parsedRaw.configuracion_institucional?.sector_industria ||
        'Construcción Civil') as SectorIndustria,
      codigo_formato: formatAtsDocumentCode(perfil.codigoFormato, 'borrador'),
      normativa_aplicable: perfil.normativaAplicable,
    },
    datos_generales: {
      nombre_proyecto:
        solicitud.nombre_proyecto || parsedRaw.datos_generales?.nombre_proyecto || '',
      es_revision: Boolean(solicitud.es_revision),
      actividad_principal:
        parsedRaw.datos_generales?.actividad_principal || solicitud.actividad_principal,
      ubicacion_municipio:
        parsedRaw.datos_generales?.ubicacion_municipio || solicitud.ubicacion_municipio,
      tramos_estaciones:
        parsedRaw.datos_generales?.tramos_estaciones || solicitud.tramos_estaciones,
      profundidad_altura:
        parsedRaw.datos_generales?.profundidad_altura || solicitud.profundidad_altura,
      fecha_inicio: parsedRaw.datos_generales?.fecha_inicio || solicitud.fecha_inicio,
      fecha_fin: parsedRaw.datos_generales?.fecha_fin || solicitud.fecha_fin,
      horario_jornada: parsedRaw.datos_generales?.horario_jornada || solicitud.horario_jornada,
    },
    firmantes: {
      elaborado_por: equipoDev[0] ?? solicitud.elaborado_por,
      revisado_por: revisadoList[0] ?? solicitud.revisado_por,
      equipo_desarrollo: equipoDev,
      revisado_por_lista: revisadoList,
    },
    epp_requerido: Array.isArray(parsedRaw.epp_requerido) ? parsedRaw.epp_requerido : [],
    controles_especificos_entorno: {
      senalizacion_preventiva: Array.isArray(
        parsedRaw.controles_especificos_entorno?.senalizacion_preventiva
      )
        ? parsedRaw.controles_especificos_entorno.senalizacion_preventiva
        : [],
      controles_ingenieria_adicionales: Array.isArray(
        parsedRaw.controles_especificos_entorno?.controles_ingenieria_adicionales
      )
        ? parsedRaw.controles_especificos_entorno.controles_ingenieria_adicionales
        : [],
      plan_limpieza_y_cierre: Array.isArray(
        parsedRaw.controles_especificos_entorno?.plan_limpieza_y_cierre
      )
        ? parsedRaw.controles_especificos_entorno.plan_limpieza_y_cierre
        : [],
      equipos_y_recursos_area: Array.isArray(
        parsedRaw.controles_especificos_entorno?.equipos_y_recursos_area
      )
        ? parsedRaw.controles_especificos_entorno.equipos_y_recursos_area
        : [],
    },
    matriz_ats: Array.isArray(parsedRaw.matriz_ats) ? parsedRaw.matriz_ats : [],
    resumen_recursos: {
      personal_campo: Array.isArray(parsedRaw.resumen_recursos?.personal_campo)
        ? parsedRaw.resumen_recursos.personal_campo
        : solicitud.personal_campo,
      equipos_herramientas: Array.isArray(parsedRaw.resumen_recursos?.equipos_herramientas)
        ? parsedRaw.resumen_recursos.equipos_herramientas
        : solicitud.equipos_herramientas,
    },
  };

  const sanitizado = sanitizeAtsDocumento(merged);
  return {
    ...sanitizado,
    configuracion_institucional: {
      ...sanitizado.configuracion_institucional,
      codigo_formato: formatAtsDocumentCode(
        sanitizado.configuracion_institucional.codigo_formato,
        'borrador'
      ),
    },
  };
}
