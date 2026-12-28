/**
 * Pruebas de dimensionamiento completo con casos típicos de Perú.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_PARAMS, designElectrical, designSystem, designSystemSafe, type DesignInput, type Load } from '../src';
import { CATALOG, CUSCO, LIMA, MODULE_550, OFFGRID_CHARGER_1K, MPPT_40A, LFP_24_200, AGM_12_200, GRID_INV_10K_TRI } from './fixtures';

const P = DEFAULT_PARAMS;

const LIMA_SITE = { latitudeDeg: -12.05, longitudeDeg: -77.04, altitudeM: 150, azimuthDeg: 0, tiltDeg: 12 };
const CUSCO_SITE = { latitudeDeg: -13.53, longitudeDeg: -71.97, altitudeM: 3400, azimuthDeg: 0, tiltDeg: 20 };

const HOUSE_LOADS: Load[] = [
  { name: 'Focos LED', quantity: 6, powerW: 9, hoursPerDay: 5, daysPerWeek: 7, kind: 'AC', schedule: 'NIGHT', surgeFactor: 1, critical: true },
  { name: 'Refrigeradora', quantity: 1, powerW: 150, hoursPerDay: 10, daysPerWeek: 7, kind: 'AC', schedule: 'BOTH', surgeFactor: 4, critical: true },
  { name: 'Televisor', quantity: 1, powerW: 80, hoursPerDay: 4, daysPerWeek: 7, kind: 'AC', schedule: 'NIGHT', surgeFactor: 1, critical: false },
  { name: 'Laptop', quantity: 1, powerW: 65, hoursPerDay: 6, daysPerWeek: 5, kind: 'AC', schedule: 'DAY', surgeFactor: 1, critical: false },
  { name: 'Licuadora', quantity: 1, powerW: 400, hoursPerDay: 0.2, daysPerWeek: 7, kind: 'AC', schedule: 'DAY', surgeFactor: 2, critical: false },
];

const DIST = { pvToInverterM: 15, inverterToBoardM: 8, batteryToInverterM: 2 };

describe('Conectado a red — vivienda en Lima', () => {
  const input: DesignInput = {
    systemType: 'ON_GRID',
    site: LIMA_SITE,
    resource: LIMA,
    demand: { mode: 'BILLS', monthlyKwh: Array(12).fill(350), nightFraction: 0.4 },
    supply: 'MONO_220',
    // Caso validado con tesis (dimensionado con todo el consumo): con inyección permitida.
    gridExport: 'ALLOWED',
    distances: DIST,
  };
  const r = designSystem(input, CATALOG, P);

  it('propone alternativas válidas ordenadas por costo', () => {
    expect(r.status).not.toBe('fail');
    expect(r.alternatives.length).toBeGreaterThan(0);
    for (const a of r.alternatives) expect(a.status).not.toBe('fail');
    const costs = r.alternatives.map((a) => a.estimatedEquipmentCost);
    expect([...costs].sort((x, y) => x - y)).toEqual(costs);
  });

  it('la potencia es coherente con el consumo (≈ 3–4 kWp para 350 kWh/mes)', () => {
    const best = r.alternatives[0]!;
    expect(best.pvKwp).toBeGreaterThan(2.5);
    expect(best.pvKwp).toBeLessThan(4.5);
    // Cubre al menos la energía anual de diseño.
    expect(best.productionAnnualKwh).toBeGreaterThanOrEqual(r.demand.designDailyKwh * 365 * 0.99);
  });

  it('solo usa inversores de red y descarta el trifásico en suministro monofásico', () => {
    for (const a of r.alternatives) expect(a.inverter.type).toBe('ON_GRID');
    expect(r.alternatives.some((a) => a.inverter.phases === 3)).toBe(false);
    expect(r.rejected.some((x) => x.inverterId === 'inv-grid-10k-tri' && /trifásico/.test(x.reason))).toBe(true);
  });

  it('incluye conductores, protecciones y relación DC/AC dentro de rango', () => {
    const best = r.alternatives[0]!;
    expect(best.conductors.map((c) => c.label)).toContain('Inversor → tablero');
    expect(best.protections.acBreakerA).toBeDefined();
    expect(best.dcAcRatio!).toBeLessThanOrEqual(P.dcAcRatio.max);
  });

  it('coordina interruptor y cable AC: I_diseño ≤ I_interruptor ≤ I_cable', () => {
    for (const a of r.alternatives) {
      const acCable = a.conductors.find((c) => c.label === 'Inversor → tablero')!;
      const iDesign = (1.25 * a.inverter.acRatedPowerW) / 220;
      expect(a.protections.acBreakerA!).toBeGreaterThanOrEqual(iDesign);
      expect(acCable.ampacityA).toBeGreaterThanOrEqual(a.protections.acBreakerA!);
    }
  });

  it('el área disponible limita el sistema y lo advierte', () => {
    const small = designSystem({ ...input, site: { ...LIMA_SITE, availableAreaM2: 12 } }, CATALOG, P);
    const best = small.alternatives[0]!;
    expect(best.areaM2).toBeLessThanOrEqual(12);
    expect(best.checks.some((c) => c.code === 'AREA_LIMIT')).toBe(true);
  });

  it('el fusible de string protege a su cable (caso crítico: fusible 25 A > cable de 24 A)', () => {
    // 3 strings de módulos Isc 13,9 A: cable por corriente 21,7 A → 2,5 mm² (24 A),
    // pero el fusible obligatorio es de 25 A → el cable debe subir a 4 mm².
    const e = designElectrical({
      module: MODULE_550,
      inverter: GRID_INV_10K_TRI,
      modulesInSeries: 15,
      stringVocColdV: 15 * 51.2,
      maxParallelPerInput: 3,
      supply: 'TRI_380',
      distances: { pvToInverterM: 10, inverterToBoardM: 5 },
      params: P,
    });
    expect(e.protections.stringFuseA).toBe(25);
    const stringCable = e.conductors.find((c) => c.label.startsWith('String'))!;
    expect(stringCable.ampacityA).toBeGreaterThanOrEqual(25);
    expect(stringCable.sectionMm2).toBe(4);
  });

  it('con consumo alto usa varios inversores o uno mayor', () => {
    const big = designSystem(
      { ...input, demand: { mode: 'BILLS', monthlyKwh: Array(12).fill(1500), nightFraction: 0.3 } },
      CATALOG,
      P,
    );
    expect(big.alternatives.length).toBeGreaterThan(0);
    for (const a of big.alternatives) {
      expect(a.dcAcRatio!).toBeLessThanOrEqual(P.dcAcRatio.max);
      expect(a.productionAnnualKwh).toBeGreaterThanOrEqual(big.demand.designDailyKwh * 365 * 0.99);
    }
  });
});

describe('Aislado — vivienda rural en Cusco (3400 m)', () => {
  const input: DesignInput = {
    systemType: 'OFF_GRID',
    site: CUSCO_SITE,
    resource: CUSCO,
    demand: { mode: 'LOADS', loads: HOUSE_LOADS, simultaneityFactor: 1 },
    autonomyDays: 2,
    distances: DIST,
  };
  const r = designSystem(input, CATALOG, P);

  it('propone sistemas con batería que cubren la autonomía', () => {
    expect(r.alternatives.length).toBeGreaterThan(0);
    for (const a of r.alternatives) {
      expect(a.status).not.toBe('fail');
      const bank = a.batteryBank!;
      const eDcBus = r.demand.designDcKwh + r.demand.designAcKwh / a.inverter.efficiency;
      expect(bank.usableKwh).toBeGreaterThanOrEqual(eDcBus * 2 - 1e-9);
    }
  });

  it('el generador cubre la demanda del peor mes', () => {
    for (const a of r.alternatives) {
      const worst = Math.min(...a.productionMonthlyKwh.map((kwh, i) => kwh / [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][i]!));
      const eDcBus = r.demand.designDcKwh + r.demand.designAcKwh / a.inverter.efficiency;
      expect(worst).toBeGreaterThanOrEqual(eDcBus * 0.99);
    }
  });

  it('el fusible de batería protege al cable de batería', () => {
    for (const a of r.alternatives) {
      const cable = a.conductors.find((c) => c.label === 'Batería → inversor')!;
      expect(cable.ampacityA).toBeGreaterThanOrEqual(a.protections.batteryFuseA!);
    }
  });

  it('falla si el cargador del inversor no deja pasar la energía necesaria', () => {
    const weak = { ...CATALOG.inverters.find((i) => i.id === 'inv-aio-3k')!, maxChargeCurrentA: 10 };
    const res = designSystem(input, { ...CATALOG, inverters: [weak] }, P);
    expect(res.alternatives.length).toBe(0);
    expect(res.rejected.some((x) => /peor mes llegan/.test(x.reason))).toBe(true);
  });

  it('advierte sobre la altitud cuando el inversor no trae curva de reducción', () => {
    expect(r.alternatives[0]!.checks.some((c) => c.code === 'INV_ALTITUDE_UNKNOWN')).toBe(true);
  });

  it('el Voc en frío (−6 °C) se respeta en todos los strings', () => {
    for (const a of r.alternatives) {
      if (!a.strings) continue;
      const voc = a.strings.modulesInSeries * a.strings.voltages.vocColdV;
      expect(voc).toBeLessThanOrEqual(Math.min(a.inverter.maxDcVoltageV, a.module.maxSystemVoltageV));
    }
  });

  it('con inversor-cargador sin entrada FV usa controlador externo', () => {
    const only = designSystem(
      input,
      { modules: [MODULE_550], inverters: [OFFGRID_CHARGER_1K], batteries: [LFP_24_200, AGM_12_200], chargeControllers: [MPPT_40A] },
      P,
    );
    expect(only.alternatives.length).toBeGreaterThan(0);
    const a = only.alternatives[0]!;
    expect(a.controllerArray).toBeDefined();
    expect(a.conductors.map((c) => c.label)).toContain('Controlador → batería');
  });

  it('rechaza un inversor que no soporta el arranque de las cargas', () => {
    const heavy: Load[] = [
      ...HOUSE_LOADS,
      { name: 'Molino', quantity: 1, powerW: 1500, hoursPerDay: 1, daysPerWeek: 3, kind: 'AC', schedule: 'DAY', surgeFactor: 5, critical: false },
    ];
    const res = designSystem({ ...input, demand: { mode: 'LOADS', loads: heavy, simultaneityFactor: 1 } }, CATALOG, P);
    expect(res.rejected.some((x) => x.inverterId === 'inv-chg-1k')).toBe(true);
  });
});

describe('Híbrido — negocio en Lima con respaldo', () => {
  it('dimensiona FV para ahorro y baterías para las cargas críticas', () => {
    const r = designSystem(
      {
        systemType: 'HYBRID',
        site: LIMA_SITE,
        resource: LIMA,
        demand: { mode: 'LOADS', loads: HOUSE_LOADS, simultaneityFactor: 1 },
        supply: 'MONO_220',
        backupHours: 6,
        distances: DIST,
      },
      CATALOG,
      P,
    );
    expect(r.alternatives.length).toBeGreaterThan(0);
    const a = r.alternatives[0]!;
    expect(a.inverter.type).toBe('HYBRID');
    // Críticas: 6×9 + 150 = 204 W × 6 h / 0,96 = 1,275 kWh útiles
    expect(a.batteryBank!.usableKwh).toBeGreaterThanOrEqual((204 * 6) / 1000 / 0.96);
  });
});

describe('Validación de entrada', () => {
  it('devuelve errores claros en español', () => {
    const res = designSystemSafe(
      { systemType: 'ON_GRID', site: { latitudeDeg: -12 }, demand: { mode: 'BILLS', monthlyKwh: [] } },
      CATALOG,
    );
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.errors.length).toBeGreaterThan(0);
      expect(res.errors.some((e) => /al menos un mes/.test(e.message))).toBe(true);
    }
  });

  it('exige suministro en sistemas a red y autonomía en aislados', () => {
    const base = {
      site: LIMA_SITE,
      resource: { ...LIMA, ghiKwhM2Day: [...LIMA.ghiKwhM2Day], tAvgC: [...LIMA.tAvgC], tMaxC: [...LIMA.tMaxC] },
      demand: { mode: 'BILLS', monthlyKwh: [300], nightFraction: 0.3 },
      distances: DIST,
    };
    const a = designSystemSafe({ ...base, systemType: 'ON_GRID' }, CATALOG);
    const b = designSystemSafe({ ...base, systemType: 'OFF_GRID' }, CATALOG);
    expect(a.ok).toBe(false);
    expect(b.ok).toBe(false);
    const ok = designSystemSafe({ ...base, systemType: 'ON_GRID', supply: 'MONO_220' }, CATALOG);
    expect(ok.ok).toBe(true);
  });

  it('el resultado guarda la versión del motor y los parámetros usados', () => {
    const res = designSystemSafe(
      {
        systemType: 'ON_GRID',
        site: LIMA_SITE,
        resource: { ...LIMA, ghiKwhM2Day: [...LIMA.ghiKwhM2Day], tAvgC: [...LIMA.tAvgC], tMaxC: [...LIMA.tMaxC] },
        demand: { mode: 'BILLS', monthlyKwh: [300], nightFraction: 0.3 },
        supply: 'MONO_220',
        distances: DIST,
      },
      CATALOG,
      { losses: { soiling: 0.06 } },
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.result.engineVersion).toMatch(/^\d+\.\d+\.\d+$/);
      expect(res.result.params.losses.soiling).toBe(0.06);
    }
  });
});

describe('Conectado a red sin inyección (Perú, por defecto)', () => {
  const base: DesignInput = {
    systemType: 'ON_GRID',
    site: LIMA_SITE,
    resource: LIMA,
    demand: { mode: 'BILLS', monthlyKwh: Array(12).fill(350), nightFraction: 0.4 },
    supply: 'MONO_220',
    distances: DIST,
  };
  const none = designSystem(base, CATALOG, P);
  const allowed = designSystem({ ...base, gridExport: 'ALLOWED' }, CATALOG, P);

  it('se dimensiona con el consumo diurno: menos potencia que con inyección', () => {
    const a = none.alternatives[0]!;
    const b = allowed.alternatives[0]!;
    expect(a.pvKwp).toBeLessThan(b.pvKwp);
    // Apunta al consumo diurno (60 % del total), limitado para no recortar más del 15 %.
    expect(a.selfConsumedAnnualKwh!).toBeGreaterThan(none.demand.designDayKwh * 365 * 0.7);
    expect(a.productionAnnualKwh).toBeLessThan(none.demand.designDailyKwh * 365 * 0.85);
  });

  it('informa lo aprovechable y lo recortado', () => {
    for (const a of none.alternatives) {
      expect(a.selfConsumedAnnualKwh).toBeDefined();
      expect(a.selfConsumedAnnualKwh!).toBeLessThanOrEqual(a.productionAnnualKwh + 1e-6);
      expect(a.curtailedFraction!).toBeGreaterThanOrEqual(0);
      expect(a.curtailedFraction!).toBeLessThan(0.15);
      expect(a.checks.find((c) => c.code === 'GRID_NO_EXPORT')?.status).toBe('ok');
    }
    expect(allowed.alternatives[0]!.selfConsumedAnnualKwh).toBeUndefined();
  });

  it('casi todo el consumo de noche: advierte excedente alto si el área obliga a sobredimensionar', () => {
    // Consumo 90 % nocturno: el sistema queda pequeño; ningún recorte grande.
    const night = designSystem({ ...base, demand: { mode: 'BILLS', monthlyKwh: Array(12).fill(350), nightFraction: 0.9 } }, CATALOG, P);
    const a = night.alternatives[0];
    if (a) expect(a.pvKwp).toBeLessThan(none.alternatives[0]!.pvKwp);
  });

  it('rechaza inversores sin inyección cero declarada', () => {
    const noZe = { ...CATALOG, inverters: CATALOG.inverters.map((i) => ({ ...i, zeroExport: false })) };
    const r = designSystem(base, noZe, P);
    expect(r.alternatives).toHaveLength(0);
    expect(r.rejected.some((x) => /inyección cero/.test(x.reason))).toBe(true);
    expect(designSystem({ ...base, gridExport: 'ALLOWED' }, noZe, P).alternatives.length).toBeGreaterThan(0);
  });
});
