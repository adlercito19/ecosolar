/**
 * Protecciones. Ver §12.
 */
import { check, fmt } from './checks';
import type { Check, Inverter, PvModule } from './types';

export const STANDARD_PV_FUSES_A = [10, 12, 15, 16, 20, 25, 30, 32, 40] as const;
export const STANDARD_BREAKERS_A = [6, 10, 16, 20, 25, 32, 40, 50, 63, 80, 100, 125, 160, 200, 250] as const;
export const STANDARD_BATTERY_FUSES_A = [
  32, 40, 50, 63, 80, 100, 125, 150, 160, 200, 250, 300, 315, 350, 400, 500, 630,
] as const;

function nextStandard(list: readonly number[], minimum: number): number | undefined {
  return list.find((x) => x >= minimum - 1e-9);
}

export interface StringFuseResult {
  required: boolean;
  ratingA?: number;
  checks: Check[];
}

/**
 * Fusible por string (IEC 62548): obligatorio cuando la corriente inversa que pueden
 * aportar los demás strings, (Np − 1)·1,25·Isc, supera la corriente inversa que soporta
 * el módulo (≈ su fusible máximo en serie).
 * Rango: 1,5·Isc ≤ In ≤ min(2,4·Isc, fusible máximo del módulo).
 */
export function stringFuse(module: PvModule, parallelStrings: number): StringFuseResult {
  const reverseA = (parallelStrings - 1) * 1.25 * module.iscA;
  if (parallelStrings < 2 || reverseA <= module.maxSeriesFuseA + 1e-9) {
    return {
      required: false,
      checks: [
        check(
          'PROT_STRING_FUSE',
          'ok',
          `${parallelStrings} string(s) en paralelo: corriente inversa ${fmt(reverseA, 1)} A ≤ ${fmt(module.maxSeriesFuseA)} A, fusible de string no obligatorio`,
        ),
      ],
    };
  }
  const min = 1.5 * module.iscA;
  const max = Math.min(2.4 * module.iscA, module.maxSeriesFuseA);
  const rating = nextStandard(STANDARD_PV_FUSES_A, min);
  if (rating === undefined || rating > max + 1e-9) {
    return {
      required: true,
      checks: [
        check(
          'PROT_STRING_FUSE',
          'fail',
          `No hay fusible gPV normalizado entre ${fmt(min, 1)} A y ${fmt(max, 1)} A`,
        ),
      ],
    };
  }
  return {
    required: true,
    ratingA: rating,
    checks: [check('PROT_STRING_FUSE', 'ok', `Fusible gPV de ${rating} A por string (rango ${fmt(min, 1)}–${fmt(max, 1)} A)`)],
  };
}

export interface DcProtectionSpec {
  disconnectMinVoltageV: number;
  disconnectMinCurrentA: number;
  spdMinUcpvV: number;
}

export function dcProtectionSpec(stringVocColdV: number, module: PvModule, parallelStrings: number): DcProtectionSpec {
  return {
    disconnectMinVoltageV: stringVocColdV,
    disconnectMinCurrentA: 1.25 * module.iscA * parallelStrings,
    spdMinUcpvV: stringVocColdV,
  };
}

export function batteryFuse(designCurrentA: number): { ratingA?: number; checks: Check[] } {
  const rating = nextStandard(STANDARD_BATTERY_FUSES_A, designCurrentA);
  if (rating === undefined) {
    return {
      checks: [check('PROT_BAT_FUSE', 'fail', `Corriente de batería ${fmt(designCurrentA, 0)} A excede los fusibles normalizados`)],
    };
  }
  return {
    ratingA: rating,
    checks: [check('PROT_BAT_FUSE', 'ok', `Fusible de batería (clase T/NH) de ${rating} A junto al borne`)],
  };
}

/** Interruptor termomagnético AC: In ≥ I_diseño y In ≤ ampacidad del conductor. */
export function acBreaker(designCurrentA: number, cableAmpacityA: number): { ratingA?: number; checks: Check[] } {
  const rating = nextStandard(STANDARD_BREAKERS_A, designCurrentA);
  if (rating === undefined) {
    return { checks: [check('PROT_AC_BREAKER', 'fail', 'Corriente AC excede los interruptores normalizados')] };
  }
  if (rating > cableAmpacityA + 1e-9) {
    return {
      ratingA: rating,
      checks: [
        check(
          'PROT_AC_BREAKER',
          'fail',
          `Interruptor de ${rating} A no protege al conductor (${fmt(cableAmpacityA, 1)} A): subir sección`,
        ),
      ],
    };
  }
  return { ratingA: rating, checks: [check('PROT_AC_BREAKER', 'ok', `Interruptor termomagnético de ${rating} A`)] };
}

/**
 * Diferencial de 30 mA. Si la ficha no indica el tipo, se asume tipo B (el seguro para
 * inversores sin transformador, que pueden generar fugas en continua) y se advierte.
 */
export function residualCurrentDevice(inverter: Inverter): {
  sensitivityMa: number;
  type: 'A' | 'B';
  checks: Check[];
} {
  if (inverter.rcdType) return { sensitivityMa: 30, type: inverter.rcdType, checks: [] };
  return {
    sensitivityMa: 30,
    type: 'B',
    checks: [
      check(
        'PROT_RCD_UNKNOWN',
        'warn',
        `${inverter.model}: la ficha no indica el tipo de diferencial; se especifica tipo B (verificar con el fabricante)`,
      ),
    ],
  };
}
