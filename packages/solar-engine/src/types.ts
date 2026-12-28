/**
 * Tipos del dominio del motor de dimensionamiento.
 *
 * Convenciones de unidades (siempre explícitas en el nombre):
 *   W, kW, kWp  → potencia      Wh, kWh → energía
 *   V, A, Ah    → eléctricas    m, m2, mm2 → longitudes/áreas
 *   C           → °C            Pct → porcentaje (-0.35 = -0,35 %/°C)
 *   fracciones (0..1) sin sufijo cuando el nombre lo indica (efficiency, dod, loss…)
 */

export type SystemType = 'ON_GRID' | 'OFF_GRID' | 'HYBRID' | 'PUMPING';

export type BatteryChemistry = 'LFP' | 'AGM' | 'GEL' | 'FLOODED';

export type SupplyType = 'MONO_220' | 'TRI_220' | 'TRI_380';

export type LoadSchedule = 'DAY' | 'NIGHT' | 'BOTH';

export type CheckStatus = 'ok' | 'warn' | 'fail';

/** Resultado de una verificación técnica, mostrado como ✔ / ⚠ / ✖. */
export interface Check {
  code: string;
  status: CheckStatus;
  message: string;
  value?: number;
  limit?: number;
  unit?: string;
}

// ───────────────────────────── Sitio y recurso solar ─────────────────────────────

/** 12 valores, enero..diciembre. */
export type Monthly = readonly number[];

export interface SolarResource {
  /** Irradiación global horizontal media diaria por mes [kWh/m²·día]. */
  ghiKwhM2Day: Monthly;
  /** Temperatura ambiente media por mes [°C]. */
  tAvgC: Monthly;
  /** Temperatura ambiente máxima media por mes [°C]. */
  tMaxC: Monthly;
  /** Temperatura mínima histórica del sitio [°C] (diseño de Voc en frío). */
  tMinRecordC: number;
  /** Origen de los datos (trazabilidad): 'NASA_POWER', 'PVGIS', 'OFFLINE_TABLE', 'MANUAL'. */
  source: string;
  /**
   * Opcional: irradiación ya transpuesta al plano de los paneles [kWh/m²·día]
   * (por ejemplo, la que entrega PVGIS). Si existe, se usa en lugar de la transposición propia.
   */
  poaKwhM2Day?: Monthly;
}

export interface Site {
  latitudeDeg: number; // negativo = sur
  longitudeDeg: number;
  altitudeM: number;
  /** Azimut de los paneles en grados de brújula: 0 = norte, 90 = este, 180 = sur, 270 = oeste. */
  azimuthDeg: number;
  tiltDeg: number;
  /** Área útil disponible [m²]; undefined = sin límite. */
  availableAreaM2?: number;
  /** Pérdida por sombras del levantamiento (0..1). */
  shadingLoss?: number;
  /** Ambiente con polvo o salinidad (costa) → más pérdida por suciedad. */
  dustyEnvironment?: boolean;
}

// ───────────────────────────── Demanda ─────────────────────────────

export interface Load {
  name: string;
  quantity: number;
  powerW: number;
  hoursPerDay: number;
  daysPerWeek: number;
  kind: 'AC' | 'DC';
  schedule: LoadSchedule;
  /** Fracción nocturna exacta (0..1); si existe, reemplaza a la que se deduce de `schedule`. */
  nightShare?: number;
  /** Factor de arranque (1 = sin motor). Refrigeradora 3–5, bomba/compresor 3–7. */
  surgeFactor: number;
  critical: boolean;
}

export type DemandInput =
  | {
      mode: 'BILLS';
      /** Consumo mensual de los últimos meses (1 a 12 valores) [kWh/mes]. */
      monthlyKwh: number[];
      /** Fracción del consumo que ocurre de noche (0..1). */
      nightFraction: number;
      /** Usar el mes de mayor consumo en lugar del promedio. */
      useWorstMonth?: boolean;
      /** Potencia simultánea máxima estimada [W] (necesaria para aislados/híbridos). */
      peakPowerW?: number;
      /** Potencia de arranque máxima estimada [W]. */
      surgePowerW?: number;
    }
  | {
      mode: 'LOADS';
      loads: Load[];
      simultaneityFactor: number;
    };

// ───────────────────────────── Catálogo ─────────────────────────────

export interface PvModule {
  id: string;
  brand: string;
  model: string;
  pmaxW: number;
  vocV: number;
  iscA: number;
  vmpV: number;
  impA: number;
  /** Coeficientes de temperatura en %/°C (negativos para P y V). */
  tempCoeffPmaxPct: number;
  tempCoeffVocPct: number;
  tempCoeffVmpPct?: number;
  noctC: number;
  areaM2: number;
  maxSystemVoltageV: number;
  maxSeriesFuseA: number;
  unitCost?: number;
  /** Ficha identificada por descripción (no por código): confirmar con la placa del panel. */
  datasheetToConfirm?: string;
}

export interface Mppt {
  vMinV: number;
  vMaxV: number;
  /** Corriente máxima de operación por MPPT [A]. */
  maxInputCurrentA: number;
  /** Corriente máxima de cortocircuito admitida por MPPT [A]. */
  maxShortCircuitCurrentA: number;
  maxStrings: number;
}

export interface AltitudeDerating {
  /** Altitud hasta la que entrega potencia nominal [m]. */
  fullPowerUpToM: number;
  /** Puntos de la curva del fabricante (altitud creciente). */
  points: Array<{ altitudeM: number; factor: number }>;
}

export interface Inverter {
  id: string;
  brand: string;
  model: string;
  type: 'ON_GRID' | 'OFF_GRID' | 'HYBRID';
  acRatedPowerW: number;
  /** Potencia pico/sobrecarga (arranque de motores) [W]. */
  acPeakPowerW?: number;
  phases: 1 | 3;
  /** Voltaje AC nominal [V]: fase-neutro en monofásicos, entre líneas en trifásicos. */
  acVoltageV?: number;
  maxDcVoltageV: number;
  /** Entradas FV con seguimiento MPPT. Vacío = inversor-cargador sin entrada FV. */
  mppts: Mppt[];
  /** Potencia FV máxima admitida [W], si la ficha la indica. */
  maxPvPowerW?: number;
  efficiency: number;
  /** Voltaje de batería (inversores aislados/híbridos) [V]. */
  batteryVoltageV?: number;
  maxChargeCurrentA?: number;
  zeroExport?: boolean;
  altitudeDerating?: AltitudeDerating;
  rcdType?: 'A' | 'B';
  unitCost?: number;
}

export interface Battery {
  id: string;
  brand: string;
  model: string;
  chemistry: BatteryChemistry;
  nominalVoltageV: number;
  capacityAh: number;
  maxDischargeCurrentA?: number;
  /** Corriente pico de descarga del BMS (segundos, arranque de motores) [A]. */
  peakDischargeCurrentA?: number;
  maxChargeCurrentA?: number;
  maxParallel?: number;
  /** Profundidad de descarga recomendada por el fabricante (sobrescribe el valor por defecto). */
  dod?: number;
  roundTripEfficiency?: number;
  unitCost?: number;
}

export interface ChargeController {
  id: string;
  brand: string;
  model: string;
  type: 'MPPT' | 'PWM';
  batteryVoltagesV: number[];
  maxOutputCurrentA: number;
  maxPvVoltageV: number;
  /** Corriente de cortocircuito FV máxima admitida en la entrada [A]. */
  maxPvShortCircuitCurrentA?: number;
  efficiency: number;
  unitCost?: number;
}

export interface Catalog {
  modules: PvModule[];
  inverters: Inverter[];
  batteries: Battery[];
  chargeControllers: ChargeController[];
}
