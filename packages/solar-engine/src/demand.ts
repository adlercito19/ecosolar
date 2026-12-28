import { check } from './checks';
import type { EngineParams } from './params';
import type { Check, DemandInput, Load } from './types';

export interface DemandResult {
  /** Energía diaria sin margen de crecimiento [kWh/día]. */
  dailyKwh: number;
  /** Energía diaria de diseño (con margen) [kWh/día]. */
  designDailyKwh: number;
  designDayKwh: number;
  designNightKwh: number;
  designAcKwh: number;
  designDcKwh: number;
  /** Energía diaria de las cargas críticas (con margen) [kWh/día]. */
  criticalDailyKwh: number;
  criticalPowerW: number;
  /** Arranque de las cargas críticas [W] (respaldo de híbridos). */
  criticalSurgePowerW: number;
  /** Potencia simultánea [W]; undefined si no se conoce (recibos sin dato). */
  simultaneousPowerW?: number;
  surgePowerW?: number;
  /** Consumo mensual usado (solo modo recibos), para el análisis de ahorro. */
  monthlyKwh?: number[];
  checks: Check[];
}

export function loadDailyKwh(load: Load): number {
  return (load.quantity * load.powerW * load.hoursPerDay * load.daysPerWeek) / 7 / 1000;
}

function nightShare(load: Load, params: EngineParams): number {
  if (load.nightShare !== undefined) return load.nightShare;
  if (load.schedule === 'NIGHT') return 1;
  if (load.schedule === 'DAY') return 0;
  return params.bothScheduleNightShare;
}

export function computeDemand(input: DemandInput, params: EngineParams): DemandResult {
  const margin = 1 + params.growthMargin;
  const checks: Check[] = [];

  if (input.mode === 'BILLS') {
    const months = input.monthlyKwh;
    const avg = months.reduce((a, b) => a + b, 0) / months.length;
    const max = Math.max(...months);
    const monthKwh = input.useWorstMonth ? max : avg;
    const daily = monthKwh / 30;
    const design = daily * margin;
    if (months.length < 12) {
      checks.push(
        check(
          'DEMAND_BILLS_INCOMPLETE',
          'warn',
          `Solo ${months.length} meses de consumo; se recomiendan 12 para capturar la estacionalidad`,
        ),
      );
    }
    const result: DemandResult = {
      dailyKwh: daily,
      designDailyKwh: design,
      designDayKwh: design * (1 - input.nightFraction),
      designNightKwh: design * input.nightFraction,
      designAcKwh: design,
      designDcKwh: 0,
      criticalDailyKwh: 0,
      criticalPowerW: 0,
      criticalSurgePowerW: 0,
      monthlyKwh: [...months],
      checks,
    };
    if (input.peakPowerW !== undefined) result.simultaneousPowerW = input.peakPowerW;
    if (input.surgePowerW !== undefined) result.surgePowerW = input.surgePowerW;
    else if (input.peakPowerW !== undefined) result.surgePowerW = input.peakPowerW;
    return result;
  }

  let daily = 0;
  let night = 0;
  let ac = 0;
  let dc = 0;
  let critical = 0;
  let criticalPower = 0;
  let connected = 0;
  let maxSurgeExtra = 0;
  let maxCriticalSurgeExtra = 0;

  for (const load of input.loads) {
    const e = loadDailyKwh(load);
    daily += e;
    night += e * nightShare(load, params);
    if (load.kind === 'AC') ac += e;
    else dc += e;
    const p = load.quantity * load.powerW;
    connected += p;
    if (load.critical) {
      critical += e;
      criticalPower += p;
      maxCriticalSurgeExtra = Math.max(maxCriticalSurgeExtra, load.powerW * (load.surgeFactor - 1));
    }
    // Se asume que arranca un motor a la vez (el de mayor sobrecarga).
    maxSurgeExtra = Math.max(maxSurgeExtra, load.powerW * (load.surgeFactor - 1));
  }

  const simultaneous = connected * input.simultaneityFactor;
  if (input.loads.length === 0) {
    checks.push(check('DEMAND_EMPTY', 'fail', 'No hay cargas registradas'));
  }

  return {
    dailyKwh: daily,
    designDailyKwh: daily * margin,
    designDayKwh: (daily - night) * margin,
    designNightKwh: night * margin,
    designAcKwh: ac * margin,
    designDcKwh: dc * margin,
    criticalDailyKwh: critical * margin,
    criticalPowerW: criticalPower,
    criticalSurgePowerW: criticalPower + maxCriticalSurgeExtra,
    simultaneousPowerW: simultaneous,
    surgePowerW: simultaneous + maxSurgeExtra,
    checks,
  };
}
