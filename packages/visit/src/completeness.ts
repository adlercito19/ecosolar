/**
 * ¿Qué falta en la visita para poder calcular? Campos ★ de docs/01-dimensionamiento.md §2,
 * según el tipo de sistema. Lo obligatorio bloquea el cálculo; lo recomendado solo avisa.
 */
import { suggestZone } from '@sistema-solar/climate';
import { isRemote, remoteAssumptionWarnings, remoteLocationKnown } from './remote';
import type { Visit } from './schema';

export interface MissingField {
  /** Ruta del campo en la visita (para resaltarlo en el formulario). */
  field: string;
  label: string;
}

export interface Completeness {
  /** Se puede calcular. */
  complete: boolean;
  missing: MissingField[];
  /** Recomendado pero no bloquea (se asume un valor por defecto). */
  warnings: string[];
  /** Avance del formulario (0..1), para mostrarlo en campo. */
  progress: number;
}

export function checkVisitCompleteness(v: Visit): Completeness {
  const missing: MissingField[] = [];
  const warnings: string[] = [];
  let required = 0;
  const need = (ok: boolean, field: string, label: string) => {
    required++;
    if (!ok) missing.push({ field, label });
  };
  const has = (x: unknown) => x !== undefined && x !== null && x !== '';

  // ── Cliente y ubicación ──
  need(v.client.name.trim().length > 0, 'client.name', 'Nombre o razón social del cliente');
  const remote = isRemote(v);
  if (remote) {
    // Cotización remota: basta la ciudad (o coordenadas y altitud); lo demás se asume y se avisa.
    need(remoteLocationKnown(v), 'location.cityKey', 'Ciudad del cliente');
    warnings.push(...remoteAssumptionWarnings(v));
  } else {
    need(has(v.location.latitudeDeg) && has(v.location.longitudeDeg), 'location', 'Ubicación GPS');
    need(has(v.location.altitudeM), 'location.altitudeM', 'Altitud (m s. n. m.)');
  }
  // Altitud ≤ 0 al este del pie de los Andes es imposible en Perú: es un GPS sin altitud.
  if (has(v.location.altitudeM) && v.location.altitudeM! <= 0 && has(v.location.latitudeDeg) && has(v.location.longitudeDeg)) {
    if (suggestZone(v.location.latitudeDeg!, v.location.longitudeDeg!, 0) === 'SELVA') {
      missing.push({ field: 'location.altitudeM', label: 'Altitud: 0 m no es posible fuera de la costa (el GPS no dio la altitud)' });
    } else {
      warnings.push('Altitud 0 m: confirma que no es un dato faltante del GPS.');
    }
  }

  // ── Instalación ──
  if (!remote) {
    need(has(v.installation.mounting), 'installation.mounting', 'Tipo de montaje');
    need(has(v.installation.availableAreaM2), 'installation.availableAreaM2', 'Área útil disponible (m²)');
    need(has(v.installation.distances.pvToInverterM), 'installation.distances.pvToInverterM', 'Distancia paneles → inversor');
    need(has(v.installation.distances.inverterToBoardM), 'installation.distances.inverterToBoardM', 'Distancia inversor → tablero');
    if (!has(v.installation.shadingLossPct)) warnings.push('Sin dato de sombras: se asume que no hay (0 %).');
    if (!has(v.installation.azimuthDeg)) warnings.push('Sin azimut: se asume orientación al norte.');
  }
  if ((v.installation.mounting === 'CALAMINA' || v.installation.mounting === 'TEJA') && !has(v.installation.roofTiltDeg)) {
    warnings.push('Techo inclinado sin inclinación medida: los paneles van coplanares, mide el ángulo del techo.');
  }

  // ── Demanda según el tipo de sistema ──
  const bills = v.supply?.monthlyKwh ?? [];
  const loads = v.loads?.items ?? [];
  const usesBattery = v.systemType !== 'ON_GRID';
  if (v.systemType === 'ON_GRID' || v.systemType === 'HYBRID') {
    need(has(v.supply?.type), 'supply.type', 'Tipo de suministro (monofásico / trifásico)');
  }
  if (v.systemType === 'ON_GRID') {
    need(bills.some((b) => b > 0) || loads.length > 0, 'supply.monthlyKwh', 'Consumo de los recibos (o inventario de cargas)');
    if (bills.length > 0 && bills.length < 12) warnings.push(`Solo ${bills.length} mes(es) de consumo: lo ideal son 12 (el recibo trae el histórico).`);
  }
  if (v.systemType === 'OFF_GRID') {
    need(loads.length > 0, 'loads.items', 'Inventario de cargas');
    need(has(v.goals.autonomyDays), 'goals.autonomyDays', 'Días de autonomía');
  }
  if (v.systemType === 'HYBRID') {
    need(loads.length > 0 || bills.some((b) => b > 0), 'loads.items', 'Inventario de cargas o consumo de los recibos');
    need(has(v.goals.backupHours), 'goals.backupHours', 'Horas de respaldo');
    if (loads.length > 0) need(loads.some((l) => l.critical), 'loads.items', 'Marcar las cargas críticas a respaldar');
    else need(has(v.supply?.peakPowerW), 'supply.peakPowerW', 'Potencia máxima simultánea de las cargas a respaldar (W)');
  }
  if (usesBattery && !remote && !has(v.installation.distances.batteryToInverterM)) {
    warnings.push('Sin distancia batería → inversor: se asumen 2 m.');
  }
  if (loads.some((l) => l.hoursPerDay === 0 || l.daysPerWeek === 0)) {
    warnings.push('Hay equipos con 0 horas o 0 días de uso: no suman consumo.');
  }

  // ── Fotos obligatorias (la cotización remota no las pide) ──
  const photo = (k: string) => v.photos.some((p) => p.kind === k);
  if (!remote) {
    need(photo('ROOF'), 'photos', 'Foto del techo / área de instalación');
    need(photo('BOARD'), 'photos', 'Foto del tablero eléctrico');
    need(photo('EQUIPMENT_SPOT'), 'photos', 'Foto del lugar de los equipos');
    if (v.systemType !== 'OFF_GRID') need(photo('METER'), 'photos', 'Foto del medidor');
  }

  return {
    complete: missing.length === 0,
    missing,
    warnings,
    progress: required === 0 ? 1 : (required - missing.length) / required,
  };
}
