/**
 * Cliente de NASA POWER (API pública y gratuita de la NASA, datos 2001–2025).
 * - Climatología mensual: irradiación global horizontal y temperaturas.
 * - Serie diaria de temperatura mínima: para la mínima absoluta del periodo.
 * Los datos son de una celda de ~50 km (MERRA-2) o ~100 km (radiación, CERES): ver avisos.
 */

export const POWER_BASE = 'https://power.larc.nasa.gov/api/temporal';
export const CLIMATE_USER_AGENT = 'SistemaSolar-Clima/0.1 (dimensionamiento fotovoltaico)';
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'] as const;

export type JsonFetch = (url: string, init?: { headers?: Record<string, string>; signal?: AbortSignal }) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}>;

export class ClimateDataError extends Error {}

export interface PowerOptions {
  fetchFn?: JsonFetch;
  timeoutMs?: number;
}

export interface PowerClimatology {
  latitudeDeg: number;
  longitudeDeg: number;
  /** Altitud media de la celda de datos [m] (no la del sitio). */
  cellElevationM: number;
  ghiKwhM2Day: number[];
  tAvgC: number[];
  tMaxC: number[];
  /** Media mensual de las mínimas diarias [°C]. */
  tMinMeanC: number[];
  period: string;
}

function checkCoords(lat: number, lon: number): void {
  const ok = (x: unknown, lim: number) => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= lim;
  if (!ok(lat, 90) || !ok(lon, 180)) throw new ClimateDataError('Coordenadas inválidas');
}

/** La altitud de la celda es indispensable (corrección por altitud y avisos): sin ella, error. */
function cellElevation(raw: unknown): number {
  const v = typeof raw === 'number' ? raw : Number(raw);
  if (raw === undefined || raw === null || !Number.isFinite(v)) {
    throw new ClimateDataError('NASA POWER no devolvió la altitud de la celda: no se puede calcular la mínima de diseño con seguridad');
  }
  return v;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function getJson(url: string, opts: PowerOptions): Promise<any> {
  const fetchFn = opts.fetchFn ?? (globalThis.fetch as unknown as JsonFetch);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 60000);
  try {
    const res = await fetchFn(url, { headers: { 'User-Agent': CLIMATE_USER_AGENT }, signal: controller.signal });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const body = (await res.json()) as any;
    if (!res.ok) {
      const msg = Array.isArray(body?.messages) ? body.messages.join(' ') : `HTTP ${res.status}`;
      throw new ClimateDataError(`NASA POWER: ${msg}`);
    }
    return body;
  } catch (e) {
    if (e instanceof ClimateDataError) throw e;
    throw new ClimateDataError(`No se pudo consultar NASA POWER: ${(e as Error).message}`);
  } finally {
    clearTimeout(timer);
  }
}

function monthly(param: Record<string, number> | undefined, name: string): number[] {
  if (!param) throw new ClimateDataError(`NASA POWER no devolvió ${name}`);
  const out = MONTHS.map((m) => param[m]);
  if (out.some((v) => typeof v !== 'number' || !Number.isFinite(v) || v <= -999)) {
    throw new ClimateDataError(`Datos incompletos de ${name} en NASA POWER`);
  }
  return out as number[];
}

export async function fetchPowerClimatology(lat: number, lon: number, opts: PowerOptions = {}): Promise<PowerClimatology> {
  checkCoords(lat, lon);
  const url =
    `${POWER_BASE}/climatology/point?parameters=ALLSKY_SFC_SW_DWN,T2M,T2M_MAX,T2M_MIN` +
    `&community=RE&longitude=${lon}&latitude=${lat}&format=JSON`;
  const body = await getJson(url, opts);
  const p = body?.properties?.parameter ?? {};
  const coords = body?.geometry?.coordinates ?? [];
  return {
    latitudeDeg: lat,
    longitudeDeg: lon,
    cellElevationM: cellElevation(coords[2]),
    ghiKwhM2Day: monthly(p.ALLSKY_SFC_SW_DWN, 'irradiación'),
    tAvgC: monthly(p.T2M, 'temperatura media'),
    tMaxC: monthly(p.T2M_MAX, 'temperatura máxima'),
    tMinMeanC: monthly(p.T2M_MIN, 'temperatura mínima'),
    period: String(body?.header?.range ?? 'NASA POWER climatología'),
  };
}

export interface PowerDailyMin {
  /** Mínima absoluta de las mínimas diarias del periodo [°C]. */
  absMinC: number;
  days: number;
  cellElevationM: number;
}

/** Mínima absoluta diaria 2001–2025 (una sola consulta de ~9 000 días). */
export async function fetchPowerAbsoluteMin(
  lat: number,
  lon: number,
  opts: PowerOptions & { startYear?: number; endYear?: number } = {},
): Promise<PowerDailyMin> {
  checkCoords(lat, lon);
  const start = opts.startYear ?? 2001;
  const end = opts.endYear ?? 2025;
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1981 || end < start) {
    throw new ClimateDataError('Periodo de años inválido');
  }
  const url =
    `${POWER_BASE}/daily/point?parameters=T2M_MIN&community=RE&longitude=${lon}&latitude=${lat}` +
    `&start=${start}0101&end=${end}1231&format=JSON`;
  const body = await getJson(url, opts);
  const series: Record<string, number> = body?.properties?.parameter?.T2M_MIN ?? {};
  const values = Object.values(series).filter((v) => typeof v === 'number' && v > -999);
  // Una serie recortada daría una mínima más cálida: se exige ≥ 90 % de los días del periodo.
  const expected = Math.round((end - start + 1) * 365.25);
  if (values.length < expected * 0.9) {
    throw new ClimateDataError(
      `Serie diaria de temperatura insuficiente en NASA POWER (${values.length} de ${expected} días)`,
    );
  }
  return {
    absMinC: values.reduce((a, b) => Math.min(a, b), Infinity),
    days: values.length,
    cellElevationM: cellElevation(body?.geometry?.coordinates?.[2]),
  };
}
