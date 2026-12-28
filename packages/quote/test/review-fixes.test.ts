/** Correcciones de la revisión ECC (cotizador). */
import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import type { CatalogState } from '@sistema-solar/catalog';
import { DEFAULT_PARAMS, designSystem } from '@sistema-solar/solar-engine';
import { CATALOG, LIMA } from '../../solar-engine/test/fixtures';
import { bosTemplateWorkbook, buildQuote, DEFAULT_PRICING, designToBom, matchBos, quoteFromDesign, readBosWorkbook, type BosEntry } from '../src';

async function readFilled(fill: (ws: ExcelJS.Worksheet) => void) {
  const wb = bosTemplateWorkbook();
  fill(wb.getWorksheet('Materiales')!);
  const back = new ExcelJS.Workbook();
  await back.xlsx.load((await wb.xlsx.writeBuffer()) as ArrayBuffer);
  return readBosWorkbook(back);
}

describe('Lista de materiales: precios escritos como texto', () => {
  it('"S/ 1,500" es 1500 (antes 1,5) y "1.234,50" es 1234,5', async () => {
    const r = await readFilled((ws) => {
      ws.getRow(2).getCell(10).value = 'S/ 1,500';
      ws.getRow(3).getCell(10).value = '1.234,50';
      ws.getRow(4).getCell(10).value = '1,234.50';
    });
    expect(r.entries.map((e) => e.unitCost)).toEqual([1500, 1234.5, 1234.5]);
  });
  it('texto que no es número: error con la fila (no se ignora en silencio)', async () => {
    const r = await readFilled((ws) => { ws.getRow(5).getCell(10).value = 'consultar'; });
    expect(r.errors).toEqual([{ row: 5, message: expect.stringMatching(/Costo sin IGV: "consultar" no es un número/) }]);
  });
  it('celda con hipervínculo en la descripción y celda con error de Excel', async () => {
    const r = await readFilled((ws) => {
      ws.getRow(2).getCell(2).value = { text: 'Cable con enlace', hyperlink: 'https://x.test' };
      ws.getRow(2).getCell(10).value = 3;
      ws.getRow(3).getCell(10).value = { error: '#REF!' } as never;
    });
    expect(r.entries[0]!.description).toBe('Cable con enlace');
    expect(r.errors[0]!.message).toMatch(/#REF!/);
  });
});

describe('BOM y selección de materiales', () => {
  const d = designSystem({
    systemType: 'ON_GRID', site: { latitudeDeg: -12.05, longitudeDeg: -77.04, altitudeM: 150, azimuthDeg: 0, tiltDeg: 12 },
    resource: LIMA, demand: { mode: 'BILLS', monthlyKwh: Array(12).fill(350), nightFraction: 0.4 }, supply: 'MONO_220',
    distances: { pvToInverterM: 5, inverterToBoardM: 5 },
  }, CATALOG, DEFAULT_PARAMS);
  const alt = d.alternatives[0]!;

  it('reserva de cable sin error de coma flotante (2 × 5 m × 10 × 1,1 = 110, no 111)', () => {
    const fake = { ...alt, strings: { ...alt.strings!, totalStrings: 10 }, inverterQuantity: 1 };
    const pv = designToBom(fake).find((b) => b.kind === 'BOS' && b.spec.type === 'CABLE_PV')!;
    expect(pv.quantity).toBe(110);
  });

  it('trifásico 220 V: el diferencial de 3 polos existe en la plantilla', async () => {
    const r = await readFilled((ws) => ws.eachRow((row, i) => { if (i > 1) row.getCell(10).value = 1; }));
    expect(matchBos({ type: 'RCD', ratingA: 32, poles: 3, sensitivityMa: 30, rcdType: 'A' }, r.entries)?.poles).toBe(3);
  });

  it('a igual capacidad gana el más barato; tipo A antes que B', () => {
    const list: BosEntry[] = [
      { type: 'CABLE_PV', description: 'caro', unit: 'm', sectionMm2: 6, unitCost: 9 },
      { type: 'CABLE_PV', description: 'barato', unit: 'm', sectionMm2: 6, unitCost: 5 },
      { type: 'CABLE_PV', description: 'grueso', unit: 'm', sectionMm2: 10, unitCost: 4 },
    ];
    expect(matchBos({ type: 'CABLE_PV', sectionMm2: 6 }, list)!.description).toBe('barato');
  });

  it('cable por metro desde el catálogo: una línea global (sin inflar por redondeo) y si no tiene precio prueba el siguiente', () => {
    const state: CatalogState = {
      suppliers: [{ id: 'S', name: 'S', defaultCurrency: 'PEN' }],
      products: [
        ...[alt.module, alt.inverter].map((x) => ({ id: x.id, name: x.model, unit: 'und', category: 'OTHER' as const, specs: {} })),
        { id: 'cable-sin-precio', name: 'Cable A', unit: 'm', category: 'CABLE', specs: {} },
        { id: 'cable-ok', name: 'Cable B', unit: 'm', category: 'CABLE', specs: {} },
      ],
      supplierProducts: [],
      prices: [
        ...[alt.module, alt.inverter].map((x) => ({ supplierId: 'S', productId: x.id, currency: 'PEN' as const, unitCost: 500, validFrom: '2026-01-01', source: 'MANUAL' as const })),
        { supplierId: 'S', productId: 'cable-ok', currency: 'PEN', unitCost: 0.85, validFrom: '2026-01-01', source: 'MANUAL' },
      ],
    };
    const bos: BosEntry[] = [
      { type: 'CABLE_PV', description: 'Cable A', unit: 'm', sectionMm2: 4, productId: 'cable-sin-precio' },
      { type: 'CABLE_PV', description: 'Cable B', unit: 'm', sectionMm2: 6, productId: 'cable-ok' },
    ];
    const r = quoteFromDesign(d, state, { date: '2026-12-03', penPerUsd: 3.75, bosList: bos, supply: 'MONO_220' }, DEFAULT_PRICING);
    const line = r.quote.lines.find((l) => l.description.startsWith('Cable B'))!;
    expect(line.unit).toBe('global');
    expect(line.quantity).toBe(1);
    // 0,85 × m / 0,75 × 1,18 ≈ 1,34 por metro; por metro redondeado sería 2 (+49 %)
    const meters = r.bom.find((b) => b.kind === 'BOS' && b.spec.type === 'CABLE_PV')!.quantity;
    expect(line.unitPriceWithVat).toBeLessThan(meters * 1.4);
  });
});

describe('Totales y completitud de la cotización', () => {
  const state: CatalogState = {
    suppliers: [{ id: 'S', name: 'S', defaultCurrency: 'PEN' }],
    products: [{ id: 'a', name: 'A', unit: 'und', category: 'BATTERY', specs: {} }, { id: 'b', name: 'B sin precio', unit: 'und', category: 'BATTERY', specs: {} }],
    supplierProducts: [],
    prices: [{ supplierId: 'S', productId: 'a', currency: 'PEN', unitCost: 1000, validFrom: '2026-01-01', source: 'MANUAL' }],
  };
  it('subtotal + IGV = total al céntimo, con cantidades fraccionarias', () => {
    const q = buildQuote(state, { date: '2026-12-03', penPerUsd: 3.75, products: [{ productId: 'a', quantity: 1 / 3 }] }, DEFAULT_PRICING);
    expect(q.totals.total).toBe(Math.round(q.totals.total * 100) / 100);
    expect(Math.round((q.totals.subtotal + q.totals.vat) * 100)).toBe(Math.round(q.totals.total * 100));
  });
  it('ítem sin precio: la cotización queda marcada incompleta', () => {
    const q = buildQuote(state, { date: '2026-12-03', penPerUsd: 3.75, products: [{ productId: 'a', quantity: 1 }, { productId: 'b', quantity: 1 }] }, DEFAULT_PRICING);
    expect(q.complete).toBe(false);
    expect(q.missingItems).toEqual(['B sin precio']);
    expect(q.warnings.join(' ')).toMatch(/COTIZACIÓN INCOMPLETA/);
  });
});
