/**
 * Controlador de carga separado (sistemas aislados con inversor-cargador sin entrada FV).
 * Ver docs/01-dimensionamiento.md §8.
 */
import { check, checkMax, checkMin, fmt } from './checks';
import { moduleVoltages } from './strings';
import type { ChargeController, Check, PvModule } from './types';

/** Voltaje de carga ≈ 1,2 × nominal (14,4 V en 12 V). */
const CHARGE_VOLTAGE_FACTOR = 1.2;
/** Mínimo para que un MPPT cargue en fase principal: V_batería nominal + 10 %. */
const MPPT_MIN_VOLTAGE_FACTOR = 1.1;
const MAX_CONTROLLERS = 4;

export interface ControllerArrayResult {
  controller: ChargeController;
  quantity: number;
  modulesInSeries: number;
  /** Strings en paralelo por controlador. */
  stringsPerController: number;
  totalModules: number;
  dcPowerW: number;
  /**
   * Fracción de la potencia FV aprovechada. MPPT = eficiencia del equipo;
   * PWM = V_carga / Vmp_string (el excedente de voltaje se pierde).
   */
  pvUtilization: number;
  checks: Check[];
}

export function designControllerArray(
  module: PvModule,
  controller: ChargeController,
  systemVoltageV: number,
  targetModules: number,
  tMinC: number,
  tCellMaxC: number,
  iscSafetyFactor = 1.25,
): ControllerArrayResult | undefined {
  if (!controller.batteryVoltagesV.includes(systemVoltageV)) return undefined;
  const v = moduleVoltages(module, tMinC, tCellMaxC);
  const vCharge = systemVoltageV * CHARGE_VOLTAGE_FACTOR;
  const vMinString = controller.type === 'MPPT' ? systemVoltageV * MPPT_MIN_VOLTAGE_FACTOR : vCharge;
  const nsMin = Math.max(1, Math.ceil(vMinString / v.vmpHotV - 1e-9));

  // MPPT: se prueba desde el máximo voltaje admitido (menos corriente en cables) hacia abajo.
  // PWM: el string debe quedar lo más cerca posible del voltaje de batería.
  const nsMaxVoc = Math.floor(controller.maxPvVoltageV / v.vocColdV + 1e-9);
  const nsTop = controller.type === 'MPPT' ? nsMaxVoc : nsMin;
  if (nsTop < nsMin) return undefined;

  // Menor cantidad de controladores; con ella, el arreglo con menos exceso de módulos;
  // a igualdad, más módulos en serie (menos corriente).
  for (let qty = 1; qty <= MAX_CONTROLLERS; qty++) {
    let best: ControllerArrayResult | undefined;
    for (let ns = nsTop; ns >= nsMin; ns--) {
      const r = tryLayout(ns, qty);
      if (r && (!best || r.totalModules < best.totalModules)) best = r;
    }
    if (best) return best;
  }
  return undefined;

  function tryLayout(ns: number, qty: number): ControllerArrayResult | undefined {
    const perController = Math.ceil(targetModules / qty);
    const np = Math.max(1, Math.ceil(perController / ns));
    const pPerController = np * ns * module.pmaxW;
    // MPPT: limita su propia corriente de salida. Convención de los fabricantes:
    // potencia FV nominal = I_salida × V_carga (p. ej. 85 A × 57,6 V = 4900 W a 48 V).
    // El 1,25 se aplica al cable y al fusible de salida. PWM: pasa la Isc del arreglo.
    const current =
      controller.type === 'MPPT' ? pPerController / vCharge : 1.25 * module.iscA * np;
    if (current > controller.maxOutputCurrentA + 1e-9) return undefined;
    const iscIn = np * module.iscA * iscSafetyFactor;
    if (
      controller.maxPvShortCircuitCurrentA !== undefined &&
      iscIn > controller.maxPvShortCircuitCurrentA + 1e-9
    ) {
      return undefined;
    }

    const totalModules = np * ns * qty;
    const pvUtilization =
      controller.type === 'MPPT'
        ? controller.efficiency
        : Math.min(1, vCharge / (ns * module.vmpV)) * controller.efficiency;

    const checks: Check[] = [
      checkMax('CC_VOC', `${controller.model}: Voc del string en frío`, ns * v.vocColdV, controller.maxPvVoltageV, 'V'),
      checkMin('CC_VMP', `${controller.model}: Vmp del string en calor ≥ mínimo de carga`, ns * v.vmpHotV, vMinString, 'V'),
      checkMax(
        'CC_CURRENT',
        controller.type === 'MPPT' ? 'Corriente de salida (P_FV / V_carga)' : 'Isc del arreglo × 1,25',
        current,
        controller.maxOutputCurrentA,
        'A',
      ),
    ];
    if (controller.maxPvShortCircuitCurrentA !== undefined) {
      checks.push(
        checkMax(
          'CC_ISC_IN',
          `${controller.model}: Isc de entrada × ${fmt(iscSafetyFactor)}`,
          iscIn,
          controller.maxPvShortCircuitCurrentA,
          'A',
        ),
      );
    }
    if (controller.type === 'MPPT' && ns * v.vmpHotV < vCharge) {
      checks.push(
        check(
          'CC_VMP_ABSORPTION',
          'warn',
          `Vmp del string en calor (${fmt(ns * v.vmpHotV, 1)} V) < voltaje de absorción (${fmt(vCharge, 1)} V): en horas calurosas la batería puede no completar la carga; preferir más módulos en serie o módulos de 72 celdas`,
        ),
      );
    }
    if (controller.type === 'PWM' && pvUtilization < 0.85) {
      checks.push(
        check(
          'CC_PWM_LOSS',
          'warn',
          `Controlador PWM aprovecha solo ~${fmt(pvUtilization * 100, 0)} % de la potencia de este módulo; considerar MPPT`,
          { value: pvUtilization },
        ),
      );
    }
    return {
      controller,
      quantity: qty,
      modulesInSeries: ns,
      stringsPerController: np,
      totalModules,
      dcPowerW: totalModules * module.pmaxW,
      pvUtilization,
      checks,
    };
  }
}
