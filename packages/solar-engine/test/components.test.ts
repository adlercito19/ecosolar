/**
 * Pruebas unitarias con resultados calculados a mano.
 */
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PARAMS,
  acBreaker,
  altitudeDerating,
  batteryCurrents,
  bestStringConfig,
  cellTemperatureC,
  computeDemand,
  declinationDeg,
  extraterrestrialDailyKwhM2,
  financialAnalysis,
  hydraulicEnergyKwhDay,
  irrOf,
  moduleVoltages,
  verifyStringConfig,
  mpptLimits,
  resolveParams,
  sizeBatteryBank,
  sizeConductor,
  stringFuse,
  summarizeSolar,
  temperatureLoss,
  transposeMonthly,
  voltageDropFraction,
  designPumping,
  designControllerArray,
  type Load,
} from '../src';
import { AGM_12_200, GRID_INV_3K, LFP_48_100, LIMA, MODULE_550, MPPT_40A } from './fixtures';

const P = DEFAULT_PARAMS;

describe('Demanda', () => {
  const loads: Load[] = [
    { name: 'Foco LED', quantity: 2, powerW: 10, hoursPerDay: 5, daysPerWeek: 7, kind: 'AC', schedule: 'NIGHT', surgeFactor: 1, critical: true },
    { name: 'Refrigeradora', quantity: 1, powerW: 150, hoursPerDay: 10, daysPerWeek: 7, kind: 'AC', schedule: 'BOTH', surgeFactor: 4, critical: true },
  ];

  it('suma energía, separa noche y aplica margen de crecimiento', () => {
    const d = computeDemand({ mode: 'LOADS', loads, simultaneityFactor: 1 }, P);
    expect(d.dailyKwh).toBeCloseTo(1.6, 9); // 0,1 + 1,5
    expect(d.designDailyKwh).toBeCloseTo(1.76, 9);
    expect(d.designNightKwh).toBeCloseTo((0.1 + 0.75) * 1.1, 9);
    expect(d.simultaneousPowerW).toBe(170);
    expect(d.surgePowerW).toBe(170 + 150 * 3);
    expect(d.criticalPowerW).toBe(170);
  });

  it('desde recibos: promedio /30 y aviso si hay menos de 12 meses', () => {
    const d = computeDemand({ mode: 'BILLS', monthlyKwh: [300, 330, 270], nightFraction: 0.4 }, P);
    expect(d.dailyKwh).toBeCloseTo(10, 9);
    expect(d.designDailyKwh).toBeCloseTo(11, 9);
    expect(d.designNightKwh).toBeCloseTo(4.4, 9);
    expect(d.checks.some((c) => c.code === 'DEMAND_BILLS_INCOMPLETE')).toBe(true);
    expect(d.simultaneousPowerW).toBeUndefined();
  });

  it('desde recibos con el peor mes', () => {
    const d = computeDemand({ mode: 'BILLS', monthlyKwh: [300, 330, 270], nightFraction: 0, useWorstMonth: true }, P);
    expect(d.dailyKwh).toBeCloseTo(11, 9);
  });
});

describe('Recurso solar', () => {
  it('declinación en solsticios', () => {
    expect(declinationDeg(172)).toBeCloseTo(23.45, 1);
    expect(declinationDeg(355)).toBeCloseTo(-23.45, 1);
  });

  it('irradiación extraterrestre en el ecuador en equinoccio ≈ 10,5 kWh/m²', () => {
    // 1367·24/π · (1 + 0,033·cos(360·80/365)) · cos δ ≈ 10,51 kWh/m²
    const expected = ((1367 * 24) / Math.PI / 1000) * (1 + 0.033 * Math.cos((2 * Math.PI * 80) / 365));
    expect(extraterrestrialDailyKwhM2(0, 80)).toBeCloseTo(expected, 2);
  });

  it('con inclinación 0° el plano coincide con la horizontal', () => {
    const poa = transposeMonthly(LIMA.ghiKwhM2Day, -12.05, 0, 0, 0.2);
    poa.forEach((v, i) => expect(v).toBeCloseTo(LIMA.ghiKwhM2Day[i]!, 6));
  });

  it('en invierno (junio) inclinar hacia el norte gana y hacia el sur pierde', () => {
    const north = transposeMonthly(LIMA.ghiKwhM2Day, -12.05, 20, 0, 0.2);
    const south = transposeMonthly(LIMA.ghiKwhM2Day, -12.05, 20, 180, 0.2);
    expect(north[5]!).toBeGreaterThan(LIMA.ghiKwhM2Day[5]!);
    expect(south[5]!).toBeLessThan(LIMA.ghiKwhM2Day[5]!);
  });

  it('resumen: promedio anual y peor mes', () => {
    const site = { latitudeDeg: -12.05, longitudeDeg: -77.04, altitudeM: 150, azimuthDeg: 0, tiltDeg: 0 };
    const s = summarizeSolar(site, LIMA, 0.2);
    expect(s.worstMonth).toBe(6); // julio
    expect(s.hspWorst).toBeCloseTo(3.0, 6);
    expect(s.method).toBe('TRANSPOSITION');
  });

  it('usa la irradiación en el plano cuando viene de PVGIS', () => {
    const site = { latitudeDeg: -12.05, longitudeDeg: -77.04, altitudeM: 150, azimuthDeg: 0, tiltDeg: 12 };
    const poa = Array(12).fill(5);
    const s = summarizeSolar(site, { ...LIMA, poaKwhM2Day: poa }, 0.2);
    expect(s.method).toBe('PROVIDED');
    expect(s.hspAnnual).toBeCloseTo(5, 9);
  });
});

describe('Pérdidas', () => {
  it('temperatura de celda NOCT y pérdida por temperatura', () => {
    expect(cellTemperatureC(25, 45, 800)).toBeCloseTo(50, 9);
    expect(temperatureLoss(50, -0.35)).toBeCloseTo(0.0875, 9);
    expect(temperatureLoss(10, -0.35)).toBeCloseTo(-0.0525, 9); // ganancia en frío
  });
});

describe('Strings', () => {
  it('voltajes corregidos por temperatura', () => {
    const v = moduleVoltages(MODULE_550, -10, 70);
    expect(v.vocColdV).toBeCloseTo(49.5 * (1 + 0.0027 * 35), 6);
    expect(v.vmpHotV).toBeCloseTo(41.5 * (1 - 0.0035 * 45), 6);
  });

  it('límites por MPPT', () => {
    const v = moduleVoltages(MODULE_550, -10, 70);
    const l = mpptLimits(MODULE_550, GRID_INV_3K, GRID_INV_3K.mppts[0]!, v);
    expect(l.nsMax).toBe(11); // 600 / 54,18
    expect(l.nsMin).toBe(3); // 80 / 34,96
    expect(l.npMax).toBe(1);
  });

  it('elige la configuración exacta y advierte Isc × 1,25', () => {
    const cfg = bestStringConfig(MODULE_550, GRID_INV_3K, 10, -10, 70)!;
    expect(cfg.totalModules).toBe(10);
    expect(cfg.modulesInSeries).toBe(10);
    // 13,9 A × 1,25 = 17,4 A ≤ 20 A → ok
    expect(cfg.checks.find((c) => c.code === 'STRING_ISC_1')?.status).toBe('ok');
  });

  it('Isc × 1,25 por encima del máximo del MPPT es una falla (factor configurable)', () => {
    const inv = { ...GRID_INV_3K, mppts: GRID_INV_3K.mppts.map((m) => ({ ...m, maxShortCircuitCurrentA: 16 })) };
    expect(bestStringConfig(MODULE_550, inv, 10, -10, 70)).toBeUndefined();
    const forced = verifyStringConfig(MODULE_550, inv, 10, [1, 0], -10, 70);
    expect(forced.checks.find((c) => c.code === 'STRING_ISC_1')?.status).toBe('fail');
    // Si la empresa decide usar el dato del fabricante sin margen (factor 1,0):
    const relaxed = bestStringConfig(MODULE_550, inv, 10, -10, 70, 1.0)!;
    expect(relaxed.checks.find((c) => c.code === 'STRING_ISC_1')?.status).toBe('ok');
  });

  it('no encuentra configuración si se piden más módulos de los que admite', () => {
    expect(bestStringConfig(MODULE_550, GRID_INV_3K, 30, -10, 70)).toBeUndefined();
  });
});

describe('Inversor', () => {
  it('interpola la reducción por altitud', () => {
    const inv = { ...GRID_INV_3K, altitudeDerating: { fullPowerUpToM: 2000, points: [{ altitudeM: 4000, factor: 0.8 }] } };
    expect(altitudeDerating(inv, 3000, P).factor).toBeCloseTo(0.9, 9);
    expect(altitudeDerating(inv, 1500, P).factor).toBe(1);
    expect(altitudeDerating(inv, 4500, P).checks[0]!.status).toBe('fail');
  });

  it('advierte si no hay curva de altitud sobre 2000 m', () => {
    const r = altitudeDerating(GRID_INV_3K, 3400, P);
    expect(r.factor).toBe(1);
    expect(r.checks[0]!.code).toBe('INV_ALTITUDE_UNKNOWN');
  });
});

describe('Baterías', () => {
  it('LFP 51,2 V en sistema de 48 V', () => {
    const b = sizeBatteryBank({
      battery: { ...LFP_48_100, dod: undefined },
      systemVoltageV: 48,
      requiredUsableKwh: 5,
      minTempC: 15,
      maxDischargePowerW: 3000,
      maxChargePowerW: 3000,
      params: P,
    });
    expect(b.checks.find((c) => c.code === 'BAT_VOLTAGE')).toBeUndefined();
    expect(b.series).toBe(1);
    expect(b.requiredNominalKwh).toBeCloseTo(6.25, 9);
    expect(b.parallel).toBe(2); // 122 Ah / 100 Ah
    expect(b.nominalKwh).toBeCloseTo(10.24, 9);
  });

  it('AGM en frío: corrige capacidad y arma serie-paralelo', () => {
    const b = sizeBatteryBank({
      battery: AGM_12_200,
      systemVoltageV: 24,
      requiredUsableKwh: 3,
      minTempC: 5,
      maxDischargePowerW: 1000,
      maxChargePowerW: 1000,
      params: P,
    });
    expect(b.tempFactor).toBeCloseTo(0.88, 9);
    expect(b.requiredNominalKwh).toBeCloseTo(3 / 0.5 / 0.88, 9);
    expect(b.series).toBe(2);
    expect(b.parallel).toBe(2);
    expect(b.totalUnits).toBe(4);
  });

  it('rechaza baterías que no forman el voltaje del sistema', () => {
    const b = sizeBatteryBank({
      battery: AGM_12_200,
      systemVoltageV: 48,
      requiredUsableKwh: 1,
      minTempC: 25,
      maxDischargePowerW: 100,
      maxChargePowerW: 100,
      params: { ...P },
    });
    expect(b.series).toBe(4);
    expect(b.checks.find((c) => c.code === 'BAT_VOLTAGE')).toBeUndefined();
    const bad = sizeBatteryBank({ ...{ battery: { ...AGM_12_200, nominalVoltageV: 36 } }, systemVoltageV: 48, requiredUsableKwh: 1, minTempC: 25, maxDischargePowerW: 100, maxChargePowerW: 100, params: P });
    expect(bad.checks.find((c) => c.code === 'BAT_VOLTAGE')?.status).toBe('fail');
  });
});

describe('Controlador de carga', () => {
  it('MPPT: máximo de módulos en serie dentro de Voc y cantidad por corriente', () => {
    const r = designControllerArray(MODULE_550, MPPT_40A, 24, 2, -6, 60)!;
    // 1100 W ≤ 40 A × 28,8 V = 1152 W → un solo controlador, 2 módulos en serie
    expect(r.quantity).toBe(1);
    expect(r.modulesInSeries).toBe(2);
    expect(r.totalModules).toBe(2);
    expect(r.checks.every((c) => c.status !== 'fail')).toBe(true);
  });

  it('MPPT: más potencia que la nominal obliga a un segundo controlador', () => {
    const r = designControllerArray(MODULE_550, MPPT_40A, 24, 3, -6, 60)!;
    // 3 × 550 = 1650 W > 1152 W → 2 controladores
    expect(r.quantity).toBe(2);
  });

  it('respeta la Isc máxima de entrada del controlador', () => {
    const limited = { ...MPPT_40A, maxPvShortCircuitCurrentA: 15 };
    // 1 string: 13,9 × 1,25 = 17,4 A > 15 A → no hay configuración posible
    expect(designControllerArray(MODULE_550, limited, 24, 1, -6, 60)).toBeUndefined();
  });

  it('MPPT: usa el máximo de módulos en serie que permite el Voc en frío', () => {
    const r = designControllerArray(MODULE_550, MPPT_40A, 24, 1, -6, 60)!;
    expect(r.quantity).toBe(1);
    expect(r.modulesInSeries).toBe(1);
  });
});

describe('Conductores', () => {
  it('caída de tensión DC', () => {
    expect(voltageDropFraction('DC', 10, 20, 2.5, 400, 0.021)).toBeCloseTo(0.0084, 9);
  });

  it('cable de batería 48 V para inversor de 5 kW', () => {
    const i = batteryCurrents(5000, 48, 0.94, P);
    const c = sizeConductor(
      { role: 'PV_STRING', label: 'Batería', kind: 'DC', designCurrentA: i.designA, operatingCurrentA: i.operatingA, lengthM: 2, voltageV: 48, maxDropFraction: 0.01 },
      P,
    );
    expect(i.designA).toBeCloseTo(153.9, 1);
    expect(c.sectionMm2).toBe(70);
  });

  it('falla si ninguna sección cumple', () => {
    const c = sizeConductor(
      { role: 'PV_STRING', label: 'X', kind: 'DC', designCurrentA: 1000, operatingCurrentA: 800, lengthM: 10, voltageV: 12, maxDropFraction: 0.01 },
      P,
    );
    expect(c.checks[0]!.status).toBe('fail');
  });
});

describe('Protecciones', () => {
  it('fusible de string según corriente inversa (IEC 62548)', () => {
    // 2 strings: (2−1)·1,25·13,9 = 17,4 A ≤ 25 A → no obligatorio
    expect(stringFuse(MODULE_550, 2).required).toBe(false);
    // Módulo que soporta solo 15 A inversos: con 2 strings ya es obligatorio
    expect(stringFuse({ ...MODULE_550, iscA: 13, maxSeriesFuseA: 15 }, 2).required).toBe(true);
    const f = stringFuse(MODULE_550, 3);
    expect(f.required).toBe(true);
    expect(f.ratingA).toBe(25); // 1,5·13,9 = 20,85 → 25 ≤ 25
  });

  it('interruptor AC debe proteger al conductor', () => {
    expect(acBreaker(28.4, 24).checks[0]!.status).toBe('fail');
    expect(acBreaker(20, 24).ratingA).toBe(20);
  });
});

describe('Bombeo', () => {
  it('energía hidráulica', () => {
    expect(hydraulicEnergyKwhDay(20, 50)).toBeCloseTo(2.725, 3);
  });

  it('dimensionamiento con TDH y velocidad', () => {
    const r = designPumping(
      { dailyVolumeM3: 20, dynamicLevelM: 30, dischargeHeightM: 10, pipeLengthM: 100, pipeInnerDiameterMm: 50 },
      5,
      0.8,
    );
    expect(r.staticHeadM).toBe(40);
    expect(r.peakFlowM3h).toBeCloseTo(4, 9);
    expect(r.tdhM).toBeGreaterThan(40);
    expect(r.pvKwp).toBeCloseTo(r.hydraulicKwhDay / (0.45 * 5 * 0.8), 9);
  });
});

describe('Financiero', () => {
  it('TIR de un flujo simple', () => {
    expect(irrOf([-100, 110])).toBeCloseTo(0.1, 6);
  });

  it('retorno simple sin degradación ni alza de tarifa', () => {
    const r = financialAnalysis({
      investment: 3000,
      tariffPerKwh: 1,
      monthlyConsumptionKwh: [200],
      productionMonthlyKwh: Array(12).fill(100),
      daytimeFraction: 1,
      zeroExport: true,
      degradationPerYear: 0,
      tariffEscalationPerYear: 0,
    });
    expect(r.savingsYear1).toBeCloseTo(1200, 9);
    expect(r.simplePaybackYears).toBeCloseTo(2.5, 9);
  });

  it('con inyección cero no se valora energía sobrante', () => {
    const r = financialAnalysis({
      investment: 1000,
      tariffPerKwh: 1,
      monthlyConsumptionKwh: [100],
      productionMonthlyKwh: Array(12).fill(100),
      daytimeFraction: 0.6,
      zeroExport: true,
    });
    expect(r.selfConsumedKwhYear1).toBeCloseTo(720, 9);
  });
});

describe('Parámetros', () => {
  it('combina parámetros de la empresa con los por defecto', () => {
    const p = resolveParams({ losses: { soiling: 0.05 }, growthMargin: 0 });
    expect(p.losses.soiling).toBe(0.05);
    expect(p.losses.mismatch).toBe(DEFAULT_PARAMS.losses.mismatch);
    expect(p.growthMargin).toBe(0);
    expect(DEFAULT_PARAMS.growthMargin).toBe(0.1); // no se modifica el original
  });
});
