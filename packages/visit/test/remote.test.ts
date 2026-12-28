/** Cotización remota (sin visita técnica): ciudades, completitud con supuestos y flujo completo. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { CatalogState } from '@sistema-solar/catalog';
import { OfflineTable } from '@sistema-solar/climate';
import type { Catalog } from '@sistema-solar/solar-engine';
import { bosTemplateRows, DEFAULT_PRICING, type BosEntry } from '@sistema-solar/quote';
import { CATALOG } from '../../solar-engine/test/fixtures';
import {
  applyRemoteAssumptions, checkVisitCompleteness, findCity, loadFromLibrary, newVisit, parseVisit, PERU_CITIES, REMOTE_DEFAULTS, runVisit, type Visit,
} from '../src';

const climateDir = join(__dirname, '..', '..', 'climate', 'data');
const table = new OfflineTable(JSON.parse(readFileSync(join(climateDir, 'peru-grid.json'), 'utf8')));
const coastline = JSON.parse(readFileSync(join(climateDir, 'peru-coastline.json'), 'utf8')).segments;
const offline = { online: false, offlineTable: table, coastline };

const REQUIRED = ['chiclayo', 'lambayeque', 'ferrenafe', 'piura', 'sullana', 'paita', 'talara', 'sechura', 'tumbes', 'trujillo', 'chepen', 'pacasmayo', 'cajamarca', 'jaen', 'san-ignacio', 'bagua', 'chachapoyas', 'moyobamba', 'tarapoto', 'lima'];

function remota(over: Partial<Visit> = {}): Visit {
  const v = newVisit('v-remota', 'ON_GRID', new Date('2026-12-03T10:00:00Z'));
  return {
    ...v,
    origin: 'REMOTA',
    client: { name: 'Prospecto WhatsApp', phone: '999111222' },
    location: { cityKey: 'chiclayo' },
    supply: { type: 'MONO_220', monthlyKwh: [380, 400, 410], nightFraction: 0.35 },
    ...over,
  };
}

describe('Tabla de ciudades', () => {
  it('trae las ciudades pedidas, sin claves repetidas', () => {
    const keys = PERU_CITIES.map((c) => c.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const k of REQUIRED) expect(keys, k).toContain(k);
  });

  it('coordenadas dentro de Perú y altitudes coherentes', () => {
    for (const c of PERU_CITIES) {
      expect(c.latitudeDeg, c.key).toBeGreaterThan(-18.5);
      expect(c.latitudeDeg, c.key).toBeLessThan(-0.0);
      expect(c.longitudeDeg, c.key).toBeGreaterThan(-81.5);
      expect(c.longitudeDeg, c.key).toBeLessThan(-68.5);
      expect(c.altitudeM, c.key).toBeGreaterThanOrEqual(0);
      expect(c.altitudeM, c.key).toBeLessThan(4000);
    }
    // Costa del norte baja; sierra alta; selva intermedia.
    for (const k of ['chiclayo', 'piura', 'trujillo', 'tumbes', 'paita', 'lima']) expect(findCity(k)!.altitudeM, k).toBeLessThan(200);
    expect(findCity('cajamarca')!.altitudeM).toBeGreaterThan(2500);
    expect(findCity('jaen')!.altitudeM).toBeGreaterThan(500);
    expect(findCity('jaen')!.altitudeM).toBeLessThan(1000);
  });

  it('el clima offline responde para todas las ciudades', () => {
    for (const c of PERU_CITIES) {
      expect(() => table.lookup({ latitudeDeg: c.latitudeDeg, longitudeDeg: c.longitudeDeg, altitudeM: c.altitudeM }, {}), c.key).not.toThrow();
    }
  });

  it('findCity ignora claves desconocidas', () => {
    expect(findCity('nada')).toBeUndefined();
    expect(findCity(undefined)).toBeUndefined();
  });
});

describe('Completitud REMOTA', () => {
  it('no pide GPS, altitud, montaje, área, distancias ni fotos; avisa los supuestos', () => {
    const c = checkVisitCompleteness(remota());
    expect(c.complete).toBe(true);
    expect(c.missing).toEqual([]);
    const w = c.warnings.filter((x) => x.startsWith('Supuesto (cotización remota): '));
    expect(w.join(' ')).toMatch(/Chiclayo/);
    expect(w.join(' ')).toMatch(/losa/);
    expect(w.join(' ')).toMatch(/área/);
    expect(w.join(' ')).toMatch(/10 m .* 5 m/);
    expect(w.join(' ')).toMatch(/sin traslado/);
  });

  it('sin ciudad ni coordenadas falta la ciudad; las coordenadas con altitud también valen', () => {
    const sin = checkVisitCompleteness(remota({ location: {} }));
    expect(sin.complete).toBe(false);
    expect(sin.missing.map((m) => m.field)).toEqual(['location.cityKey']);
    const gps = checkVisitCompleteness(remota({ location: { latitudeDeg: -6.77, longitudeDeg: -79.84, altitudeM: 30 } }));
    expect(gps.complete).toBe(true);
    const sinAlt = checkVisitCompleteness(remota({ location: { latitudeDeg: -6.77, longitudeDeg: -79.84 } }));
    expect(sinAlt.complete).toBe(false);
  });

  it('ciudad desconocida cuenta como sin ciudad', () => {
    expect(checkVisitCompleteness(remota({ location: { cityKey: 'atlantida' } })).complete).toBe(false);
  });

  it('lo que sí se indica se respeta y deja de ser supuesto', () => {
    const v = remota({
      saleScope: 'SUPPLY_ONLY',
      installation: { mounting: 'SUELO', availableAreaM2: 25, distances: { pvToInverterM: 20, inverterToBoardM: 8 } },
      location: { cityKey: 'piura', travel: { distanceKm: 12 } },
    });
    const w = checkVisitCompleteness(v).warnings.join(' ');
    expect(w).not.toMatch(/losa/);
    expect(w).not.toMatch(/distancias de cable/);
    expect(w).not.toMatch(/sin traslado/);
    const eff = applyRemoteAssumptions(v);
    expect(eff.installation.mounting).toBe('SUELO');
    expect(eff.installation.availableAreaM2).toBe(25);
    expect(eff.installation.distances.pvToInverterM).toBe(20);
  });

  it('tipos con baterías avisan la distancia batería-inversor y siguen pidiendo sus datos de carga', () => {
    const off = remota({ systemType: 'OFF_GRID', supply: undefined });
    const c = checkVisitCompleteness(off);
    expect(c.complete).toBe(false);
    expect(c.missing.map((m) => m.field)).toEqual(expect.arrayContaining(['loads.items', 'goals.autonomyDays']));
    expect(c.warnings.join(' ')).toMatch(/batería → inversor/);
    const sinRecibos = checkVisitCompleteness(remota({ supply: { type: 'MONO_220', monthlyKwh: [] } }));
    expect(sinRecibos.missing.map((m) => m.field)).toContain('supply.monthlyKwh');
  });

  it('CAMPO no cambia: sigue exigiendo GPS, montaje, área, distancias y fotos', () => {
    const c = checkVisitCompleteness(newVisit('x', 'ON_GRID'));
    const labels = c.missing.map((m) => m.label).join(' | ');
    expect(labels).toMatch(/GPS/);
    expect(labels).toMatch(/montaje/);
    expect(labels).toMatch(/Área/);
    expect(labels).toMatch(/Distancia paneles/);
    expect(labels).toMatch(/Foto del medidor/);
    expect(c.warnings.some((w) => w.startsWith('Supuesto'))).toBe(false);
    const explicit = checkVisitCompleteness({ ...newVisit('y', 'ON_GRID'), origin: 'CAMPO' });
    expect(explicit.missing.length).toBe(c.missing.length);
  });

  it('el origen se guarda y se lee con validación', () => {
    const v = remota();
    expect(parseVisit(JSON.parse(JSON.stringify(v)))).toEqual({ ok: true, visit: v });
    expect(parseVisit({ ...v, origin: 'OTRO' }).ok).toBe(false);
  });
});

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
const BOS: BosEntry[] = bosTemplateRows().map((r) => ({
  type: r.type as BosEntry['type'], description: String(r.description), unit: String(r.unit),
  sectionMm2: r.sectionMm2 as number | undefined, voltageV: r.voltageV as number | undefined, poles: r.poles as number | undefined,
  sensitivityMa: r.sensitivityMa as number | undefined, rcdType: r.rcdType as 'A' | 'B' | undefined,
  phases: r.phases as number | undefined, forBrand: r.forBrand as string | undefined,
  ...(r.type === 'DC_DISCONNECT' ? { currentA: r.ratingA as number } : { ratingA: r.ratingA as number | undefined }),
  unitCost: 10,
}));

describe('runVisit con visita REMOTA', () => {
  it('de punta a punta: ciudad → clima → diseño con los supuestos y avisos', async () => {
    const r = await runVisit(remota(), { catalog: CATALOG, climate: offline });
    expect(r.status).toBe('DESIGNED');
    expect(r.profile!.zone).toBe('COSTA_NORTE');
    const city = findCity('chiclayo')!;
    expect(r.designInput!.site.latitudeDeg).toBe(city.latitudeDeg);
    expect(r.designInput!.site.altitudeM).toBe(city.altitudeM);
    expect(r.designInput!.site.availableAreaM2).toBe(REMOTE_DEFAULTS.availableAreaM2);
    expect(r.designInput!.distances).toMatchObject({ pvToInverterM: 10, inverterToBoardM: 5 });
    expect(r.design!.alternatives.length).toBeGreaterThan(0);
    expect(r.warnings.some((w) => w.startsWith('Supuesto (cotización remota)'))).toBe(true);
  });

  it('con datos comerciales cotiza; el traslado solo aparece si se indicó la distancia', async () => {
    const commercial = {
      state: stateFor(CATALOG), bosList: BOS, pricing: DEFAULT_PRICING, date: '2026-12-03', penPerUsd: 3.75,
      laborRates: { fixedPerInstallation: 300, perPanel: 40, perInverter: 150, perBattery: 100, panelsPerDay: 8 },
      tripRates: { costPerKm: 1, crew: 2, perDiem: 40, lodgingPerNight: 80, overnightFromKm: 100 },
    };
    const sin = await runVisit(remota(), { catalog: CATALOG, climate: offline, commercial });
    expect(sin.quote?.complete).toBe(true);
    expect(sin.quote!.quote.totals.bySection.LABOR).toBeGreaterThan(0);
    expect(sin.quote!.quote.totals.bySection.TRAVEL).toBe(0);
    const con = await runVisit(remota({ location: { cityKey: 'chiclayo', travel: { distanceKm: 20 } } }), { catalog: CATALOG, climate: offline, commercial });
    expect(con.quote!.quote.totals.bySection.TRAVEL).toBeGreaterThan(0);
  });

  it('aislado con cargas de la biblioteca (Jaén)', async () => {
    const v = remota({
      systemType: 'OFF_GRID',
      supply: undefined,
      location: { cityKey: 'jaen' },
      loads: { items: [loadFromLibrary('led-9', { quantity: 6 }), loadFromLibrary('fridge', { critical: true }), loadFromLibrary('tv-32')] },
      goals: { autonomyDays: 2 },
    });
    const r = await runVisit(v, { catalog: CATALOG, climate: offline });
    expect(r.status).toBe('DESIGNED');
    expect(r.profile!.zone).toBe('SELVA');
    expect(r.design!.alternatives[0]!.batteryBank).toBeDefined();
  });

  it('sin ciudad queda INCOMPLETE y no calcula', async () => {
    const r = await runVisit(remota({ location: {} }), { catalog: CATALOG, climate: offline });
    expect(r.status).toBe('INCOMPLETE');
  });
});
