/**
 * Convierte las filas de la hoja en filas de importación usando el mapeo de columnas.
 */
import { detectCurrency, parseAmount } from './text';
import type { ColumnMapping, Currency, ImportedRow } from './types';

export interface RowParseOptions {
  headerRow: number;
  mapping: ColumnMapping;
  /** Moneda si la fila y la columna no la indican. */
  defaultCurrency: Currency;
  /** Texto del encabezado de precio (p. ej. "Precio US$") para deducir la moneda. */
  priceHeader?: string;
  /** Los precios del archivo incluyen IGV → se guardan sin IGV dividiendo entre (1 + vatRate). */
  pricesIncludeVat: boolean;
  /** Tasa de IGV (0,18 en Perú). */
  vatRate: number;
}

export interface RowParseResult {
  rows: ImportedRow[];
  /** Filas descartadas (títulos de sección, totales, vacías) con el motivo. */
  skipped: Array<{ line: number; reason: string }>;
}

function cell(row: string[], idx: number | undefined): string | undefined {
  if (idx === undefined) return undefined;
  const v = row[idx]?.trim();
  return v ? v : undefined;
}

export function parseRows(sheetRows: string[][], opts: RowParseOptions): RowParseResult {
  const m = opts.mapping;
  if (m.description === undefined || m.price === undefined) {
    throw new Error('El mapeo debe indicar al menos las columnas de descripción y precio');
  }
  const headerCurrency = opts.priceHeader ? detectCurrency(opts.priceHeader) : undefined;
  const rows: ImportedRow[] = [];
  const skipped: RowParseResult['skipped'] = [];
  let section: string | undefined;

  for (let r = opts.headerRow + 1; r < sheetRows.length; r++) {
    const raw = sheetRows[r] ?? [];
    const line = r + 1;
    const description = cell(raw, m.description);
    const priceText = cell(raw, m.price);
    const filled = raw.filter((c) => c.trim());
    if (filled.length === 0) continue; // fila vacía
    if (!priceText && filled.length === 1) {
      // Una sola celda con texto y sin precio: título de sección ("INVERSORES HÍBRIDOS"),
      // en cualquier columna (suele ir en la primera o en celdas combinadas).
      section = filled[0]!.trim();
      skipped.push({ line, reason: 'Título de sección' });
      continue;
    }
    if (!priceText) {
      skipped.push({ line, reason: 'Sin precio' });
      continue;
    }
    if (!description) {
      skipped.push({ line, reason: 'Sin descripción' });
      continue;
    }
    if (/^(sub)?total\b/i.test(description)) {
      skipped.push({ line, reason: 'Fila de total' });
      continue;
    }
    const parsed = parseAmount(priceText);
    const unitCost = parsed !== undefined && opts.pricesIncludeVat ? parsed / (1 + opts.vatRate) : parsed;
    const currency =
      detectCurrency(cell(raw, m.currency) ?? '') ??
      detectCurrency(priceText ?? '') ??
      headerCurrency ??
      opts.defaultCurrency;
    const stockText = cell(raw, m.stock);
    // La columna "Stock" también puede venir en texto ("Disponible" / "Agotado"), como la deja el exportador web.
    const stockWords = stockText !== undefined && /disponib|agotad|sin stock|sin existencia|no hay|descontinuad|en stock/i.test(stockText) ? stockText : undefined;
    const availText = cell(raw, m.availability) ?? stockWords;
    const available =
      availText === undefined ? undefined : !/sin stock|sin existencia|no hay|agotad|no disponible|^no$|descontinuad/i.test(availText);
    const hint = [cell(raw, m.category) ?? section, cell(raw, m.subcategory)].filter(Boolean).join(' ');
    rows.push({
      line,
      sku: cell(raw, m.sku),
      description,
      brand: cell(raw, m.brand),
      model: cell(raw, m.model),
      unitCost: unitCost !== undefined && unitCost > 0 ? unitCost : undefined,
      currency,
      stock: stockText !== undefined ? parseAmount(stockText) : undefined,
      unit: cell(raw, m.unit),
      categoryHint: hint || undefined,
      details: cell(raw, m.details),
      available,
      raw,
    });
  }
  return { rows, skipped };
}
