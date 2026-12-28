import type { BatteryChemistry } from './types';

/** Versión del motor. Se guarda con cada cálculo para trazabilidad. */
export const ENGINE_VERSION = '0.5.0';

/**
 * Parámetros técnicos configurables por empresa.
 * Los valores por defecto siguen docs/01-dimensionamiento.md.
 */
export interface EngineParams {
  losses: {
    soiling: number;
    soilingDusty: number;
    mismatch: number;
    dcWiring: number;
    acWiring: number;
    firstYearDegradation: number;
    /** Eficiencia del controlador MPPT (o MPPT integrado) en sistemas con batería. */
    mpptEfficiency: number;
  };
  /** Irradiancia usada para estimar la temperatura de celda en el cálculo de energía [W/m²]. */
  irradianceForCellTempWm2: number;
  /** Sobretemperatura de celda sobre la máxima ambiente para diseño de Vmp en calor [°C]. */
  cellTempRiseOverAmbientC: number;
  dcAcRatio: { min: number; max: number; target: number };
  /**
   * Factor sobre Isc al comparar con la corriente de cortocircuito máxima del MPPT
   * (sobreirradiancia por nubes y altura). 1,25 es conservador; algunos fabricantes ya
   * incluyen margen en su dato y la empresa puede bajarlo a 1,0 bajo su responsabilidad.
   */
  mpptIscSafetyFactor: number;
  growthMargin: number;
  /** Red sin inyección: fracción de la producción recortada a partir de la que se advierte (0..1). */
  maxCurtailedFraction: number;
  /** Fracción de una carga 'BOTH' que se considera nocturna. */
  bothScheduleNightShare: number;
  offGridInverterSafety: number;
  albedo: number;
  maxDrop: { dc: number; battery: number; ac: number };
  /** Resistividad del cobre a temperatura de operación [Ω·mm²/m]. */
  copperResistivity: number;
  areaFactor: number;
  batteryEfficiency: Record<BatteryChemistry, number>;
  defaultDoD: Record<BatteryChemistry, number>;
  /** Pérdida de capacidad del plomo-ácido por °C bajo 25 °C. */
  leadAcidTempCoeffPerC: number;
  maxLeadAcidParallel: number;
  /** Voltaje mínimo de batería como fracción del nominal (para corriente de diseño). */
  batteryMinVoltageFraction: number;
  /** Altitud a partir de la cual se exige curva de reducción si la ficha no la trae [m]. */
  altitudeWarningM: number;
  maxInvertersPerDesign: number;
  maxAlternatives: number;
  /** Tabla de ampacidad [mm² → A]. REFERENCIAL: reemplazar por la tabla del CNE-Utilización. */
  ampacityTable: Array<{ sectionMm2: number; ampacityA: number }>;
  /** Factor de corrección por temperatura/agrupamiento aplicado a la ampacidad. */
  ampacityCorrection: number;
}

export const DEFAULT_PARAMS: EngineParams = {
  losses: {
    soiling: 0.03,
    soilingDusty: 0.05,
    mismatch: 0.02,
    dcWiring: 0.015,
    acWiring: 0.01,
    firstYearDegradation: 0.02,
    mpptEfficiency: 0.97,
  },
  irradianceForCellTempWm2: 800,
  cellTempRiseOverAmbientC: 30,
  dcAcRatio: { min: 1.0, max: 1.3, target: 1.15 },
  mpptIscSafetyFactor: 1.25,
  growthMargin: 0.1,
  maxCurtailedFraction: 0.15,
  bothScheduleNightShare: 0.5,
  offGridInverterSafety: 1.25,
  albedo: 0.2,
  maxDrop: { dc: 0.015, battery: 0.01, ac: 0.02 },
  copperResistivity: 0.021,
  areaFactor: 1.1,
  batteryEfficiency: { LFP: 0.95, AGM: 0.85, GEL: 0.85, FLOODED: 0.8 },
  defaultDoD: { LFP: 0.8, AGM: 0.5, GEL: 0.5, FLOODED: 0.5 },
  leadAcidTempCoeffPerC: 0.006,
  maxLeadAcidParallel: 3,
  batteryMinVoltageFraction: 0.9,
  altitudeWarningM: 2000,
  maxInvertersPerDesign: 4,
  maxAlternatives: 5,
  // IEC 60364-5-52, método B1, cobre, aislamiento PVC 70 °C, 2 conductores cargados.
  // [VERIFICAR] Reemplazar por la tabla aplicable del CNE-Utilización.
  ampacityTable: [
    { sectionMm2: 1.5, ampacityA: 17.5 },
    { sectionMm2: 2.5, ampacityA: 24 },
    { sectionMm2: 4, ampacityA: 32 },
    { sectionMm2: 6, ampacityA: 41 },
    { sectionMm2: 10, ampacityA: 57 },
    { sectionMm2: 16, ampacityA: 76 },
    { sectionMm2: 25, ampacityA: 101 },
    { sectionMm2: 35, ampacityA: 125 },
    { sectionMm2: 50, ampacityA: 151 },
    { sectionMm2: 70, ampacityA: 192 },
    { sectionMm2: 95, ampacityA: 232 },
    { sectionMm2: 120, ampacityA: 269 },
    { sectionMm2: 150, ampacityA: 309 },
    { sectionMm2: 185, ampacityA: 353 },
    { sectionMm2: 240, ampacityA: 415 },
  ],
  ampacityCorrection: 1.0,
};

/** Combina parámetros parciales de la empresa con los valores por defecto. */
export function resolveParams(overrides: DeepPartial<EngineParams> = {}): EngineParams {
  return deepMerge(DEFAULT_PARAMS, overrides) as EngineParams;
}

export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends Array<infer _U> ? T[K] : T[K] extends object ? DeepPartial<T[K]> : T[K];
};

function deepMerge(base: unknown, over: unknown): unknown {
  // Los parámetros son datos planos (JSON), así que la copia por JSON es segura.
  if (over === undefined) return base === undefined ? undefined : JSON.parse(JSON.stringify(base));
  if (Array.isArray(over) || typeof over !== 'object' || over === null) return over;
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [k, v] of Object.entries(over)) {
    out[k] = deepMerge((base as Record<string, unknown>)[k], v);
  }
  return out;
}
