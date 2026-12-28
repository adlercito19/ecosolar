/**
 * Banco de baterías. Ver docs/01-dimensionamiento.md §9.
 */
import { check, checkMax, fmt } from './checks';
import type { EngineParams } from './params';
import type { Battery, Check } from './types';

export function recommendedSystemVoltage(powerW: number): 12 | 24 | 48 {
  if (powerW < 1000) return 12;
  if (powerW <= 3000) return 24;
  return 48;
}

/** Factor de capacidad disponible por temperatura (solo plomo-ácido). */
export function batteryTempFactor(battery: Battery, minTempC: number, params: EngineParams): number {
  if (battery.chemistry === 'LFP' || minTempC >= 25) return 1;
  return Math.max(0.5, 1 - params.leadAcidTempCoeffPerC * (25 - minTempC));
}

export interface BatteryBankInput {
  battery: Battery;
  systemVoltageV: number;
  /** Energía útil que debe entregar el banco [kWh]. */
  requiredUsableKwh: number;
  /** Temperatura mínima del ambiente donde estarán las baterías [°C]. */
  minTempC: number;
  /** Potencia máxima de descarga continua (lado DC) [W]. */
  maxDischargePowerW: number;
  /** Potencia de arranque (lado DC) [W], para el límite pico del BMS. */
  surgeDischargePowerW?: number;
  /** Potencia máxima de carga (lado DC) [W]. */
  maxChargePowerW: number;
  params: EngineParams;
}

export interface BatteryBankResult {
  battery: Battery;
  systemVoltageV: number;
  series: number;
  parallel: number;
  totalUnits: number;
  dod: number;
  tempFactor: number;
  requiredNominalKwh: number;
  requiredAh: number;
  nominalKwh: number;
  usableKwh: number;
  dischargeCurrentA: number;
  chargeCurrentA: number;
  checks: Check[];
}

export function sizeBatteryBank(input: BatteryBankInput): BatteryBankResult {
  const { battery, systemVoltageV, params } = input;
  const checks: Check[] = [];

  // Tensión "de clase": una LFP de 51,2 V sirve a un sistema de 48 V; una de 12,8 V a 12 V.
  const series = Math.max(1, Math.round(systemVoltageV / battery.nominalVoltageV));
  const bankVoltageV = series * battery.nominalVoltageV;
  if (Math.abs(bankVoltageV - systemVoltageV) / systemVoltageV > 0.1) {
    checks.push(
      check(
        'BAT_VOLTAGE',
        'fail',
        `Batería de ${fmt(battery.nominalVoltageV)} V no forma un banco de ${fmt(systemVoltageV)} V`,
      ),
    );
  }

  const dod = battery.dod ?? params.defaultDoD[battery.chemistry];
  const tempFactor = batteryTempFactor(battery, input.minTempC, params);
  const requiredNominalKwh = input.requiredUsableKwh / dod / tempFactor;
  const requiredAh = (requiredNominalKwh * 1000) / bankVoltageV;
  const parallel = Math.max(1, Math.ceil(requiredAh / battery.capacityAh - 1e-9));
  const s = series;
  const nominalKwh = (s * parallel * battery.nominalVoltageV * battery.capacityAh) / 1000;
  const usableKwh = nominalKwh * dod * tempFactor;

  if (tempFactor < 1) {
    checks.push(
      check(
        'BAT_TEMP',
        'warn',
        `Capacidad corregida al ${fmt(tempFactor * 100, 1)} % por temperatura mínima de ${fmt(input.minTempC)} °C`,
        { value: tempFactor },
      ),
    );
  }
  if (battery.chemistry === 'LFP' && input.minTempC < 0) {
    checks.push(
      check(
        'BAT_LFP_FREEZE',
        'warn',
        'Baterías de litio no deben cargarse bajo 0 °C: ubicar en ambiente protegido o usar modelo con calefacción',
      ),
    );
  }

  const maxParallel =
    battery.maxParallel ?? (battery.chemistry === 'LFP' ? Number.POSITIVE_INFINITY : params.maxLeadAcidParallel);
  if (Number.isFinite(maxParallel)) {
    checks.push(
      checkMax(
        'BAT_PARALLEL',
        'Baterías en paralelo',
        parallel,
        maxParallel,
        '',
        battery.maxParallel !== undefined ? 'fail' : 'warn',
      ),
    );
  }

  const dischargeCurrentA = input.maxDischargePowerW / (systemVoltageV * params.batteryMinVoltageFraction);
  if (battery.maxDischargeCurrentA !== undefined) {
    checks.push(
      checkMax('BAT_DISCHARGE', 'Corriente de descarga del banco', dischargeCurrentA, parallel * battery.maxDischargeCurrentA, 'A'),
    );
  }
  if (input.surgeDischargePowerW !== undefined) {
    const surgeA = input.surgeDischargePowerW / (systemVoltageV * params.batteryMinVoltageFraction);
    if (battery.peakDischargeCurrentA !== undefined) {
      checks.push(
        checkMax('BAT_SURGE', 'Corriente de arranque del banco', surgeA, parallel * battery.peakDischargeCurrentA, 'A'),
      );
    } else if (battery.maxDischargeCurrentA !== undefined && surgeA > parallel * battery.maxDischargeCurrentA) {
      checks.push(
        check(
          'BAT_SURGE_UNKNOWN',
          'warn',
          `Arranque de ${fmt(surgeA, 0)} A supera la descarga continua del banco; verificar la corriente pico del BMS`,
        ),
      );
    }
  }
  const chargeCurrentA = input.maxChargePowerW / systemVoltageV;
  if (battery.maxChargeCurrentA !== undefined) {
    checks.push(
      checkMax(
        'BAT_CHARGE',
        'Corriente de carga del banco (limitar en el cargador si se excede)',
        chargeCurrentA,
        parallel * battery.maxChargeCurrentA,
        'A',
        'warn',
      ),
    );
  }

  return {
    battery,
    systemVoltageV,
    series: s,
    parallel,
    totalUnits: s * parallel,
    dod,
    tempFactor,
    requiredNominalKwh,
    requiredAh,
    nominalKwh,
    usableKwh,
    dischargeCurrentA,
    chargeCurrentA,
    checks,
  };
}
