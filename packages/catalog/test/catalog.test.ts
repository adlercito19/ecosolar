import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { designSystem, DEFAULT_PARAMS } from '@sistema-solar/solar-engine';
import {
  applyImport, bestOffer, buildImportPreview, classify, currentPrice, detectCurrency, detectHeader,
  missingSpecs, unavailableEverywhere, parseAmount, parseRows, priceIncludesVat, readCsv, readXlsx, suggestMapping, toEngineCatalog,
  ImportFileError, type CatalogState, type Product,
} from '../src';

const empty = (): CatalogState => ({
  suppliers: [{ id: 'prov-a', name: 'Proveedor A', defaultCurrency: 'USD' }, { id: 'prov-b', name: 'Proveedor B', defaultCurrency: 'PEN' }],
  products: [], supplierProducts: [], prices: [],
});
let seq = 0;
const newId = () => `p${++seq}`;

describe('Lectura de montos y monedas', () => {
  it.each([
    ['S/ 1,234.50', 1234.5], ['US$ 1.234,50', 1234.5], ['1 234.5', 1234.5], ['120', 120],
    ['12,50', 12.5], ['1,234', 1234], ['1.234.567', 1234567], ['$ 89.90', 89.9], ['', undefined], ['consultar', undefined],
  ])('%s → %s', (input, expected) => expect(parseAmount(input)).toBe(expected));

  it('detecta la moneda', () => {
    expect(detectCurrency('Precio S/')).toBe('PEN');
    expect(detectCurrency('Precio US$')).toBe('USD');
    expect(detectCurrency('Soles')).toBe('PEN');
    expect(detectCurrency('Precio')).toBeUndefined();
  });
});

describe('CSV', () => {
  it('detecta ";" y respeta comillas', () => {
    const s = readCsv('Código;Descripción;Precio\nA1;"Panel 550W; mono";"1.234,50"\r\nA2;Cable 4mm2;2,10\n');
    expect(s.rows[1]).toEqual(['A1', 'Panel 550W; mono', '1.234,50']);
    expect(s.rows[2]![2]).toBe('2,10');
  });
});

describe('Encabezados', () => {
  const rows = [
    ['SOLAR DISTRIBUCIONES S.A.C.'], ['Lista de precios - Diciembre 2026'], [],
    ['Código', 'Descripción', 'Marca', 'Stock', 'Precio con IGV', 'Precio sin IGV'],
    ['A1', 'Panel 550W', 'X', '10', '118', '100'],
  ];
  it('encuentra la fila de encabezados entre el membrete', () => {
    const h = detectHeader(rows)!;
    expect(h.headerRow).toBe(3);
    expect(h.mapping.description).toBe(1);
    expect(h.mapping.brand).toBe(2);
    expect(h.mapping.stock).toBe(3);
  });
  it('prefiere el precio sin IGV y lo reconoce', () => {
    const h = detectHeader(rows)!;
    expect(h.mapping.price).toBe(5);
    expect(h.priceIncludesVat).toBe(false);
    expect(priceIncludesVat('P.U. inc. IGV')).toBe(true);
    expect(priceIncludesVat('Precio')).toBeUndefined();
  });
  it('sin columnas reconocibles no adivina', () => {
    expect(detectHeader([['a', 'b'], ['1', '2']])).toBeUndefined();
    expect(suggestMapping(['Item', 'Detalle', 'P.U.'])).toEqual({ sku: 0, description: 1, price: 2 });
  });
});

describe('Filas', () => {
  const sheet = [
    ['Código', 'Descripción', 'Precio US$'],
    ['INVERSORES HÍBRIDOS'],
    ['I1', 'Inversor híbrido 5kW 48V', '1180'],
    ['I2', 'Inversor sin precio', ''],
    ['', 'TOTAL', '1180'],
  ];
  it('separa secciones, totales y filas sin precio; quita IGV si corresponde', () => {
    const r = parseRows(sheet, { headerRow: 0, mapping: { sku: 0, description: 1, price: 2 }, defaultCurrency: 'PEN', priceHeader: 'Precio US$', pricesIncludeVat: true, vatRate: 0.18 });
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]!.unitCost).toBeCloseTo(1000, 9);
    expect(r.rows[0]!.currency).toBe('USD'); // por el encabezado
    expect(r.rows[0]!.categoryHint).toBe('INVERSORES HÍBRIDOS');
    expect(r.skipped.map((s) => s.reason)).toEqual(['Título de sección', 'Sin precio', 'Fila de total']);
  });
});

describe('Clasificación', () => {
  it.each([
    ['Panel solar monocristalino 550W', 'PV_MODULE', { pmaxW: 550 }],
    ['Inversor híbrido 5kW 48V monofásico', 'INVERTER', { acRatedPowerW: 5000, batteryVoltageV: 48, type: 'HYBRID', phases: 1 }],
    ['Inversor on grid 10kW trifásico', 'INVERTER', { acRatedPowerW: 10000, type: 'ON_GRID', phases: 3 }],
    ['Batería LiFePO4 51.2V 100Ah 5.12kWh', 'BATTERY', { chemistry: 'LFP', nominalVoltageV: 51.2, capacityAh: 100 }],
    ['Controlador MPPT 150/60 12/24/48V', 'CHARGE_CONTROLLER', { type: 'MPPT', maxPvVoltageV: 150, maxOutputCurrentA: 60 }],
    ['Cable solar PV1-F 4mm2 rojo', 'CABLE', { sectionMm2: 4 }],
    ['Fusible gPV 15A 1000V', 'PROTECTION', { ratingA: 15, voltageV: 1000 }],
    ['Perno autorroscante 1/4 x 1"', 'HARDWARE', {}],
    ['Riel de aluminio 4.2 m', 'STRUCTURE', {}],
  ])('%s', (desc, cat, specs) => {
    const c = classify(desc);
    expect(c.category).toBe(cat);
    expect(c.specs).toMatchObject(specs);
  });
  it('usa la sección del proveedor si la descripción no basta', () => {
    expect(classify('JKM550M-72HL4', 'PANELES SOLARES').category).toBe('PV_MODULE');
    expect(classify('Artículo raro XYZ').confidence).toBeLessThan(0.5);
  });
});

describe('Vista previa e importación', () => {
  const rowsV1 = [
    { line: 2, sku: 'P550', description: 'Panel 550W mono', unitCost: 100, currency: 'USD' as const, raw: [] },
    { line: 3, sku: 'B100', description: 'Batería LiFePO4 51.2V 100Ah', unitCost: 900, currency: 'USD' as const, raw: [] },
    { line: 4, sku: 'X', description: 'Algo sin precio', raw: [] },
    { line: 5, sku: 'P550', description: 'Panel 550W mono', unitCost: 100, currency: 'USD' as const, raw: [] },
  ];

  it('primera importación: todo nuevo, error sin precio y duplicado', () => {
    const p = buildImportPreview(empty(), rowsV1, { supplierId: 'prov-a', date: '2026-12-01', source: 'EXCEL' });
    expect(p.summary).toMatchObject({ NEW: 2, ERROR: 2, total: 4 });
    expect(p.rows[3]!.duplicateOf).toBe(2);
    const r = applyImport(empty(), p, { batchId: 'b1', newId });
    expect(r.createdProductIds).toHaveLength(2);
    expect(r.state.prices).toHaveLength(2);
    expect(r.state.products.find((x) => x.name.startsWith('Batería'))!.category).toBe('BATTERY');
  });

  it('segunda lista: detecta cambios de precio y guarda historial sin borrar', () => {
    const s1 = applyImport(empty(), buildImportPreview(empty(), rowsV1, { supplierId: 'prov-a', date: '2026-12-01', source: 'EXCEL' }), { batchId: 'b1', newId }).state;
    const rowsV2 = [
      { line: 2, sku: 'P550', description: 'Panel 550W mono', unitCost: 125, currency: 'USD' as const, raw: [] },
      { line: 3, sku: 'b-100', description: 'Batería LiFePO4 51.2V 100Ah', unitCost: 900, currency: 'USD' as const, raw: [] },
    ];
    const p2 = buildImportPreview(s1, rowsV2, { supplierId: 'prov-a', date: '2027-01-05', source: 'EXCEL' });
    expect(p2.rows[0]).toMatchObject({ status: 'PRICE_CHANGE', matchedBy: 'SKU', previousCost: 100 });
    expect(p2.rows[0]!.change).toBeCloseTo(0.25, 9);
    expect(p2.summary.largeChanges).toBe(1);
    expect(p2.rows[1]!.status).toBe('UNCHANGED'); // SKU con otro formato igual empareja
    const s2 = applyImport(s1, p2, { batchId: 'b2', newId }).state;
    const panel = s2.products.find((x) => x.category === 'PV_MODULE')!;
    expect(currentPrice(s2.prices, panel.id, 'prov-a', '2026-12-15')!.unitCost).toBe(100);
    expect(currentPrice(s2.prices, panel.id, 'prov-a', '2027-01-10')!.unitCost).toBe(125);
    expect(s1.prices).toHaveLength(2); // el estado anterior no se modificó
  });

  it('solo importa las filas aprobadas y respeta la categoría corregida', () => {
    const p = buildImportPreview(empty(), rowsV1, { supplierId: 'prov-a', date: '2026-12-01', source: 'EXCEL' });
    const r = applyImport(empty(), p, { acceptedLines: [2], categoryOverrides: { 2: 'ACCESSORY' }, batchId: 'b', newId });
    expect(r.state.products).toHaveLength(1);
    expect(r.state.products[0]!.category).toBe('ACCESSORY');
  });
});

describe('Precios entre proveedores', () => {
  it('elige la oferta más barata convirtiendo moneda', () => {
    const s = empty();
    s.products.push({ id: 'x', name: 'Panel', unit: 'und', category: 'PV_MODULE', specs: {} });
    s.prices.push(
      { supplierId: 'prov-a', productId: 'x', currency: 'USD', unitCost: 100, validFrom: '2026-12-01', source: 'EXCEL' },
      { supplierId: 'prov-b', productId: 'x', currency: 'PEN', unitCost: 360, validFrom: '2026-12-01', source: 'EXCEL' },
    );
    const o = bestOffer(s, 'x', '2026-12-10', 'USD', 3.75)!;
    expect(o.supplierId).toBe('prov-b'); // 360 / 3,75 = 96 USD
    expect(o.unitCost).toBeCloseTo(96, 9);
  });
});

const fullModule: Product = {
  id: 'm1', name: 'Panel 550W', brand: 'Genérico', model: 'M550', unit: 'und', category: 'PV_MODULE',
  specs: { pmaxW: 550, vocV: 49.5, iscA: 13.9, vmpV: 41.5, impA: 13.26, tempCoeffPmaxPct: -0.35, tempCoeffVocPct: -0.27, noctC: 45, areaM2: 2.58, maxSystemVoltageV: 1500, maxSeriesFuseA: 25 },
};
const fullInverter: Product = {
  id: 'i1', name: 'Inversor red 3kW', brand: 'Genérico', model: 'R3K', unit: 'und', category: 'INVERTER',
  specs: { type: 'ON_GRID', acRatedPowerW: 3000, phases: 1, acVoltageV: 220, maxDcVoltageV: 600, efficiency: 0.97, zeroExport: true, rcdType: 'A',
    mppts: [{ vMinV: 80, vMaxV: 550, maxInputCurrentA: 16, maxShortCircuitCurrentA: 20, maxStrings: 1 }, { vMinV: 80, vMaxV: 550, maxInputCurrentA: 16, maxShortCircuitCurrentA: 20, maxStrings: 1 }] },
};

describe('Conexión con el motor', () => {
  it('lista los datos que faltan en la ficha', () => {
    expect(missingSpecs({ ...fullModule, specs: { pmaxW: 550 } })).toContain('Voc (V)');
    expect(missingSpecs(fullModule)).toEqual([]);
  });

  it('incluye fichas completas con precio y excluye las demás con el motivo', () => {
    const s = empty();
    s.products.push(fullModule, { ...fullModule, id: 'm2', specs: { pmaxW: 450 } }, { ...fullModule, id: 'm3', specs: { ...fullModule.specs, tempCoeffVocPct: 0.3 } });
    for (const id of ['m1', 'm2', 'm3']) s.prices.push({ supplierId: 'prov-a', productId: id, currency: 'USD', unitCost: 100, validFrom: '2026-12-01', source: 'MANUAL' });
    const r = toEngineCatalog(s, { date: '2026-12-10', currency: 'PEN', penPerUsd: 3.75 });
    expect(r.catalog.modules).toHaveLength(1);
    expect(r.catalog.modules[0]!.unitCost).toBeCloseTo(375, 9);
    expect(r.excluded.find((e) => e.productId === 'm2')!.reasons[0]).toMatch(/Ficha técnica incompleta/);
    expect(r.excluded.find((e) => e.productId === 'm3')!.reasons[0]).toMatch(/tempCoeffVocPct/);
  });
});

describe('Disponibilidad del proveedor (venta a pedido)', () => {
  const opts = { date: '2026-12-10', currency: 'PEN' as const, penPerUsd: 3.75 };
  const base = () => {
    const s = empty();
    s.suppliers.push({ id: 'prov-b', name: 'Otro', defaultCurrency: 'USD' });
    s.products.push(fullModule);
    s.prices.push({ supplierId: 'prov-a', productId: 'm1', currency: 'USD', unitCost: 100, validFrom: '2026-12-01', source: 'MANUAL' });
    return s;
  };

  it('avoidOutOfStock excluye solo si TODOS los proveedores lo marcan agotado; desconocido cuenta como disponible', () => {
    const s = base();
    s.supplierProducts.push({ supplierId: 'prov-a', productId: 'm1', available: false });
    expect(toEngineCatalog(s, { ...opts, avoidOutOfStock: true }).catalog.modules).toHaveLength(0);
    expect(toEngineCatalog(s, { ...opts, avoidOutOfStock: true }).excluded[0]!.reasons.join()).toMatch(/Agotado/);
    // Sin la opción, entra igual.
    expect(toEngineCatalog(s, opts).catalog.modules).toHaveLength(1);
    // Otro proveedor con disponibilidad desconocida: entra.
    s.supplierProducts.push({ supplierId: 'prov-b', productId: 'm1' });
    expect(toEngineCatalog(s, { ...opts, avoidOutOfStock: true }).catalog.modules).toHaveLength(1);
    // Otro proveedor también agotado: sale.
    s.supplierProducts[1] = { supplierId: 'prov-b', productId: 'm1', available: false };
    expect(toEngineCatalog(s, { ...opts, avoidOutOfStock: true }).catalog.modules).toHaveLength(0);
    expect(unavailableEverywhere(s, 'm1')).toBe(true);
    expect(unavailableEverywhere(s, 'zzz')).toBe(false);
  });

  it('la columna Stock en texto (Disponible / Agotado) se lee como disponibilidad; un número no', () => {
    const sheet = [['SKU', 'Producto', 'Costo', 'Stock'], ['A1', 'Panel 550W', '100', 'Agotado'], ['A2', 'Inversor 3kW', '300', 'Disponible'], ['A3', 'Cable 6mm', '2', '15'], ['A4', 'Batería 100Ah', '500', '']];
    const r = parseRows(sheet, { headerRow: 0, mapping: { sku: 0, description: 1, price: 2, stock: 3 }, defaultCurrency: 'USD', pricesIncludeVat: false, vatRate: 0.18 });
    expect(r.rows.map((x) => x.available)).toEqual([false, true, undefined, undefined]);
    expect(r.rows[2]!.stock).toBe(15);
  });

  it('applyImport informa la disponibilidad de filas nuevas, con cambio y sin cambio de precio', () => {
    let n = 0;
    const newId = () => `p${++n}`;
    const row = (line: number, desc: string, cost: number, available?: boolean) => ({ line, sku: `S${line}`, description: desc, unitCost: cost, currency: 'USD' as const, ...(available === undefined ? {} : { available }), raw: [] as string[] });
    const first = applyImport(empty(), buildImportPreview(empty(), [row(1, 'Panel solar 550W mono', 100, false), row(2, 'Inversor 3kW red', 300)], { supplierId: 'prov-a', date: '2026-12-01', source: 'EXCEL' }), { batchId: 'b1', newId });
    expect(first.availability).toHaveLength(1);
    expect(first.availability[0]).toMatchObject({ supplierId: 'prov-a', available: false });
    // Segunda importación: mismo precio (UNCHANGED) pero ahora disponible.
    const again = buildImportPreview(first.state, [row(1, 'Panel solar 550W mono', 100, true)], { supplierId: 'prov-a', date: '2026-12-05', source: 'EXCEL' });
    expect(again.rows[0]!.status).toBe('UNCHANGED');
    const second = applyImport(first.state, again, { batchId: 'b2', newId });
    expect(second.pricesAdded).toBe(0);
    expect(second.availability).toEqual([{ supplierId: 'prov-a', productId: first.availability[0]!.productId, available: true }]);
  });
});

describe('De punta a punta: Excel del proveedor → dimensionamiento', () => {
  async function supplierExcel(): Promise<ArrayBuffer> {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Lista');
    ws.addRow(['SOLAR DISTRIBUCIONES S.A.C. — RUC 20123456789']);
    ws.addRow(['Lista de precios en US$ — no incluye IGV']);
    ws.addRow([]);
    ws.addRow(['Código', 'Descripción', 'Marca', 'Modelo', 'P.U. US$', 'Stock']);
    ws.addRow(['PANELES SOLARES']);
    ws.addRow(['M550', 'Panel solar mono 550W', 'Genérico', 'M550', 105, 40]);
    ws.addRow(['INVERSORES']);
    ws.addRow(['R3K', 'Inversor on grid 3kW monofásico', 'Genérico', 'R3K', { formula: '600+50', result: 650 }, 5]);
    ws.addRow(['CB4', 'Cable solar PV1-F 4mm2', 'Genérico', 'PV4', '1.20', 1000]);
    return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
  }

  it('importa, completa fichas y dimensiona', async () => {
    const [sheet] = await readXlsx(await supplierExcel());
    const h = detectHeader(sheet!.rows)!;
    expect(h.headerRow).toBe(3);
    const parsed = parseRows(sheet!.rows, { ...h, defaultCurrency: 'USD', pricesIncludeVat: false, vatRate: 0.18 });
    expect(parsed.rows.map((r) => r.unitCost)).toEqual([105, 650, 1.2]);
    const preview = buildImportPreview(empty(), parsed.rows, { supplierId: 'prov-a', date: '2026-12-01', source: 'EXCEL' });
    expect(preview.rows.map((r) => r.classification?.category)).toEqual(['PV_MODULE', 'INVERTER', 'CABLE']);
    let state = applyImport(empty(), preview, { batchId: 'b1', newId }).state;

    // Antes de completar fichas el motor no puede usarlos.
    expect(toEngineCatalog(state, { date: '2026-12-10', currency: 'USD', penPerUsd: 3.75 }).catalog.modules).toHaveLength(0);

    // El usuario completa las fichas técnicas (desde la hoja de datos).
    state = {
      ...state,
      products: state.products.map((p) =>
        p.category === 'PV_MODULE' ? { ...p, specs: fullModule.specs } : p.category === 'INVERTER' ? { ...p, specs: fullInverter.specs } : p,
      ) as Product[],
    };
    const eng = toEngineCatalog(state, { date: '2026-12-10', currency: 'USD', penPerUsd: 3.75 });
    expect(eng.catalog.modules).toHaveLength(1);
    expect(eng.catalog.inverters).toHaveLength(1);

    const r = designSystem(
      {
        systemType: 'ON_GRID',
        site: { latitudeDeg: -12.05, longitudeDeg: -77.04, altitudeM: 150, azimuthDeg: 0, tiltDeg: 12 },
        resource: { ghiKwhM2Day: [6.3, 6.4, 6.2, 5.5, 4.3, 3.3, 3.0, 3.3, 4.0, 4.9, 5.6, 6.0], tAvgC: Array(12).fill(20), tMaxC: Array(12).fill(25), tMinRecordC: 12, source: 'TEST' },
        demand: { mode: 'BILLS', monthlyKwh: Array(12).fill(300), nightFraction: 0.4 },
        supply: 'MONO_220',
        distances: { pvToInverterM: 10, inverterToBoardM: 5 },
      },
      eng.catalog,
      DEFAULT_PARAMS,
    );
    expect(r.alternatives.length).toBeGreaterThan(0);
    expect(r.alternatives[0]!.estimatedEquipmentCost).toBeGreaterThan(650);
  });

  it('rechaza archivos que no son Excel', async () => {
    await expect(readXlsx(new TextEncoder().encode('no soy un excel'))).rejects.toBeInstanceOf(ImportFileError);
  });
});
