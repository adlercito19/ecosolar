/**
 * Recurso solar: transposición de irradiación horizontal mensual al plano de los paneles.
 *
 * Método (Duffie & Beckman, "Solar Engineering of Thermal Processes"):
 *  - Día medio de cada mes (Klein).
 *  - Fracción difusa mensual con la correlación de Erbs et al.
 *  - Modelo isotrópico (Liu-Jordan) para difusa y reflejada.
 *  - Factor geométrico Rb integrado numéricamente sobre el día → vale para cualquier azimut.
 */
import type { Monthly, Site, SolarResource } from './types';

export const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;
/** Día del año representativo de cada mes (Klein, 1977). */
const MEAN_DAY = [17, 47, 75, 105, 135, 162, 198, 228, 258, 288, 318, 344] as const;
const SOLAR_CONSTANT_WM2 = 1367;
const DEG = Math.PI / 180;

export function declinationDeg(dayOfYear: number): number {
  return 23.45 * Math.sin(DEG * ((360 * (284 + dayOfYear)) / 365));
}

/** Ángulo horario de puesta de sol [grados]. */
export function sunsetHourAngleDeg(latitudeDeg: number, declDeg: number): number {
  const x = -Math.tan(latitudeDeg * DEG) * Math.tan(declDeg * DEG);
  return Math.acos(Math.min(1, Math.max(-1, x))) / DEG;
}

/** Irradiación extraterrestre diaria sobre superficie horizontal [kWh/m²·día]. */
export function extraterrestrialDailyKwhM2(latitudeDeg: number, dayOfYear: number): number {
  const decl = declinationDeg(dayOfYear);
  const ws = sunsetHourAngleDeg(latitudeDeg, decl);
  const phi = latitudeDeg * DEG;
  const d = decl * DEG;
  const hJ =
    ((24 * 3600 * SOLAR_CONSTANT_WM2) / Math.PI) *
    (1 + 0.033 * Math.cos(DEG * ((360 * dayOfYear) / 365))) *
    (Math.cos(phi) * Math.cos(d) * Math.sin(ws * DEG) + ws * DEG * Math.sin(phi) * Math.sin(d));
  return hJ / 3.6e6;
}

/** Fracción difusa mensual (Erbs et al., 1982). */
export function diffuseFractionMonthly(kt: number, sunsetDeg: number): number {
  const k = Math.min(0.8, Math.max(0.3, kt));
  if (sunsetDeg <= 81.4) return 1.391 - 3.56 * k + 4.189 * k ** 2 - 2.137 * k ** 3;
  return 1.311 - 3.022 * k + 3.427 * k ** 2 - 1.821 * k ** 3;
}

/**
 * Rb medio diario = ∫cosθ dω / ∫cosθz dω, integrando solo con sol sobre el horizonte
 * y sobre la cara frontal del panel.
 * @param surfaceAzimuthDeg azimut de brújula (0 = N, 90 = E, 180 = S, 270 = O)
 */
export function beamRatioDaily(
  latitudeDeg: number,
  declDeg: number,
  tiltDeg: number,
  surfaceAzimuthDeg: number,
): number {
  const phi = latitudeDeg * DEG;
  const d = declDeg * DEG;
  const b = tiltDeg * DEG;
  // Convención Duffie-Beckman: 0 = sur, oeste positivo, este negativo.
  const g = (surfaceAzimuthDeg - 180) * DEG;
  const ws = sunsetHourAngleDeg(latitudeDeg, declDeg);
  const steps = 720;
  const dw = (2 * ws) / steps;
  let num = 0;
  let den = 0;
  for (let i = 0; i < steps; i++) {
    const w = (-ws + (i + 0.5) * dw) * DEG;
    const cosZ = Math.cos(phi) * Math.cos(d) * Math.cos(w) + Math.sin(phi) * Math.sin(d);
    if (cosZ <= 0) continue;
    const cosT =
      Math.sin(d) * Math.sin(phi) * Math.cos(b) -
      Math.sin(d) * Math.cos(phi) * Math.sin(b) * Math.cos(g) +
      Math.cos(d) * Math.cos(phi) * Math.cos(b) * Math.cos(w) +
      Math.cos(d) * Math.sin(phi) * Math.sin(b) * Math.cos(g) * Math.cos(w) +
      Math.cos(d) * Math.sin(b) * Math.sin(g) * Math.sin(w);
    den += cosZ;
    num += Math.max(0, cosT);
  }
  return den > 0 ? num / den : 0;
}

export interface SolarSummary {
  /** Irradiación en el plano de los paneles = HSP por mes [h/día]. */
  hspMonthly: number[];
  /** Promedio anual ponderado por días. */
  hspAnnual: number;
  hspWorst: number;
  /** Índice (0 = enero) del peor mes. */
  worstMonth: number;
  method: 'PROVIDED' | 'TRANSPOSITION';
  source: string;
}

export function transposeMonthly(
  ghi: Monthly,
  latitudeDeg: number,
  tiltDeg: number,
  azimuthDeg: number,
  albedo: number,
): number[] {
  const b = tiltDeg * DEG;
  return ghi.map((h, m) => {
    const n = MEAN_DAY[m]!;
    const decl = declinationDeg(n);
    const h0 = extraterrestrialDailyKwhM2(latitudeDeg, n);
    const kt = h0 > 0 ? h / h0 : 0;
    const ws = sunsetHourAngleDeg(latitudeDeg, decl);
    const fd = diffuseFractionMonthly(kt, ws);
    const rb = beamRatioDaily(latitudeDeg, decl, tiltDeg, azimuthDeg);
    const beam = h * (1 - fd) * rb;
    const diffuse = h * fd * ((1 + Math.cos(b)) / 2);
    const reflected = h * albedo * ((1 - Math.cos(b)) / 2);
    return beam + diffuse + reflected;
  });
}

export function summarizeSolar(site: Site, resource: SolarResource, albedo: number): SolarSummary {
  const provided = resource.poaKwhM2Day;
  const hsp = provided
    ? [...provided]
    : transposeMonthly(resource.ghiKwhM2Day, site.latitudeDeg, site.tiltDeg, site.azimuthDeg, albedo);
  const totalDays = DAYS_IN_MONTH.reduce<number>((a, b) => a + b, 0);
  const annual = hsp.reduce((acc, v, i) => acc + v * DAYS_IN_MONTH[i]!, 0) / totalDays;
  let worst = 0;
  hsp.forEach((v, i) => {
    if (v < hsp[worst]!) worst = i;
  });
  return {
    hspMonthly: hsp,
    hspAnnual: annual,
    hspWorst: hsp[worst]!,
    worstMonth: worst,
    method: provided ? 'PROVIDED' : 'TRANSPOSITION',
    source: resource.source,
  };
}

/**
 * Inclinación de referencia rápida (máximo anual ≈ |latitud|) con mínimo de autolimpieza.
 * Para diseño usar `optimalTiltDeg`, que evalúa el clima real del sitio.
 */
export function recommendedTiltDeg(latitudeDeg: number, minTiltDeg = 10): number {
  return Math.max(minTiltDeg, Math.round(Math.abs(latitudeDeg)));
}

/**
 * Inclinación óptima evaluando la transposición mes a mes.
 *  - 'ANNUAL': maximiza la irradiación anual (sistemas a red).
 *  - 'WORST_MONTH': maximiza el peor mes (aislados, bombeo). En sierra y selva el peor
 *    mes suele ser de lluvias (verano), no el invierno, así que no se usa una regla fija.
 */
export function optimalTiltDeg(
  ghi: Monthly,
  latitudeDeg: number,
  azimuthDeg: number,
  albedo: number,
  criterion: 'ANNUAL' | 'WORST_MONTH',
  minTiltDeg = 10,
  maxTiltDeg = 45,
): number {
  let bestTilt = minTiltDeg;
  let bestValue = Number.NEGATIVE_INFINITY;
  for (let tilt = minTiltDeg; tilt <= maxTiltDeg; tilt++) {
    const poa = transposeMonthly(ghi, latitudeDeg, tilt, azimuthDeg, albedo);
    const value =
      criterion === 'ANNUAL'
        ? poa.reduce((acc, v, i) => acc + v * DAYS_IN_MONTH[i]!, 0)
        : Math.min(...poa);
    if (value > bestValue + 1e-9) {
      bestValue = value;
      bestTilt = tilt;
    }
  }
  return bestTilt;
}

/** Azimut recomendado: hacia el ecuador (norte en el hemisferio sur). */
export function recommendedAzimuthDeg(latitudeDeg: number): number {
  return latitudeDeg < 0 ? 0 : 180;
}
