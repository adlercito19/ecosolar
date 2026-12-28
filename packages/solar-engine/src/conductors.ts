/**
 * Selección de conductores por ampacidad y caída de tensión. Ver §11.
 */
import { check, fmt } from './checks';
import type { EngineParams } from './params';
import type { Check, PvModule } from './types';

export type CircuitKind = 'DC' | 'AC1' | 'AC3';

/** Circuito del sistema (para la lista de materiales). */
export type CircuitRole = 'PV_STRING' | 'AC_OUTPUT' | 'BATTERY' | 'CONTROLLER_BATTERY';

export interface ConductorInput {
  label: string;
  kind: CircuitKind;
  role: CircuitRole;
  /** Corriente de diseño (con factores de seguridad) para ampacidad [A]. */
  designCurrentA: number;
  /** Corriente de operación para la caída de tensión [A]. */
  operatingCurrentA: number;
  /** Longitud de un solo sentido [m]. */
  lengthM: number;
  voltageV: number;
  maxDropFraction: number;
  powerFactor?: number;
}

export interface ConductorResult {
  label: string;
  kind: CircuitKind;
  role: CircuitRole;
  /** Longitud de un solo sentido [m] (por circuito). */
  lengthM: number;
  sectionMm2: number;
  ampacityA: number;
  dropFraction: number;
  checks: Check[];
}

export function voltageDropFraction(
  kind: CircuitKind,
  currentA: number,
  lengthM: number,
  sectionMm2: number,
  voltageV: number,
  resistivity: number,
  powerFactor = 1,
): number {
  const dv =
    kind === 'AC3'
      ? (Math.sqrt(3) * lengthM * currentA * resistivity * powerFactor) / sectionMm2
      : (2 * lengthM * currentA * resistivity) / sectionMm2;
  return dv / voltageV;
}

export function sizeConductor(input: ConductorInput, params: EngineParams): ConductorResult {
  const table = [...params.ampacityTable].sort((a, b) => a.sectionMm2 - b.sectionMm2);
  for (const row of table) {
    const ampacity = row.ampacityA * params.ampacityCorrection;
    if (ampacity < input.designCurrentA) continue;
    const drop = voltageDropFraction(
      input.kind,
      input.operatingCurrentA,
      input.lengthM,
      row.sectionMm2,
      input.voltageV,
      params.copperResistivity,
      input.powerFactor,
    );
    if (drop > input.maxDropFraction) continue;
    return {
      label: input.label,
      kind: input.kind,
      role: input.role,
      lengthM: input.lengthM,
      sectionMm2: row.sectionMm2,
      ampacityA: ampacity,
      dropFraction: drop,
      checks: [
        check(
          'COND_OK',
          'ok',
          `${input.label}: ${fmt(row.sectionMm2)} mm², ${fmt(ampacity, 1)} A ≥ ${fmt(input.designCurrentA, 1)} A, caída ${fmt(drop * 100)} %`,
        ),
      ],
    };
  }
  const largest = table[table.length - 1]!;
  return {
    label: input.label,
    kind: input.kind,
    role: input.role,
    lengthM: input.lengthM,
    sectionMm2: largest.sectionMm2,
    ampacityA: largest.ampacityA * params.ampacityCorrection,
    dropFraction: voltageDropFraction(
      input.kind,
      input.operatingCurrentA,
      input.lengthM,
      largest.sectionMm2,
      input.voltageV,
      params.copperResistivity,
      input.powerFactor,
    ),
    checks: [
      check(
        'COND_NONE',
        'fail',
        `${input.label}: ninguna sección de la tabla cumple ampacidad y caída de tensión; usar conductores en paralelo, acortar distancia o subir voltaje`,
      ),
    ],
  };
}

// ── Corrientes de diseño ──

/** String FV: 1,25 (sobreirradiancia) × 1,25 (servicio continuo) × Isc. */
export function pvStringCurrents(module: PvModule, strings = 1): { designA: number; operatingA: number } {
  return { designA: 1.5625 * module.iscA * strings, operatingA: module.impA * strings };
}

export function batteryCurrents(
  inverterPowerW: number,
  systemVoltageV: number,
  inverterEfficiency: number,
  params: EngineParams,
): { designA: number; operatingA: number } {
  const operating = inverterPowerW / (systemVoltageV * inverterEfficiency);
  return {
    designA: (1.25 * inverterPowerW) / (systemVoltageV * params.batteryMinVoltageFraction * inverterEfficiency),
    operatingA: operating,
  };
}

export function acCurrents(
  powerW: number,
  voltageV: number,
  phases: 1 | 3,
  powerFactor = 1,
): { designA: number; operatingA: number } {
  const i = phases === 1 ? powerW / (voltageV * powerFactor) : powerW / (Math.sqrt(3) * voltageV * powerFactor);
  return { designA: 1.25 * i, operatingA: i };
}
