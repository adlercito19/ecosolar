/**
 * Detección de la fila de encabezados y sugerencia de mapeo de columnas.
 * El usuario confirma o corrige el mapeo una vez por proveedor y queda guardado.
 */
import { normalize } from './text';
import type { ColumnMapping, MappableField } from './types';

/** Sinónimos frecuentes en listas de precios de proveedores peruanos. */
const SYNONYMS: Record<MappableField, RegExp[]> = {
  sku: [/^cod(igo)?\.?$/, /^cod(igo)? (prod|art|item)/, /^sku$/, /^item$/, /^ref(erencia)?\.?$/, /^ref\.? producto$/, /^n(ro|°)? parte/, /^part ?(no|number)/],
  description: [/^desc(ripcion)?\.?$/, /^descripcion del (producto|articulo)/, /^producto$/, /^articulo$/, /^detalle$/, /^nombre( del (producto|articulo))?$/, /^etiqueta$/],
  brand: [/^marca$/, /^fabricante$/, /^brand$/],
  model: [/^modelo\b/, /^model$/, /^ref\.? (proveedor|fabricante)/, /^n(ro|°)? de modelo/],
  price: [/precio/, /^p\.? ?u\.?/, /^costo/, /^valor (unit|venta)/, /^unit price/, /^price/, /^p\. ?venta/, /^importe/],
  currency: [/^moneda$/, /^mon\.?$/, /^currency$/],
  stock: [/^stock/, /^existencia/, /^cant(idad)? disp/],
  unit: [/^und\.?$/, /^unidad( de medida)?$/, /^u\.? ?m\.?$/, /^unid\.?$/],
  category: [/^categoria$/, /^familia$/, /^linea$/, /^grupo$/, /^rubro$/],
  subcategory: [/^sub ?categoria$/, /^sub ?familia$/, /^tipo$/],
  details: [/^descripcion (tecnica|larga|detallada)/, /^caracteristicas/, /^especificaciones/, /^observaciones$/],
  availability: [/^disponib/, /^estado$/],
};

/**
 * Puntaje de una columna de precio: se prefiere el COSTO de compra sin IGV;
 * nunca un precio de venta si existe una columna de costo.
 */
function priceScore(header: string): number {
  const h = normalize(header);
  let score = 0;
  if (/costo|compra|proveedor|distribuidor/.test(h)) score += 4;
  if (/venta|pvp|publico|redondead|sugerido/.test(h)) score -= 4;
  if (priceIncludesVat(header) === false) score += 1;
  return score;
}

export interface HeaderDetection {
  headerRow: number; // índice 0-based en la hoja
  mapping: ColumnMapping;
  /** Texto del encabezado de la columna de precio elegida. */
  priceHeader?: string;
  /** Si el encabezado de precio indica IGV incluido (undefined = no lo dice: preguntar). */
  priceIncludesVat?: boolean;
  /** Campos detectados / campos mínimos requeridos. */
  confidence: number;
  missing: MappableField[];
}

const REQUIRED: MappableField[] = ['description', 'price'];

function matchField(header: string): MappableField | undefined {
  const h = normalize(header);
  if (!h) return undefined;
  if (SYNONYMS.details.some((p) => p.test(h))) return 'details';
  if (SYNONYMS.subcategory.some((p) => p.test(h))) return 'subcategory';
  for (const [field, patterns] of Object.entries(SYNONYMS) as Array<[MappableField, RegExp[]]>) {
    if (patterns.some((p) => p.test(h))) return field;
  }
  return undefined;
}

/** ¿El encabezado de precio indica IGV incluido? undefined = no lo dice. */
export function priceIncludesVat(header: string | undefined): boolean | undefined {
  if (!header) return undefined;
  const h = normalize(header);
  if (/sin igv|s\/igv|no incluye igv|\bneto\b|valor (unit|venta)/.test(h)) return false;
  if (/(con|inc(luye|l)?\.?|c\/) ?igv|igv incl/.test(h)) return true;
  return undefined;
}

export function suggestMapping(headers: string[]): ColumnMapping {
  const mapping: ColumnMapping = {};
  headers.forEach((h, i) => {
    const field = matchField(h);
    if (!field) return;
    if (mapping[field] === undefined) {
      mapping[field] = i;
    } else if (field === 'price' && priceScore(h) > priceScore(headers[mapping.price!]!)) {
      // Varias columnas de precio: costo sin IGV > costo con IGV > precio de venta.
      mapping.price = i;
    }
  });
  return mapping;
}

export interface SheetDetection extends HeaderDetection {
  sheetIndex: number;
  sheetName: string;
}

/**
 * Elige automáticamente la hoja que parece la lista de precios (la de mejor encabezado
 * con descripción y precio). El usuario puede cambiarla en la pantalla.
 */
export function detectBestSheet(sheets: Array<{ name: string; rows: string[][] }>): SheetDetection | undefined {
  let best: SheetDetection | undefined;
  let bestScore = -1;
  sheets.forEach((sheet, i) => {
    const h = detectHeader(sheet.rows);
    if (!h || h.missing.length) return;
    const dataRows = sheet.rows.length - h.headerRow - 1;
    const score = Object.keys(h.mapping).length * 10 + Math.min(dataRows, 1000) / 100;
    if (score > bestScore) {
      bestScore = score;
      best = { ...h, sheetIndex: i, sheetName: sheet.name };
    }
  });
  return best;
}

/** Busca en las primeras filas la que mejor parece un encabezado. */
export function detectHeader(rows: string[][], scanRows = 40): HeaderDetection | undefined {
  let best: { row: number; mapping: ColumnMapping; score: number } | undefined;
  for (let r = 0; r < Math.min(rows.length, scanRows); r++) {
    const mapping = suggestMapping(rows[r] ?? []);
    const score = Object.keys(mapping).length + REQUIRED.filter((f) => mapping[f] !== undefined).length;
    if (!best || score > best.score) best = { row: r, mapping, score };
  }
  if (!best || best.score < 2) return undefined;
  const missing = REQUIRED.filter((f) => best!.mapping[f] === undefined);
  const priceHeader = best.mapping.price !== undefined ? rows[best.row]?.[best.mapping.price] : undefined;
  return {
    headerRow: best.row,
    mapping: best.mapping,
    priceHeader,
    priceIncludesVat: priceIncludesVat(priceHeader),
    confidence: (REQUIRED.length - missing.length) / REQUIRED.length,
    missing,
  };
}
