/**
 * Formato real de un preciario trabajado para Dolibarr (proveedor peruano, varias hojas).
 * DATOS FICTICIOS: se replica la estructura (hojas, encabezados, fórmulas sin resultado,
 * columnas de costo con/sin IGV y de venta), no los precios reales del usuario.
 */
import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { applyImport, buildImportPreview, detectBestSheet, parseRows, readXlsx, toEngineCatalog, type CatalogState } from '../src';

async function preciario(): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  const cfg = wb.addWorksheet('CONFIGURACION');
  cfg.addRow(['CONFIGURACIÓN GENERAL DEL PRECIARIO']);
  cfg.addRow([]);
  cfg.addRow(['Parámetro', 'Valor', 'Descripción', 'Editable']);
  cfg.addRow(['IGV', 0.18, 'Los precios ya incluyen IGV.', 'Sí']);
  const ws = wb.addWorksheet('PRECIARIO');
  ws.addRow(['PRECIARIO PROVEEDOR X']);
  ws.addRow(['Celdas amarillas: datos editables. Todos los precios del proveedor con IGV incluido.']);
  ws.addRow(['Código', 'Categoría', 'Subcategoría', 'Proveedor', 'Modelo / Ref. proveedor', 'Nombre del producto', 'Marca',
    'Costo proveedor con IGV', 'IGV de compra', 'Costo proveedor sin IGV', 'Margen deseado', 'Valor de venta calculado sin IGV',
    'IGV de venta real', 'Precio de venta redondeado al siguiente sol con IGV', 'Utilidad real sin IGV', 'Margen real',
    'Disponibilidad', 'Importar a Dolibarr', 'Descripción técnica / observaciones']);
  const row = (code: string, cat: string, sub: string, model: string, name: string, cost: number | null, avail: string, details: string) => {
    const r = ws.addRow([code, cat, sub, 'PROV X', model, name, 'MarcaX', cost ?? '', null, null, 0.25, null, null, null, null, null, avail, cost ? 'SI' : 'NO', details]);
    const n = r.number;
    // Columnas calculadas con fórmula; sin precio quedan fórmulas sin resultado (caso real).
    r.getCell(10).value = cost ? { formula: `H${n}/1.18`, result: cost / 1.18 } : ({ formula: `H${n}/1.18` } as ExcelJS.CellFormulaValue);
    r.getCell(12).value = cost ? { formula: `J${n}/0.75`, result: cost / 1.18 / 0.75 } : ({ formula: `J${n}/0.75` } as ExcelJS.CellFormulaValue);
  };
  row('BAT-1', 'Baterías', 'Gel', '', 'Batería de Gel 100 Ah - 12 V', 118, 'Disponible', 'Ciclo profundo 100 Ah - 12 V. Descarga máx. 1000 A durante 5 s; carga máx. 30 A.');
  row('BAT-2', 'Baterías', 'LiFePO4', 'LF48171', 'Batería LiFePO4 LF48171 - 8.75 kWh - 48 V', 236, 'Disponible', '8.75 kWh, bajo voltaje. Hasta 15 unidades en paralelo.');
  row('BAT-3', 'Baterías', 'LiFePO4', 'LF48250', 'Batería LiFePO4 LF48250 - 12.5 kWh - 51.2 V', null, 'SIN STOCK', 'La lista no muestra precio.');
  row('LUM-1', 'Luminarias Solares', 'Alumbrado público', 'D2-100W', 'Luminaria Solar D2-100W - 16000 lm', 59, 'Disponible', 'Panel de 120 W.');
  row('INV-1', 'Inversores', 'Off-Grid', 'IV2024', 'Inversor Controlador IV2024 - 2 kW - 24 V', 118, 'Disponible', 'Voc 30-120 V, potencia FV máxima 1600 W, 60 A, 24 V.');
  row('INV-2', 'Inversores', 'Híbrido', 'IVH6048', 'Inversor Híbrido IVH6048 - 6 kW - 48 V', 177, 'Disponible', '6 kW, 48 V, MPPT fotovoltaico máximo 500 V.');
  const dol = wb.addWorksheet('DOLIBARR_PRODUCTOS');
  dol.addRow(['BASE PARA IMPORTACIÓN']);
  dol.addRow([]);
  dol.addRow(['IMPORTAR', 'Ref. producto', 'Etiqueta', 'Descripción', 'Precio venta sin IGV']);
  dol.addRow(['SI', 'BAT-1', 'Batería', 'x', 133.33]);
  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

describe('Preciario con varias hojas (formato Dolibarr)', () => {
  it('elige la hoja del preciario y la columna de costo sin IGV (no la de venta)', async () => {
    const sheets = await readXlsx(await preciario());
    const d = detectBestSheet(sheets)!;
    expect(d.sheetName).toBe('PRECIARIO');
    expect(d.headerRow).toBe(2);
    expect(d.priceHeader).toBe('Costo proveedor sin IGV');
    expect(d.priceIncludesVat).toBe(false);
    expect(d.mapping).toMatchObject({ sku: 0, category: 1, subcategory: 2, model: 4, description: 5, brand: 6, availability: 16, details: 18 });
  });

  it('importa costos sin IGV, omite filas sin precio y no muestra "[object Object]"', async () => {
    const sheets = await readXlsx(await preciario());
    const d = detectBestSheet(sheets)!;
    const rows = sheets[d.sheetIndex]!.rows;
    expect(rows.flat().some((c) => c.includes('[object'))).toBe(false);
    const p = parseRows(rows, { ...d, defaultCurrency: 'PEN', pricesIncludeVat: false, vatRate: 0.18 });
    expect(p.rows.map((r) => r.sku)).toEqual(['BAT-1', 'BAT-2', 'LUM-1', 'INV-1', 'INV-2']);
    expect(p.rows[0]!.unitCost).toBeCloseTo(100, 9);
    expect(p.skipped).toEqual([{ line: 6, reason: 'Sin precio' }]);
  });

  it('clasifica y extrae datos técnicos (inversor-controlador = inversor; LFP 48 V = 51,2 V)', async () => {
    const sheets = await readXlsx(await preciario());
    const d = detectBestSheet(sheets)!;
    const p = parseRows(sheets[d.sheetIndex]!.rows, { ...d, defaultCurrency: 'PEN', pricesIncludeVat: false, vatRate: 0.18 });
    const st: CatalogState = { suppliers: [{ id: 's', name: 'X', defaultCurrency: 'PEN' }], products: [], supplierProducts: [], prices: [] };
    const prev = buildImportPreview(st, p.rows, { supplierId: 's', date: '2026-12-03', source: 'EXCEL' });
    const by = (sku: string) => prev.rows.find((r) => r.row.sku === sku)!.classification!;
    expect(by('BAT-1')).toMatchObject({ category: 'BATTERY', specs: { chemistry: 'GEL', nominalVoltageV: 12, capacityAh: 100, maxChargeCurrentA: 30, peakDischargeCurrentA: 1000 } });
    expect(by('BAT-2').specs).toMatchObject({ chemistry: 'LFP', capacityAh: 171, maxParallel: 15 });
    expect(by('LUM-1')).toMatchObject({ category: 'LIGHTING', specs: { powerW: 100, lumens: 16000 } });
    expect(by('INV-1')).toMatchObject({ category: 'INVERTER', specs: { type: 'OFF_GRID', batteryVoltageV: 24, maxDcVoltageV: 120, maxPvPowerW: 1600 } });
    // "60 A" suelto, sin decir de qué es: no se adivina (precisión antes que cantidad).
    expect(by('INV-1').specs.maxChargeCurrentA).toBeUndefined();
    expect(by('INV-2')).toMatchObject({ category: 'INVERTER', specs: { type: 'HYBRID', acRatedPowerW: 6000, maxDcVoltageV: 500 } });

    // Baterías completas pasan al motor; inversores esperan su ficha (MPPT, eficiencia).
    let i = 0;
    const state = applyImport(st, prev, { batchId: 'b', newId: () => `p${++i}` }).state;
    const e = toEngineCatalog(state, { date: '2026-12-03', currency: 'PEN', penPerUsd: 3.75 });
    expect(e.catalog.batteries).toHaveLength(2);
    expect(e.excluded.filter((x) => /Entradas MPPT/.test(x.reasons[0]!))).toHaveLength(2);
  });
});
