/**
 * Validación contra un caso real publicado (tesis UDEP, Piura, 2023).
 * Ver piura-tesis.data.ts para el origen de cada dato.
 *
 * Coincidencias con la tesis (propuestas 1 y 2):
 *  - Paneles: P1 8 × 550 W (2S4P), P2 6 × 550 W (2S3P).
 *  - Baterías: P1 4S2P, P2 4S1P de GEL 12 V 300 Ah.
 *  - Fusible de string 25 A; fusible de batería 80 A en P2.
 * Diferencias:
 *  - Inversores: la tesis compara la demanda en W con la potencia en VA. Phoenix 48/2000
 *    entrega 1600 W (tabla 22) para 1999 W de demanda (P2); Phoenix 48/3000 entrega
 *    2400 W para 2509 W (P1). El motor rechaza ambos.
 *  - Controlador P1: un solo 150/85 con 4 strings da Isc × 1,25 = 70,05 A frente a 70 A
 *    máximos; con el factor por defecto el motor usa dos controladores, con factor 1,0
 *    coincide con la tesis.
 * Criterio de la tesis: la autonomía de "1 día" cubre solo el consumo nocturno.
 */
import { describe, expect, it } from 'vitest';
import { designSystem, resolveParams, type Catalog, type DesignInput } from '../../src';
import * as D from './piura-tesis.data';

const PHOENIX_48_5000 = { ...D.PHOENIX_48_3000, id: 'phoenix-48-5000', model: 'Phoenix Smart 48/5000', acRatedPowerW: 4000, acPeakPowerW: 10000 };
const catalog = (inverters = [D.PHOENIX_48_3000, D.PHOENIX_48_2000]): Catalog => ({
  modules: [D.ECOGREEN_550], inverters, batteries: [D.GEL_12_300],
  chargeControllers: [D.SMARTSOLAR_150_85, D.SMARTSOLAR_150_60],
});
// Criterios de la tesis: sin margen de crecimiento ni margen sobre la potencia del inversor.
const thesisParams = (over = {}) => resolveParams({ growthMargin: 0, offGridInverterSafety: 1, ...over });
const input = (loads: typeof D.PIURA_P1_LOADS, nightKwh: number, dailyKwh: number): DesignInput => ({
  systemType: 'OFF_GRID', site: D.PIURA_SITE, resource: D.PIURA_RESOURCE, distances: D.PIURA_DISTANCES,
  demand: { mode: 'LOADS', loads, simultaneityFactor: 1 },
  autonomyDays: nightKwh / dailyKwh, // autonomía = solo la noche, como en la tesis
});
const P1 = input(D.PIURA_P1_LOADS, 8472.6, 12476.7);
const P2 = input(D.PIURA_P2_LOADS, 5067, 8748.3);

describe('Tesis UDEP — vivienda en Piura con baterías', () => {
  it('reproduce la demanda de la tesis (tablas 12 y 13)', () => {
    const r1 = designSystem(P1, catalog(), thesisParams());
    const r2 = designSystem(P2, catalog(), thesisParams());
    expect(r1.demand.designDailyKwh).toBeCloseTo(12.4767, 4);
    expect(r1.demand.designNightKwh).toBeCloseTo(8.4726, 4);
    expect(r1.demand.simultaneousPowerW).toBeCloseTo(2508.6, 1);
    expect(r2.demand.designDailyKwh).toBeCloseTo(8.7483, 4);
    expect(r2.demand.simultaneousPowerW).toBeCloseTo(1999.2, 1);
  });

  it('rechaza los inversores de la tesis (W frente a VA)', () => {
    const r1 = designSystem(P1, catalog(), thesisParams());
    expect(r1.alternatives).toHaveLength(0);
    const r2 = designSystem(P2, catalog(), thesisParams());
    expect(r2.rejected.some((x) => x.inverterId === 'phoenix-smart-48-2000' && /1600 W < 1999/.test(x.reason))).toBe(true);
  });

  it('propuesta 2: misma configuración que la tesis con factor Isc 1,0', () => {
    const r = designSystem(P2, catalog(), thesisParams({ mpptIscSafetyFactor: 1 }));
    const a = r.alternatives.find((x) => x.controllerArray?.controller.id === 'smartsolar-150-60')!;
    expect(a.totalModules).toBe(6);
    expect(a.controllerArray!.quantity).toBe(1);
    expect(a.controllerArray!.modulesInSeries).toBe(2);
    expect(a.controllerArray!.stringsPerController).toBe(3);
    expect(a.batteryBank!.series).toBe(4);
    expect(a.batteryBank!.parallel).toBe(1);
    expect(a.protections.stringFuseA).toBe(25);
    expect(a.protections.batteryFuseA).toBe(80);
  });

  it('propuesta 1 (con inversor suficiente): 8 paneles y 4S2P como la tesis', () => {
    const r = designSystem(P1, catalog([PHOENIX_48_5000]), thesisParams());
    const a = r.alternatives[0]!;
    expect(a.totalModules).toBe(8);
    expect(a.batteryBank!.series).toBe(4);
    expect(a.batteryBank!.parallel).toBe(2);
  });

  it('propuesta 1: un solo 150/85 queda justo en el límite de Isc', () => {
    const strict = designSystem(P1, catalog([PHOENIX_48_5000]), thesisParams());
    expect(strict.alternatives[0]!.controllerArray!.quantity).toBe(2); // 4·14,01·1,25 = 70,05 A > 70 A
    const relaxed = designSystem(P1, catalog([PHOENIX_48_5000]), thesisParams({ mpptIscSafetyFactor: 1 }));
    const one = relaxed.alternatives.find((x) => x.controllerArray?.controller.id === 'smartsolar-150-85')!;
    expect(one.controllerArray!.quantity).toBe(1);
    expect(one.controllerArray!.stringsPerController).toBe(4); // configuración de la tesis
  });
});
