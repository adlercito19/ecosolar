/**
 * Configuración de strings: compatibilidad de voltajes y corrientes módulo ↔ MPPT.
 * Ver docs/01-dimensionamiento.md §7.
 */
import { check, checkMax, checkMin, fmt } from './checks';
import type { Check, Inverter, Mppt, PvModule } from './types';

export interface ModuleVoltages {
  vocColdV: number;
  vmpHotV: number;
  vmpColdV: number;
}

export function moduleVoltages(module: PvModule, tMinC: number, tCellMaxC: number): ModuleVoltages {
  const bVoc = module.tempCoeffVocPct / 100;
  const bVmp = (module.tempCoeffVmpPct ?? module.tempCoeffPmaxPct) / 100;
  return {
    vocColdV: module.vocV * (1 + bVoc * (tMinC - 25)),
    vmpHotV: module.vmpV * (1 + bVmp * (tCellMaxC - 25)),
    vmpColdV: module.vmpV * (1 + bVmp * (tMinC - 25)),
  };
}

export interface MpptLimits {
  nsMin: number;
  nsMax: number;
  /** Máximo de módulos en serie que mantiene Vmp en frío dentro del rango MPPT. */
  nsMaxInMpptRange: number;
  /** Máximo de strings en paralelo admitidos por corriente de cortocircuito y n.º de entradas. */
  npMax: number;
}

export function mpptLimits(
  module: PvModule,
  inverter: Inverter,
  mppt: Mppt,
  v: ModuleVoltages,
  iscSafetyFactor = 1.25,
): MpptLimits {
  const vMaxSys = Math.min(inverter.maxDcVoltageV, module.maxSystemVoltageV);
  return {
    nsMin: Math.ceil(mppt.vMinV / v.vmpHotV - 1e-9),
    nsMax: Math.floor(vMaxSys / v.vocColdV + 1e-9),
    nsMaxInMpptRange: Math.floor(mppt.vMaxV / v.vmpColdV + 1e-9),
    npMax: Math.min(
      mppt.maxStrings,
      Math.floor(mppt.maxShortCircuitCurrentA / (module.iscA * iscSafetyFactor) + 1e-9),
    ),
  };
}

export interface StringConfig {
  modulesInSeries: number;
  /** Strings en paralelo en cada MPPT (0 = MPPT sin usar). */
  stringsPerMppt: number[];
  totalStrings: number;
  totalModules: number;
  dcPowerW: number;
  voltages: ModuleVoltages;
  checks: Check[];
}

/**
 * Verifica una configuración concreta (también sirve para validar ajustes manuales).
 */
export function verifyStringConfig(
  module: PvModule,
  inverter: Inverter,
  modulesInSeries: number,
  stringsPerMppt: number[],
  tMinC: number,
  tCellMaxC: number,
  iscSafetyFactor = 1.25,
): StringConfig {
  const v = moduleVoltages(module, tMinC, tCellMaxC);
  const ns = modulesInSeries;
  const checks: Check[] = [];
  const vMaxSys = Math.min(inverter.maxDcVoltageV, module.maxSystemVoltageV);

  checks.push(
    checkMax('STRING_VOC_COLD', `Voc del string a ${fmt(tMinC)} °C`, ns * v.vocColdV, vMaxSys, 'V'),
  );

  if (stringsPerMppt.length > inverter.mppts.length) {
    checks.push(check('STRING_MPPT_COUNT', 'fail', 'Más entradas usadas que MPPT disponibles'));
  }

  stringsPerMppt.forEach((np, i) => {
    const mppt = inverter.mppts[i];
    if (!mppt || np === 0) return;
    const tag = `MPPT ${i + 1}`;
    checks.push(
      checkMin(`STRING_VMP_HOT_${i + 1}`, `${tag}: Vmp a ${fmt(tCellMaxC)} °C de celda`, ns * v.vmpHotV, mppt.vMinV, 'V'),
    );
    checks.push(
      checkMax(`STRING_VMP_COLD_${i + 1}`, `${tag}: Vmp en frío dentro del rango MPPT`, ns * v.vmpColdV, mppt.vMaxV, 'V', 'warn'),
    );
    checks.push(checkMax(`STRING_COUNT_${i + 1}`, `${tag}: strings en paralelo`, np, mppt.maxStrings, ''));
    checks.push(
      checkMax(
        `STRING_ISC_${i + 1}`,
        `${tag}: Isc del arreglo × ${fmt(iscSafetyFactor)} (sobreirradiancia)`,
        np * module.iscA * iscSafetyFactor,
        mppt.maxShortCircuitCurrentA,
        'A',
      ),
    );
    checks.push(
      checkMax(
        `STRING_IMP_${i + 1}`,
        `${tag}: Imp del arreglo (si se excede, el inversor recorta)`,
        np * module.impA,
        mppt.maxInputCurrentA,
        'A',
        'warn',
      ),
    );
  });

  const totalStrings = stringsPerMppt.reduce((a, b) => a + b, 0);
  const totalModules = totalStrings * ns;
  const dcPowerW = totalModules * module.pmaxW;
  if (inverter.maxPvPowerW !== undefined) {
    checks.push(checkMax('STRING_MAX_PV_POWER', 'Potencia FV por inversor', dcPowerW, inverter.maxPvPowerW, 'W'));
  }

  return { modulesInSeries: ns, stringsPerMppt, totalStrings, totalModules, dcPowerW, voltages: v, checks };
}

/**
 * Busca la mejor configuración de strings para alcanzar al menos `targetModules`
 * en un inversor. Criterio: mínimo exceso de módulos; a igualdad, más módulos en serie
 * (menos corriente, menos cable). Devuelve undefined si no hay configuración posible.
 */
export function bestStringConfig(
  module: PvModule,
  inverter: Inverter,
  targetModules: number,
  tMinC: number,
  tCellMaxC: number,
  iscSafetyFactor = 1.25,
): StringConfig | undefined {
  if (inverter.mppts.length === 0) return undefined;
  const v = moduleVoltages(module, tMinC, tCellMaxC);
  const limits = inverter.mppts.map((m) => mpptLimits(module, inverter, m, v, iscSafetyFactor));
  const nsUpper = Math.max(...limits.map((l) => l.nsMax));

  let best: { cfg: number[]; ns: number; total: number } | undefined;

  for (let ns = 1; ns <= nsUpper; ns++) {
    const usable = limits
      .map((l, i) => ({ i, l }))
      .filter(({ l }) => ns >= l.nsMin && ns <= l.nsMax && l.npMax > 0);
    if (usable.length === 0) continue;
    const capacity = usable.reduce((a, { l }) => a + l.npMax, 0);
    const needed = Math.max(1, Math.ceil(targetModules / ns));
    if (needed > capacity) continue;

    // Reparto equilibrado (round-robin) respetando el máximo de cada MPPT.
    const cfg = new Array<number>(inverter.mppts.length).fill(0);
    let remaining = needed;
    while (remaining > 0) {
      for (const { i, l } of usable) {
        if (remaining === 0) break;
        if (cfg[i]! < l.npMax) {
          cfg[i]! += 1;
          remaining -= 1;
        }
      }
    }
    const total = needed * ns;
    const preferInRange = ns <= Math.min(...usable.map(({ l }) => l.nsMaxInMpptRange));
    const better =
      !best ||
      total < best.total ||
      (total === best.total && preferInRange && ns > best.ns);
    if (better) best = { cfg, ns, total };
  }

  if (!best) return undefined;
  return verifyStringConfig(module, inverter, best.ns, best.cfg, tMinC, tCellMaxC, iscSafetyFactor);
}
