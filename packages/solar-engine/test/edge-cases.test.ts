/**
 * Casos límite: advertencias y rechazos que deben dispararse.
 */
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PARAMS,
  batteryFuse,
  designControllerArray,
  designPumping,
  maxModulesByArea,
  moduleCountFor,
  recommendedAzimuthDeg,
  recommendedSystemVoltage,
  recommendedTiltDeg,
  optimalTiltDeg,
  checkAcVoltage,
  requiredAreaM2,
  requiredPvKwp,
  stringFuse,
  checkGridInverter,
  checkOffGridInverter,
  type ChargeController,
} from '../src';
import { GRID_INV_3K, GRID_INV_10K_TRI, LIMA, MODULE_450, MODULE_550, OFFGRID_AIO_3K } from './fixtures';

const P = DEFAULT_PARAMS;

describe('Generador FV', () => {
  it('potencia, módulos y área', () => {
    expect(requiredPvKwp(12, 5, 0.8)).toBeCloseTo(3, 9);
    expect(moduleCountFor(3, MODULE_550)).toBe(6); // 3000/550 = 5,45
    expect(moduleCountFor(1.1, MODULE_550)).toBe(2); // exacto, sin redondeo extra
    expect(requiredAreaM2(6, MODULE_550, 1.1)).toBeCloseTo(6 * 2.58 * 1.1, 9);
    expect(maxModulesByArea(20, MODULE_550, 1.1)).toBe(7);
    expect(() => requiredPvKwp(10, 0, 0.8)).toThrow();
  });

  it('recomendaciones de orientación para Perú', () => {
    expect(recommendedAzimuthDeg(-12)).toBe(0); // norte
    expect(recommendedTiltDeg(-3.7)).toBe(10); // Iquitos → mínimo por autolimpieza
    expect(recommendedTiltDeg(-16.4)).toBe(16); // Arequipa
  });

  it('inclinación óptima según el clima real del sitio', () => {
    const annual = optimalTiltDeg(LIMA.ghiKwhM2Day, -12.05, 0, 0.2, 'ANNUAL');
    const worst = optimalTiltDeg(LIMA.ghiKwhM2Day, -12.05, 0, 0.2, 'WORST_MONTH');
    expect(annual).toBeGreaterThanOrEqual(10);
    expect(annual).toBeLessThanOrEqual(15);
    // En Lima el peor mes es invierno → conviene más inclinación que el óptimo anual.
    expect(worst).toBeGreaterThan(annual);
  });

  it('voltaje de sistema recomendado', () => {
    expect(recommendedSystemVoltage(500)).toBe(12);
    expect(recommendedSystemVoltage(2000)).toBe(24);
    expect(recommendedSystemVoltage(5000)).toBe(48);
  });
});

describe('Inversor de red', () => {
  it('rechaza relación DC/AC excesiva', () => {
    const r = checkGridInverter(GRID_INV_3K, 1, 5000, 'MONO_220', 100, P);
    expect(r.checks.find((c) => c.code === 'INV_DC_AC_MAX')?.status).toBe('fail');
  });

  it('advierte inversor monofásico en red trifásica; sin inyección cero: rechaza (Perú) o advierte (inyección permitida)', () => {
    const r = checkGridInverter({ ...GRID_INV_3K, zeroExport: false }, 1, 3300, 'TRI_380', 100, P);
    expect(r.checks.find((c) => c.code === 'INV_PHASES')?.status).toBe('warn');
    expect(r.checks.find((c) => c.code === 'INV_ZERO_EXPORT')?.status).toBe('fail');
    const allowed = checkGridInverter({ ...GRID_INV_3K, zeroExport: false }, 1, 3300, 'TRI_380', 100, P, true);
    expect(allowed.checks.find((c) => c.code === 'INV_ZERO_EXPORT')?.status).toBe('warn');
  });

  it('rechaza inversor trifásico de 380 V en red trifásica de 220 V', () => {
    const r = checkGridInverter(GRID_INV_10K_TRI, 1, 11000, 'TRI_220', 100, P);
    expect(r.checks.find((c) => c.code === 'INV_AC_VOLTAGE')?.status).toBe('fail');
    expect(checkAcVoltage({ ...GRID_INV_10K_TRI, acVoltageV: 400 }, 'TRI_380')[0]!.status).toBe('ok');
    expect(checkAcVoltage({ ...GRID_INV_10K_TRI, acVoltageV: undefined }, 'TRI_380')[0]!.status).toBe('warn');
  });

  it('acepta trifásico en red trifásica', () => {
    const r = checkGridInverter(GRID_INV_10K_TRI, 1, 11000, 'TRI_380', 100, P);
    expect(r.checks.find((c) => c.code === 'INV_PHASES')?.status).toBe('ok');
  });
});

describe('Inversor aislado', () => {
  it('falla si no se conoce la potencia de las cargas', () => {
    const r = checkOffGridInverter(OFFGRID_AIO_3K, undefined, undefined, 100, P);
    expect(r.checks[0]!.status).toBe('fail');
  });

  it('falla si la potencia continua no cubre 1,25 × la simultánea', () => {
    const r = checkOffGridInverter(OFFGRID_AIO_3K, 2600, 3000, 100, P);
    expect(r.checks.find((c) => c.code === 'INV_CONTINUOUS')?.status).toBe('fail');
  });
});

describe('Controlador PWM', () => {
  const PWM: ChargeController = {
    id: 'pwm',
    brand: 'Genérico',
    model: 'PWM 30A',
    type: 'PWM',
    batteryVoltagesV: [12, 24],
    maxOutputCurrentA: 30,
    maxPvVoltageV: 50,
    efficiency: 0.98,
  };

  it('advierte el desperdicio con módulos de alto voltaje', () => {
    const r = designControllerArray(MODULE_450, PWM, 12, 1, 0, 60)!;
    expect(r.modulesInSeries).toBe(1);
    expect(r.pvUtilization).toBeLessThan(0.85);
    expect(r.checks.some((c) => c.code === 'CC_PWM_LOSS')).toBe(true);
  });

  it('no es compatible con un voltaje de batería no soportado', () => {
    expect(designControllerArray(MODULE_450, PWM, 48, 1, 0, 60)).toBeUndefined();
  });
});

describe('Protecciones', () => {
  it('falla si no hay fusible normalizado en el rango del módulo', () => {
    const f = stringFuse({ ...MODULE_550, maxSeriesFuseA: 15 }, 3);
    expect(f.checks[0]!.status).toBe('fail');
  });

  it('fusible de batería normalizado o falla si excede', () => {
    expect(batteryFuse(140).ratingA).toBe(150);
    expect(batteryFuse(900).checks[0]!.status).toBe('fail');
  });
});

describe('Bombeo — advertencias', () => {
  const base = { dailyVolumeM3: 20, dynamicLevelM: 30, dischargeHeightM: 10, pipeLengthM: 100 };

  it('tubería pequeña → velocidad alta y fricción excesiva', () => {
    const r = designPumping({ ...base, pipeInnerDiameterMm: 25 }, 5, 0.8);
    expect(r.checks.find((c) => c.code === 'PUMP_VELOCITY')?.message).toMatch(/> 2 m\/s/);
    expect(r.checks.some((c) => c.code === 'PUMP_FRICTION')).toBe(true);
  });

  it('tubería grande → velocidad baja', () => {
    const r = designPumping({ ...base, pipeInnerDiameterMm: 110 }, 5, 0.8);
    expect(r.checks.find((c) => c.code === 'PUMP_VELOCITY')?.message).toMatch(/< 0,6 m\/s/);
  });

  it('verifica sumergencia de la bomba en el pozo', () => {
    const ok = designPumping({ ...base, pipeInnerDiameterMm: 50, wellDepthM: 40 }, 5, 0.8);
    const bad = designPumping({ ...base, pipeInnerDiameterMm: 50, wellDepthM: 31 }, 5, 0.8);
    expect(ok.checks.find((c) => c.code === 'PUMP_SUBMERGENCE')?.status).toBe('ok');
    expect(bad.checks.find((c) => c.code === 'PUMP_SUBMERGENCE')?.status).toBe('fail');
  });
});
