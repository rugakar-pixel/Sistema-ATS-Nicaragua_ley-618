import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeightRule,
  ImageRun,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';
import type { AtsDocumentoStructurado, FirmantePair } from '../types/ats';

export interface DocxPerfilOptions {
  logoIzquierdo?: string;
  logoDerecho?: string;
  gerenciaPrograma?: string;
  nombreProyectoDefault?: string;
}

const FONT_FAMILY = 'Arial';
const BLACK = '000000';
const GRAY_BAR_FILL = 'D9D9D9';
const OLIVE_BAR_FILL = 'A9D08E';
const SKY_BLUE_FILL = '29ABE2';

const SOLID_BORDER = { style: BorderStyle.SINGLE, size: 6, color: BLACK };
const NONE_BORDER = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };

function allBlackBorders() {
  return {
    top: SOLID_BORDER,
    bottom: SOLID_BORDER,
    left: SOLID_BORDER,
    right: SOLID_BORDER,
  };
}

function noBorders() {
  return {
    top: NONE_BORDER,
    bottom: NONE_BORDER,
    left: NONE_BORDER,
    right: NONE_BORDER,
  };
}

interface ParsedImage {
  data: Uint8Array;
  type: 'png' | 'jpg' | 'gif' | 'bmp';
  width: number;
  height: number;
}

function readPngDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 24) return null;
  if (bytes[0] !== 0x89 || bytes[1] !== 0x50 || bytes[2] !== 0x4e || bytes[3] !== 0x47) {
    return null;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16, false);
  const height = view.getUint32(20, false);
  if (width > 0 && height > 0) return { width, height };
  return null;
}

function readJpegDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset++;
      continue;
    }
    const marker = bytes[offset + 1];
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      const height = (bytes[offset + 5] << 8) | bytes[offset + 6];
      const width = (bytes[offset + 7] << 8) | bytes[offset + 8];
      if (width > 0 && height > 0) return { width, height };
      return null;
    }
    const segmentLength = (bytes[offset + 2] << 8) | bytes[offset + 3];
    if (segmentLength < 2) break;
    offset += 2 + segmentLength;
  }
  return null;
}

function parseLogoDataUrl(dataUrl?: string): ParsedImage | null {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|gif|bmp);base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) return null;

  const rawSubtype = match[1].toLowerCase();
  const type: 'png' | 'jpg' | 'gif' | 'bmp' = rawSubtype === 'jpeg' ? 'jpg' : (rawSubtype as 'png' | 'jpg' | 'gif' | 'bmp');
  const base64 = match[2];

  try {
    const binaryString = atob(base64);
    const bytes = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }

    const natural =
      type === 'png'
        ? readPngDimensions(bytes)
        : type === 'jpg'
          ? readJpegDimensions(bytes)
          : null;

    const maxW = 115;
    const maxH = 55;
    let width = maxW;
    let height = maxH;

    if (natural && natural.width > 0 && natural.height > 0) {
      const scale = Math.min(maxW / natural.width, maxH / natural.height);
      width = Math.max(24, Math.round(natural.width * scale));
      height = Math.max(18, Math.round(natural.height * scale));
    }

    return { data: bytes, type, width, height };
  } catch {
    return null;
  }
}

function makeLogoCell(
  dataUrl: string | undefined,
  alignment: (typeof AlignmentType)[keyof typeof AlignmentType],
  widthPercent: number
): TableCell {
  const parsed = parseLogoDataUrl(dataUrl);
  if (parsed) {
    return new TableCell({
      width: { size: widthPercent, type: WidthType.PERCENTAGE },
      verticalAlign: VerticalAlign.CENTER,
      borders: noBorders(),
      margins: { top: 20, bottom: 20, left: 20, right: 20 },
      children: [
        new Paragraph({
          alignment,
          children: [
            new ImageRun({
              data: parsed.data,
              type: parsed.type,
              transformation: {
                width: parsed.width,
                height: parsed.height,
              },
            }),
          ],
        }),
      ],
    });
  }

  return new TableCell({
    width: { size: widthPercent, type: WidthType.PERCENTAGE },
    verticalAlign: VerticalAlign.CENTER,
    borders: noBorders(),
    margins: { top: 20, bottom: 20, left: 20, right: 20 },
    children: [new Paragraph({ children: [] })],
  });
}

function distributeIntoColumns(items: string[], numCols = 4): string[][] {
  const cols: string[][] = Array.from({ length: numCols }, () => []);
  const total = items.length;
  if (total === 0) return cols;

  const base = Math.floor(total / numCols);
  const extra = total % numCols;
  let offset = 0;

  for (let c = 0; c < numCols; c++) {
    const count = base + (c < extra ? 1 : 0);
    cols[c] = items.slice(offset, offset + count);
    offset += count;
  }
  return cols;
}

function makeCheckParagraphs(
  items: string[],
  fontSize = 18,
  options?: { emptyAsBlank?: boolean; spacingAfter?: number; spacingBefore?: number }
): Paragraph[] {
  const cleanItems = items.map((s) => s.trim()).filter(Boolean);
  if (cleanItems.length === 0) {
    if (options?.emptyAsBlank) {
      return [new Paragraph({ children: [] })];
    }
    return [
      new Paragraph({
        children: [
          new TextRun({
            text: '—',
            size: fontSize,
            font: FONT_FAMILY,
            color: BLACK,
          }),
        ],
      }),
    ];
  }

  const before = options?.spacingBefore ?? 15;
  const after = options?.spacingAfter ?? 25;

  return cleanItems.map(
    (item) =>
      new Paragraph({
        spacing: { before, after },
        indent: { left: 220, hanging: 220 },
        children: [
          new TextRun({
            text: '✓  ',
            bold: true,
            size: fontSize,
            font: FONT_FAMILY,
            color: BLACK,
          }),
          new TextRun({
            text: item.replace(/^[✓✔•\-–\s]+/, ''),
            size: fontSize,
            font: FONT_FAMILY,
            color: BLACK,
          }),
        ],
      })
  );
}

function splitAccionesCriticas(raw: string): string[] {
  const trimmed = (raw || '').trim();
  if (!trimmed) return [];

  // Prefer explicit line breaks or bullet symbols
  let lines = trimmed
    .split(/\r?\n|(?=[✓✔•])/)
    .map((line) => line.replace(/^[✓✔•\-–*\s]+/, '').trim())
    .filter(Boolean);

  // If the model returned a single long paragraph separated by semicolons or numbered items
  if (lines.length === 1 && lines[0].includes(';')) {
    lines = lines[0]
      .split(/\s*;\s*/)
      .map((s) => s.trim())
      .filter(Boolean);
  }

  return lines;
}

function formatCargoLines(cargo: string): string[] {
  const clean = (cargo || '').trim();
  if (!clean) return ['—'];
  if (clean.includes(' — ')) {
    return clean.split(' — ').map((s) => s.trim()).filter(Boolean);
  }
  if (clean.includes(' - ')) {
    return clean.split(' - ').map((s) => s.trim()).filter(Boolean);
  }
  return [clean];
}

function formatPeriodo(fechaInicio: string, fechaFin: string): string {
  const ini = (fechaInicio || '').trim();
  const fin = (fechaFin || '').trim();
  if (ini && fin && ini !== fin) {
    return `${ini} al ${fin}`;
  }
  return ini || fin || 'Por definir';
}

function buildOfficialHeader(
  ats: AtsDocumentoStructurado,
  perfilOpts?: DocxPerfilOptions
): Header {
  const cfg = ats.configuracion_institucional;
  const dg = ats.datos_generales;

  const gerenciaRaw = (cfg.gerencia_programa || perfilOpts?.gerenciaPrograma || '').trim();
  const gerenciaLines = gerenciaRaw
    ? gerenciaRaw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
    : [];

  const nombreProyecto =
    (dg.nombre_proyecto || perfilOpts?.nombreProyectoDefault || cfg.sector_industria || '').trim() ||
    'Proyecto de Obra / Mantenimiento';

  const topHeaderTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: noBorders(),
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          makeLogoCell(perfilOpts?.logoIzquierdo, AlignmentType.LEFT, 22),
          new TableCell({
            width: { size: 56, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            borders: noBorders(),
            margins: { top: 20, bottom: 20, left: 40, right: 40 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { after: gerenciaLines.length > 0 ? 50 : 20 },
                children: [
                  new TextRun({
                    text: cfg.institucion_cliente.toUpperCase(),
                    bold: true,
                    size: 20,
                    font: FONT_FAMILY,
                    color: BLACK,
                  }),
                ],
              }),
              ...gerenciaLines.map(
                (line) =>
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    spacing: { after: 20 },
                    children: [
                      new TextRun({
                        text: line.toUpperCase(),
                        bold: true,
                        size: 17,
                        font: FONT_FAMILY,
                        color: BLACK,
                      }),
                    ],
                  })
              ),
            ],
          }),
          makeLogoCell(perfilOpts?.logoDerecho, AlignmentType.RIGHT, 22),
        ],
      }),
    ],
  });

  const oliveBannerTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: 100, type: WidthType.PERCENTAGE },
            shading: { fill: OLIVE_BAR_FILL, type: ShadingType.CLEAR },
            borders: allBlackBorders(),
            margins: { top: 25, bottom: 25, left: 80, right: 80 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 0, after: 0, line: 220 },
                children: [
                  new TextRun({
                    text: 'PLAN DE HIGIENE Y SEGURIDAD',
                    bold: true,
                    size: 19,
                    font: FONT_FAMILY,
                    color: BLACK,
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });

  const labelCellProps = {
    width: { size: 22, type: WidthType.PERCENTAGE },
    verticalAlign: VerticalAlign.BOTTOM,
    borders: noBorders(),
    margins: { top: 20, bottom: 20, left: 20, right: 60 },
  };

  const underlinedValueBorders = {
    top: NONE_BORDER,
    left: NONE_BORDER,
    right: NONE_BORDER,
    bottom: SOLID_BORDER,
  };

  const valueCellProps = {
    width: { size: 46, type: WidthType.PERCENTAGE },
    verticalAlign: VerticalAlign.BOTTOM,
    borders: underlinedValueBorders,
    margins: { top: 20, bottom: 20, left: 40, right: 40 },
  };

  const compactRowSpacing = { before: 0, after: 15, line: 220 };

  const spacerCellProps = {
    width: { size: 3, type: WidthType.PERCENTAGE },
    borders: noBorders(),
    children: [
      new Paragraph({
        spacing: compactRowSpacing,
        children: [new TextRun({ text: '', size: 4 })],
      }),
    ],
  };

  const projectBlockTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: noBorders(),
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            ...labelCellProps,
            children: [
              new Paragraph({
                spacing: compactRowSpacing,
                children: [
                  new TextRun({
                    text: 'Nombre del Proyecto:',
                    bold: true,
                    size: 17,
                    font: FONT_FAMILY,
                    color: BLACK,
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            ...valueCellProps,
            children: [
              new Paragraph({
                alignment: AlignmentType.LEFT,
                spacing: compactRowSpacing,
                children: [
                  new TextRun({
                    text: nombreProyecto,
                    bold: true,
                    size: 17,
                    font: FONT_FAMILY,
                    color: BLACK,
                  }),
                ],
              }),
            ],
          }),
          new TableCell(spacerCellProps),
          new TableCell({
            rowSpan: 4,
            width: { size: 29, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            shading: { fill: SKY_BLUE_FILL, type: ShadingType.CLEAR },
            borders: allBlackBorders(),
            margins: { top: 60, bottom: 60, left: 100, right: 100 },
            children: [
              new Paragraph({
                alignment: AlignmentType.LEFT,
                spacing: { before: 0, after: 25 },
                children: [
                  new TextRun({
                    text: `${cfg.codigo_formato}:`,
                    bold: true,
                    size: 18,
                    font: FONT_FAMILY,
                    color: BLACK,
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.LEFT,
                spacing: { before: 0, after: 0 },
                children: [
                  new TextRun({
                    text: 'Análisis de Tarea Segura (ATS)',
                    bold: true,
                    size: 18,
                    font: FONT_FAMILY,
                    color: BLACK,
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            ...labelCellProps,
            children: [
              new Paragraph({
                spacing: compactRowSpacing,
                children: [
                  new TextRun({
                    text: 'Ubicación del Proyecto:',
                    bold: true,
                    size: 17,
                    font: FONT_FAMILY,
                    color: BLACK,
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            ...valueCellProps,
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: compactRowSpacing,
                children: [
                  new TextRun({
                    text: dg.ubicacion_municipio || '—',
                    bold: true,
                    size: 17,
                    font: FONT_FAMILY,
                    color: BLACK,
                  }),
                ],
              }),
            ],
          }),
          new TableCell(spacerCellProps),
        ],
      }),
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            ...labelCellProps,
            children: [
              new Paragraph({
                spacing: compactRowSpacing,
                children: [
                  new TextRun({
                    text: 'Empresa Constructora:',
                    bold: true,
                    size: 17,
                    font: FONT_FAMILY,
                    color: BLACK,
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            ...valueCellProps,
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: compactRowSpacing,
                children: [
                  new TextRun({
                    text: cfg.empresa_ejecutora || '—',
                    bold: true,
                    size: 17,
                    font: FONT_FAMILY,
                    color: BLACK,
                  }),
                ],
              }),
            ],
          }),
          new TableCell(spacerCellProps),
        ],
      }),
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            ...labelCellProps,
            children: [
              new Paragraph({
                spacing: compactRowSpacing,
                children: [
                  new TextRun({
                    text: 'Supervisión Externa:',
                    bold: true,
                    size: 17,
                    font: FONT_FAMILY,
                    color: BLACK,
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            ...valueCellProps,
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: compactRowSpacing,
                children: [
                  new TextRun({
                    text: cfg.supervision || '—',
                    bold: true,
                    size: 17,
                    font: FONT_FAMILY,
                    color: BLACK,
                  }),
                ],
              }),
            ],
          }),
          new TableCell(spacerCellProps),
        ],
      }),
    ],
  });

  const compactHeaderSpacer = (line = 60) =>
    new Paragraph({
      spacing: { before: 0, after: 0, line },
      children: [new TextRun({ text: '', size: 4 })],
    });

  return new Header({
    children: [
      topHeaderTable,
      compactHeaderSpacer(55),
      oliveBannerTable,
      compactHeaderSpacer(55),
      projectBlockTable,
      compactHeaderSpacer(70),
    ],
  });
}

function buildOfficialFooter(): Footer {
  return new Footer({
    children: [
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        spacing: { before: 60 },
        children: [
          new TextRun({
            text: 'Página ',
            size: 19,
            font: FONT_FAMILY,
            color: BLACK,
          }),
          new TextRun({
            children: [PageNumber.CURRENT],
            size: 19,
            font: FONT_FAMILY,
            color: BLACK,
          }),
          new TextRun({
            text: ' de ',
            size: 19,
            font: FONT_FAMILY,
            color: BLACK,
          }),
          new TextRun({
            children: [PageNumber.TOTAL_PAGES],
            size: 19,
            font: FONT_FAMILY,
            color: BLACK,
          }),
        ],
      }),
    ],
  });
}

export function descargarJsonATS(ats: AtsDocumentoStructurado, nombreArchivo?: string) {
  const payloadLimpio: AtsDocumentoStructurado = {
    configuracion_institucional: ats.configuracion_institucional,
    datos_generales: ats.datos_generales,
    firmantes: ats.firmantes,
    epp_requerido: ats.epp_requerido,
    controles_especificos_entorno: ats.controles_especificos_entorno,
    matriz_ats: ats.matriz_ats,
    resumen_recursos: ats.resumen_recursos,
  };

  const blob = new Blob([JSON.stringify(payloadLimpio, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const slug = (nombreArchivo || ats.configuracion_institucional.codigo_formato || 'ATS_Ley618')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .slice(0, 60);
  link.href = url;
  link.download = `${slug}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export async function descargarDocxATS(
  ats: AtsDocumentoStructurado,
  nombreArchivo?: string,
  perfilOpts?: DocxPerfilOptions
) {
  const { configuracion_institucional: cfg, datos_generales: dg } = ats;

  const equipoDesarrollo: FirmantePair[] =
    ats.firmantes.equipo_desarrollo && ats.firmantes.equipo_desarrollo.length > 0
      ? ats.firmantes.equipo_desarrollo
      : [ats.firmantes.elaborado_por];

  const revisadoLista: FirmantePair[] =
    ats.firmantes.revisado_por_lista && ats.firmantes.revisado_por_lista.length > 0
      ? ats.firmantes.revisado_por_lista
      : [ats.firmantes.revisado_por];

  const totalFirmantesRows = Math.max(equipoDesarrollo.length, revisadoLista.length, 1);

  // =========================================================================
  // PÁGINA 1: TABLAS DE CONTROL, ACTIVIDAD, FIRMANTES, EPP Y CONTROLES DE ÁREA
  // =========================================================================

  const esRevision = Boolean(dg.es_revision);
  const periodoTexto = formatPeriodo(dg.fecha_inicio, dg.fecha_fin);

  const tablaControlYActividad = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      // Tabla de control superior (Empresa/Municipio | Fecha | Nuevo/Revisado | Total páginas)
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: 45, type: WidthType.PERCENTAGE },
            borders: allBlackBorders(),
            margins: { top: 60, bottom: 60, left: 90, right: 90 },
            children: [
              new Paragraph({
                spacing: { after: 20 },
                children: [
                  new TextRun({
                    text: 'Empresa / Localización (Municipio)',
                    size: 18,
                    font: FONT_FAMILY,
                    color: BLACK,
                  }),
                ],
              }),
              new Paragraph({
                children: [
                  new TextRun({
                    text: `${cfg.empresa_ejecutora} — ${dg.ubicacion_municipio}`.toUpperCase(),
                    bold: true,
                    size: 18,
                    font: FONT_FAMILY,
                    color: BLACK,
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: 26, type: WidthType.PERCENTAGE },
            borders: allBlackBorders(),
            margins: { top: 60, bottom: 60, left: 90, right: 90 },
            children: [
              new Paragraph({
                spacing: { after: 20 },
                children: [
                  new TextRun({
                    text: `Fecha: ${periodoTexto}`,
                    size: 18,
                    font: FONT_FAMILY,
                    color: BLACK,
                  }),
                ],
              }),
              ...(dg.horario_jornada
                ? [
                    new Paragraph({
                      children: [
                        new TextRun({
                          text: `Jornada: ${dg.horario_jornada}`,
                          size: 17,
                          font: FONT_FAMILY,
                          color: BLACK,
                        }),
                      ],
                    }),
                  ]
                : []),
            ],
          }),
          new TableCell({
            width: { size: 13, type: WidthType.PERCENTAGE },
            borders: {
              top: SOLID_BORDER,
              bottom: SOLID_BORDER,
              left: SOLID_BORDER,
              right: NONE_BORDER,
            },
            margins: { top: 60, bottom: 60, left: 80, right: 40 },
            children: [
              new Paragraph({
                spacing: { after: 20 },
                children: [
                  new TextRun({
                    text: `${esRevision ? '☐' : '☑'} Nuevo`,
                    size: 18,
                    font: FONT_FAMILY,
                    color: BLACK,
                  }),
                ],
              }),
              new Paragraph({
                children: [
                  new TextRun({
                    text: `${esRevision ? '☑' : '☐'} Revisado`,
                    size: 18,
                    font: FONT_FAMILY,
                    color: BLACK,
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: 16, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            borders: {
              top: SOLID_BORDER,
              bottom: SOLID_BORDER,
              left: NONE_BORDER,
              right: SOLID_BORDER,
            },
            margins: { top: 60, bottom: 60, left: 30, right: 60 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    text: 'Total páginas: ',
                    size: 18,
                    font: FONT_FAMILY,
                    color: BLACK,
                  }),
                  new TextRun({
                    children: [PageNumber.TOTAL_PAGES],
                    bold: true,
                    size: 18,
                    font: FONT_FAMILY,
                    color: BLACK,
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
      // Fila de Actividad del Trabajo (Descripción)
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            columnSpan: 4,
            borders: allBlackBorders(),
            margins: { top: 70, bottom: 70, left: 100, right: 100 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { after: 30 },
                children: [
                  new TextRun({
                    text: 'Actividad del Trabajo (Descripción):',
                    bold: true,
                    size: 19,
                    font: FONT_FAMILY,
                    color: BLACK,
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { after: 20 },
                children: [
                  new TextRun({
                    text: dg.actividad_principal,
                    bold: true,
                    size: 19,
                    font: FONT_FAMILY,
                    color: BLACK,
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    text: `${dg.tramos_estaciones || ''}${dg.profundidad_altura ? ` (${dg.profundidad_altura})` : ''}`.trim() || '—',
                    bold: true,
                    size: 18,
                    font: FONT_FAMILY,
                    color: BLACK,
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });

  // Tabla de Firmantes (4 columnas: 22% | 28% | 22% | 28%)
  const firmantesRows: TableRow[] = [
    new TableRow({
      tableHeader: true,
      cantSplit: true,
      children: [
        new TableCell({
          width: { size: 22, type: WidthType.PERCENTAGE },
          borders: allBlackBorders(),
          margins: { top: 55, bottom: 55, left: 80, right: 80 },
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              keepNext: true,
              children: [
                new TextRun({
                  text: 'Equipo de desarrollo',
                  bold: true,
                  size: 18,
                  font: FONT_FAMILY,
                  color: BLACK,
                }),
              ],
            }),
          ],
        }),
        new TableCell({
          width: { size: 28, type: WidthType.PERCENTAGE },
          borders: allBlackBorders(),
          margins: { top: 55, bottom: 55, left: 80, right: 80 },
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              keepNext: true,
              children: [
                new TextRun({
                  text: 'Posición / Título',
                  bold: true,
                  size: 18,
                  font: FONT_FAMILY,
                  color: BLACK,
                }),
              ],
            }),
          ],
        }),
        new TableCell({
          width: { size: 22, type: WidthType.PERCENTAGE },
          borders: allBlackBorders(),
          margins: { top: 55, bottom: 55, left: 80, right: 80 },
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              keepNext: true,
              children: [
                new TextRun({
                  text: 'Revisado Por:',
                  bold: true,
                  size: 18,
                  font: FONT_FAMILY,
                  color: BLACK,
                }),
              ],
            }),
          ],
        }),
        new TableCell({
          width: { size: 28, type: WidthType.PERCENTAGE },
          borders: allBlackBorders(),
          margins: { top: 55, bottom: 55, left: 80, right: 80 },
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              keepNext: true,
              children: [
                new TextRun({
                  text: 'Posición / Título',
                  bold: true,
                  size: 18,
                  font: FONT_FAMILY,
                  color: BLACK,
                }),
              ],
            }),
          ],
        }),
      ],
    }),
  ];

  for (let i = 0; i < totalFirmantesRows; i++) {
    const dev = equipoDesarrollo[i];
    const rev = revisadoLista[i];
    const devCargoLines = dev ? formatCargoLines(dev.cargo) : [];
    const revCargoLines = rev ? formatCargoLines(rev.cargo) : [];

    firmantesRows.push(
      new TableRow({
        cantSplit: true,
        height: {
          value: 1008,
          rule: HeightRule.ATLEAST,
        },
        children: [
          new TableCell({
            width: { size: 22, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.TOP,
            borders: allBlackBorders(),
            margins: { top: 60, bottom: 60, left: 80, right: 80 },
            children: [
              new Paragraph({
                alignment: AlignmentType.LEFT,
                children: [
                  new TextRun({
                    text: dev?.nombre || '',
                    size: 18,
                    font: FONT_FAMILY,
                    color: BLACK,
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: 28, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            borders: allBlackBorders(),
            margins: { top: 60, bottom: 60, left: 80, right: 80 },
            children:
              devCargoLines.length > 0
                ? devCargoLines.map(
                    (line) =>
                      new Paragraph({
                        alignment: AlignmentType.CENTER,
                        children: [
                          new TextRun({
                            text: line,
                            size: 18,
                            font: FONT_FAMILY,
                            color: BLACK,
                          }),
                        ],
                      })
                  )
                : [new Paragraph({ children: [] })],
          }),
          new TableCell({
            width: { size: 22, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.TOP,
            borders: allBlackBorders(),
            margins: { top: 60, bottom: 60, left: 80, right: 80 },
            children: [
              new Paragraph({
                alignment: AlignmentType.LEFT,
                children: [
                  new TextRun({
                    text: rev?.nombre || '',
                    size: 18,
                    font: FONT_FAMILY,
                    color: BLACK,
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: 28, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            borders: allBlackBorders(),
            margins: { top: 60, bottom: 60, left: 80, right: 80 },
            children:
              revCargoLines.length > 0
                ? revCargoLines.map(
                    (line) =>
                      new Paragraph({
                        alignment: AlignmentType.CENTER,
                        children: [
                          new TextRun({
                            text: line,
                            size: 18,
                            font: FONT_FAMILY,
                            color: BLACK,
                          }),
                        ],
                      })
                  )
                : [new Paragraph({ children: [] })],
          }),
        ],
      })
    );
  }

  const tablaFirmantes = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: firmantesRows,
  });

  // Bloque EPP (Título centrado en negrita + 4 columnas equilibradas con viñetas ✓)
  const eppList = ats.epp_requerido.map((s) => s.trim()).filter((s) => s.length > 0);
  const eppCols = distributeIntoColumns(eppList, 4);

  const tablaEPP = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            columnSpan: 4,
            borders: allBlackBorders(),
            margins: { top: 45, bottom: 45, left: 80, right: 80 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 0, after: 10 },
                children: [
                  new TextRun({
                    text: 'EL MÍNIMO REQUERIMIENTO DE EQUIPO DE PROTECCIÓN PERSONAL',
                    bold: true,
                    size: 18,
                    font: FONT_FAMILY,
                    color: BLACK,
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 0, after: 0 },
                children: [
                  new TextRun({
                    text: '(VÉASE LAS ACCIONES CRÍTICAS PARA LOS REQUERIMIENTOS ESPECÍFICOS PARA CADA TAREA)',
                    bold: true,
                    size: 17,
                    font: FONT_FAMILY,
                    color: BLACK,
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
      new TableRow({
        cantSplit: true,
        children: eppCols.map(
          (colItems) =>
            new TableCell({
              width: { size: 25, type: WidthType.PERCENTAGE },
              verticalAlign: VerticalAlign.TOP,
              borders: allBlackBorders(),
              margins: { top: 35, bottom: 35, left: 60, right: 60 },
              children: makeCheckParagraphs(colItems, 16, {
                emptyAsBlank: true,
                spacingBefore: 5,
                spacingAfter: 20,
              }),
            })
        ),
      }),
    ],
  });

  // Bloque de Controles de Área (4 columnas)
  const equiposArea =
    ats.controles_especificos_entorno.equipos_y_recursos_area.length > 0
      ? ats.controles_especificos_entorno.equipos_y_recursos_area
      : ats.resumen_recursos.equipos_herramientas;

  const cierreList = ats.controles_especificos_entorno.plan_limpieza_y_cierre
    .map((s) => s.trim())
    .filter(Boolean);

  const tablaControlesArea = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        tableHeader: true,
        cantSplit: true,
        children: [
          'SEÑALIZACIÓN PREVENTIVA',
          'TIPOS DE ADEME',
          'LIMPIEZA AL FINALIZAR LAS OBRAS',
          'EQUIPOS EN EL ÁREA',
        ].map(
          (titulo) =>
            new TableCell({
              width: { size: 25, type: WidthType.PERCENTAGE },
              verticalAlign: VerticalAlign.CENTER,
              borders: allBlackBorders(),
              margins: { top: 60, bottom: 60, left: 70, right: 70 },
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  keepNext: true,
                  children: [
                    new TextRun({
                      text: titulo,
                      bold: true,
                      size: 18,
                      font: FONT_FAMILY,
                      color: BLACK,
                    }),
                  ],
                }),
              ],
            })
        ),
      }),
      new TableRow({
        cantSplit: false,
        children: [
          new TableCell({
            width: { size: 25, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.TOP,
            borders: allBlackBorders(),
            margins: { top: 60, bottom: 60, left: 70, right: 70 },
            children: makeCheckParagraphs(ats.controles_especificos_entorno.senalizacion_preventiva, 17),
          }),
          new TableCell({
            width: { size: 25, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.TOP,
            borders: allBlackBorders(),
            margins: { top: 60, bottom: 60, left: 70, right: 70 },
            children: makeCheckParagraphs(
              ats.controles_especificos_entorno.controles_ingenieria_adicionales,
              17
            ),
          }),
          new TableCell({
            width: { size: 25, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.TOP,
            borders: allBlackBorders(),
            margins: { top: 60, bottom: 60, left: 70, right: 70 },
            children:
              cierreList.length <= 1
                ? [
                    new Paragraph({
                      children: [
                        new TextRun({
                          text: cierreList[0] || 'Se realizará limpieza al finalizar la obra en el punto de trabajo.',
                          size: 17,
                          font: FONT_FAMILY,
                          color: BLACK,
                        }),
                      ],
                    }),
                  ]
                : makeCheckParagraphs(cierreList, 17),
          }),
          new TableCell({
            width: { size: 25, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.TOP,
            borders: allBlackBorders(),
            margins: { top: 60, bottom: 60, left: 70, right: 70 },
            children: makeCheckParagraphs(equiposArea, 17),
          }),
        ],
      }),
    ],
  });

  // =========================================================================
  // MATRIZ PRINCIPAL ATS Y RESUMEN DE RECURSOS (DIVISIÓN INTELIGENTE)
  // =========================================================================

  const tablaMatrizPrincipal = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        tableHeader: true,
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: 22, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            shading: { fill: GRAY_BAR_FILL, type: ShadingType.CLEAR },
            borders: allBlackBorders(),
            margins: { top: 70, bottom: 70, left: 80, right: 80 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                keepNext: true,
                children: [
                  new TextRun({
                    text: 'PASOS DE TAREA',
                    bold: true,
                    size: 19,
                    font: FONT_FAMILY,
                    color: BLACK,
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: 22, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            shading: { fill: GRAY_BAR_FILL, type: ShadingType.CLEAR },
            borders: allBlackBorders(),
            margins: { top: 70, bottom: 70, left: 80, right: 80 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                keepNext: true,
                children: [
                  new TextRun({
                    text: 'PELIGRO POTENCIAL',
                    bold: true,
                    size: 19,
                    font: FONT_FAMILY,
                    color: BLACK,
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: 56, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            shading: { fill: GRAY_BAR_FILL, type: ShadingType.CLEAR },
            borders: allBlackBorders(),
            margins: { top: 70, bottom: 70, left: 80, right: 80 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                keepNext: true,
                children: [
                  new TextRun({
                    text: 'ACCIONES CRÍTICAS PARA ATENUAR LOS PELIGROS',
                    bold: true,
                    size: 19,
                    font: FONT_FAMILY,
                    color: BLACK,
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
      ...ats.matriz_ats.map((fila) => {
        const accionesItems = splitAccionesCriticas(fila.acciones_criticas);
        const pasoLabel = fila.paso_tarea.trim();
        const yaIncluyeActividad = /^\(?\s*actividad\s+\d+/i.test(pasoLabel);

        return new TableRow({
          cantSplit: false,
          children: [
            new TableCell({
              width: { size: 22, type: WidthType.PERCENTAGE },
              verticalAlign: VerticalAlign.CENTER,
              borders: allBlackBorders(),
              margins: { top: 70, bottom: 70, left: 80, right: 80 },
              children: [
                ...(yaIncluyeActividad
                  ? []
                  : [
                      new Paragraph({
                        spacing: { after: 20 },
                        children: [
                          new TextRun({
                            text: `(Actividad ${fila.paso_numero})`,
                            size: 18,
                            font: FONT_FAMILY,
                            color: BLACK,
                          }),
                        ],
                      }),
                    ]),
                new Paragraph({
                  children: [
                    new TextRun({
                      text: pasoLabel,
                      size: 18,
                      font: FONT_FAMILY,
                      color: BLACK,
                    }),
                  ],
                }),
              ],
            }),
            new TableCell({
              width: { size: 22, type: WidthType.PERCENTAGE },
              verticalAlign: VerticalAlign.CENTER,
              borders: allBlackBorders(),
              margins: { top: 70, bottom: 70, left: 80, right: 80 },
              children: [
                new Paragraph({
                  children: [
                    new TextRun({
                      text: fila.peligro_potencial,
                      size: 18,
                      font: FONT_FAMILY,
                      color: BLACK,
                    }),
                  ],
                }),
              ],
            }),
            new TableCell({
              width: { size: 56, type: WidthType.PERCENTAGE },
              verticalAlign: VerticalAlign.TOP,
              borders: allBlackBorders(),
              margins: { top: 70, bottom: 70, left: 80, right: 80 },
              children: makeCheckParagraphs(accionesItems, 18),
            }),
          ],
        });
      }),
    ],
  });

  const bodyChildren: (Paragraph | Table)[] = [
    tablaControlYActividad,
    tablaFirmantes,
    tablaEPP,
    tablaControlesArea,
    tablaMatrizPrincipal,
  ];

  // Tabla Resumen de Personal en Campo, Equipos y Herramientas al final
  const tienePersonal = ats.resumen_recursos.personal_campo.length > 0;
  const tieneEquipos = ats.resumen_recursos.equipos_herramientas.length > 0;

  if (tienePersonal || tieneEquipos) {
    const tablaResumenRecursos = new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          tableHeader: true,
          cantSplit: true,
          children: [
            new TableCell({
              columnSpan: 4,
              shading: { fill: GRAY_BAR_FILL, type: ShadingType.CLEAR },
              borders: allBlackBorders(),
              margins: { top: 60, bottom: 60, left: 80, right: 80 },
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  keepNext: true,
                  children: [
                    new TextRun({
                      text: 'RESUMEN DE PERSONAL EN CAMPO, EQUIPOS Y HERRAMIENTAS',
                      bold: true,
                      size: 19,
                      font: FONT_FAMILY,
                      color: BLACK,
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
        new TableRow({
          tableHeader: true,
          cantSplit: true,
          children: [
            { text: 'ITEM', width: 8 },
            { text: 'NOMBRE DE LA ACTIVIDAD', width: 32 },
            { text: 'PERSONAL DE CAMPO', width: 30 },
            { text: 'EQUIPOS Y HERRAMIENTAS', width: 30 },
          ].map(
            (col) =>
              new TableCell({
                width: { size: col.width, type: WidthType.PERCENTAGE },
                verticalAlign: VerticalAlign.CENTER,
                borders: allBlackBorders(),
                margins: { top: 60, bottom: 60, left: 70, right: 70 },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    keepNext: true,
                    children: [
                      new TextRun({
                        text: col.text,
                        bold: true,
                        size: 18,
                        font: FONT_FAMILY,
                        color: BLACK,
                      }),
                    ],
                  }),
                ],
              })
          ),
        }),
        new TableRow({
          cantSplit: false,
          children: [
            new TableCell({
              width: { size: 8, type: WidthType.PERCENTAGE },
              verticalAlign: VerticalAlign.CENTER,
              borders: allBlackBorders(),
              margins: { top: 60, bottom: 60, left: 70, right: 70 },
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [
                    new TextRun({
                      text: '1',
                      bold: true,
                      size: 18,
                      font: FONT_FAMILY,
                      color: BLACK,
                    }),
                  ],
                }),
              ],
            }),
            new TableCell({
              width: { size: 32, type: WidthType.PERCENTAGE },
              verticalAlign: VerticalAlign.TOP,
              borders: allBlackBorders(),
              margins: { top: 60, bottom: 60, left: 80, right: 80 },
              children: [
                new Paragraph({
                  children: [
                    new TextRun({
                      text: dg.actividad_principal,
                      size: 18,
                      font: FONT_FAMILY,
                      color: BLACK,
                    }),
                  ],
                }),
              ],
            }),
            new TableCell({
              width: { size: 30, type: WidthType.PERCENTAGE },
              verticalAlign: VerticalAlign.TOP,
              borders: allBlackBorders(),
              margins: { top: 60, bottom: 60, left: 70, right: 70 },
              children: makeCheckParagraphs(ats.resumen_recursos.personal_campo, 17),
            }),
            new TableCell({
              width: { size: 30, type: WidthType.PERCENTAGE },
              verticalAlign: VerticalAlign.TOP,
              borders: allBlackBorders(),
              margins: { top: 60, bottom: 60, left: 70, right: 70 },
              children: makeCheckParagraphs(ats.resumen_recursos.equipos_herramientas, 17),
            }),
          ],
        }),
      ],
    });

    bodyChildren.push(
      new Paragraph({ spacing: { before: 160, after: 40 }, children: [] }),
      tablaResumenRecursos
    );
  }

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: {
              width: 12240,
              height: 15840,
            },
            margin: {
              top: 720,
              right: 720,
              bottom: 720,
              left: 720,
              header: 400,
              footer: 280,
            },
          },
        },
        headers: {
          default: buildOfficialHeader(ats, perfilOpts),
        },
        footers: {
          default: buildOfficialFooter(),
        },
        children: bodyChildren,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const slug = (nombreArchivo || cfg.codigo_formato || 'ATS_Ley618')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .slice(0, 60);
  link.href = url;
  link.download = `${slug}.docx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
