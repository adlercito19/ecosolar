/**
 * Catálogo de REFERENCIA: equipos GENÉRICOS con valores típicos de ficha técnica (no son marcas
 * ni productos reales). Sirve para diseños preliminares mientras el catálogo comercial de la
 * empresa no tiene fichas completas (p. ej. inversores), y para las pruebas del motor.
 * Nunca usar sus precios para cotizar.
 */
import type { Battery, Catalog, ChargeController, Inverter, PvModule } from './types';

export const MODULE_550: PvModule = {
  id: 'mod-550',
  brand: 'Genérico',
  model: 'Mono 550W',
  pmaxW: 550,
  vocV: 49.5,
  iscA: 13.9,
  vmpV: 41.5,
  impA: 13.26,
  tempCoeffPmaxPct: -0.35,
  tempCoeffVocPct: -0.27,
  noctC: 45,
  areaM2: 2.58,
  maxSystemVoltageV: 1500,
  maxSeriesFuseA: 25,
  unitCost: 105,
};

export const MODULE_450: PvModule = {
  id: 'mod-450',
  brand: 'Genérico',
  model: 'Mono 450W',
  pmaxW: 450,
  vocV: 41.2,
  iscA: 13.8,
  vmpV: 34.5,
  impA: 13.05,
  tempCoeffPmaxPct: -0.34,
  tempCoeffVocPct: -0.26,
  noctC: 44,
  areaM2: 2.1,
  maxSystemVoltageV: 1500,
  maxSeriesFuseA: 25,
  unitCost: 90,
};

export const GRID_INV_3K: Inverter = {
  id: 'inv-grid-3k',
  brand: 'Genérico',
  model: 'Red 3 kW mono',
  type: 'ON_GRID',
  acRatedPowerW: 3000,
  phases: 1,
  acVoltageV: 220,
  rcdType: 'A',
  maxDcVoltageV: 600,
  mppts: [
    { vMinV: 80, vMaxV: 550, maxInputCurrentA: 16, maxShortCircuitCurrentA: 20, maxStrings: 1 },
    { vMinV: 80, vMaxV: 550, maxInputCurrentA: 16, maxShortCircuitCurrentA: 20, maxStrings: 1 },
  ],
  efficiency: 0.97,
  zeroExport: true,
  unitCost: 650,
};

export const GRID_INV_5K: Inverter = {
  ...GRID_INV_3K,
  id: 'inv-grid-5k',
  model: 'Red 5 kW mono',
  acRatedPowerW: 5000,
  unitCost: 900,
};

export const GRID_INV_10K_TRI: Inverter = {
  ...GRID_INV_3K,
  id: 'inv-grid-10k-tri',
  model: 'Red 10 kW tri',
  acRatedPowerW: 10000,
  phases: 3,
  acVoltageV: 380,
  maxDcVoltageV: 1100,
  mppts: [
    { vMinV: 160, vMaxV: 1000, maxInputCurrentA: 26, maxShortCircuitCurrentA: 32, maxStrings: 2 },
    { vMinV: 160, vMaxV: 1000, maxInputCurrentA: 26, maxShortCircuitCurrentA: 32, maxStrings: 2 },
  ],
  unitCost: 1500,
};

export const HYBRID_INV_5K: Inverter = {
  id: 'inv-hyb-5k',
  brand: 'Genérico',
  model: 'Híbrido 5 kW 48V',
  type: 'HYBRID',
  acRatedPowerW: 5000,
  acPeakPowerW: 10000,
  phases: 1,
  acVoltageV: 230,
  maxDcVoltageV: 500,
  mppts: [
    { vMinV: 125, vMaxV: 425, maxInputCurrentA: 16, maxShortCircuitCurrentA: 22, maxStrings: 1 },
    { vMinV: 125, vMaxV: 425, maxInputCurrentA: 16, maxShortCircuitCurrentA: 22, maxStrings: 1 },
  ],
  efficiency: 0.96,
  batteryVoltageV: 48,
  maxChargeCurrentA: 100,
  zeroExport: true,
  unitCost: 1300,
};

export const OFFGRID_AIO_3K: Inverter = {
  id: 'inv-aio-3k',
  brand: 'Genérico',
  model: 'Aislado todo-en-uno 3 kW 24V',
  type: 'OFF_GRID',
  acRatedPowerW: 3000,
  acPeakPowerW: 6000,
  phases: 1,
  maxDcVoltageV: 500,
  mppts: [{ vMinV: 60, vMaxV: 450, maxInputCurrentA: 18, maxShortCircuitCurrentA: 22, maxStrings: 2 }],
  maxPvPowerW: 4000,
  efficiency: 0.93,
  batteryVoltageV: 24,
  maxChargeCurrentA: 100,
  unitCost: 450,
};

/** Inversor-cargador sin entrada FV: necesita controlador externo. */
export const OFFGRID_CHARGER_1K: Inverter = {
  id: 'inv-chg-1k',
  brand: 'Genérico',
  model: 'Inversor-cargador 1 kW 24V',
  type: 'OFF_GRID',
  acRatedPowerW: 1000,
  acPeakPowerW: 2000,
  phases: 1,
  maxDcVoltageV: 0,
  mppts: [],
  efficiency: 0.92,
  batteryVoltageV: 24,
  unitCost: 250,
};

export const MPPT_40A: ChargeController = {
  id: 'cc-mppt-40',
  brand: 'Genérico',
  model: 'MPPT 150/40',
  type: 'MPPT',
  batteryVoltagesV: [12, 24],
  maxOutputCurrentA: 40,
  maxPvVoltageV: 150,
  efficiency: 0.97,
  unitCost: 180,
};

export const LFP_48_100: Battery = {
  id: 'bat-lfp-48-100',
  brand: 'Genérico',
  model: 'LFP 51,2V 100Ah',
  chemistry: 'LFP',
  nominalVoltageV: 51.2,
  capacityAh: 100,
  maxDischargeCurrentA: 100,
  maxChargeCurrentA: 50,
  maxParallel: 8,
  dod: 0.9,
  unitCost: 900,
};

export const LFP_24_200: Battery = {
  id: 'bat-lfp-24-200',
  brand: 'Genérico',
  model: 'LFP 25,6V 200Ah',
  chemistry: 'LFP',
  nominalVoltageV: 25.6,
  capacityAh: 200,
  maxDischargeCurrentA: 200,
  maxChargeCurrentA: 100,
  unitCost: 1100,
};

export const AGM_12_200: Battery = {
  id: 'bat-agm-12-200',
  brand: 'Genérico',
  model: 'AGM 12V 200Ah',
  chemistry: 'AGM',
  nominalVoltageV: 12,
  capacityAh: 200,
  unitCost: 280,
};

export const REFERENCE_CATALOG: Catalog = {
  modules: [MODULE_550, MODULE_450],
  inverters: [GRID_INV_3K, GRID_INV_5K, GRID_INV_10K_TRI, HYBRID_INV_5K, OFFGRID_AIO_3K, OFFGRID_CHARGER_1K],
  batteries: [LFP_48_100, LFP_24_200, AGM_12_200],
  chargeControllers: [MPPT_40A],
};

