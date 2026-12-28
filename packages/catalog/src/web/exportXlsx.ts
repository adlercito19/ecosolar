/**
 * Exporta el resultado de una importación web a Excel, para revisarlo antes de cargarlo
 * (o para compartirlo). No modifica el catálogo.
 */
import ExcelJS from 'exceljs';
import { classify } from '../classify';
import type { WebImportResult } from './webImport';

export interface ExportInfo {
  sourceUrl: string;
  date: Date;
  vatRate?: number;
}

/**
 * Evita la inyección de fórmulas: un texto del proveedor que empieza con = + - @ (o tabulación)
 * podría ejecutarse como fórmula si el archivo se reexporta a CSV o se carga en otro sistema.
 */
export function safeCell(v: string): string {
  return /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
}

function specsToText(specs: Record<string, unknown>): string {
  return Object.entries(specs)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${k}=${Array.isArray(v) ? v.join('/') : String(v)}`)
    .join('; ');
}

export function webImportToWorkbook(result: WebImportResult, info: ExportInfo): ExcelJS.Workbook {
  const rate = info.vatRate ?? 0.18;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Sistema Solar';
  wb.created = info.date;

  const ws = wb.addWorksheet('Productos', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = [
    { header: 'Código proveedor (SKU)', key: 'sku', width: 18 },
    { header: 'Producto', key: 'name', width: 60 },
    { header: 'Categoría sugerida', key: 'category', width: 18 },
    { header: 'Confianza', key: 'confidence', width: 10 },
    { header: 'Costo sin IGV', key: 'cost', width: 14 },
    { header: 'Precio web con IGV', key: 'price', width: 16 },
    { header: 'Moneda', key: 'currency', width: 8 },
    { header: 'Stock', key: 'stock', width: 10 },
    { header: 'Datos técnicos detectados', key: 'specs', width: 45 },
    { header: 'Categorías en la web', key: 'webCategories', width: 30 },
    { header: 'Enlace', key: 'url', width: 50 },
  ];
  for (const row of result.rows) {
    const c = classify(row.description, row.categoryHint, row.details);
    ws.addRow({
      sku: safeCell(row.sku ?? ''),
      name: safeCell(row.description),
      category: c.category,
      confidence: Math.round(c.confidence * 100) / 100,
      cost: row.unitCost !== undefined ? Math.round(row.unitCost * 100) / 100 : '',
      price: row.unitCost !== undefined ? Math.round(row.unitCost * (1 + rate) * 100) / 100 : '',
      currency: row.currency ?? '',
      stock: row.available === false ? 'Agotado' : row.available ? 'Disponible' : '',
      specs: specsToText(c.specs),
      webCategories: safeCell(row.categoryHint ?? ''),
      url: safeCell(row.raw[1] ?? ''),
    });
  }
  ws.getRow(1).font = { bold: true };
  ws.getColumn('cost').numFmt = '#,##0.00';
  ws.getColumn('price').numFmt = '#,##0.00';
  ws.autoFilter = { from: 'A1', to: 'K1' };

  const np = wb.addWorksheet('Sin precio');
  np.columns = [
    { header: 'Código proveedor (SKU)', key: 'sku', width: 18 },
    { header: 'Producto', key: 'name', width: 60 },
    { header: 'Enlace', key: 'url', width: 50 },
  ];
  for (const p of result.withoutPrice) np.addRow({ sku: safeCell(p.sku ?? ''), name: safeCell(p.name), url: safeCell(p.url ?? '') });
  np.getRow(1).font = { bold: true };

  const meta = wb.addWorksheet('Información');
  meta.columns = [
    { header: 'Dato', key: 'k', width: 32 },
    { header: 'Valor', key: 'v', width: 70 },
  ];
  const signals = Object.entries(result.siteRules.contentSignals).map(([k, v]) => `${k}=${v}`).join(', ');
  meta.addRows([
    { k: 'Origen', v: info.sourceUrl },
    { k: 'Fecha de consulta', v: info.date.toISOString() },
    { k: 'Plataforma de la tienda', v: result.platform },
    { k: 'Productos con precio', v: result.rows.length },
    { k: 'Productos sin precio', v: result.withoutPrice.length },
    { k: 'IGV usado para calcular costo', v: `${Math.round(rate * 100)} % (precio web incluye IGV)` },
    { k: 'Señales de uso del sitio', v: signals || '—' },
    { k: 'Restringe agentes de IA', v: result.siteRules.blocksAiAgents ? 'Sí (no se usó IA)' : 'No' },
  ]);
  meta.getRow(1).font = { bold: true };
  return wb;
}
