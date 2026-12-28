/**
 * Perfil de diseño según la zona del Perú: valores por defecto del sitio, revisiones y
 * recomendaciones técnicas (polvo, salinidad, calor, El Niño, tormentas eléctricas, frío).
 *
 * La zona y la distancia al mar se SUGIEREN a partir de la ubicación (línea de costa Natural
 * Earth 1:10M, precisión ~1 km): el ingeniero las confirma en la visita.
 */
import type { SolarResource } from '@sistema-solar/solar-engine';
import type { SiteLocation } from './resource';

export type ClimateZone = 'COSTA_NORTE' | 'COSTA_CENTRO_SUR' | 'SIERRA' | 'SELVA';
export type MarineExposure = 'NONE' | 'MODERATE' | 'HIGH' | 'SEVERE';

export const ZONE_LABELS: Record<ClimateZone, string> = {
  COSTA_NORTE: 'Costa norte (Tumbes a Casma)',
  COSTA_CENTRO_SUR: 'Costa centro y sur',
  SIERRA: 'Sierra (≥ 2000 m)',
  SELVA: 'Selva y valles orientales',
};

export const MARINE_LABELS: Record<MarineExposure, string> = {
  NONE: 'sin influencia marina',
  MODERATE: 'moderada (5–20 km del mar)',
  HIGH: 'alta (1–5 km del mar)',
  SEVERE: 'severa (< 1 km del mar)',
};

/**
 * Pie occidental aproximado de los Andes [lat, lon]: al oeste está la costa desértica.
 * Aproximación para SUGERIR la zona; no es un límite oficial.
 */
const ANDES_WEST_FOOT: Array<[number, number]> = [
  [-3.4, -80.3], [-5, -79.7], [-6, -79.3], [-7, -78.9], [-8, -78.4], [-10, -77.6],
  [-12, -76.8], [-14, -75.6], [-15, -74.6], [-16, -72.8], [-17, -70.6], [-18.4, -69.8],
];

export function andesWestFootLon(lat: number): number {
  const pts = ANDES_WEST_FOOT;
  if (lat >= pts[0]![0]) return pts[0]![1];
  for (let i = 1; i < pts.length; i++) {
    const [la, lo] = pts[i - 1]!;
    const [lb, lb2] = pts[i]!;
    if (lat >= lb) return lo + ((lat - la) / (lb - la)) * (lb2 - lo);
  }
  return pts[pts.length - 1]![1];
}

export function suggestZone(lat: number, lon: number, altitudeM: number): ClimateZone {
  if (altitudeM >= 2000) return 'SIERRA';
  if (lon < andesWestFootLon(lat)) return lat > -9.5 ? 'COSTA_NORTE' : 'COSTA_CENTRO_SUR';
  return 'SELVA';
}

/** Línea de costa: tramos (polilíneas) en [lon, lat]. Ver data/peru-coastline.json (Natural Earth 1:10m). */
export type Coastline = ReadonlyArray<ReadonlyArray<readonly number[]>>;

/** Distancia aproximada [km] del punto a la línea de costa (precisión ~1 km a escala 1:10M). */
export function distanceToCoastKm(lat: number, lon: number, coastline: Coastline): number | undefined {
  const kx = 111.32 * Math.cos((lat * Math.PI) / 180);
  const ky = 110.57;
  let best = Infinity;
  for (const seg of coastline) {
    for (let i = 1; i < seg.length; i++) {
      const [ax, ay] = seg[i - 1] as [number, number];
      const [bx, by] = seg[i] as [number, number];
      const px = (lon - ax) * kx, py = (lat - ay) * ky;
      const vx = (bx - ax) * kx, vy = (by - ay) * ky;
      const t = Math.max(0, Math.min(1, (px * vx + py * vy) / (vx * vx + vy * vy || 1)));
      best = Math.min(best, Math.hypot(px - t * vx, py - t * vy));
    }
  }
  return Number.isFinite(best) ? best : undefined;
}

export function marineFromDistance(km: number | undefined): MarineExposure {
  if (km === undefined) return 'NONE';
  return km <= 1 ? 'SEVERE' : km <= 5 ? 'HIGH' : km <= 20 ? 'MODERATE' : 'NONE';
}

export interface SiteProfile {
  zone: ClimateZone;
  /** true si la zona se dedujo de la ubicación (confirmar en la visita). */
  zoneSuggested: boolean;
  marine: MarineExposure;
  distanceToSeaKm?: number;
  distanceEstimated: boolean;
  hot: boolean;
  dusty: boolean;
  lightning: boolean;
  elNino: boolean;
  /** Valores por defecto para el sitio del motor. */
  siteDefaults: { dustyEnvironment: boolean; minTiltDeg: number };
  recommendations: string[];
}

/** Máxima media mensual a partir de la cual el clima se considera cálido para los paneles [°C]. */
export const HOT_TMAX_C = 29;

export function buildSiteProfile(args: {
  site: SiteLocation;
  resource: SolarResource;
  /** Zona confirmada por el ingeniero (si no, se sugiere). */
  zone?: ClimateZone;
  /** Distancia al mar medida en la visita [km] (si no, se estima del contorno). */
  distanceToSeaKm?: number;
  coastline?: Coastline;
}): SiteProfile {
  const { site, resource } = args;
  const zone = args.zone ?? suggestZone(site.latitudeDeg, site.longitudeDeg, site.altitudeM);
  const coastal = zone === 'COSTA_NORTE' || zone === 'COSTA_CENTRO_SUR';
  const estimated = args.distanceToSeaKm === undefined;
  const distanceToSeaKm =
    args.distanceToSeaKm ??
    (coastal && args.coastline ? distanceToCoastKm(site.latitudeDeg, site.longitudeDeg, args.coastline) : undefined);
  // Distancia estimada (±1–2 km): se clasifica como si estuviera 1,5 km más cerca (lado seguro).
  // Costa sin distancia conocida (ni medida ni línea de costa): se asume moderada (lado seguro).
  const unknownCoastal = coastal && distanceToSeaKm === undefined;
  const marine = unknownCoastal
    ? ('MODERATE' as MarineExposure)
    : coastal || !estimated
      ? marineFromDistance(distanceToSeaKm === undefined ? undefined : estimated ? Math.max(0, distanceToSeaKm - 1.5) : distanceToSeaKm)
      : 'NONE';
  const hot = Math.max(...resource.tMaxC) >= HOT_TMAX_C;
  const dusty = coastal;
  const lightning = zone === 'SELVA' || zone === 'SIERRA';
  const elNino = zone === 'COSTA_NORTE';
  const rec: string[] = [];
  if (unknownCoastal) {
    rec.push('Distancia al mar desconocida: se asume influencia marina moderada. Mídela en la visita para afinar los materiales.');
  }

  if (hot) {
    rec.push(
      'Clima cálido: preferir paneles con coeficiente de potencia ≥ −0,32 %/°C (TOPCon o HJT), dejar ≥ 10 cm de ventilación bajo los paneles e instalar el inversor a la sombra y ventilado (pierde potencia con calor).',
    );
  }
  if (dusty) {
    rec.push(
      'Costa desértica: se aplica 5 % de pérdida por suciedad. Casi no llueve, así que nada limpia los paneles: programar limpieza cada 1–2 meses (servicio de mantenimiento) y prever acceso seguro y agua.',
    );
  }
  if (marine === 'SEVERE' || marine === 'HIGH') {
    rec.push(
      `Salinidad ${MARINE_LABELS[marine]}: estructura de aluminio anodizado (≥ 20 µm) o acero con galvanizado más pintura, pernería de acero inoxidable AISI 316, paneles certificados IEC 61701 (niebla salina), tableros IP65 de policarbonato o acero inoxidable y conectores MC4 originales sellados.`,
    );
  } else if (marine === 'MODERATE') {
    rec.push(
      'Influencia marina moderada: aluminio anodizado y pernería de acero inoxidable (AISI 304 como mínimo); evitar acero galvanizado sin protección adicional.',
    );
  }
  if (elNino) {
    rec.push(
      'Zona de El Niño (lluvias e inundaciones como en 2017 y 2023): anclaje sellado e impermeabilizado en techos, equipos y tableros por encima del nivel de inundación, drenaje en estructuras a nivel de suelo. En años de Niño la producción baja en los meses lluviosos.',
    );
  }
  if (lightning) {
    rec.push(
      'Zona de tormentas eléctricas: protectores de sobretensión tipo 2 en DC y AC (tipo 1+2 si hay pararrayos o acometida aérea), puesta a tierra equipotencial de estructura, marcos y equipos según el CNE-Utilización [VERIFICAR valor de resistencia exigido].',
    );
  }
  if (zone === 'SELVA') {
    rec.push(
      'Selva: humedad y lluvias intensas: tableros IP65, inclinación ≥ 15° para escurrir agua y hojas, control de vegetación y sombras que crecen rápido; en sistemas aislados, el peor mes suele ser de lluvias.',
    );
  }
  if (zone === 'SIERRA') {
    rec.push(
      'Sierra: Voc alto por frío (la mínima de diseño ya lo considera), radiación UV intensa (cables y conectores con protección UV) y granizo: preferir vidrio de 3,2 mm o paneles ensayados contra granizo.',
    );
  }

  return {
    zone,
    zoneSuggested: args.zone === undefined,
    marine,
    distanceToSeaKm: distanceToSeaKm === undefined ? undefined : Math.round(distanceToSeaKm * 10) / 10,
    distanceEstimated: estimated && distanceToSeaKm !== undefined,
    hot,
    dusty,
    lightning,
    elNino,
    siteDefaults: { dustyEnvironment: dusty, minTiltDeg: zone === 'SELVA' ? 15 : 10 },
    recommendations: rec,
  };
}

/** Número con coma decimal. */
const es = (x: number) => String(x).replace('.', ',');

/** Revisa el panel elegido contra el perfil de la zona. Devuelve avisos. */
export function profileModuleChecks(
  profile: SiteProfile,
  module: { brand?: string; model?: string; tempCoeffPmaxPct: number },
): string[] {
  const out: string[] = [];
  const name = [module.brand, module.model].filter(Boolean).join(' ') || 'El panel';
  if (profile.hot && module.tempCoeffPmaxPct < -0.32) {
    out.push(
      `${name} pierde ${es(Math.abs(module.tempCoeffPmaxPct))} %/°C: en esta zona cálida un panel TOPCon/HJT (≈ −0,29 %/°C) produciría ~${es(Math.round((Math.abs(module.tempCoeffPmaxPct) - 0.29) * 40 * 10) / 10)} % más en las horas de calor.`,
    );
  }
  if (profile.marine === 'HIGH' || profile.marine === 'SEVERE') {
    out.push(`Confirma que ${name} tiene certificación IEC 61701 (niebla salina) para instalarlo cerca del mar.`);
  }
  return out;
}
