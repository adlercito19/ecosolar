/**
 * Mano de obra y traslado configurables por empresa: se calculan por opción según la
 * cantidad de paneles, inversores y baterías. Todos los costos son en soles SIN IGV.
 */
import { tripServices, type ServiceItem, type TripInput } from './quote';

export interface LaborRates {
  /** Costo fijo por instalación (puesta en marcha, pruebas y capacitación). */
  fixedPerInstallation: number;
  perPanel: number;
  perInverter: number;
  perBattery: number;
  /** Paneles que la cuadrilla instala por día (define los días de trabajo). */
  panelsPerDay: number;
  margin?: number;
}

export interface TripRates {
  costPerKm: number;
  /** Personas de la cuadrilla. */
  crew: number;
  /** Viático por persona y día. */
  perDiem: number;
  lodgingPerNight: number;
  /** Desde esta distancia (ida) la cuadrilla pernocta en vez de volver cada día. */
  overnightFromKm: number;
  margin?: number;
}

export interface LaborCounts {
  panels: number;
  inverters: number;
  batteries: number;
}

/** Días de trabajo de la cuadrilla: al menos 1. */
export function workDays(panels: number, rates: Pick<LaborRates, 'panelsPerDay'>): number {
  if (!(rates.panelsPerDay > 0) || !(panels > 0)) return 1;
  return Math.max(1, Math.ceil(panels / rates.panelsPerDay));
}

export function laborServices(counts: LaborCounts, rates: LaborRates): ServiceItem[] {
  const base = { section: 'LABOR' as const, ...(rates.margin !== undefined ? { margin: rates.margin } : {}) };
  const out: ServiceItem[] = [];
  const add = (description: string, quantity: number, unit: string, unitCost: number) => {
    if (quantity > 0 && unitCost > 0) out.push({ ...base, description, quantity, unit, unitCost });
  };
  add('Instalación de paneles', counts.panels, 'panel', rates.perPanel);
  add('Instalación y configuración de inversor', counts.inverters, 'und', rates.perInverter);
  add('Instalación de baterías', counts.batteries, 'und', rates.perBattery);
  add('Puesta en marcha, pruebas y capacitación', 1, 'global', rates.fixedPerInstallation);
  return out;
}

/** Parámetros de traslado para `tripServices`: pernocta solo si la distancia supera el umbral. */
export function tripFor(distanceKm: number, days: number, tollsPerRoundTrip: number | undefined, rates: TripRates): TripInput {
  const overnight = distanceKm > rates.overnightFromKm;
  return {
    distanceKm,
    costPerKm: rates.costPerKm,
    roundTrips: overnight ? 1 : days,
    people: rates.crew,
    days,
    perDiem: rates.perDiem,
    lodgingPerNight: overnight ? rates.lodgingPerNight : undefined,
    nights: overnight ? days : 0,
    tollsPerRoundTrip,
    ...(rates.margin !== undefined ? { margin: rates.margin } : {}),
  };
}

/** Servicios de traslado de una opción (vacío si no hay distancia). */
export function tripServicesFor(distanceKm: number | undefined, days: number, tolls: number | undefined, rates: TripRates): ServiceItem[] {
  if (distanceKm === undefined) return [];
  return tripServices(tripFor(distanceKm, days, tolls, rates));
}
