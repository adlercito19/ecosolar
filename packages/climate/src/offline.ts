/**
 * Recurso solar SIN internet: tabla precargada de Perú (rejilla de 0,5° descargada de
 * NASA POWER, desplazada 0,25°).
 *
 * - Irradiación: punto MÁS CERCANO (misma celda de 1° que usaría la consulta en línea; promediar
 *   celdas mezclaría, por ejemplo, la costa con neblina de Lima con la sierra soleada).
 * - Temperatura media y máxima: distancia inversa entre los vecinos.
 * - Mínima de diseño: se calcula con cada vecino y se toma la MÁS FRÍA.
 */
import { ClimateDataError } from './power';
import { altitudeWarning, designMinTemperature, type MinTempPolicy, type ResourceResult, type SiteLocation } from './resource';

export interface GridPoint {
  lat: number;
  lon: number;
  /** Altitud de la celda de datos [m]. */
  elev: number;
  absMinC: number;
  ghi: number[];
  tAvg: number[];
  tMax: number[];
}

/** Formato compacto en disco: [lat, lon, elev, absMin, ghi×12, tAvg×12, tMax×12]. */
export type PackedPoint = number[];

export interface OfflineTableFile {
  source: string;
  generatedOn: string;
  resolutionDeg: number;
  points: PackedPoint[];
}

export function packPoint(p: GridPoint): PackedPoint {
  const r = (x: number) => Math.round(x * 100) / 100;
  return [p.lat, p.lon, Math.round(p.elev), r(p.absMinC), ...p.ghi.map(r), ...p.tAvg.map(r), ...p.tMax.map(r)];
}

export function unpackPoint(a: PackedPoint): GridPoint {
  if (a.length !== 40) throw new ClimateDataError('Punto de la tabla offline con formato inválido');
  return {
    lat: a[0]!, lon: a[1]!, elev: a[2]!, absMinC: a[3]!,
    ghi: a.slice(4, 16), tAvg: a.slice(16, 28), tMax: a.slice(28, 40),
  };
}

/** Punto dentro de polígono (ray casting). Polígono en [lon, lat]. */
export function pointInPolygon(lon: number, lat: number, poly: ReadonlyArray<readonly number[]>): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i] as [number, number];
    const [xj, yj] = poly[j] as [number, number];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/**
 * Rejilla sobre el país, con un margen en la frontera para poder interpolar en los bordes.
 * Desplazada `offsetDeg` (0,25°) para que ningún punto caiga en el borde de las celdas de 1°
 * de la radiación de NASA POWER (bordes en grados enteros): así cada punto pertenece a una
 * sola celda y el vecino más cercano reproduce exactamente la consulta en línea.
 */
export function gridPointsInside(
  poly: ReadonlyArray<readonly number[]>,
  stepDeg = 0.5,
  bufferDeg = 0.35,
  offsetDeg = 0.25,
): Array<{ lat: number; lon: number }> {
  const lons = poly.map((p) => p[0]!);
  const lats = poly.map((p) => p[1]!);
  const start = (x: number) => Math.floor((x - offsetDeg) / stepDeg) * stepDeg + offsetDeg;
  const out: Array<{ lat: number; lon: number }> = [];
  const offs = [0, -bufferDeg, bufferDeg];
  for (let lat = start(Math.min(...lats)); lat <= Math.max(...lats) + stepDeg; lat += stepDeg) {
    for (let lon = start(Math.min(...lons)); lon <= Math.max(...lons) + stepDeg; lon += stepDeg) {
      if (offs.some((dx) => offs.some((dy) => pointInPolygon(lon + dx, lat + dy, poly)))) {
        out.push({ lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100 });
      }
    }
  }
  return out;
}

export class OfflineTable {
  readonly points: GridPoint[];
  constructor(
    file: OfflineTableFile,
    readonly resolutionDeg = file.resolutionDeg,
  ) {
    this.points = file.points.map(unpackPoint);
  }

  /** Vecinos dentro de 1,5 celdas, del más cercano al más lejano (máximo 4). */
  neighbors(lat: number, lon: number): Array<{ p: GridPoint; d: number }> {
    const maxD = this.resolutionDeg * 1.5;
    return this.points
      .map((p) => ({ p, d: Math.hypot(p.lat - lat, (p.lon - lon) * Math.cos((lat * Math.PI) / 180)) }))
      .filter((x) => x.d <= maxD)
      .sort((a, b) => a.d - b.d)
      .slice(0, 4);
  }

  lookup(site: SiteLocation, opts: { policy?: MinTempPolicy; stationRecordC?: number } = {}): ResourceResult {
    for (const v of [site.latitudeDeg, site.longitudeDeg, site.altitudeM]) {
      if (typeof v !== 'number' || !Number.isFinite(v)) throw new ClimateDataError('Ubicación o altitud del sitio inválida');
    }
    const nb = this.neighbors(site.latitudeDeg, site.longitudeDeg);
    if (!nb.length) {
      throw new ClimateDataError('El sitio está fuera de la tabla de Perú: usa los datos en línea (NASA POWER).');
    }
    const exact = nb[0]!.d < 1e-6;
    const w = exact ? nb.map((_, i) => (i === 0 ? 1 : 0)) : nb.map((x) => 1 / (x.d * x.d));
    const sw = w.reduce((a, b) => a + b, 0);
    const avg = (f: (p: GridPoint) => number) => nb.reduce((a, x, i) => a + f(x.p) * w[i]!, 0) / sw;
    const monthly = (f: (p: GridPoint) => number[]) =>
      Array.from({ length: 12 }, (_, m) => Math.round(avg((p) => f(p)[m]!) * 100) / 100);

    // Mínima de diseño: la más fría entre los vecinos (cada uno con su propia altitud de celda).
    const mins = nb.map((x) =>
      designMinTemperature({
        absMinC: x.p.absMinC,
        cellElevationM: x.p.elev,
        siteAltitudeM: site.altitudeM,
        policy: opts.policy,
        stationRecordC: opts.stationRecordC,
      }),
    );
    const minTemp = mins.reduce((a, b) => (b.valueC < a.valueC ? b : a));
    const cellElevationM = Math.round(avg((p) => p.elev));
    const nearestKm = Math.round(nb[0]!.d * 111);
    const warnings = [
      `Datos de la tabla precargada (sin internet; punto más cercano a ~${nearestKm} km): confirma con NASA POWER al recuperar señal.`,
    ];
    const aw = altitudeWarning(site.altitudeM, cellElevationM);
    if (aw) warnings.push(aw);
    return {
      resource: {
        ghiKwhM2Day: [...nb[0]!.p.ghi],
        tAvgC: monthly((p) => p.tAvg),
        tMaxC: monthly((p) => p.tMax),
        tMinRecordC: minTemp.valueC,
        source: 'OFFLINE_TABLE',
      },
      warnings,
      minTemp,
      cellElevationM,
    };
  }
}
