import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

interface PerfilPayload {
  institucionCliente: string;
  gerenciaPrograma?: string;
  empresaEjecutora: string;
  supervision: string;
  sectorIndustria: string;
  codigoFormato: string;
  normativaAplicable: string;
}

interface SolicitudPayload {
  nombre_proyecto?: string;
  es_revision?: boolean;
  actividad_principal: string;
  tramos_estaciones: string;
  profundidad_altura: string;
  ubicacion_municipio: string;
  fecha_inicio: string;
  fecha_fin: string;
  horario_jornada: string;
  personal_campo: string[];
  equipos_herramientas: string[];
  elaborado_por: { nombre: string; cargo: string; responsabilidad?: string };
  revisado_por: { nombre: string; cargo: string; responsabilidad?: string };
  equipo_desarrollo?: { nombre: string; cargo: string; responsabilidad?: string }[];
  revisado_por_lista?: { nombre: string; cargo: string; responsabilidad?: string }[];
  observaciones_adicionales?: string;
}

interface RagReferencia {
  tipoActividad: string;
  epp_requerido: string[];
  controles_ingenieria: string[];
  pasos_clave: string[];
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY no está configurada en el servidor. Configura la clave en el panel Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, model: 'gemini-4-hydrogen' });
  });

  app.post('/api/ats/generar', async (req, res) => {
    try {
      const body = req.body as {
        perfil?: PerfilPayload;
        solicitud?: SolicitudPayload;
        antecedentesRag?: RagReferencia[];
      };

      if (!body?.perfil || !body?.solicitud) {
        res.status(400).json({ error: 'Faltan el perfil institucional o los datos de la solicitud ATS.' });
        return;
      }

      if (!body.solicitud.actividad_principal || body.solicitud.actividad_principal.trim().length < 3) {
        res.status(400).json({ error: 'Describe la actividad principal con al menos 3 caracteres.' });
        return;
      }

      const ai = getGeminiClient();

      const promptUsuario = JSON.stringify(
        {
          perfil_institucional_activo: body.perfil,
          datos_de_campo: body.solicitud,
          memoria_tecnica_rag_sector: body.antecedentesRag ?? [],
        },
        null,
        2
      );

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Genera el Análisis de Tarea Segura (ATS) completo conforme a la Ley No. 618 de Nicaragua para los siguientes datos:\n\n${promptUsuario}`,
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: atsResponseSchema,
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'El modelo no devolvió contenido estructurado.' });
        return;
      }

      const parsed = JSON.parse(rawText);
      const equipoDev =
        body.solicitud.equipo_desarrollo && body.solicitud.equipo_desarrollo.length > 0
          ? body.solicitud.equipo_desarrollo
          : [body.solicitud.elaborado_por];
      const revisadoList =
        body.solicitud.revisado_por_lista && body.solicitud.revisado_por_lista.length > 0
          ? body.solicitud.revisado_por_lista
          : [body.solicitud.revisado_por];

      parsed.configuracion_institucional = {
        ...parsed.configuracion_institucional,
        institucion_cliente: body.perfil.institucionCliente,
        gerencia_programa: body.perfil.gerenciaPrograma ?? parsed.configuracion_institucional?.gerencia_programa ?? '',
        empresa_ejecutora: body.perfil.empresaEjecutora,
        supervision: body.perfil.supervision,
        sector_industria: body.perfil.sectorIndustria,
        codigo_formato: body.perfil.codigoFormato,
        normativa_aplicable: body.perfil.normativaAplicable,
      };

      parsed.datos_generales = {
        ...parsed.datos_generales,
        nombre_proyecto: body.solicitud.nombre_proyecto || parsed.datos_generales?.nombre_proyecto || '',
        es_revision: Boolean(body.solicitud.es_revision),
      };

      parsed.firmantes = {
        elaborado_por: equipoDev[0] ?? body.solicitud.elaborado_por,
        revisado_por: revisadoList[0] ?? body.solicitud.revisado_por,
        equipo_desarrollo: equipoDev,
        revisado_por_lista: revisadoList,
      };

      res.json({ ats: parsed });
    } catch (error) {
      console.error('Error generando ATS con Gemini:', error);
      const message = error instanceof Error ? error.message : 'Error interno al generar el ATS.';
      const status = message.includes('GEMINI_API_KEY') ? 500 : 502;
      res.status(status).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Servidor ATS Nicaragua activo en http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Error al iniciar el servidor:', err);
  process.exit(1);
});
