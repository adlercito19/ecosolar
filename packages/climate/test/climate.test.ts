/** Recurso solar: NASA POWER (simulado), mínima de diseño y tabla offline. */
import { describe, expect, it } from 'vitest';
import {
  ClimateDataError, designMinTemperature, fetchPowerAbsoluteMin, getSolarResourceOnline, gridPointsInside,
  OfflineTable, packPoint, pointInPolygon, unpackPoint, type GridPoint, type JsonFetch,
} from '../src';

const M = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const monthly = (v: number[]) => Object.fromEntries(M.map((m, i) => [m, v[i]!]));

function fakePower(opts: { elev: number; absMin: number; ghi?: number[]; fail?: string }): JsonFetch {
  return async (url) => {
    if (opts.fail) return { ok: false, status: 422, json: async () => ({ messages: [opts.fail] }) };
    if (url.includes('/climatology/')) {
      return { ok: true, status: 200, json: async () => ({
        geometry: { coordinates: [0, 0, opts.elev] },
        header: { range: '2001-2025' },
        properties: { parameter: {
          ALLSKY_SFC_SW_DWN: monthly(opts.ghi ?? Array(12).fill(5.5)),
          T2M: monthly(Array(12).fill(10)), T2M_MAX: monthly(Array(12).fill(18)), T2M_MIN: monthly(Array(12).fill(2)),
        } },
      }) };
    }
    const series: Record<string, number> = {};
    for (let d = 0; d < 9000; d++) series[`D${d}`] = d === 4321 ? opts.absMin : 3;
    series.X = -999; // valor de relleno: se ignora
    return { ok: true, status: 200, json: async () => ({ geometry: { coordinates: [0, 0, opts.elev] }, properties: { parameter: { T2M_MIN: series } } }) };
  };
}

describe('Mínima de diseño (Voc en frío)', () => {
  it('calibración: queda por debajo de los registros de estación conocidos', () => {
    // [sitio, altitud sitio, mín. NASA, altitud celda, registro de estación]
    const refs: Array<[string, number, number, number, number]> = [
      ['Lima', 150, 10.25, 1195, 8.0],
      ['Piura', 30, 14.36, 140, 8.4],
      ['Iquitos', 105, 17.99, 115, 13.0],
      ['Arequipa', 2335, -1.13, 3330, -3.7],
      ['Cusco', 3400, -4.49, 3740, -7.0],
      ['Huancayo', 3260, -4.47, 3770, -14.0],
      ['Juliaca', 3825, -4.86, 3878, -13.1],
      ['Mazocruz (2023, dentro del periodo NASA)', 3980, -10.98, 4441, -20.8],
    ];
    for (const [site, alt, nasa, cell, record] of refs) {
      const d = designMinTemperature({ absMinC: nasa, cellElevationM: cell, siteAltitudeM: alt });
      expect(d.valueC, site).toBeLessThanOrEqual(record);
    }
  });

  it('sitio más alto que la celda: corrige con 6,5 °C/km; más bajo: no corrige', () => {
    const up = designMinTemperature({ absMinC: -5, cellElevationM: 3000, siteAltitudeM: 3500 });
    expect(up.valueC).toBe(-18.3); // −18,25 redondeado hacia el frío
    const down = designMinTemperature({ absMinC: -5, cellElevationM: 4000, siteAltitudeM: 3500 });
    expect(down.valueC).toBeCloseTo(-5 - 10, 1);
    expect(down.steps.join(' ')).toMatch(/sin corrección/);
  });

  it('el registro de la estación SENAMHI tiene prioridad solo si es más frío', () => {
    expect(designMinTemperature({ absMinC: -11, cellElevationM: 4440, siteAltitudeM: 3980, stationRecordC: -27.7 }).valueC).toBe(-27.7);
    expect(designMinTemperature({ absMinC: -11, cellElevationM: 4440, siteAltitudeM: 3980, stationRecordC: -5 }).valueC).toBe(-23);
  });
});

describe('NASA POWER en línea (simulado)', () => {
  it('arma el recurso del motor y explica la mínima', async () => {
    const r = await getSolarResourceOnline({ latitudeDeg: -15.5, longitudeDeg: -70.3, altitudeM: 3873 }, { fetchFn: fakePower({ elev: 4381, absMin: -9.4 }) });
    expect(r.resource.source).toBe('NASA_POWER');
    expect(r.resource.ghiKwhM2Day).toHaveLength(12);
    expect(r.resource.tMinRecordC).toBeCloseTo(-21.4, 1);
    expect(r.minTemp.steps.length).toBeGreaterThanOrEqual(3);
    expect(r.warnings.join(' ')).toMatch(/508 m más bajo/);
  });

  it('errores claros: respuesta de error, datos incompletos, serie corta, coordenadas', async () => {
    await expect(getSolarResourceOnline({ latitudeDeg: -12, longitudeDeg: -77, altitudeM: 100 }, { fetchFn: fakePower({ elev: 0, absMin: 0, fail: 'parámetro inválido' }) }))
      .rejects.toThrow(/NASA POWER: parámetro inválido/);
    await expect(getSolarResourceOnline({ latitudeDeg: -12, longitudeDeg: -77, altitudeM: 100 }, { fetchFn: fakePower({ elev: 0, absMin: 0, ghi: [5, 5, 5, 5, 5, -999, 5, 5, 5, 5, 5, 5] }) }))
      .rejects.toThrow(ClimateDataError);
    const short: JsonFetch = async () => ({ ok: true, status: 200, json: async () => ({ properties: { parameter: { T2M_MIN: { a: 1 } } } }) });
    await expect(fetchPowerAbsoluteMin(-12, -77, { fetchFn: short })).rejects.toThrow(/insuficiente/);
    await expect(fetchPowerAbsoluteMin(-120, -77, { fetchFn: short })).rejects.toThrow(/Coordenadas/);
    const down: JsonFetch = async () => { throw new Error('sin red'); };
    await expect(fetchPowerAbsoluteMin(-12, -77, { fetchFn: down })).rejects.toThrow(/No se pudo consultar/);
  });
});

describe('Tabla offline', () => {
  const pt = (lat: number, lon: number, elev: number, absMinC: number, ghi: number): GridPoint => ({
    lat, lon, elev, absMinC, ghi: Array(12).fill(ghi), tAvg: Array(12).fill(10), tMax: Array(12).fill(20),
  });
  const table = new OfflineTable({
    source: 'prueba', generatedOn: '2026-12-03', resolutionDeg: 0.5,
    points: [pt(-15.5, -70.5, 3900, -8, 6), pt(-15.5, -70, 4300, -12, 7), pt(-16, -70.5, 3850, -6, 6.5), pt(-16, -70, 4000, -9, 6.8)].map(packPoint),
  });

  it('empaquetado reversible y validado', () => {
    const p = pt(-12, -77, 150, 10, 5);
    expect(unpackPoint(packPoint(p))).toEqual(p);
    expect(() => unpackPoint([1, 2, 3])).toThrow(ClimateDataError);
  });

  it('en un punto de la rejilla devuelve sus datos exactos', () => {
    const r = table.lookup({ latitudeDeg: -15.5, longitudeDeg: -70.5, altitudeM: 3900 });
    expect(r.resource.ghiKwhM2Day[0]).toBe(6);
    expect(r.resource.source).toBe('OFFLINE_TABLE');
  });

  it('irradiación del punto más cercano (sin mezclar celdas) y la mínima MÁS FRÍA de los vecinos', () => {
    const r = table.lookup({ latitudeDeg: -15.7, longitudeDeg: -70.3, altitudeM: 3900 });
    expect(r.resource.ghiKwhM2Day[0]).toBe(6); // vecino más cercano: (−15,5; −70,5)
    expect(r.resource.tAvgC[0]).toBe(10);
    // vecino más frío: −12 °C a 4300 m (sitio más bajo, sin corrección) − 12 °C de margen
    expect(r.resource.tMinRecordC).toBe(-24);
    expect(r.warnings[0]).toMatch(/sin internet/);
  });

  it('fuera de la cobertura avisa que se usen datos en línea', () => {
    expect(() => table.lookup({ latitudeDeg: -5, longitudeDeg: -80, altitudeM: 30 })).toThrow(/fuera de la tabla/);
  });

  it('rejilla: solo puntos dentro del contorno (más el margen de frontera)', () => {
    const square = [[-71, -16], [-70, -16], [-70, -15], [-71, -15], [-71, -16]];
    expect(pointInPolygon(-70.5, -15.5, square)).toBe(true);
    expect(pointInPolygon(-69, -15.5, square)).toBe(false);
    const g = gridPointsInside(square, 0.5, 0);
    expect(g.map((p) => [p.lat, p.lon])).toEqual([[-15.75, -70.75], [-15.75, -70.25], [-15.25, -70.75], [-15.25, -70.25]]);
    // ningún punto en grado entero (borde de celda de radiación de 1°)
    for (const p of g) expect(Number.isInteger(p.lat) || Number.isInteger(p.lon)).toBe(false);
  });
});

describe('Correcciones de la revisión ECC (clima)', () => {
  it('sin altitud de la celda: error, no "lado seguro"', async () => {
    const noElev: JsonFetch = async (url) => {
      const r = await fakePower({ elev: 0, absMin: -5 })(url);
      const body = (await r.json()) as { geometry: { coordinates: unknown[] } };
      body.geometry.coordinates = [0, 0];
      return { ok: true, status: 200, json: async () => body };
    };
    await expect(getSolarResourceOnline({ latitudeDeg: -15, longitudeDeg: -70, altitudeM: 4200 }, { fetchFn: noElev })).rejects.toThrow(/altitud de la celda/);
    expect(() => designMinTemperature({ absMinC: -5, cellElevationM: NaN, siteAltitudeM: 4200 })).toThrow(ClimateDataError);
  });

  it('serie diaria recortada (daría una mínima más cálida): error', async () => {
    const short: JsonFetch = async () => {
      const series: Record<string, number> = {};
      for (let d = 0; d < 3000; d++) series[`D${d}`] = 1;
      return { ok: true, status: 200, json: async () => ({ geometry: { coordinates: [0, 0, 3800] }, properties: { parameter: { T2M_MIN: series } } }) };
    };
    await expect(fetchPowerAbsoluteMin(-15, -70, { fetchFn: short })).rejects.toThrow(/3000 de/);
  });

  it('tabla offline: ubicación inválida es error; el aviso dice a qué distancia está el punto', () => {
    const t = new OfflineTable({ source: 'x', generatedOn: 'x', resolutionDeg: 0.5, points: [packPoint({ lat: -12, lon: -77, elev: 100, absMinC: 10, ghi: Array(12).fill(5), tAvg: Array(12).fill(18), tMax: Array(12).fill(25) })] });
    expect(() => t.lookup({ latitudeDeg: NaN, longitudeDeg: -77, altitudeM: 100 })).toThrow(ClimateDataError);
    expect(t.lookup({ latitudeDeg: -12.1, longitudeDeg: -77, altitudeM: 100 }).warnings[0]).toMatch(/~\d+ km/);
  });
});
