/** Diseño → cotización. Casos del motor (fixtures) con precios ficticios. */
import { describe, expect, it } from 'vitest';
import type { CatalogState } from '@sistema-solar/catalog';
import { DEFAULT_PARAMS, designSystem, type Catalog, type DesignInput } from '@sistema-solar/solar-engine';
import { CATALOG, CUSCO, LIMA } from '../../solar-engine/test/fixtures';
import { DEFAULT_PRICING, designToBom, DesignQuoteError, matchBos, quoteFromDesign, type BosEntry } from '../src';

/** Catálogo comercial con los mismos ids que el catálogo técnico del motor. */
function stateFor(c: Catalog): CatalogState {
  const all = [
    ...c.modules.map((x) => ({ x, category: 'PV_MODULE' as const, cost: 400 })),
    ...c.inverters.map((x) => ({ x, category: 'INVERTER' as const, cost: 2500 })),
    ...c.batteries.map((x) => ({ x, category: 'BATTERY' as const, cost: 3000 })),
    ...c.chargeControllers.map((x) => ({ x, category: 'CHARGE_CONTROLLER' as const, cost: 600 })),
  ];
  return {
    suppliers: [{ id: 'S', name: 'Proveedor', defaultCurrency: 'PEN' }],
    products: all.map(({ x, category }) => ({ id: x.id, name: `${x.brand} ${x.model}`, unit: 'und', category, specs: {} })),
    supplierProducts: [],
    prices: all.map(({ x, cost }) => ({ supplierId: 'S', productId: x.id, currency: 'PEN' as const, unitCost: cost, validFrom: '2026-01-01', source: 'MANUAL' as const })),
  };
}

const range = (a: number[]) => a;
const BOS: BosEntry[] = [
  ...range([1.5, 2.5, 4, 6, 10, 16, 25, 35, 50, 70]).flatMap((s) => [
    { type: 'CABLE_PV' as const, description: `Cable solar ${s} mm²`, unit: 'm', sectionMm2: s, unitCost: 2 + s * 0.4 },
    { type: 'CABLE_AC' as const, description: `Cable THW ${s} mm²`, unit: 'm', sectionMm2: s, unitCost: 1.5 + s * 0.35 },
    { type: 'CABLE_BATTERY' as const, description: `Cable flexible ${s} mm²`, unit: 'm', sectionMm2: s, unitCost: 2 + s * 0.5 },
  ]),
  ...range([10, 12, 15, 16, 20, 25, 30, 32]).map((a) => ({ type: 'FUSE_PV' as const, description: `Fusible gPV ${a} A 1000 V`, unit: 'und', ratingA: a, voltageV: 1000, unitCost: 25 })),
  ...range([20, 25, 32, 40, 50, 63, 80, 100, 125, 160, 200, 250]).map((a) => ({ type: 'BATTERY_FUSE' as const, description: `Fusible NH ${a} A`, unit: 'und', ratingA: a, unitCost: 60 })),
  ...range([6, 10, 16, 20, 25, 32, 40, 50, 63]).flatMap((a) => [
    { type: 'AC_BREAKER' as const, description: `Termomagnético 2P ${a} A`, unit: 'und', ratingA: a, poles: 2, unitCost: 45 },
    { type: 'AC_BREAKER' as const, description: `Termomagnético 4P ${a} A`, unit: 'und', ratingA: a, poles: 4, unitCost: 120 },
  ]),
  { type: 'RCD', description: 'Diferencial 2P 40 A 30 mA tipo A', unit: 'und', ratingA: 40, poles: 2, sensitivityMa: 30, rcdType: 'A', unitCost: 150 },
  { type: 'RCD', description: 'Diferencial 2P 63 A 30 mA tipo B', unit: 'und', ratingA: 63, poles: 2, sensitivityMa: 30, rcdType: 'B', unitCost: 900 },
  { type: 'RCD', description: 'Diferencial 4P 63 A 30 mA tipo B', unit: 'und', ratingA: 63, poles: 4, sensitivityMa: 30, rcdType: 'B', unitCost: 1400 },
  { type: 'DC_DISCONNECT', description: 'Seccionador DC 1000 V 32 A', unit: 'und', voltageV: 1000, currentA: 32, unitCost: 90 },
  { type: 'DC_DISCONNECT', description: 'Seccionador DC 1000 V 63 A', unit: 'und', voltageV: 1000, currentA: 63, unitCost: 180 },
  { type: 'DC_SPD', description: 'SPD DC 1000 V', unit: 'und', voltageV: 1000, unitCost: 110 },
  { type: 'MC4_PAIR', description: 'Par MC4', unit: 'par', unitCost: 8 },
  { type: 'STRUCTURE', description: 'Estructura aluminio coplanar', unit: 'panel', unitCost: 95 },
  { type: 'EXPORT_METER', description: 'Medidor inyección cero 1F', unit: 'und', forBrand: 'Genérico', phases: 1, unitCost: 350 },
  { type: 'EXPORT_METER', description: 'Medidor inyección cero 3F', unit: 'und', forBrand: 'Genérico', phases: 3, unitCost: 600 },
];

const LIMA_SITE = { latitudeDeg: -12.05, longitudeDeg: -77.04, altitudeM: 150, azimuthDeg: 0, tiltDeg: 12 };
const CUSCO_SITE = { latitudeDeg: -13.53, longitudeDeg: -71.97, altitudeM: 3400, azimuthDeg: 0, tiltDeg: 20 };
const DIST = { pvToInverterM: 15, inverterToBoardM: 8, batteryToInverterM: 2 };
const state = stateFor(CATALOG);
const OPTS = { date: '2026-12-03', penPerUsd: 3.75, bosList: BOS };

describe('Conectado a red (Lima): diseño → cotización completa', () => {
  const input: DesignInput = {
    systemType: 'ON_GRID', site: LIMA_SITE, resource: LIMA,
    demand: { mode: 'BILLS', monthlyKwh: Array(12).fill(350), nightFraction: 0.4 },
    supply: 'MONO_220', distances: DIST,
  };
  const design = designSystem(input, CATALOG, DEFAULT_PARAMS);
  const alt = design.alternatives[0]!;
  const r = quoteFromDesign(design, state, { ...OPTS, supply: 'MONO_220', services: [{ section: 'LABOR', description: 'Instalación', quantity: 2, unit: 'día', unitCost: 300 }] }, DEFAULT_PRICING);

  it('cotiza todos los equipos y materiales del diseño', () => {
    expect(r.missing).toEqual([]);
    expect(r.complete).toBe(true);
    const mod = r.quote.lines.find((l) => l.productId === alt.module.id)!;
    expect(mod.quantity).toBe(alt.totalModules);
    expect(r.quote.lines.find((l) => l.productId === alt.inverter.id)!.quantity).toBe(alt.inverterQuantity);
    expect(r.quote.totals.bySection.LABOR).toBeGreaterThan(0);
    expect(r.design.pvKwp).toBeCloseTo(alt.pvKwp, 9);
  });

  it('metros de cable solar = 2 × distancia × strings × 1,10', () => {
    const strings = alt.strings!.totalStrings * alt.inverterQuantity;
    const pv = r.bom.find((b) => b.kind === 'BOS' && b.spec.type === 'CABLE_PV')!;
    expect(pv.quantity).toBe(Math.ceil(2 * 15 * strings * 1.1));
    const ac = r.bom.find((b) => b.kind === 'BOS' && b.spec.type === 'CABLE_AC')!;
    expect(ac.quantity).toBe(Math.ceil(3 * 8 * alt.inverterQuantity * 1.1)); // L + N + PE
  });

  it('el cable cotizado tiene al menos la sección que pide el motor', () => {
    const pvCond = alt.conductors.find((c) => c.role === 'PV_STRING')!;
    const line = r.quote.lines.find((l) => l.description.includes('Cable solar'))!;
    const s = Number(/Cable solar ([\d.]+)/.exec(line.description)![1]);
    expect(s).toBeGreaterThanOrEqual(pvCond.sectionMm2);
    // Una línea global por circuito: el redondeo al sol no infla el precio por metro
    expect(line.unit).toBe('global');
    expect(line.quantity).toBe(1);
    expect(r.quote.warnings.join('\n')).not.toMatch(/Cable.*redondeo/);
  });

  it('sin batería en un sistema de red', () => {
    expect(r.bom.some((b) => b.kind === 'BOS' && b.spec.type === 'BATTERY_FUSE')).toBe(false);
    expect(r.design.batteryUsableKwh).toBeUndefined();
  });
});

describe('Aislado (Cusco): batería, fusible de batería y faltantes', () => {
  const input: DesignInput = {
    systemType: 'OFF_GRID', site: CUSCO_SITE, resource: CUSCO,
    demand: { mode: 'LOADS', simultaneityFactor: 1, loads: [
      { name: 'Focos LED', quantity: 6, powerW: 9, hoursPerDay: 5, daysPerWeek: 7, kind: 'AC', schedule: 'NIGHT', surgeFactor: 1, critical: true },
      { name: 'Refrigeradora', quantity: 1, powerW: 150, hoursPerDay: 10, daysPerWeek: 7, kind: 'AC', schedule: 'BOTH', surgeFactor: 4, critical: true },
      { name: 'Televisor', quantity: 1, powerW: 80, hoursPerDay: 4, daysPerWeek: 7, kind: 'AC', schedule: 'NIGHT', surgeFactor: 1, critical: false },
    ] },
    autonomyDays: 2, distances: DIST,
  };
  const design = designSystem(input, CATALOG, DEFAULT_PARAMS);

  it('incluye baterías y su fusible', () => {
    const r = quoteFromDesign(design, state, OPTS, DEFAULT_PRICING);
    const alt = design.alternatives[0]!;
    expect(r.quote.lines.find((l) => l.productId === alt.batteryBank!.battery.id)!.quantity).toBe(alt.batteryBank!.totalUnits);
    expect(r.bom.some((b) => b.kind === 'BOS' && b.spec.type === 'BATTERY_FUSE')).toBe(true);
    expect(r.design.batteryUsableKwh).toBeGreaterThan(0);
  });

  it('si la lista de materiales no cubre algo, lo informa y marca incompleta (sin inventar precio)', () => {
    const r = quoteFromDesign(design, state, { ...OPTS, bosList: BOS.filter((b) => b.type !== 'BATTERY_FUSE' && b.type !== 'STRUCTURE') }, DEFAULT_PRICING);
    expect(r.complete).toBe(false);
    expect([...new Set(r.missing.map((m) => (m.kind === 'BOS' ? m.spec.type : '')))].sort()).toEqual(['BATTERY_FUSE', 'STRUCTURE']);
    expect(r.quote.warnings.join('\n')).toMatch(/Sin precio en la lista de materiales: Fusible de batería/);
  });

  it('equipo sin precio vigente también deja la cotización incompleta', () => {
    const noBatteryPrice = { ...state, prices: state.prices.filter((p) => !CATALOG.batteries.some((b) => b.id === p.productId)) };
    const r = quoteFromDesign(design, noBatteryPrice, OPTS, DEFAULT_PRICING);
    expect(r.complete).toBe(false);
  });
});

describe('Errores y selección de materiales', () => {
  it('diseño sin alternativas → error claro', () => {
    const empty = { ...designSystem({ systemType: 'ON_GRID', site: LIMA_SITE, resource: LIMA, demand: { mode: 'BILLS', monthlyKwh: Array(12).fill(350), nightFraction: 0.4 }, supply: 'MONO_220', distances: DIST }, CATALOG, DEFAULT_PARAMS), alternatives: [] };
    expect(() => quoteFromDesign(empty, state, OPTS, DEFAULT_PRICING)).toThrow(DesignQuoteError);
  });

  it('cable: la menor sección que cumple; fusible: valor exacto; diferencial: tipo A antes que B', () => {
    expect(matchBos({ type: 'CABLE_PV', sectionMm2: 5 }, BOS)!.sectionMm2).toBe(6);
    expect(matchBos({ type: 'FUSE_PV', ratingA: 15, minVoltageV: 600 }, BOS)!.ratingA).toBe(15);
    expect(matchBos({ type: 'FUSE_PV', ratingA: 15, minVoltageV: 1200 }, BOS)).toBeUndefined();
    expect(matchBos({ type: 'AC_BREAKER', ratingA: 18, poles: 2 }, BOS)).toBeUndefined();
    expect(matchBos({ type: 'RCD', ratingA: 32, poles: 2, sensitivityMa: 30, rcdType: 'A' }, BOS)!.rcdType).toBe('A');
    expect(matchBos({ type: 'RCD', ratingA: 32, poles: 2, sensitivityMa: 30, rcdType: 'B' }, BOS)!.rcdType).toBe('B');
    expect(matchBos({ type: 'DC_DISCONNECT', minCurrentA: 40, minVoltageV: 500 }, BOS)!.currentA).toBe(63);
  });

  it('la lista de materiales es la misma sin importar la alternativa elegida', () => {
    const d = designSystem({ systemType: 'ON_GRID', site: LIMA_SITE, resource: LIMA, demand: { mode: 'BILLS', monthlyKwh: Array(12).fill(350), nightFraction: 0.4 }, supply: 'MONO_220', distances: DIST }, CATALOG, DEFAULT_PARAMS);
    for (const a of d.alternatives) {
      const bom = designToBom(a, { supply: 'MONO_220' });
      expect(bom.filter((b) => b.kind === 'EQUIPMENT').length).toBeGreaterThanOrEqual(2);
      expect(bom.find((b) => b.kind === 'BOS' && b.spec.type === 'STRUCTURE')!.quantity).toBe(a.totalModules);
    }
  });
});

it('aislado con lista completa: cotización completa', () => {
  const design = designSystem({
    systemType: 'OFF_GRID', site: CUSCO_SITE, resource: CUSCO,
    demand: { mode: 'LOADS', simultaneityFactor: 1, loads: [
      { name: 'Focos LED', quantity: 6, powerW: 9, hoursPerDay: 5, daysPerWeek: 7, kind: 'AC', schedule: 'NIGHT', surgeFactor: 1, critical: true },
      { name: 'Refrigeradora', quantity: 1, powerW: 150, hoursPerDay: 10, daysPerWeek: 7, kind: 'AC', schedule: 'BOTH', surgeFactor: 4, critical: true },
    ] },
    autonomyDays: 2, distances: DIST,
  }, CATALOG, DEFAULT_PARAMS);
  const r = quoteFromDesign(design, state, OPTS, DEFAULT_PRICING);
  expect(r.missing).toEqual([]);
  expect(r.complete).toBe(true);
});
