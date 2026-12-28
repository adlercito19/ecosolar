/** Cotizador. Precios ficticios (no se guardan precios reales en el repositorio). */
import { describe, expect, it } from 'vitest';
import type { CatalogState } from '@sistema-solar/catalog';
import { buildQuote, DEFAULT_PRICING, roundUp, tripServices, unitPrice } from '../src';

describe('Regla de precios (como el preciario)', () => {
  it('margen sobre la venta y redondeo al siguiente sol con IGV', () => {
    const p = unitPrice(1000, 0.25, DEFAULT_PRICING);
    expect(p.saleNetExact).toBeCloseTo(1333.33, 2);
    expect(p.priceWithVat).toBe(1574); // 1573,33 → 1574
    expect(p.priceNet).toBe(1333.9); // valor unitario sin IGV de la factura
    expect(p.realMargin).toBeGreaterThan(0.25);
  });

  it('no sube un sol por error de coma flotante cuando el precio es exacto', () => {
    // costo con IGV 900 → sin IGV 762,71… → venta 1016,95… → con IGV 1200 exacto
    expect(unitPrice(900 / 1.18, 0.25, DEFAULT_PRICING).priceWithVat).toBe(1200);
    expect(roundUp(1200.0000000002, 1)).toBe(1200);
    expect(roundUp(1223.3, 1)).toBe(1224);
    expect(roundUp(1345.45, 1)).toBe(1346);
    expect(roundUp(1341, 5)).toBe(1345);
  });

  it('rechaza márgenes y costos imposibles', () => {
    expect(() => unitPrice(100, 1, DEFAULT_PRICING)).toThrow(RangeError);
    expect(() => unitPrice(-1, 0.2, DEFAULT_PRICING)).toThrow(RangeError);
    expect(() => roundUp(10, 0)).toThrow(RangeError);
  });
});

const state: CatalogState = {
  suppliers: [
    { id: 'A', name: 'Proveedor A', defaultCurrency: 'PEN' },
    { id: 'B', name: 'Proveedor B', defaultCurrency: 'USD' },
  ],
  products: [
    { id: 'bat', name: 'Batería LFP 48V 100Ah', unit: 'und', category: 'BATTERY', specs: {} },
    { id: 'inv', name: 'Inversor híbrido 6kW 48V', unit: 'und', category: 'INVERTER', specs: {} },
    { id: 'pnl', name: 'Panel 550W', unit: 'und', category: 'PV_MODULE', specs: {} },
    { id: 'cab', name: 'Cable solar 6mm2', unit: 'm', category: 'CABLE', specs: {} },
    { id: 'sin', name: 'Producto sin precio', unit: 'und', category: 'ACCESSORY', specs: {} },
  ],
  supplierProducts: [],
  prices: [
    { supplierId: 'A', productId: 'bat', currency: 'PEN', unitCost: 2000, validFrom: '2026-11-01', source: 'WEB' },
    { supplierId: 'B', productId: 'bat', currency: 'USD', unitCost: 500, validFrom: '2026-11-01', source: 'EXCEL' }, // S/ 1875: más barato
    { supplierId: 'A', productId: 'inv', currency: 'PEN', unitCost: 3000, validFrom: '2026-11-01', source: 'WEB', stock: 0 },
    { supplierId: 'A', productId: 'pnl', currency: 'PEN', unitCost: 300, validFrom: '2026-11-01', source: 'WEB' },
    { supplierId: 'A', productId: 'cab', currency: 'PEN', unitCost: 1.2, validFrom: '2026-11-01', source: 'WEB' },
  ],
};

describe('Cotización', () => {
  const q = buildQuote(
    state,
    {
      date: '2026-12-03',
      penPerUsd: 3.75,
      products: [
        { productId: 'bat', quantity: 2 },
        { productId: 'inv', quantity: 1 },
        { productId: 'pnl', quantity: 8 },
        { productId: 'cab', quantity: 40 },
        { productId: 'sin', quantity: 1 },
        { productId: 'no-existe', quantity: 1 },
      ],
      services: [
        { section: 'LABOR', description: 'Instalación (técnico)', quantity: 2, unit: 'día', unitCost: 150, margin: 0.3 },
        ...tripServices({ distanceKm: 60, costPerKm: 0.8, roundTrips: 2, people: 2, days: 2, perDiem: 40 }),
      ],
    },
    DEFAULT_PRICING,
  );

  it('elige el proveedor más barato convirtiendo moneda', () => {
    const bat = q.lines.find((l) => l.productId === 'bat')!;
    expect(bat.supplierId).toBe('B');
    expect(bat.unitCost).toBe(1875);
    expect(bat.unitPriceWithVat).toBe(2950); // 1875/0,75 × 1,18 = 2950 exacto
    expect(bat.totalWithVat).toBe(5900);
  });

  it('usa el margen por categoría, por línea o por defecto (y avisa)', () => {
    expect(q.lines.find((l) => l.productId === 'inv')!.margin).toBe(0.25);
    expect(q.lines.find((l) => l.description.startsWith('Instalación'))!.margin).toBe(0.3);
    expect(q.warnings.join('\n')).toMatch(/margen por defecto \(25 %\) en: PV_MODULE, CABLE, SERVICE/);
  });

  it('avisa sin stock, sin precio, inexistente y redondeo excesivo', () => {
    const w = q.warnings.join('\n');
    expect(w).toMatch(/Inversor.*no tiene stock/);
    expect(w).toMatch(/Producto sin precio.*no tiene precio vigente/);
    expect(w).toMatch(/no-existe no existe/);
    expect(w).toMatch(/Cable solar 6mm2.*redondeo/); // 1,89 → 2 con IGV: +6 %
    expect(q.lines.some((l) => l.productId === 'sin')).toBe(false);
  });

  it('traslado en una sola línea global y viáticos por persona-día', () => {
    const mov = q.lines.find((l) => l.description.startsWith('Movilidad'))!;
    expect(mov.quantity).toBe(1);
    expect(mov.unitCost).toBeCloseTo(192, 9); // 2 viajes × 2 × 60 km × 0,80
    const via = q.lines.find((l) => l.description.startsWith('Viáticos'))!;
    expect(via.quantity).toBe(4);
    expect(q.totals.bySection.TRAVEL).toBe(mov.totalWithVat + via.totalWithVat);
  });

  it('totales: total = suma de precios con IGV; subtotal + IGV = total', () => {
    const sum = q.lines.reduce((a, l) => a + l.totalWithVat, 0);
    expect(q.totals.total).toBe(sum);
    expect(q.totals.subtotal + q.totals.vat).toBeCloseTo(q.totals.total, 9);
    expect(q.totals.subtotal).toBeCloseTo(sum / 1.18, 2);
    expect(q.totals.realMargin).toBeGreaterThan(0.25);
    expect(q.totals.profit).toBeCloseTo(q.totals.subtotal - q.totals.totalCost, 1);
  });

  it('rechaza cantidades inválidas', () => {
    expect(() => buildQuote(state, { date: '2026-12-03', penPerUsd: 3.75, products: [{ productId: 'pnl', quantity: 0 }] }, DEFAULT_PRICING)).toThrow(/Cantidad/);
  });

  it('respeta la fecha: un precio futuro no se usa', () => {
    const r = buildQuote(state, { date: '2026-10-01', penPerUsd: 3.75, products: [{ productId: 'pnl', quantity: 1 }] }, DEFAULT_PRICING);
    expect(r.lines).toHaveLength(0);
    expect(r.warnings[0]).toMatch(/no tiene precio vigente/);
  });
});
