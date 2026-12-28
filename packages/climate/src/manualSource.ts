/**
 * Irradiación ingresada a mano desde una fuente validada (Global Solar Atlas, informe Solargis,
 * estación propia) en reemplazo de la de NASA POWER, con comparación automática.
 *
 * Por qué: NASA POWER usa celdas de ~100 km para la radiación y en el norte subestima
 * (Chiclayo −11 %, Jaén −18 % frente a Global Solar Atlas). Global Solar Atlas (Banco Mundial /
 * Solargis, satélite a 250 m) es la mejor referencia gratuita, pero sus condiciones no
 * permiten consultarlo automáticamente: el ingeniero copia los 12 valores de su web o informe.
 *
 * Las temperaturas y la mínima de diseño se mantienen de NASA (criterio conservador).
 */
import type { ResourceResult } from './resource';
import { ClimateDataError } from './power';

export type ManualSolarSource = 'GLOBAL_SOLAR_ATLAS' | 'SOLARGIS_REPORT' | 'LOCAL_STATION' | 'OTHER';

export const MANUAL_SOURCE_LABELS: Record<ManualSolarSource, string> = {
  GLOBAL_SOLAR_ATLAS: 'Global Solar Atlas (globalsolaratlas.info)',
  SOLARGIS_REPORT: 'Informe Solargis',
  LOCAL_STATION: 'Estación de medición local',
  OTHER: 'Otra fuente',
};

const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** Diferencia anual a partir de la cual se avisa; y a partir de la cual se sospecha error de tipeo. */
export const MANUAL_DIFF_WARN = 0.1;
export const MANUAL_DIFF_SUSPECT = 0.35;

/**
 * Acepta medias diarias [kWh/m²·día] o totales mensuales [kWh/m²·mes] (como los da el informe
 * de Global Solar Atlas). Detecta la unidad por la magnitud.
 */
export function normalizeMonthlyGhi(values: readonly number[]): { daily: number[]; unit: 'DAILY' | 'MONTHLY_TOTAL' } {
  if (values.length !== 12) throw new ClimateDataError('Se necesitan los 12 valores mensuales de irradiación');
  if (values.some((v) => typeof v !== 'number' || !Number.isFinite(v) || v <= 0)) {
    throw new ClimateDataError('Hay valores de irradiación vacíos o no válidos');
  }
  const monthlyTotals = values.every((v) => v >= 30);
  if (!monthlyTotals && values.some((v) => v >= 30)) {
    throw new ClimateDataError('Mezcla de unidades: usa todos los valores diarios (kWh/m²·día) o todos mensuales (kWh/m²·mes)');
  }
  const daily = monthlyTotals ? values.map((v, i) => v / DAYS[i]!) : [...values];
  if (daily.some((v) => v < 1 || v > 9.5)) {
    throw new ClimateDataError('Irradiación fuera de rango físico (1–9,5 kWh/m²·día): revisa los valores');
  }
  return { daily: daily.map((v) => Math.round(v * 1000) / 1000), unit: monthlyTotals ? 'MONTHLY_TOTAL' : 'DAILY' };
}

export interface ManualComparison {
  /** Variación anual de la fuente manual respecto de NASA (+0,10 = 10 % más). */
  annualDiff: number;
  worstMonthManual: number;
  worstMonthNasa: number;
  monthlyDiff: number[];
}

export function applyManualIrradiance(
  base: ResourceResult,
  values: readonly number[],
  source: ManualSolarSource = 'GLOBAL_SOLAR_ATLAS',
): ResourceResult & { comparison: ManualComparison } {
  const { daily, unit } = normalizeMonthlyGhi(values);
  const nasa = base.resource.ghiKwhM2Day;
  const sum = (v: readonly number[]) => v.reduce((a, b) => a + b, 0);
  const annualDiff = sum(daily) / sum(nasa) - 1;
  const comparison: ManualComparison = {
    annualDiff,
    worstMonthManual: Math.min(...daily),
    worstMonthNasa: Math.min(...nasa),
    monthlyDiff: daily.map((v, i) => v / nasa[i]! - 1),
  };
  const pct = (x: number) => `${x >= 0 ? '+' : ''}${Math.round(x * 1000) / 10} %`;
  const warnings = [...base.warnings];
  warnings.push(
    `Irradiación de ${MANUAL_SOURCE_LABELS[source]} (${unit === 'MONTHLY_TOTAL' ? 'totales mensuales convertidos a media diaria' : 'medias diarias'}): ` +
      `${pct(annualDiff)} anual frente a NASA POWER; peor mes ${comparison.worstMonthManual.toFixed(2)} vs ${comparison.worstMonthNasa.toFixed(2)} kWh/m²·día.`,
  );
  if (Math.abs(annualDiff) >= MANUAL_DIFF_SUSPECT) {
    warnings.push(`Diferencia muy grande con NASA (${pct(annualDiff)}): verifica que los valores correspondan al sitio y a la unidad correcta.`);
  } else if (annualDiff >= MANUAL_DIFF_WARN) {
    warnings.push('La fuente manual es bastante más optimista que NASA: confirma que es la referencia validada del sitio antes de cotizar.');
  }
  const { poaKwhM2Day: _ignored, ...rest } = base.resource;
  return { ...base, resource: { ...rest, ghiKwhM2Day: daily, source }, warnings, comparison };
}
