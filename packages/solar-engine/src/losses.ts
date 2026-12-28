/**
 * Rendimiento del sistema (Performance Ratio) con desglose de pérdidas.
 */
import type { EngineParams } from './params';
import type { Monthly, PvModule, Site } from './types';

export interface LossItem {
  name: string;
  /** Fracción perdida (negativa = ganancia, p. ej. celdas frías en sierra). */
  loss: number;
}

export interface PrResult {
  /** PR por mes (la pérdida por temperatura varía con el clima). */
  monthly: number[];
  /** Desglose de pérdidas constantes (sin temperatura). */
  fixedLosses: LossItem[];
  /** Pérdida por temperatura por mes. */
  temperatureLossMonthly: number[];
  /** Temperatura de celda estimada por mes [°C]. */
  cellTempMonthlyC: number[];
}

export interface PrOptions {
  module: PvModule;
  site: Site;
  tAvgC: Monthly;
  tMaxC: Monthly;
  params: EngineParams;
  /**
   * Etapas de conversión incluidas en el PR:
   *  - inverterEfficiency: FV → AC (sistemas a red)
   *  - mpptEfficiency: FV → bus DC de baterías (sistemas aislados)
   */
  inverterEfficiency?: number;
  mpptEfficiency?: number;
  includeAcWiring: boolean;
}

/** Temperatura de celda con el modelo NOCT. */
export function cellTemperatureC(tAmbC: number, noctC: number, irradianceWm2: number): number {
  return tAmbC + ((noctC - 20) / 800) * irradianceWm2;
}

export function temperatureLoss(cellTempC: number, tempCoeffPmaxPct: number): number {
  // tempCoeff negativo: T > 25 °C → pérdida positiva.
  return (-tempCoeffPmaxPct / 100) * (cellTempC - 25);
}

export function computePr(opts: PrOptions): PrResult {
  const { module, site, params } = opts;
  const l = params.losses;
  const fixed: LossItem[] = [
    { name: 'Suciedad', loss: site.dustyEnvironment ? l.soilingDusty : l.soiling },
    { name: 'Mismatch / tolerancia', loss: l.mismatch },
    { name: 'Cableado DC', loss: l.dcWiring },
    { name: 'Sombras', loss: site.shadingLoss ?? 0 },
    { name: 'Degradación año 1', loss: l.firstYearDegradation },
  ];
  if (opts.includeAcWiring) fixed.push({ name: 'Cableado AC', loss: l.acWiring });
  if (opts.inverterEfficiency !== undefined)
    fixed.push({ name: 'Eficiencia del inversor', loss: 1 - opts.inverterEfficiency });
  if (opts.mpptEfficiency !== undefined)
    fixed.push({ name: 'Eficiencia del controlador MPPT', loss: 1 - opts.mpptEfficiency });

  const fixedFactor = fixed.reduce((acc, it) => acc * (1 - it.loss), 1);

  const cellTemps = opts.tAvgC.map((tAvg, i) => {
    // Temperatura diurna representativa: promedio entre media y máxima.
    const tDay = (tAvg + opts.tMaxC[i]!) / 2;
    return cellTemperatureC(tDay, module.noctC, params.irradianceForCellTempWm2);
  });
  const tempLosses = cellTemps.map((t) => temperatureLoss(t, module.tempCoeffPmaxPct));

  return {
    monthly: tempLosses.map((tl) => fixedFactor * (1 - tl)),
    fixedLosses: fixed,
    temperatureLossMonthly: tempLosses,
    cellTempMonthlyC: cellTemps,
  };
}
