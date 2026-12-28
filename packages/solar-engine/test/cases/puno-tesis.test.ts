/**
 * Validación contra un caso real publicado (tesis UNAJ, Puno, 3873 m s. n. m.).
 * Ver puno-tesis.data.ts para el origen de cada dato.
 *
 * Hallazgos al comparar con la tesis:
 *  1. La tabla de cargas suma 1619,5 Wh/día, no 1514,5 (error aritmético en la tesis).
 *  2. Sus propias fórmulas dan 1,08–1,15 paneles y la tesis instala 1 (redondeo hacia abajo);
 *     el motor propone 2.
 *  3. El Phoenix 800 entrega 650 W continuos (tabla 6 de la tesis) para 804 W de cargas
 *     simultáneas con factor 1 → el motor lo rechaza.
 *  4. Banco de baterías: coincide con la tesis (2 × AGM 12 V 150 Ah en serie, 24 V).
 */
import { describe, expect, it } from 'vitest';
import { designSystem, resolveParams, type Catalog } from '../../src';
import { BLUESOLAR_100_20, JINKO_410, NASA_PUNO, NVS_150, PHOENIX_24_800, PUNO_LOADS, PUNO_SITE } from './puno-tesis.data';

const thesisResource = { ...NASA_PUNO, poaKwhM2Day: Array(12).fill(5.55), tMaxC: Array(12).fill(21), tMinRecordC: -5, source: 'TESIS' };
const input = {
  systemType: 'OFF_GRID' as const,
  site: PUNO_SITE,
  resource: thesisResource,
  demand: { mode: 'LOADS' as const, loads: PUNO_LOADS, simultaneityFactor: 1 },
  autonomyDays: 1,
  distances: { pvToInverterM: 5, inverterToBoardM: 5, batteryToInverterM: 1 },
};
const PHOENIX_24_1600 = { ...PHOENIX_24_800, id: 'phoenix-24-1600', model: 'Phoenix 24/1600', acRatedPowerW: 1300, acPeakPowerW: 3000 };
const catalog = (inv = PHOENIX_24_800): Catalog => ({
  modules: [JINKO_410], inverters: [inv], batteries: [NVS_150], chargeControllers: [BLUESOLAR_100_20],
});
const noMargin = resolveParams({ growthMargin: 0 }); // la tesis no usa margen de crecimiento

describe('Tesis UNAJ — vivienda aislada en Cabanilla-Lampa, Puno', () => {
  it('la demanda real de la tabla de cargas es 1619,5 Wh/día', () => {
    const r = designSystem(input, catalog(), noMargin);
    expect(r.demand.designDailyKwh).toBeCloseTo(1.6195, 6);
    expect(r.demand.simultaneousPowerW).toBe(804);
  });

  it('rechaza el inversor de la tesis por potencia continua insuficiente', () => {
    const r = designSystem(input, catalog(), noMargin);
    expect(r.alternatives).toHaveLength(0);
    expect(r.rejected[0]!.reason).toMatch(/Potencia continua/);
  });

  it('con un inversor suficiente: 2 paneles y el mismo banco de baterías que la tesis', () => {
    const r = designSystem(input, catalog(PHOENIX_24_1600), noMargin);
    const a = r.alternatives[0]!;
    expect(a.totalModules).toBe(2);
    expect(a.batteryBank!.series).toBe(2);
    expect(a.batteryBank!.parallel).toBe(1);
    // Advertencias propias de este sitio: altura y panel de 54 celdas en 24 V.
    const codes = a.checks.filter((c) => c.status === 'warn').map((c) => c.code);
    expect(codes).toContain('INV_ALTITUDE_UNKNOWN');
    expect(codes).toContain('CC_VMP_ABSORPTION');
  });

  it('la potencia FV requerida es del mismo orden que la de la tesis (±15 %)', () => {
    // Tesis: 1,15 paneles × 410 Wp ≈ 471 Wp nominales (con la demanda corregida).
    const r = designSystem(input, catalog(PHOENIX_24_1600), noMargin);
    const a = r.alternatives[0]!;
    const eDcBus = r.demand.designAcKwh / PHOENIX_24_1600.efficiency;
    const night = r.demand.designNightKwh / r.demand.designDailyKwh;
    const eEff = eDcBus * (1 - night) + (eDcBus * night) / 0.85;
    const requiredWp = (eEff / (5.55 * Math.min(...a.prMonthly))) * 1000;
    expect(requiredWp).toBeGreaterThan(471 * 0.85);
    expect(requiredWp).toBeLessThan(471 * 1.15);
  });
});
