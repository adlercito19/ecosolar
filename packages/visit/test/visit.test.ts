/** Visita de campo: modelo, completitud, biblioteca de cargas y flujo completo. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { CatalogState } from '@sistema-solar/catalog';
import { OfflineTable, type JsonFetch } from '@sistema-solar/climate';
import type { Catalog } from '@sistema-solar/solar-engine';
import { bosTemplateRows, DEFAULT_PRICING, type BosEntry } from '@sistema-solar/quote';
import { CATALOG } from '../../solar-engine/test/fixtures';
import {
  checkVisitCompleteness, loadFromLibrary, newVisit, parseVisit, runVisit, searchLibrary, type Visit,
} from '../src';

const climateDir = join(__dirname, '..', '..', 'climate', 'data');
const table = new OfflineTable(JSON.parse(readFileSync(join(climateDir, 'peru-grid.json'), 'utf8')));
const coastline = JSON.parse(readFileSync(join(climateDir, 'peru-coastline.json'), 'utf8')).segments;
const offline = { online: false, offlineTable: table, coastline };
const photos = (kinds: string[]) => kinds.map((kind, i) => ({ id: `f${i}`, kind: kind as Visit['photos'][number]['kind'], takenAt: '2026-12-03T10:00:00Z' }));

/** Vivienda en Chiclayo, conectada a red, losa de concreto. */
function chiclayo(): Visit {
  const v = newVisit('v-chiclayo', 'ON_GRID', new Date('2026-12-03T10:00:00Z'));
  return {
    ...v,
    client: { name: 'Cliente de prueba' },
    location: { latitudeDeg: -6.771, longitudeDeg: -79.84, altitudeM: 30, travel: { distanceKm: 15 } },
    supply: { type: 'MONO_220', monthlyKwh: [380, 400, 410, 390, 350, 320, 310, 315, 330, 350, 360, 375], nightFraction: 0.35 },
    installation: { mounting: 'LOSA', availableAreaM2: 40, azimuthDeg: 0, shadingLossPct: 2, distances: { pvToInverterM: 12, inverterToBoardM: 6 } },
    photos: photos(['ROOF', 'BOARD', 'EQUIPMENT_SPOT', 'METER']),
  };
}

/** Finca en Jaén, aislada, sistema en suelo. */
function jaen(): Visit {
  const v = newVisit('v-jaen', 'OFF_GRID');
  return {
    ...v,
    client: { name: 'Finca cafetalera' },
    location: { latitudeDeg: -5.708, longitudeDeg: -78.808, altitudeM: 730 },
    loads: { items: [loadFromLibrary('led-9', { quantity: 6 }), loadFromLibrary('fridge', { critical: true }), loadFromLibrary('tv-32'), loadFromLibrary('phone-charger', { quantity: 3 })] },
    goals: { autonomyDays: 2 },
    installation: { mounting: 'SUELO', availableAreaM2: 30, distances: { pvToInverterM: 10, inverterToBoardM: 5, batteryToInverterM: 2 } },
    photos: photos(['ROOF', 'BOARD', 'EQUIPMENT_SPOT']),
  };
}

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
/** Toda la plantilla de materiales con un costo ficticio. */
const BOS: BosEntry[] = bosTemplateRows().map((r) => ({
  type: r.type as BosEntry['type'], description: String(r.description), unit: String(r.unit),
  sectionMm2: r.sectionMm2 as number | undefined, voltageV: r.voltageV as number | undefined, poles: r.poles as number | undefined,
  sensitivityMa: r.sensitivityMa as number | undefined, rcdType: r.rcdType as 'A' | 'B' | undefined,
  phases: r.phases as number | undefined, forBrand: r.forBrand as string | undefined,
  ...(r.type === 'DC_DISCONNECT' ? { currentA: r.ratingA as number } : { ratingA: r.ratingA as number | undefined }),
  unitCost: 10,
}));

describe('Modelo de visita', () => {
  it('borrador nuevo válido y lectura con validación', () => {
    const v = newVisit('x', 'ON_GRID');
    expect(parseVisit(JSON.parse(JSON.stringify(v)))).toEqual({ ok: true, visit: v });
    const bad = parseVisit({ ...v, location: { latitudeDeg: 200 } });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.errors.join(' ')).toMatch(/location\.latitudeDeg/);
  });
});

describe('Completitud por tipo de sistema', () => {
  it('borrador vacío: lista lo que falta y el avance', () => {
    const c = checkVisitCompleteness(newVisit('x', 'ON_GRID'));
    expect(c.complete).toBe(false);
    expect(c.progress).toBe(0);
    const labels = c.missing.map((m) => m.label).join(' | ');
    expect(labels).toMatch(/Nombre/);
    expect(labels).toMatch(/GPS/);
    expect(labels).toMatch(/medidor/);
  });

  it('a red completa; recomienda 12 meses de recibos', () => {
    const v = chiclayo();
    expect(checkVisitCompleteness(v).complete).toBe(true);
    const short = { ...v, supply: { ...v.supply!, monthlyKwh: [380, 400] } };
    expect(checkVisitCompleteness(short).warnings.join(' ')).toMatch(/Solo 2 mes/);
  });

  it('aislado exige cargas y autonomía, no foto del medidor', () => {
    const v = jaen();
    expect(checkVisitCompleteness(v).complete).toBe(true);
    const c = checkVisitCompleteness({ ...v, goals: {}, loads: { items: [] } });
    expect(c.missing.map((m) => m.field)).toEqual(expect.arrayContaining(['loads.items', 'goals.autonomyDays']));
  });

  it('híbrido exige horas de respaldo y cargas críticas (o potencia máxima con recibos)', () => {
    const base = { ...chiclayo(), systemType: 'HYBRID' as const };
    const c1 = checkVisitCompleteness(base);
    expect(c1.missing.map((m) => m.label).join(' ')).toMatch(/respaldo/);
    expect(c1.missing.map((m) => m.label).join(' ')).toMatch(/Potencia máxima/);
    const withLoads = { ...base, goals: { backupHours: 4 }, loads: { items: [loadFromLibrary('fridge')] } };
    expect(checkVisitCompleteness(withLoads).missing.map((m) => m.label).join(' ')).toMatch(/críticas/);
  });
});

describe('Biblioteca de equipos', () => {
  it('arma cargas desde la biblioteca y busca sin tildes', () => {
    const ac = loadFromLibrary('ac-12000', { quantity: 2, critical: true });
    expect(ac).toMatchObject({ quantity: 2, powerW: 1100, critical: true, libraryKey: 'ac-12000' });
    expect(searchLibrary('aire').map((i) => i.key)).toContain('ac-12000');
    expect(searchLibrary('cafe')).toEqual([]);
    expect(searchLibrary('climatizacion').length).toBe(0);
    expect(searchLibrary('').length).toBeGreaterThan(25);
    expect(() => loadFromLibrary('no-existe')).toThrow();
  });
});

describe('Flujo completo de la visita', () => {
  it('incompleta: no calcula ni consulta el clima', async () => {
    let calls = 0;
    const fetchFn: JsonFetch = async () => { calls++; throw new Error('no debería llamarse'); };
    const r = await runVisit(newVisit('x', 'ON_GRID'), { catalog: CATALOG, climate: { ...offline, online: true, fetchFn } });
    expect(r.status).toBe('INCOMPLETE');
    expect(calls).toBe(0);
  });

  it('Chiclayo sin internet: tabla offline, perfil costa norte con polvo, diseño válido', async () => {
    const r = await runVisit(chiclayo(), { catalog: CATALOG, climate: offline });
    expect(r.status).toBe('DESIGNED');
    expect(r.climateMode).toBe('OFFLINE');
    expect(r.profile!.zone).toBe('COSTA_NORTE');
    expect(r.designInput!.site.dustyEnvironment).toBe(true);
    expect(r.designInput!.site.tiltDeg).toBeGreaterThanOrEqual(10);
    expect(r.designInput!.demand.mode).toBe('BILLS');
    expect(r.design!.alternatives.length).toBeGreaterThan(0);
    expect(r.warnings.join(' ')).toMatch(/tabla precargada/);
  });

  it('si NASA falla con señal, usa la tabla y lo avisa', async () => {
    const fetchFn: JsonFetch = async () => { throw new Error('timeout'); };
    const r = await runVisit(chiclayo(), { catalog: CATALOG, climate: { ...offline, online: true, fetchFn } });
    expect(r.status).toBe('DESIGNED');
    expect(r.climateMode).toBe('OFFLINE');
    expect(r.warnings.join(' ')).toMatch(/No se pudo consultar NASA POWER/);
  });

  it('con Global Solar Atlas: más radiación que NASA → menos potencia o más producción', async () => {
    const gsa = [6.39, 6.28, 6.31, 6.02, 5.36, 4.52, 4.58, 5.01, 5.9, 6.32, 6.39, 6.4];
    const nasa = await runVisit(chiclayo(), { catalog: CATALOG, climate: offline });
    const v = chiclayo();
    const r = await runVisit({ ...v, environment: { manualGhi: { source: 'GLOBAL_SOLAR_ATLAS', values: gsa } } }, { catalog: CATALOG, climate: offline });
    expect(r.climate!.resource.source).toBe('GLOBAL_SOLAR_ATLAS');
    const a = r.design!.alternatives[0]!, b = nasa.design!.alternatives[0]!;
    expect(a.productionAnnualKwh / a.pvKwp).toBeGreaterThan(b.productionAnnualKwh / b.pvKwp);
  });

  it('Jaén aislado: selva, inclinación ≥ 15°, banco de baterías', async () => {
    const r = await runVisit(jaen(), { catalog: CATALOG, climate: offline });
    expect(r.status).toBe('DESIGNED');
    expect(r.profile!.zone).toBe('SELVA');
    expect(r.designInput!.site.tiltDeg).toBeGreaterThanOrEqual(15);
    expect(r.designInput!.site.dustyEnvironment).toBe(false);
    expect(r.design!.alternatives[0]!.batteryBank).toBeDefined();
  });

  it('techo de calamina: usa la inclinación del techo y avisa si es baja', async () => {
    const v = chiclayo();
    const r = await runVisit({ ...v, installation: { ...v.installation, mounting: 'CALAMINA', roofTiltDeg: 5 } }, { catalog: CATALOG, climate: offline });
    expect(r.designInput!.site.tiltDeg).toBe(5);
    expect(r.warnings.join(' ')).toMatch(/considera una estructura/);
  });

  it('con datos comerciales: cotización con mano de obra y traslado', async () => {
    const r = await runVisit(chiclayo(), {
      catalog: CATALOG, climate: offline,
      commercial: {
        state: stateFor(CATALOG), bosList: BOS, pricing: DEFAULT_PRICING, date: '2026-12-03', penPerUsd: 3.75,
        labor: [{ section: 'LABOR', description: 'Instalación', quantity: 2, unit: 'día', unitCost: 300 }],
        trip: { costPerKm: 0.9, crew: 2, days: 2, perDiem: 35, roundTrips: 2 },
      },
    });
    expect(r.quote).toBeDefined();
    expect(r.quote!.complete).toBe(true);
    expect(r.quote!.quote.totals.bySection.LABOR).toBeGreaterThan(0);
    expect(r.quote!.quote.totals.bySection.TRAVEL).toBeGreaterThan(0);
    expect(r.quote!.quote.lines.some((l) => /Movilidad.*60 km/.test(l.description))).toBe(true);
  });

  it('sin catálogo útil: explica por qué no hay diseño', async () => {
    const r = await runVisit(chiclayo(), { catalog: { ...CATALOG, inverters: [] }, climate: offline });
    expect(r.status).toBe('NO_DESIGN');
    expect(r.errors.length).toBeGreaterThan(0);
  });
});

describe('Correcciones de la revisión ECC (visita)', () => {
  it('sin señal y fuera de la tabla (GPS mal tomado): NO_DESIGN con error, sin excepción', async () => {
    const v = chiclayo();
    const r = await runVisit({ ...v, location: { ...v.location, latitudeDeg: 40.4, longitudeDeg: -3.7 } }, { catalog: CATALOG, climate: offline });
    expect(r.status).toBe('NO_DESIGN');
    expect(r.errors[0]).toMatch(/Clima: .*fuera de la tabla/);
  });

  it('alternativa elegida inexistente: error explícito y cotización FAILED', async () => {
    const r = await runVisit(chiclayo(), {
      catalog: CATALOG, climate: offline,
      commercial: { state: stateFor(CATALOG), bosList: BOS, pricing: DEFAULT_PRICING, date: '2026-12-03', penPerUsd: 3.75, alternativeIndex: 99 },
    });
    expect(r.quoteStatus).toBe('FAILED');
    expect(r.errors[0]).toMatch(/alternativa 100 no existe/);
  });

  it('material sin precio: cotización INCOMPLETA con aviso (no pasa como completa)', async () => {
    const r = await runVisit(chiclayo(), {
      catalog: CATALOG, climate: offline,
      commercial: { state: stateFor(CATALOG), bosList: BOS.filter((b) => b.type !== 'STRUCTURE'), pricing: DEFAULT_PRICING, date: '2026-12-03', penPerUsd: 3.75 },
    });
    expect(r.quoteStatus).toBe('INCOMPLETE');
    expect(r.warnings.join(' ')).toMatch(/Cotización INCOMPLETA/);
  });

  it('altitud 0 al este de los Andes (Jaén) es dato faltante; recibos en cero no cuentan', () => {
    const j = jaen();
    const c = checkVisitCompleteness({ ...j, location: { ...j.location, altitudeM: 0 } });
    expect(c.missing.some((m) => /0 m no es posible/.test(m.label))).toBe(true);
    const v = chiclayo();
    const z = checkVisitCompleteness({ ...v, supply: { ...v.supply!, monthlyKwh: [0, 0, 0] } });
    expect(z.missing.map((m) => m.field)).toContain('supply.monthlyKwh');
  });

  it('esquema: límites para datos que se sincronizan al servidor', () => {
    const v = chiclayo();
    expect(parseVisit({ ...v, id: '../../etc/passwd' }).ok).toBe(false);
    expect(parseVisit({ ...v, notes: 'x'.repeat(5000) }).ok).toBe(false);
    expect(parseVisit({ ...v, client: { name: 'A', email: 'no-es-correo' } }).ok).toBe(false);
    expect(parseVisit({ ...v, createdAt: 'ayer' }).ok).toBe(false);
    expect(parseVisit(JSON.parse(JSON.stringify(v))).ok).toBe(true);
  });
});

describe('Opciones para clientes conectados a red (sin inyección)', () => {
  const commercial = { state: stateFor(CATALOG), bosList: BOS, pricing: DEFAULT_PRICING, date: '2026-12-03', penPerUsd: 3.75 };

  it('tres opciones en orden: A igual a los campos de siempre; B y C con baterías y cotización', async () => {
    const v = chiclayo();
    const r = await runVisit(v, { catalog: CATALOG, climate: offline, commercial });
    expect(r.status).toBe('DESIGNED');
    expect(r.options?.map((o) => o.key)).toEqual(['DAY', 'HYBRID_NIGHT', 'GRID_BACKUP']);
    const [a, b, c] = r.options!;
    expect(a!.design).toBe(r.design);
    expect(a!.quote).toBe(r.quote);
    expect(a!.quoteStatus).toBe(r.quoteStatus);
    // Ahorro con el consumo real de día (sin margen de crecimiento): no más de lo que el diseño aprovecha.
    const alt0 = r.design!.alternatives[0]!;
    expect(a!.usefulAnnualKwh!).toBeLessThanOrEqual(alt0.selfConsumedAnnualKwh! + 1e-6);
    const d = r.design!.demand;
    expect(a!.usefulAnnualKwh!).toBeLessThanOrEqual(d.dailyKwh * (d.designDayKwh / d.designDailyKwh) * 365 + 1e-6);
    // Sin monto del recibo: solo kWh, sin inventar tarifa.
    expect(a!.savingsPerYearPen).toBeUndefined();

    // B: híbrido para la noche; sin potencia pico no falla, solo avisa.
    expect(b!.design?.alternatives.length).toBeGreaterThan(0);
    expect(b!.design!.alternatives[0]!.inverter.type).toBe('HYBRID');
    expect(b!.design!.alternatives[0]!.batteryBank).toBeDefined();
    expect(b!.warnings.join(' ')).toMatch(/respaldo ante cortes de luz no está verificado/);
    expect(b!.quote).toBeDefined();
    expect(b!.usefulAnnualKwh!).toBeGreaterThan(a!.usefulAnnualKwh!);

    // C: sin potencia pico el inversor-cargador no se puede dimensionar → razón clara.
    expect(c!.design?.alternatives ?? []).toHaveLength(0);
    expect(c!.errors.join(' ')).toMatch(/potencia simultánea/);
    expect(c!.quoteStatus).toBe('NONE');
    // Falta distancia batería–inversor en la visita: se asumen 2 m.
    expect(r.warnings.join(' ')).toMatch(/se asumen 2 m/);
  });

  it('con potencia pico y monto del recibo: C cotizada, ahorro y retorno por opción', async () => {
    const v = chiclayo();
    const r = await runVisit(
      { ...v, supply: { ...v.supply!, peakPowerW: 2000, billAmountPen: 300 } },
      { catalog: CATALOG, climate: offline, commercial },
    );
    const tariff = 300 / (v.supply!.monthlyKwh.reduce((x, y) => x + y, 0) / 12);
    for (const o of r.options!) {
      expect(o.design?.alternatives.length, o.key).toBeGreaterThan(0);
      expect(o.quote, o.key).toBeDefined();
      expect(o.savingsPerYearPen!).toBeCloseTo(o.usefulAnnualKwh! * tariff, 6);
      expect(o.paybackYears!).toBeCloseTo(o.quote!.quote.totals.total / o.savingsPerYearPen!, 6);
    }
    const c = r.options![2]!;
    expect(c.design!.alternatives[0]!.inverter.type).toBe('OFF_GRID');
    // El inversor-cargador no lleva medidor de inyección cero.
    const meter = (o: NonNullable<typeof r.options>[number]) => o.quote!.bom.some((x) => x.kind === 'BOS' && x.spec.type === 'EXPORT_METER');
    expect(meter(c)).toBe(false);
    expect(meter(r.options![1]!)).toBe(true);
  });

  it('visitas aisladas no tienen opciones', async () => {
    const r = await runVisit(jaen(), { catalog: CATALOG, climate: offline });
    expect(r.options).toBeUndefined();
  });

  it('catálogo sin híbridos: la opción B explica por qué', async () => {
    const cat = { ...CATALOG, inverters: CATALOG.inverters.filter((i) => i.type !== 'HYBRID') };
    const r = await runVisit(chiclayo(), { catalog: cat, climate: offline });
    expect(r.options![1]!.errors[0]).toMatch(/No hay inversores híbridos con inyección cero/);
  });
});

describe('Mano de obra y traslado por opción', () => {
  const laborRates = { fixedPerInstallation: 300, perPanel: 60, perInverter: 150, perBattery: 50, panelsPerDay: 10 };
  const tripRates = { costPerKm: 1.2, crew: 2, perDiem: 40, lodgingPerNight: 60, overnightFromKm: 150 };
  const commercial = { state: stateFor(CATALOG), bosList: BOS, pricing: DEFAULT_PRICING, date: '2026-12-03', penPerUsd: 3.75, laborRates, tripRates };
  const withPeak = (km: number): Visit => {
    const v = chiclayo();
    return { ...v, location: { ...v.location, travel: { distanceKm: km } }, supply: { ...v.supply!, peakPowerW: 2000 } };
  };
  const labor = (q: NonNullable<NonNullable<Awaited<ReturnType<typeof runVisit>>['options']>[number]['quote']>) => q.quote.lines.filter((l) => l.section === 'LABOR');

  it('cada opción calcula su mano de obra con sus propios paneles, inversores y baterías', async () => {
    const r = await runVisit(withPeak(15), { catalog: CATALOG, climate: offline, commercial });
    const [a, b, c] = r.options!;
    const altA = a!.design!.alternatives[0]!;
    const altC = c!.design!.alternatives[0]!;
    // Con este catálogo A y C llevan 4 paneles y B lleva 8: A y B prueban paneles distintos; C, baterías.
    expect(altA.totalModules).not.toBe(r.options![1]!.design!.alternatives[0]!.totalModules);
    const panelsLine = (o: typeof a) => labor(o!.quote!).find((l) => l.description === 'Instalación de paneles')!;
    expect(panelsLine(a).quantity).toBe(altA.totalModules);
    expect(panelsLine(c).quantity).toBe(altC.totalModules);
    expect(labor(a!.quote!).some((l) => l.description === 'Instalación de baterías')).toBe(false);
    expect(labor(c!.quote!).find((l) => l.description === 'Instalación de baterías')!.quantity).toBe(altC.batteryBank!.totalUnits);
    expect(panelsLine(b).quantity).toBe(b!.design!.alternatives[0]!.totalModules);
    const total = (o: typeof a) => o!.quote!.quote.totals.bySection.LABOR;
    expect(total(a)).not.toBe(total(b));
    expect(total(a)).not.toBe(total(c));
  });

  it('el traslado agrega hospedaje solo si la distancia supera overnightFromKm', async () => {
    const lodging = async (km: number) => {
      const r = await runVisit(withPeak(km), { catalog: CATALOG, climate: offline, commercial });
      return r.quote!.quote.lines.some((l) => l.section === 'TRAVEL' && l.description.startsWith('Hospedaje'));
    };
    expect(await lodging(100)).toBe(false);
    expect(await lodging(150)).toBe(false);
    expect(await lodging(300)).toBe(true);
  });

  it('sin distancia de traslado no hay líneas de traslado; sin tarifas, nada de servicios', async () => {
    const v = chiclayo();
    const sinKm = { ...v, location: { ...v.location, travel: undefined } };
    const r = await runVisit(sinKm, { catalog: CATALOG, climate: offline, commercial });
    expect(r.quote!.quote.lines.some((l) => l.section === 'TRAVEL')).toBe(false);
    expect(r.quote!.quote.lines.some((l) => l.section === 'LABOR')).toBe(true);
    const r2 = await runVisit(v, { catalog: CATALOG, climate: offline, commercial: { ...commercial, laborRates: undefined, tripRates: undefined } });
    expect(r2.quote!.quote.lines.some((l) => l.section === 'LABOR' || l.section === 'TRAVEL')).toBe(false);
  });

  it('solo venta de equipos: ninguna opción lleva mano de obra ni traslado, y siguen completas', async () => {
    const v = { ...withPeak(300), saleScope: 'SUPPLY_ONLY' as const };
    const r = await runVisit(v, { catalog: CATALOG, climate: offline, commercial });
    for (const o of r.options!) {
      if (!o.quote) continue;
      expect(o.quote.quote.lines.some((l) => l.section === 'LABOR' || l.section === 'TRAVEL')).toBe(false);
      expect(o.quoteStatus).toBe('COMPLETE');
    }
    expect(r.quote!.quote.lines.some((l) => l.section === 'EQUIPMENT')).toBe(true);
  });
});
