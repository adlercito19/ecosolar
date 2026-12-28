/**
 * Caso real publicado: vivienda aislada en Cabanilla-Lampa, Puno (3873 m s. n. m.).
 * Fuente: tesis UNAJ (Pari Centeno, 2024), repositorio.unaj.edu.pe.
 * Datos tomados literalmente de la tesis salvo donde se indica.
 */
import type { Battery, ChargeController, Inverter, Load, PvModule } from '../../src';

/** Jinko JKM410M-54HL4. Isc y Voc coinciden con los valores corregidos de la tesis
 *  (14,07 = 13,95·1,0085; 41,31 = 37,13·1,1124). Resto: ficha pública del fabricante. */
export const JINKO_410: PvModule = {
  id: 'jkm410m-54hl4', brand: 'Jinko Solar', model: 'JKM410M-54HL4',
  pmaxW: 410, vocV: 37.13, iscA: 13.95, vmpV: 31.21, impA: 13.14,
  tempCoeffPmaxPct: -0.35, tempCoeffVocPct: -0.28, noctC: 45,
  areaM2: 1.95, maxSystemVoltageV: 1500, maxSeriesFuseA: 25,
};

/** Victron Phoenix 24/800 según la tabla 6 de la tesis: 650 W continuos a 25 °C, pico 1500 W, η 92 %. */
export const PHOENIX_24_800: Inverter = {
  id: 'phoenix-24-800', brand: 'Victron', model: 'Phoenix 24/800',
  type: 'OFF_GRID', acRatedPowerW: 650, acPeakPowerW: 1500, phases: 1, acVoltageV: 230,
  maxDcVoltageV: 0, mppts: [], efficiency: 0.92, batteryVoltageV: 24,
};

/** Victron BlueSolar MPPT 100/20 (tesis: 20 A, rendimiento 92 %). */
export const BLUESOLAR_100_20: ChargeController = {
  id: 'bluesolar-100-20', brand: 'Victron', model: 'BlueSolar MPPT 100/20',
  type: 'MPPT', batteryVoltagesV: [12, 24], maxOutputCurrentA: 20, maxPvVoltageV: 100, efficiency: 0.92,
};

/** NVS G12-150, AGM 12 V 150 Ah, DoD 60 % (tesis). */
export const NVS_150: Battery = {
  id: 'nvs-g12-150', brand: 'NVS', model: 'G12-150', chemistry: 'AGM',
  nominalVoltageV: 12, capacityAh: 150, dod: 0.6,
};

/** Tabla 3 de la tesis. Horario día/noche: supuesto nuestro (la tesis no lo indica). */
export const PUNO_LOADS: Load[] = [
  { name: 'TV', quantity: 2, powerW: 80, hoursPerDay: 3, daysPerWeek: 7, kind: 'AC', schedule: 'NIGHT', surgeFactor: 1, critical: false },
  { name: 'Modem', quantity: 1, powerW: 25, hoursPerDay: 8, daysPerWeek: 7, kind: 'AC', schedule: 'BOTH', surgeFactor: 1, critical: false },
  { name: 'Bomba 0,5 HP', quantity: 1, powerW: 375, hoursPerDay: 0.3, daysPerWeek: 7, kind: 'AC', schedule: 'DAY', surgeFactor: 3, critical: false },
  { name: 'Cargador de celular', quantity: 3, powerW: 10, hoursPerDay: 2, daysPerWeek: 7, kind: 'AC', schedule: 'BOTH', surgeFactor: 1, critical: false },
  { name: 'Radio', quantity: 1, powerW: 25, hoursPerDay: 3, daysPerWeek: 7, kind: 'AC', schedule: 'DAY', surgeFactor: 1, critical: false },
  { name: 'Equipo DVD', quantity: 2, powerW: 35, hoursPerDay: 3, daysPerWeek: 7, kind: 'AC', schedule: 'NIGHT', surgeFactor: 1, critical: false },
  { name: 'Laptop', quantity: 1, powerW: 65, hoursPerDay: 4, daysPerWeek: 7, kind: 'AC', schedule: 'DAY', surgeFactor: 1, critical: false },
  { name: 'Focos LED exterior', quantity: 3, powerW: 10, hoursPerDay: 5, daysPerWeek: 7, kind: 'AC', schedule: 'NIGHT', surgeFactor: 1, critical: false },
  { name: 'Focos LED interior', quantity: 2, powerW: 12, hoursPerDay: 3, daysPerWeek: 7, kind: 'AC', schedule: 'NIGHT', surgeFactor: 1, critical: false },
];

/** NASA POWER, climatología para lat −15,5135, lon −70,349. */
export const NASA_PUNO = {
  ghiKwhM2Day: [6.63, 6.52, 6.44, 6.05, 5.83, 5.54, 5.7, 6.32, 6.74, 7.2, 7.55, 6.99],
  tAvgC: [7.3, 7.23, 7.15, 6.31, 4.4, 3.53, 3.08, 4.1, 5.46, 6.72, 7.87, 7.67],
  tMaxC: [22.74, 21.61, 20.81, 19.87, 18.33, 16.36, 16.16, 19.33, 20.39, 20.95, 21.51, 21.03],
  tMinRecordC: -8.25,
  source: 'NASA_POWER',
};

export const PUNO_SITE = { latitudeDeg: -15.5135, longitudeDeg: -70.349, altitudeM: 3873, azimuthDeg: 0, tiltDeg: 15 };
