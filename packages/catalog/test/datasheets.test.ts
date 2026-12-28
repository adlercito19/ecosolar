/** Biblioteca de fichas técnicas. Datos ficticios pero físicamente coherentes. */
import { describe, expect, it } from 'vitest';
import { applyModuleDatasheets, findDatasheetByCode, missingSpecs, validateModuleDatasheet, type CatalogState, type ModuleDatasheet } from '../src';

const ds: ModuleDatasheet = {
  id: 'demo-xm72-550',
  brand: 'Demo',
  model: 'XM72H-550',
  specs: {
    pmaxW: 550, vocV: 49.9, iscA: 14.0, vmpV: 41.9, impA: 13.13,
    tempCoeffPmaxPct: -0.35, tempCoeffVocPct: -0.27, noctC: 45, areaM2: 2.578,
    maxSystemVoltageV: 1500, maxSeriesFuseA: 25, noctBasis: 'NOCT', bifacial: false,
  },
  source: 'MANUFACTURER',
  identification: 'EXACT',
  checkedOn: '2026-12-03',
};

const base = (names: string[]): CatalogState => ({
  suppliers: [{ id: 's', name: 'S', defaultCurrency: 'PEN' }],
  products: names.map((name, i) => ({ id: 'p' + i, name, unit: 'und', category: 'PV_MODULE' as const, specs: { pmaxW: 550 } })),
  supplierProducts: names.map((_, i) => ({ supplierId: 's', productId: 'p' + i })),
  prices: [],
});

describe('Fichas técnicas de paneles', () => {
  it('una ficha coherente pasa la validación', () => {
    expect(validateModuleDatasheet(ds)).toEqual([]);
  });

  it('detecta incoherencias (Vmp×Imp, Voc<Vmp, NOCT, eficiencia)', () => {
    const bad = { ...ds, specs: { ...ds.specs, impA: 10, vocV: 40, noctC: 60, areaM2: 1.5 } };
    const issues = validateModuleDatasheet(bad).join('\n');
    expect(issues).toMatch(/Vmp×Imp/);
    expect(issues).toMatch(/Voc debe ser mayor/);
    expect(issues).toMatch(/NOCT/);
    expect(issues).toMatch(/Eficiencia/);
  });

  it('aplica por código exacto del modelo y deja la ficha completa para el motor', () => {
    const r = applyModuleDatasheets(base(['Panel Demo 550W XM72H-550 Mono', 'Panel Demo 550W Mono']), [ds]);
    expect(r.applied).toEqual([{ productId: 'p0', datasheetId: ds.id, by: 'MODEL_CODE', toConfirm: false }]);
    expect(missingSpecs(r.state.products[0]!)).toEqual([]);
    expect(r.state.products[0]!.model).toBe('XM72H-550');
    // Marca + potencia sin código: NO se aplica (podría ser otra serie)
    expect(missingSpecs(r.state.products[1]!).length).toBeGreaterThan(0);
  });

  it('aplica por vínculo revisado y no modifica el estado original', () => {
    const s = base(['Panel Demo 550W Mono']);
    const r = applyModuleDatasheets(s, [ds], [{ supplierId: 's', productName: 'PANEL DEMO 550W MONO', datasheetId: ds.id }]);
    expect(r.applied[0]!.by).toBe('LINK');
    expect(s.products[0]!.specs).toEqual({ pmaxW: 550 });
  });

  it('no aplica fichas inválidas ni vínculos rotos, y lo informa', () => {
    const bad = { ...ds, id: 'bad', model: 'XM72H-999', specs: { ...ds.specs, impA: 1 } };
    const r = applyModuleDatasheets(base(['Panel XM72H-999', 'Panel Z']), [ds, bad], [{ supplierId: 's', productName: 'Panel Z', datasheetId: 'nope' }]);
    expect(r.applied).toEqual([]);
    expect(r.problems.map((p) => p.datasheetId).sort()).toEqual(['bad', 'nope']);
  });

  it('código completo: gana el más largo; un sufijo desconocido no toma la ficha del código corto', () => {
    const twin = { ...ds, id: 'twin', model: 'XM72H-550-B' };
    expect(findDatasheetByCode('Panel XM72H-550-B', [ds, twin])?.id).toBe('twin');
    expect(findDatasheetByCode('Panel XM72H-550 Mono', [ds, twin])?.id).toBe(ds.id);
    expect(findDatasheetByCode('Panel XM72H-550-XYZ', [ds, twin])).toBeUndefined();
    expect(findDatasheetByCode('Panel XM72H-5500', [ds])).toBeUndefined();
    expect(findDatasheetByCode('Panel corto ABC', [{ ...ds, model: 'ABC' }])).toBeUndefined();
  });
});

describe('Biblioteca real de fichas (paneles de EcoSolar)', () => {
  it('Jinko: el BDV toma su propia ficha, no la del modelo monofacial', async () => {
    const { MODULE_DATASHEETS } = await import('../src');
    expect(findDatasheetByCode('Panel Jinko JKM585N-72HL4-BDV 585W', MODULE_DATASHEETS)?.id).toBe('jinko-jkm585n-72hl4-bdv');
    expect(findDatasheetByCode('Panel Jinko JKM585N-72HL4 585W', MODULE_DATASHEETS)?.id).toBe('jinko-jkm585n-72hl4');
  });

  it('ficha PROBABLE: el producto queda "por confirmar" y llega al motor; potencia distinta no se aplica', async () => {
    const { MODULE_DATASHEETS, toEngineCatalog } = await import('../src');
    const st = base(['Panel RenePV 550W']);
    st.prices.push({ supplierId: 's', productId: 'p0', currency: 'PEN', unitCost: 400, validFrom: '2026-01-01', source: 'WEB' });
    const r = applyModuleDatasheets(st, MODULE_DATASHEETS, [{ supplierId: 's', productName: 'Panel RenePV 550W', datasheetId: 'renepv-rd550m10h' }]);
    expect(r.state.products[0]!.datasheetToConfirm).toBeTruthy();
    const eng = toEngineCatalog(r.state, { date: '2026-12-03', currency: 'PEN', penPerUsd: 3.75 });
    expect(eng.catalog.modules[0]!.datasheetToConfirm).toBeTruthy();
    const wrong = applyModuleDatasheets(base(['Panel X']), MODULE_DATASHEETS, [{ supplierId: 's', productName: 'Panel X', datasheetId: 'trina-tsm-620neg19rc20-2025a' }]);
    expect(wrong.applied).toEqual([]);
    expect(wrong.problems[0]!.issues[0]).toMatch(/620 W y el producto dice 550 W/);
  });

  it('todas las fichas son físicamente coherentes y tienen fuente', async () => {
    const { MODULE_DATASHEETS, ECOSOLAR_DATASHEET_LINKS } = await import('../src');
    for (const d of MODULE_DATASHEETS) {
      expect(validateModuleDatasheet(d), d.id).toEqual([]);
      expect(d.datasheetUrl, d.id).toMatch(/^https:\/\//);
    }
    const ids = new Set(MODULE_DATASHEETS.map((d) => d.id));
    expect(ids.size).toBe(MODULE_DATASHEETS.length);
    for (const l of ECOSOLAR_DATASHEET_LINKS) expect(ids.has(l.datasheetId), l.datasheetId).toBe(true);
  });
});
