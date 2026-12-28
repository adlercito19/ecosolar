/**
 * Importación en dos pasos:
 *  1. buildImportPreview: compara las filas del proveedor con el catálogo SIN modificar nada.
 *  2. applyImport: guarda solo las filas que el usuario aprobó.
 */
import { classify, type Classification } from './classify';
import { currentPrice } from './prices';
import { matchKey } from './text';
import type { CatalogState, Category, ImportedRow, PriceEntry, PriceSource, Product } from './types';

export type PreviewStatus = 'NEW' | 'PRICE_CHANGE' | 'UNCHANGED' | 'ERROR';

export interface PreviewRow {
  line: number;
  status: PreviewStatus;
  row: ImportedRow;
  /** Producto existente con el que se emparejó. */
  productId?: string;
  matchedBy?: 'SKU' | 'BRAND_MODEL' | 'DESCRIPTION';
  previousCost?: number;
  previousCurrency?: string;
  /** Variación porcentual frente al precio vigente (+0,1 = +10 %). */
  change?: number;
  /** Sugerencia para productos nuevos. */
  classification?: Classification;
  /** Fila anterior del mismo archivo con el mismo producto (no se importa dos veces). */
  duplicateOf?: number;
  issues: string[];
}

export interface ImportPreview {
  supplierId: string;
  date: string;
  source: PriceSource;
  rows: PreviewRow[];
  summary: Record<PreviewStatus, number> & { total: number; largeChanges: number };
}

export interface PreviewOptions {
  supplierId: string;
  /** Fecha de vigencia de los precios (AAAA-MM-DD). */
  date: string;
  source: PriceSource;
  /** Variación a partir de la cual se resalta el cambio de precio (por defecto 15 %). */
  largeChangeThreshold?: number;
}

/**
 * Índices para emparejar filas con el catálogo en O(1) por fila (antes se recorría todo el
 * catálogo por cada fila). Conservan la semántica de `find`: gana el PRIMERO en el arreglo.
 */
export interface MatchIndex {
  bySku: Map<string, string>;
  byId: Map<string, Product>;
  byBrandModel: Map<string, Product>;
  byName: Map<string, Product>;
}

function setFirst<K, V>(m: Map<K, V>, k: K, v: V): void {
  if (!m.has(k)) m.set(k, v);
}

export function buildMatchIndex(state: CatalogState, supplierId: string): MatchIndex {
  const idx: MatchIndex = { bySku: new Map(), byId: new Map(), byBrandModel: new Map(), byName: new Map() };
  for (const sp of state.supplierProducts) {
    if (sp.supplierId === supplierId && sp.supplierSku) setFirst(idx.bySku, matchKey(sp.supplierSku), sp.productId);
  }
  for (const p of state.products) {
    setFirst(idx.byId, p.id, p);
    if (p.brand && p.model) setFirst(idx.byBrandModel, matchKey(p.brand + p.model), p);
    setFirst(idx.byName, matchKey(p.name), p);
  }
  return idx;
}

export function findMatch(
  idx: MatchIndex,
  row: ImportedRow,
): { product: Product; by: PreviewRow['matchedBy'] } | undefined {
  if (row.sku) {
    const productId = idx.bySku.get(matchKey(row.sku));
    const product = productId !== undefined ? idx.byId.get(productId) : undefined;
    if (product) return { product, by: 'SKU' };
  }
  if (row.brand && row.model) {
    const product = idx.byBrandModel.get(matchKey(row.brand + row.model));
    if (product) return { product, by: 'BRAND_MODEL' };
  }
  const product = idx.byName.get(matchKey(row.description));
  return product ? { product, by: 'DESCRIPTION' } : undefined;
}

/** Costos con 4 decimales, como se guardan (decimal(14,4)). */
export const round4 = (x: number): number => Math.round(x * 10000) / 10000;
/** Tope de costo unitario aceptado en una importación (igual que el precio manual). */
export const MAX_UNIT_COST = 10_000_000;

export function buildImportPreview(state: CatalogState, rows: ImportedRow[], opts: PreviewOptions): ImportPreview {
  const threshold = opts.largeChangeThreshold ?? 0.15;
  const seen = new Map<string, number>();
  const index = buildMatchIndex(state, opts.supplierId);
  const out: PreviewRow[] = rows.map((row) => {
    const issues: string[] = [];
    if (row.unitCost === undefined || !Number.isFinite(row.unitCost)) {
      return { line: row.line, status: 'ERROR', row, issues: ['Precio no reconocido'] };
    }
    const cost = round4(row.unitCost);
    if (cost <= 0) return { line: row.line, status: 'ERROR', row, issues: ['Precio demasiado bajo (redondeado a 4 decimales es cero)'] };
    if (cost >= MAX_UNIT_COST) return { line: row.line, status: 'ERROR', row, issues: ['Precio demasiado alto: revisa la columna de precio'] };
    const dupKey = row.sku ? `sku:${matchKey(row.sku)}` : `d:${matchKey(row.description)}`;
    const duplicateOf = seen.get(dupKey);
    if (duplicateOf !== undefined) {
      return { line: row.line, status: 'ERROR', row, duplicateOf, issues: [`Repetido: ya está en la fila ${duplicateOf}`] };
    }
    seen.set(dupKey, row.line);

    const match = findMatch(index, row);
    if (!match) {
      const classification = classify(row.description, row.categoryHint, row.details);
      if (classification.confidence < 0.5) issues.push('Revisar categoría');
      if (row.available === false) issues.push('El proveedor lo indica sin stock');
      return { line: row.line, status: 'NEW', row, classification, issues };
    }
    if (row.available === false) issues.push('El proveedor lo indica sin stock');
    const prev = currentPrice(state.prices, match.product.id, opts.supplierId, opts.date);
    if (!prev) {
      return { line: row.line, status: 'PRICE_CHANGE', row, productId: match.product.id, matchedBy: match.by, issues };
    }
    if (prev.currency !== row.currency) issues.push(`Cambio de moneda: ${prev.currency} → ${row.currency}`);
    // Se compara el costo tal como se guardará (4 decimales) con el guardado.
    const change = prev.currency === row.currency ? cost / prev.unitCost - 1 : undefined;
    const unchanged = change !== undefined && Math.abs(change) < 1e-6;
    if (change !== undefined && Math.abs(change) >= threshold) {
      issues.push(`Variación grande de precio: ${(change * 100).toFixed(1)} %`);
    }
    return {
      line: row.line,
      status: unchanged ? 'UNCHANGED' : 'PRICE_CHANGE',
      row,
      productId: match.product.id,
      matchedBy: match.by,
      previousCost: prev.unitCost,
      previousCurrency: prev.currency,
      change,
      issues,
    };
  });

  const summary = { NEW: 0, PRICE_CHANGE: 0, UNCHANGED: 0, ERROR: 0, total: out.length, largeChanges: 0 };
  for (const r of out) {
    summary[r.status]++;
    if (r.change !== undefined && Math.abs(r.change) >= threshold) summary.largeChanges++;
  }
  return { supplierId: opts.supplierId, date: opts.date, source: opts.source, rows: out, summary };
}

export interface ApplyOptions {
  /** Filas aprobadas por el usuario (por número de fila). Por defecto: todas las que no son ERROR. */
  acceptedLines?: number[];
  /** Categoría corregida por el usuario para productos nuevos. */
  categoryOverrides?: Record<number, Category>;
  batchId: string;
  newId: () => string;
}

export interface ApplyResult {
  state: CatalogState;
  createdProductIds: string[];
  pricesAdded: number;
  /** Disponibilidad indicada por el proveedor en las filas aceptadas (solo las que traen valor; incluye filas sin cambio de precio). */
  availability: Array<{ supplierId: string; productId: string; available: boolean }>;
}

/** Aplica la importación de forma inmutable: devuelve un estado nuevo. */
export function applyImport(state: CatalogState, preview: ImportPreview, opts: ApplyOptions): ApplyResult {
  const accepted = new Set(opts.acceptedLines ?? preview.rows.filter((r) => r.status !== 'ERROR').map((r) => r.line));
  const products = [...state.products];
  const supplierProducts = [...state.supplierProducts];
  const prices = [...state.prices];
  const created: string[] = [];
  const availability: ApplyResult['availability'] = [];
  let pricesAdded = 0;

  for (const pr of preview.rows) {
    if (!accepted.has(pr.line) || pr.status === 'ERROR') continue;
    if (pr.status === 'UNCHANGED') {
      // Sin cambio de precio, pero la disponibilidad sí se actualiza.
      if (pr.productId && typeof pr.row.available === 'boolean') availability.push({ supplierId: preview.supplierId, productId: pr.productId, available: pr.row.available });
      continue;
    }
    let productId = pr.productId;
    if (pr.status === 'NEW') {
      productId = opts.newId();
      const category = opts.categoryOverrides?.[pr.line] ?? pr.classification!.category;
      products.push({
        id: productId,
        name: pr.row.description,
        brand: pr.row.brand,
        model: pr.row.model,
        unit: pr.row.unit ?? 'und',
        category,
        // Datos técnicos extraídos solo si la categoría no fue cambiada por el usuario.
        specs: category === pr.classification!.category ? (pr.classification!.specs as never) : {},
      } as Product);
      created.push(productId);
    }
    const li = supplierProducts.findIndex((sp) => sp.supplierId === preview.supplierId && sp.productId === productId);
    if (li < 0) supplierProducts.push({ supplierId: preview.supplierId, productId: productId!, supplierSku: pr.row.sku });
    else if (!supplierProducts[li]!.supplierSku && pr.row.sku) {
      // Vínculo existente sin código del proveedor: se completa (objeto nuevo, inmutable).
      supplierProducts[li] = { ...supplierProducts[li]!, supplierSku: pr.row.sku };
    }
    const entry: PriceEntry = {
      supplierId: preview.supplierId,
      productId: productId!,
      currency: pr.row.currency ?? 'USD',
      unitCost: round4(pr.row.unitCost!),
      validFrom: preview.date,
      source: preview.source,
      importBatchId: opts.batchId,
    };
    if (pr.row.stock !== undefined) entry.stock = pr.row.stock;
    prices.push(entry);
    pricesAdded++;
    if (typeof pr.row.available === 'boolean') availability.push({ supplierId: preview.supplierId, productId: productId!, available: pr.row.available });
  }
  return { state: { ...state, products, supplierProducts, prices }, createdProductIds: created, pricesAdded, availability };
}
