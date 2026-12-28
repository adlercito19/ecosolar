/**
 * Bombeo solar directo (sin baterías). Ver §13.
 * Primera versión con eficiencia global de motobomba; la selección por curva del
 * fabricante se agrega en la fase de ampliación técnica.
 */
import { check, checkMax, fmt } from './checks';
import type { Check } from './types';

export interface PumpingInput {
  dailyVolumeM3: number;
  /** Nivel dinámico del agua bajo el terreno [m]. */
  dynamicLevelM: number;
  /** Altura de descarga sobre el terreno [m]. */
  dischargeHeightM: number;
  pipeLengthM: number;
  pipeInnerDiameterMm: number;
  /** Coeficiente de Hazen-Williams (PVC/PE ≈ 140–150, fierro galvanizado ≈ 100–120). */
  hazenWilliamsC?: number;
  /** Pérdidas en accesorios como fracción de la fricción en tubería. */
  fittingsLossFraction?: number;
  /** Eficiencia global motobomba (0,40–0,60). */
  pumpEfficiency?: number;
  /** Profundidad total del pozo [m] (para verificar sumergencia). */
  wellDepthM?: number;
  pumpLengthM?: number;
}

export interface PumpingResult {
  peakFlowM3h: number;
  velocityMs: number;
  staticHeadM: number;
  frictionLossM: number;
  tdhM: number;
  hydraulicKwhDay: number;
  pvKwp: number;
  checks: Check[];
}

/** Pérdida por fricción de Hazen-Williams [m]. Q en m³/s, D en m. */
export function hazenWilliamsLossM(flowM3s: number, lengthM: number, diameterM: number, c: number): number {
  return (10.67 * lengthM * flowM3s ** 1.852) / (c ** 1.852 * diameterM ** 4.87);
}

/** Energía hidráulica diaria [kWh/día] = ρ·g·V·H / 3,6e6 = 0,002725 · V[m³] · H[m]. */
export function hydraulicEnergyKwhDay(dailyVolumeM3: number, tdhM: number): number {
  return (1000 * 9.81 * dailyVolumeM3 * tdhM) / 3.6e6;
}

export function designPumping(input: PumpingInput, hspWorst: number, pr: number): PumpingResult {
  const c = input.hazenWilliamsC ?? 150;
  const fittings = input.fittingsLossFraction ?? 0.1;
  const eff = input.pumpEfficiency ?? 0.45;
  const checks: Check[] = [];

  const peakFlowM3h = input.dailyVolumeM3 / hspWorst;
  const q = peakFlowM3h / 3600;
  const d = input.pipeInnerDiameterMm / 1000;
  const velocityMs = q / ((Math.PI * d * d) / 4);
  const staticHeadM = input.dynamicLevelM + input.dischargeHeightM;
  const pipeLoss = hazenWilliamsLossM(q, input.pipeLengthM, d, c);
  const frictionLossM = pipeLoss * (1 + fittings);
  const tdhM = staticHeadM + frictionLossM;
  const hydraulicKwhDay = hydraulicEnergyKwhDay(input.dailyVolumeM3, tdhM);
  const pvKwp = hydraulicKwhDay / (eff * hspWorst * pr);

  if (velocityMs < 0.6) {
    checks.push(check('PUMP_VELOCITY', 'warn', `Velocidad ${fmt(velocityMs)} m/s < 0,6 m/s: tubería sobredimensionada (sedimentación)`));
  } else if (velocityMs > 2) {
    checks.push(check('PUMP_VELOCITY', 'warn', `Velocidad ${fmt(velocityMs)} m/s > 2 m/s: subir diámetro de tubería`));
  } else {
    checks.push(check('PUMP_VELOCITY', 'ok', `Velocidad en tubería ${fmt(velocityMs)} m/s`));
  }
  if (frictionLossM > 0.2 * staticHeadM) {
    checks.push(
      check('PUMP_FRICTION', 'warn', `Pérdidas por fricción (${fmt(frictionLossM, 1)} m) > 20 % de la altura estática`),
    );
  }
  if (input.wellDepthM !== undefined) {
    const pumpLen = input.pumpLengthM ?? 1.5;
    checks.push(
      checkMax(
        'PUMP_SUBMERGENCE',
        'Nivel dinámico + longitud de bomba + 1 m de seguridad ≤ profundidad del pozo',
        input.dynamicLevelM + pumpLen + 1,
        input.wellDepthM,
        'm',
      ),
    );
  }
  return { peakFlowM3h, velocityMs, staticHeadM, frictionLossM, tdhM, hydraulicKwhDay, pvKwp, checks };
}

export interface ExistingPumpInput {
  /** Potencia nominal de la bomba existente [HP]. */
  pumpHp: number;
  /** Voltaje y fases del motor existente. */
  voltage: '220V_MONO' | '220V_TRI' | '380V_TRI';
  /** Factor de sobredimensionamiento FV/bomba (por defecto 1,35 para arranques y horas nubladas). */
  pvToPumpRatio?: number;
  /** Factor de sobredimensionamiento del variador solar (por defecto 1,25 en monofásico, 1,15 en trifásico). */
  vfdFactor?: number;
  /** Altura manométrica estimada [m] (opcional, para estimar caudal diario). */
  estimatedTdhM?: number;
}

export interface ExistingPumpResult {
  pumpKw: number;
  recommendedVfdKw: number;
  pvKwp: number;
  estimatedDailyM3?: number;
  checks: Check[];
}

/**
 * Dimensionamiento de variador solar y arreglo FV para una bomba existente (por HP/kW).
 */
export function designExistingPump(input: ExistingPumpInput, hspWorst: number, pr: number): ExistingPumpResult {
  const pumpKw = input.pumpHp * 0.7457;
  const isMono = input.voltage === '220V_MONO';
  const vfdFactor = input.vfdFactor ?? (isMono ? 1.5 : 1.15);
  const pvRatio = input.pvToPumpRatio ?? 1.35;
  const recommendedVfdKw = Math.ceil((pumpKw * vfdFactor) * 10) / 10;
  const pvKwp = Math.max(pumpKw * pvRatio, (pumpKw * 1.15) / Math.max(pr, 0.7));

  const checks: Check[] = [];
  if (isMono) {
    checks.push(
      check(
        'PUMP_MONO_VFD',
        'warn',
        `Bomba monofásica 220V (${fmt(input.pumpHp, 1)} HP): usar variador solar apto para motor monofásico (retirar condensador si aplica) o sobredimensionar variador ≥ ${fmt(recommendedVfdKw, 1)} kW.`,
      ),
    );
  } else {
    checks.push(
      check(
        'PUMP_TRI_VFD',
        'ok',
        `Bomba trifásica ${input.voltage === '380V_TRI' ? '380V' : '220V'} (${fmt(input.pumpHp, 1)} HP): variador solar mínimo ${fmt(recommendedVfdKw, 1)} kW.`,
      ),
    );
  }

  let estimatedDailyM3: number | undefined;
  if (input.estimatedTdhM && input.estimatedTdhM > 0) {
    const hydraulicKwhDay = pumpKw * 0.55 * hspWorst * pr;
    estimatedDailyM3 = hydraulicKwhDay / (0.002725 * input.estimatedTdhM);
  }

  return { pumpKw, recommendedVfdKw, pvKwp, estimatedDailyM3, checks };
}
