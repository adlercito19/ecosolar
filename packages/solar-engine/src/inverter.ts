import { check, checkMax, checkMin, fmt } from './checks';
import type { EngineParams } from './params';
import type { Check, Inverter, SupplyType } from './types';

export interface AltitudeResult {
  factor: number;
  checks: Check[];
}

/** Reducción de potencia por altitud según la curva del fabricante (interpolación lineal). */
export function altitudeDerating(inverter: Inverter, altitudeM: number, params: EngineParams): AltitudeResult {
  const d = inverter.altitudeDerating;
  if (!d) {
    if (altitudeM > params.altitudeWarningM) {
      return {
        factor: 1,
        checks: [
          check(
            'INV_ALTITUDE_UNKNOWN',
            'warn',
            `Instalación a ${fmt(altitudeM, 0)} m s. n. m.: la ficha de ${inverter.model} no indica reducción por altitud; verificar con el fabricante`,
          ),
        ],
      };
    }
    return { factor: 1, checks: [] };
  }
  if (altitudeM <= d.fullPowerUpToM) return { factor: 1, checks: [] };

  const pts = [{ altitudeM: d.fullPowerUpToM, factor: 1 }, ...d.points].sort((a, b) => a.altitudeM - b.altitudeM);
  const last = pts[pts.length - 1]!;
  if (altitudeM > last.altitudeM) {
    return {
      factor: last.factor,
      checks: [
        check(
          'INV_ALTITUDE_OUT_OF_RANGE',
          'fail',
          `${inverter.model}: altitud ${fmt(altitudeM, 0)} m fuera del rango de operación del fabricante (${fmt(last.altitudeM, 0)} m)`,
        ),
      ],
    };
  }
  let factor = 1;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    if (altitudeM <= b.altitudeM) {
      factor = a.factor + ((b.factor - a.factor) * (altitudeM - a.altitudeM)) / (b.altitudeM - a.altitudeM);
      break;
    }
  }
  return {
    factor,
    checks: [
      check(
        'INV_ALTITUDE_DERATING',
        'warn',
        `${inverter.model}: potencia reducida al ${fmt(factor * 100, 1)} % por altitud (${fmt(altitudeM, 0)} m)`,
        { value: factor },
      ),
    ],
  };
}

export function phasesForSupply(supply: SupplyType): 1 | 3 {
  return supply === 'MONO_220' ? 1 : 3;
}

/** Voltaje entre líneas del suministro [V]. */
export function supplyLineVoltage(supply: SupplyType): number {
  return supply === 'TRI_380' ? 380 : 220;
}

/**
 * Voltaje AC con el que trabaja el inversor en este suministro:
 * monofásico → 220 V (fase-neutro en 380/220, entre líneas en 220 V delta);
 * trifásico → voltaje entre líneas del suministro.
 */
export function expectedInverterAcVoltage(phases: 1 | 3, supply: SupplyType | undefined): number {
  if (phases === 1 || !supply) return 220;
  return supplyLineVoltage(supply);
}

export function inverterAcVoltage(inverter: Inverter, supply: SupplyType | undefined): number {
  return inverter.acVoltageV ?? expectedInverterAcVoltage(inverter.phases, supply);
}

export function checkAcVoltage(inverter: Inverter, supply: SupplyType | undefined): Check[] {
  const expected = expectedInverterAcVoltage(inverter.phases, supply);
  if (inverter.acVoltageV === undefined) {
    return [
      check(
        'INV_AC_VOLTAGE_UNKNOWN',
        'warn',
        `${inverter.model}: la ficha no indica el voltaje AC; verificar que trabaje a ${fmt(expected, 0)} V`,
      ),
    ];
  }
  const ok = Math.abs(inverter.acVoltageV - expected) / expected <= 0.1;
  return [
    check(
      'INV_AC_VOLTAGE',
      ok ? 'ok' : 'fail',
      ok
        ? `Voltaje AC del inversor ${fmt(inverter.acVoltageV, 0)} V compatible con ${fmt(expected, 0)} V`
        : `Voltaje AC del inversor ${fmt(inverter.acVoltageV, 0)} V incompatible con el suministro de ${fmt(expected, 0)} V`,
      { value: inverter.acVoltageV, limit: expected, unit: 'V' },
    ),
  ];
}

/** Verificaciones de inversores conectados a red / híbridos en modo red. */
export function checkGridInverter(
  inverter: Inverter,
  quantity: number,
  dcPowerW: number,
  supply: SupplyType,
  altitudeM: number,
  params: EngineParams,
  /** ¿Se permite inyectar a la red? En Perú aún no (sin norma de generación distribuida). */
  exportAllowed = false,
): { checks: Check[]; acPowerW: number; dcAcRatio: number } {
  const checks: Check[] = [];
  const alt = altitudeDerating(inverter, altitudeM, params);
  checks.push(...alt.checks);
  const acPowerW = inverter.acRatedPowerW * quantity * alt.factor;
  const ratio = dcPowerW / acPowerW;

  const supplyPhases = phasesForSupply(supply);
  if (inverter.phases === 3 && supplyPhases === 1) {
    checks.push(check('INV_PHASES', 'fail', 'Inversor trifásico en suministro monofásico'));
  } else if (inverter.phases === 1 && supplyPhases === 3) {
    checks.push(
      check('INV_PHASES', 'warn', 'Inversor monofásico en suministro trifásico: verificar desbalance entre fases'),
    );
  } else {
    checks.push(check('INV_PHASES', 'ok', 'Fases del inversor coinciden con el suministro'));
  }
  checks.push(...checkAcVoltage(inverter, supply));

  checks.push(checkMin('INV_DC_AC_MIN', 'Relación DC/AC', ratio, params.dcAcRatio.min, '', 'warn'));
  checks.push(checkMax('INV_DC_AC_MAX', 'Relación DC/AC', ratio, params.dcAcRatio.max, '', 'fail'));

  if (!inverter.zeroExport) {
    checks.push(
      exportAllowed
        ? check(
            'INV_ZERO_EXPORT',
            'warn',
            `${inverter.model}: sin función de inyección cero declarada; prever medidor/limitador de exportación`,
          )
        : check(
            'INV_ZERO_EXPORT',
            'fail',
            `${inverter.model}: la ficha no declara inyección cero y no se permite inyectar a la red`,
          ),
    );
  }
  return { checks, acPowerW, dcAcRatio: ratio };
}

/** Verificaciones de inversores aislados / híbridos alimentando cargas. */
export function checkOffGridInverter(
  inverter: Inverter,
  simultaneousPowerW: number | undefined,
  surgePowerW: number | undefined,
  altitudeM: number,
  params: EngineParams,
): { checks: Check[]; continuousPowerW: number } {
  const checks: Check[] = [];
  const alt = altitudeDerating(inverter, altitudeM, params);
  checks.push(...alt.checks);
  const continuous = inverter.acRatedPowerW * alt.factor;

  if (simultaneousPowerW === undefined) {
    checks.push(
      check(
        'INV_LOAD_UNKNOWN',
        'fail',
        'Falta la potencia simultánea de las cargas: registrar inventario de cargas o potencia pico',
      ),
    );
    return { checks, continuousPowerW: continuous };
  }

  checks.push(
    checkMin(
      'INV_CONTINUOUS',
      `Potencia continua ≥ ${fmt(params.offGridInverterSafety)} × potencia simultánea`,
      continuous,
      simultaneousPowerW * params.offGridInverterSafety,
      'W',
    ),
  );
  const peak = (inverter.acPeakPowerW ?? inverter.acRatedPowerW) * alt.factor;
  if (surgePowerW !== undefined) {
    checks.push(checkMin('INV_SURGE', 'Potencia pico ≥ arranque de cargas', peak, surgePowerW, 'W'));
  }
  return { checks, continuousPowerW: continuous };
}
