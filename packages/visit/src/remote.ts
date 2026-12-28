/**
 * Cotización remota (sin visita técnica): los datos de instalación que no se conocen se
 * reemplazan por supuestos declarados. El resultado siempre es PRELIMINAR.
 */
import { cityLabel, findCity } from './cities';
import type { Visit } from './schema';

/** Supuestos por defecto cuando no se sabe nada del sitio. */
export const REMOTE_DEFAULTS = {
  mounting: 'LOSA',
  /** Sin límite práctico: no se rechazan diseños por falta de área (se verifica en sitio). */
  availableAreaM2: 10_000,
  pvToInverterM: 10,
  inverterToBoardM: 5,
  /** Solo con baterías; el motor ya asume 2 m si falta, se declara igual. */
  batteryToInverterM: 2,
} as const;

export const REMOTE_PREFIX = 'Supuesto (cotización remota): ';
export const isRemote = (v: Pick<Visit, 'origin'>): boolean => v.origin === 'REMOTA';

/** ¿Hay ubicación suficiente (ciudad elegida o coordenadas y altitud)? */
export function remoteLocationKnown(v: Visit): boolean {
  const l = v.location;
  if (findCity(l.cityKey)) return true;
  return l.latitudeDeg !== undefined && l.longitudeDeg !== undefined && l.altitudeM !== undefined;
}

/**
 * Visita "efectiva" para calcular: completa lo que falta con la ciudad y los supuestos.
 * Lo que el usuario sí indicó se respeta. No modifica la visita recibida.
 */
export function applyRemoteAssumptions(v: Visit): Visit {
  if (!isRemote(v)) return v;
  const city = findCity(v.location.cityKey);
  const l = v.location;
  const inst = v.installation;
  return {
    ...v,
    location: {
      ...l,
      latitudeDeg: l.latitudeDeg ?? city?.latitudeDeg,
      longitudeDeg: l.longitudeDeg ?? city?.longitudeDeg,
      altitudeM: l.altitudeM ?? city?.altitudeM,
      department: l.department ?? city?.department,
    },
    installation: {
      ...inst,
      mounting: inst.mounting ?? REMOTE_DEFAULTS.mounting,
      availableAreaM2: inst.availableAreaM2 ?? REMOTE_DEFAULTS.availableAreaM2,
      distances: {
        ...inst.distances,
        pvToInverterM: inst.distances.pvToInverterM ?? REMOTE_DEFAULTS.pvToInverterM,
        inverterToBoardM: inst.distances.inverterToBoardM ?? REMOTE_DEFAULTS.inverterToBoardM,
      },
    },
  };
}

/** Avisos "Supuesto (cotización remota): …" de lo que no se indicó. */
export function remoteAssumptionWarnings(v: Visit): string[] {
  const out: string[] = [];
  const w = (s: string) => out.push(`${REMOTE_PREFIX}${s}`);
  const city = findCity(v.location.cityKey);
  const l = v.location;
  if (city && (l.latitudeDeg === undefined || l.longitudeDeg === undefined || l.altitudeM === undefined)) {
    w(`ubicación y altitud del centro de ${cityLabel(city)} (${city.altitudeM} m s. n. m.); el predio puede diferir.`);
  }
  if (v.installation.mounting === undefined) w('montaje en losa de concreto.');
  if (v.installation.availableAreaM2 === undefined) w('área disponible suficiente (sin límite).');
  if (v.installation.distances.pvToInverterM === undefined || v.installation.distances.inverterToBoardM === undefined) {
    w(`distancias de cable ${REMOTE_DEFAULTS.pvToInverterM} m (paneles → inversor) y ${REMOTE_DEFAULTS.inverterToBoardM} m (inversor → tablero).`);
  }
  if (v.systemType !== 'ON_GRID' && v.installation.distances.batteryToInverterM === undefined) {
    w(`distancia batería → inversor ${REMOTE_DEFAULTS.batteryToInverterM} m.`);
  }
  if (v.saleScope !== 'SUPPLY_ONLY' && l.travel === undefined) {
    w('sin traslado: no se indicó la distancia desde la base; se cobraría aparte tras la verificación.');
  }
  w('orientación, inclinación y sombras no verificadas.');
  return out;
}
