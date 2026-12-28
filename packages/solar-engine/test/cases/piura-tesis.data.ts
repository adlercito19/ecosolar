/**
 * Caso real publicado: vivienda unifamiliar en Piura (lat 5°11'50"S), sistema con baterías.
 * Fuente: tesis UDEP (Antón Bayona, 2023), pirhua.udep.edu.pe.
 * Datos literales de la tesis salvo donde se indica [SUPUESTO] o [FICHA].
 */
import type { Battery, ChargeController, Inverter, Load, PvModule } from '../../src';

/** Tabla 17. [SUPUESTO] coeficientes de temperatura, NOCT y fusible máx.: típicos de módulos mono 550 W. */
export const ECOGREEN_550: PvModule = {
  id: 'ecogreen-550', brand: 'Eco Green', model: 'Mono 550W',
  pmaxW: 550, vocV: 49.68, iscA: 14.01, vmpV: 40.98, impA: 13.42,
  tempCoeffPmaxPct: -0.35, tempCoeffVocPct: -0.27, noctC: 45,
  areaM2: 2.58, maxSystemVoltageV: 1500, maxSeriesFuseA: 25,
};

/** Tabla 21 + [FICHA] Victron: Isc FV máx 70 A (150/85) y 50 A (150/60). */
export const SMARTSOLAR_150_85: ChargeController = {
  id: 'smartsolar-150-85', brand: 'Victron', model: 'SmartSolar MPPT 150/85',
  type: 'MPPT', batteryVoltagesV: [12, 24, 48], maxOutputCurrentA: 85, maxPvVoltageV: 150,
  maxPvShortCircuitCurrentA: 70, efficiency: 0.98,
};
export const SMARTSOLAR_150_60: ChargeController = {
  ...SMARTSOLAR_150_85, id: 'smartsolar-150-60', model: 'SmartSolar MPPT 150/60',
  maxOutputCurrentA: 60, maxPvShortCircuitCurrentA: 50,
};

/** Tabla 22. 3000 VA → [FICHA] Victron 2400 W continuos a 25 °C (2200 W a 40 °C según la tesis). */
export const PHOENIX_48_3000: Inverter = {
  id: 'phoenix-smart-48-3000', brand: 'Victron', model: 'Phoenix Smart 48/3000',
  type: 'OFF_GRID', acRatedPowerW: 2400, acPeakPowerW: 6000, phases: 1, acVoltageV: 230,
  maxDcVoltageV: 0, mppts: [], efficiency: 0.95, batteryVoltageV: 48,
};
/** Tabla 22: 2000 VA, 1600 W. */
export const PHOENIX_48_2000: Inverter = {
  ...PHOENIX_48_3000, id: 'phoenix-smart-48-2000', model: 'Phoenix Smart 48/2000',
  acRatedPowerW: 1600, acPeakPowerW: 4000, efficiency: 0.94,
};

/** Tabla 20: Tensite GEL12-300, DoD 50 % (la tesis usa PDmax = 50 %). */
export const GEL_12_300: Battery = {
  id: 'tensite-gel12-300', brand: 'Tensite', model: 'GEL12-300', chemistry: 'GEL',
  nominalVoltageV: 12, capacityAh: 300, dod: 0.5,
};

/**
 * Tablas 12 y 13. La tesis calcula energía = P·cantidad·F.D.·F.S.(0,6)·horas, así que cada
 * carga se ingresa con su potencia ya afectada por F.D. y F.S. y con su fracción nocturna exacta.
 */
type Row = [name: string, mdW: number, dayWh: number, nightWh: number];
const toLoads = (rows: Row[]): Load[] =>
  rows.map(([name, md, day, night]) => {
    const p = md * 0.6;
    return {
      name, quantity: 1, powerW: p, hoursPerDay: (day + night) / p, daysPerWeek: 7, kind: 'AC',
      schedule: 'BOTH', nightShare: night / (day + night), surgeFactor: 1, critical: false,
    } satisfies Load;
  });

export const PIURA_P1_LOADS = toLoads([
  ['Televisor', 200, 240, 240], ['Refrigeradora', 500, 2100, 5100], ['Ventilador', 72, 86.4, 86.4],
  ['Olla arrocera', 450, 135, 0], ['Plancha', 700, 420, 0], ['Microondas', 360, 108, 0],
  ['Laptop', 130, 156, 156], ['Licuadora', 225, 67.5, 0], ['Electrobomba', 373, 223.8, 0],
  ['Motor portón', 260, 39, 39], ['Bomba piscina', 119, 428.4, 0], ['Alumbrado', 792, 0, 2851.2],
]);

export const PIURA_P2_LOADS = toLoads([
  ['Televisor', 100, 60, 60], ['Refrigeradora', 500, 2100, 4350], ['Ventilador', 36, 21.6, 21.6],
  ['Olla arrocera', 450, 135, 0], ['Plancha', 700, 420, 0], ['Microondas', 360, 108, 0],
  ['Laptop', 65, 78, 78], ['Licuadora', 225, 67.5, 0], ['Electrobomba', 373, 223.8, 0],
  ['Motor portón', 260, 39, 39], ['Bomba piscina', 119, 428.4, 0], ['Alumbrado', 144, 0, 518.4],
]);

/** Tabla 8: irradiación en el plano a 15° (estación UDEP 2019); temperaturas 21–30 °C (tabla 5). */
export const PIURA_RESOURCE = {
  ghiKwhM2Day: [5.54, 4.93, 5.9, 6.15, 5.55, 5.35, 5.36, 5.81, 6.22, 6.3, 5.73, 5.86],
  poaKwhM2Day: [5.73, 5.09, 6.11, 6.36, 5.74, 5.54, 5.55, 6.01, 6.43, 6.51, 5.93, 6.06],
  tAvgC: Array(12).fill(25.5),
  tMaxC: Array(12).fill(30),
  tMinRecordC: 15, // [SUPUESTO] la tesis no da mínima histórica
  source: 'TESIS_UDEP',
};

export const PIURA_SITE = { latitudeDeg: -5.197, longitudeDeg: -80.631, altitudeM: 30, azimuthDeg: 0, tiltDeg: 15 };
/** Tabla 23: tramos 1+2 = 7 m al regulador, batería 1 m, inversor–tablero 0,5 m. */
export const PIURA_DISTANCES = { pvToInverterM: 7, inverterToBoardM: 0.5, batteryToInverterM: 1 };
