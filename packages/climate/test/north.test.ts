/** Fuente manual (Global Solar Atlas) y perfiles de zona, con ciudades del norte. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { SolarResource } from '@sistema-solar/solar-engine';
import {
  applyManualIrradiance, buildSiteProfile, ClimateDataError, distanceToCoastKm, marineFromDistance, normalizeMonthlyGhi,
  profileModuleChecks, suggestZone, type ResourceResult,
} from '../src';

const coast = JSON.parse(readFileSync(join(__dirname, '..', 'data', 'peru-coastline.json'), 'utf8')).segments;
const res = (tMax: number, ghi = 5): SolarResource => ({
  ghiKwhM2Day: Array(12).fill(ghi), tAvgC: Array(12).fill(22), tMaxC: Array(12).fill(tMax), tMinRecordC: 8, source: 'NASA_POWER',
});
const base = (ghi: number[]): ResourceResult => ({
  resource: { ...res(30), ghiKwhM2Day: ghi }, warnings: [], minTemp: { valueC: 8, steps: [] }, cellElevationM: 100,
});

describe('Irradiación de Global Solar Atlas (ingreso manual)', () => {
  // Chiclayo: NASA vs Global Solar Atlas (medias diarias, kWh/m²·día)
  const NASA = [4.89, 4.59, 4.68, 4.97, 4.85, 4.63, 4.86, 5.3, 5.73, 5.92, 6.0, 5.44];
  const GSA = [6.39, 6.28, 6.31, 6.02, 5.36, 4.52, 4.58, 5.01, 5.9, 6.32, 6.39, 6.4];

  it('reemplaza la irradiación, conserva temperaturas y compara con NASA', () => {
    const r = applyManualIrradiance(base(NASA), GSA);
    expect(r.resource.ghiKwhM2Day).toEqual(GSA);
    expect(r.resource.source).toBe('GLOBAL_SOLAR_ATLAS');
    expect(r.resource.tMinRecordC).toBe(8);
    expect(r.comparison.annualDiff).toBeCloseTo(0.124, 2);
    expect(r.warnings.join(' ')).toMatch(/\+12[.,]\d %/);
    expect(r.warnings.join(' ')).toMatch(/más optimista/);
  });

  it('acepta totales mensuales (kWh/m²·mes) y los convierte a media diaria', () => {
    const totals = GSA.map((v, i) => v * [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][i]!);
    const n = normalizeMonthlyGhi(totals);
    expect(n.unit).toBe('MONTHLY_TOTAL');
    n.daily.forEach((v, i) => expect(v).toBeCloseTo(GSA[i]!, 2));
  });

  it('rechaza datos incompletos, unidades mezcladas y valores imposibles', () => {
    expect(() => normalizeMonthlyGhi(GSA.slice(0, 11))).toThrow(ClimateDataError);
    expect(() => normalizeMonthlyGhi([...GSA.slice(0, 11), 180])).toThrow(/Mezcla de unidades/);
    expect(() => normalizeMonthlyGhi([...GSA.slice(0, 11), 0])).toThrow(/no válidos/);
    expect(() => normalizeMonthlyGhi(Array(12).fill(12))).toThrow(/rango físico/);
  });

  it('diferencia muy grande con NASA: sospecha de error de tipeo', () => {
    const r = applyManualIrradiance(base(NASA), NASA.map((v) => v * 1.5));
    expect(r.warnings.join(' ')).toMatch(/Diferencia muy grande/);
  });
});

describe('Zona y distancia al mar', () => {
  it('clasifica las ciudades del norte y de control', () => {
    expect(suggestZone(-6.771, -79.84, 30)).toBe('COSTA_NORTE'); // Chiclayo
    expect(suggestZone(-5.194, -80.632, 30)).toBe('COSTA_NORTE'); // Piura
    expect(suggestZone(-8.112, -79.029, 34)).toBe('COSTA_NORTE'); // Trujillo
    expect(suggestZone(-5.708, -78.808, 730)).toBe('SELVA'); // Jaén
    expect(suggestZone(-7.16, -78.51, 2750)).toBe('SIERRA'); // Cajamarca
    expect(suggestZone(-12.05, -77.04, 150)).toBe('COSTA_CENTRO_SUR'); // Lima
    expect(suggestZone(-18.01, -70.25, 562)).toBe('COSTA_CENTRO_SUR'); // Tacna
    expect(suggestZone(-6.03, -76.97, 860)).toBe('SELVA'); // Moyobamba
  });

  it('distancia al mar con la línea de costa Natural Earth (± 2 km)', () => {
    expect(distanceToCoastKm(-8.08, -79.12, coast)!).toBeLessThan(2); // Huanchaco
    expect(distanceToCoastKm(-6.771, -79.84, coast)!).toBeGreaterThan(9); // Chiclayo
    expect(distanceToCoastKm(-6.771, -79.84, coast)!).toBeLessThan(16);
    expect(distanceToCoastKm(-5.194, -80.632, coast)!).toBeGreaterThan(35); // Piura
    expect(marineFromDistance(0.5)).toBe('SEVERE');
    expect(marineFromDistance(4)).toBe('HIGH');
    expect(marineFromDistance(15)).toBe('MODERATE');
    expect(marineFromDistance(40)).toBe('NONE');
  });
});

describe('Perfil de diseño', () => {
  it('Piura: cálido, polvo, El Niño, sin salinidad; tormentas no', () => {
    const p = buildSiteProfile({ site: { latitudeDeg: -5.194, longitudeDeg: -80.632, altitudeM: 30 }, resource: res(33), coastline: coast });
    expect(p.zone).toBe('COSTA_NORTE');
    expect(p.zoneSuggested).toBe(true);
    expect([p.hot, p.dusty, p.elNino, p.lightning]).toEqual([true, true, true, false]);
    expect(p.marine).toBe('NONE');
    expect(p.siteDefaults.dustyEnvironment).toBe(true);
    expect(p.recommendations.join(' ')).toMatch(/TOPCon/);
  });

  it('Trujillo: salinidad estimada alta (lado seguro) y recomendaciones de materiales', () => {
    const p = buildSiteProfile({ site: { latitudeDeg: -8.112, longitudeDeg: -79.029, altitudeM: 34 }, resource: res(28), coastline: coast });
    expect(p.distanceEstimated).toBe(true);
    expect(p.marine).toBe('HIGH');
    expect(p.recommendations.join(' ')).toMatch(/AISI 316/);
    expect(p.recommendations.join(' ')).toMatch(/IEC 61701/);
  });

  it('la distancia medida en la visita manda sobre la estimada', () => {
    const p = buildSiteProfile({ site: { latitudeDeg: -8.112, longitudeDeg: -79.029, altitudeM: 34 }, resource: res(28), coastline: coast, distanceToSeaKm: 12 });
    expect(p.distanceEstimated).toBe(false);
    expect(p.marine).toBe('MODERATE');
  });

  it('Jaén: selva, tormentas eléctricas, inclinación mínima 15°, sin polvo de costa', () => {
    const p = buildSiteProfile({ site: { latitudeDeg: -5.708, longitudeDeg: -78.808, altitudeM: 730 }, resource: res(32), coastline: coast });
    expect(p.zone).toBe('SELVA');
    expect([p.lightning, p.dusty, p.hot]).toEqual([true, false, true]);
    expect(p.siteDefaults.minTiltDeg).toBe(15);
    expect(p.recommendations.join(' ')).toMatch(/sobretensión/);
  });

  it('revisa el panel elegido: PERC en zona cálida y certificación de niebla salina', () => {
    const hotMarine = buildSiteProfile({ site: { latitudeDeg: -8.08, longitudeDeg: -79.12, altitudeM: 5 }, resource: res(31), coastline: coast });
    const perc = profileModuleChecks(hotMarine, { brand: 'X', model: 'PERC 550', tempCoeffPmaxPct: -0.35 });
    expect(perc.join(' ')).toMatch(/TOPCon/);
    expect(perc.join(' ')).toMatch(/IEC 61701/);
    expect(profileModuleChecks(hotMarine, { tempCoeffPmaxPct: -0.29 }).join(' ')).not.toMatch(/TOPCon/);
  });
});

it('costa sin distancia ni línea de costa: salinidad moderada por seguridad, con aviso', () => {
  const p = buildSiteProfile({ site: { latitudeDeg: -8.112, longitudeDeg: -79.029, altitudeM: 34 }, resource: res(28) });
  expect(p.marine).toBe('MODERATE');
  expect(p.recommendations[0]).toMatch(/Distancia al mar desconocida/);
});
