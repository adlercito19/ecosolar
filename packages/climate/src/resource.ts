/**
 * Recurso solar del sitio para el motor (`SolarResource`), con criterios conservadores.
 *
 * Temperaturas:
 * - Media y máxima: valor de la celda SIN corrección por altitud. En la costa peruana hay
 *   inversión térmica (corriente de Humboldt) y la celda puede incluir parte de los Andes:
 *   corregir por gradiente daría resultados falsos. Si la altitud del sitio difiere mucho de
 *   la de la celda, se avisa.
 * - Mínima de diseño (Voc en frío): siempre hacia el lado seguro. Se parte de la mínima
 *   absoluta diaria de la celda; si el sitio está MÁS ALTO que la celda se corrige con el
 *   gradiente (más frío); si está más bajo, no se corrige. Luego se resta un margen porque el
 *   reanálisis suaviza los extremos frente a las estaciones reales.
 */
import type { SolarResource } from '@sistema-solar/solar-engine';
import { ClimateDataError, fetchPowerAbsoluteMin, fetchPowerClimatology, type PowerOptions } from './power';

/** Gradiente térmico estándar [°C/m]. */
export const LAPSE_RATE_C_PER_M = 0.0065;

export interface MinTempPolicy {
  /** Margen [°C] que se resta a la mínima del reanálisis, según la altitud del sitio. */
  marginC: (siteAltitudeM: number) => number;
}

/**
 * Margen por defecto, calibrado (2026-12-03) comparando la mínima absoluta de NASA POWER
 * 2001–2025 con registros de estaciones (SENAMHI y tablas que los citan). El reanálisis
 * subestima el frío extremo, sobre todo en el altiplano:
 *   Lima −2,3 · Arequipa −2,6 · Cusco −2,5 · Juliaca −8,2 · Huancayo −9,5 · Mazocruz −9,8 (2023)
 * Bandas: < 3000 m → 6 °C; 3000–3700 m → 10 °C; ≥ 3700 m → 12 °C.
 * No cubre récords históricos extremos (Mazocruz −27,7 °C en 1973): para esos sitios se
 * ingresa el registro de la estación SENAMHI cercana (`stationRecordC`), que tiene prioridad.
 */
export const DEFAULT_MIN_TEMP_POLICY: MinTempPolicy = {
  marginC: (alt) => (alt >= 3700 ? 12 : alt >= 3000 ? 10 : 6),
};

export interface DesignMinTemp {
  valueC: number;
  /** Explicación paso a paso (para la memoria de cálculo). */
  steps: string[];
}

export function designMinTemperature(args: {
  absMinC: number;
  cellElevationM: number;
  siteAltitudeM: number;
  policy?: MinTempPolicy;
  /** Mínima registrada por una estación cercana (SENAMHI): se usa si es MÁS FRÍA que la calculada. */
  stationRecordC?: number;
}): DesignMinTemp {
  for (const [k, v] of [['mínima de la celda', args.absMinC], ['altitud de la celda', args.cellElevationM], ['altitud del sitio', args.siteAltitudeM]] as const) {
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      throw new ClimateDataError(`Falta la ${k}: no se puede calcular la mínima de diseño`);
    }
  }
  const policy = args.policy ?? DEFAULT_MIN_TEMP_POLICY;
  const r1 = (x: number) => Math.round(x * 10) / 10;
  /** Décimas hacia el lado frío (seguro). */
  const cold = (x: number) => Math.floor(x * 10 + 1e-6) / 10;
  const steps = [`Mínima absoluta diaria de la celda (NASA POWER 2001–2025): ${r1(args.absMinC)} °C a ${Math.round(args.cellElevationM)} m`];
  let t = args.absMinC;
  const dh = args.siteAltitudeM - args.cellElevationM;
  if (dh > 0) {
    t -= dh * LAPSE_RATE_C_PER_M;
    steps.push(`Sitio ${Math.round(dh)} m más alto que la celda: −${r1(dh * LAPSE_RATE_C_PER_M)} °C (gradiente 6,5 °C/km) → ${r1(t)} °C`);
  } else {
    steps.push('Sitio más bajo que la celda: sin corrección por altitud (lado seguro)');
  }
  const margin = policy.marginC(args.siteAltitudeM);
  t -= margin;
  steps.push(`Margen por suavizado del reanálisis: −${margin} °C → ${cold(t)} °C`);
  if (args.stationRecordC !== undefined && args.stationRecordC < t) {
    t = args.stationRecordC;
    steps.push(`Registro de estación más frío (${r1(args.stationRecordC)} °C): se usa este valor`);
  }
  return { valueC: cold(t), steps };
}

export interface SiteLocation {
  latitudeDeg: number;
  longitudeDeg: number;
  altitudeM: number;
}

export interface ResourceResult {
  resource: SolarResource;
  /** Avisos para el ingeniero (también van a la memoria de cálculo). */
  warnings: string[];
  minTemp: DesignMinTemp;
  cellElevationM: number;
}

/** Diferencia de altitud sitio–celda a partir de la cual se avisa. */
export const ALTITUDE_WARNING_M = 500;

export function altitudeWarning(siteAltitudeM: number, cellElevationM: number): string | undefined {
  const dh = siteAltitudeM - cellElevationM;
  if (!Number.isFinite(dh) || Math.abs(dh) <= ALTITUDE_WARNING_M) return undefined;
  return (
    `El sitio (${Math.round(siteAltitudeM)} m) está ${Math.abs(Math.round(dh))} m ${dh > 0 ? 'más alto' : 'más bajo'} ` +
    `que la celda de datos (${Math.round(cellElevationM)} m): revisa temperaturas e irradiación con datos locales ` +
    '(SENAMHI) o PVGIS.'
  );
}

/** Con internet: NASA POWER (2 consultas). */
export async function getSolarResourceOnline(
  site: SiteLocation,
  opts: PowerOptions & { policy?: MinTempPolicy; stationRecordC?: number } = {},
): Promise<ResourceResult> {
  const [clim, daily] = await Promise.all([
    fetchPowerClimatology(site.latitudeDeg, site.longitudeDeg, opts),
    fetchPowerAbsoluteMin(site.latitudeDeg, site.longitudeDeg, opts),
  ]);
  const cellElevationM = clim.cellElevationM;
  const minTemp = designMinTemperature({
    absMinC: daily.absMinC,
    cellElevationM,
    siteAltitudeM: site.altitudeM,
    policy: opts.policy,
    stationRecordC: opts.stationRecordC,
  });
  const warnings: string[] = [];
  const w = altitudeWarning(site.altitudeM, cellElevationM);
  if (w) warnings.push(w);
  return {
    resource: {
      ghiKwhM2Day: clim.ghiKwhM2Day,
      tAvgC: clim.tAvgC,
      tMaxC: clim.tMaxC,
      tMinRecordC: minTemp.valueC,
      source: 'NASA_POWER',
    },
    warnings,
    minTemp,
    cellElevationM,
  };
}
