/** Correcciones de la revisión ECC (fallas silenciosas). */
import { describe, expect, it } from 'vitest';
import { CatalogSchema, DEFAULT_PARAMS, designSystem, type DesignInput } from '../src';
import { CATALOG, CUSCO, LIMA, MODULE_550 } from './fixtures';

const DIST = { pvToInverterM: 15, inverterToBoardM: 8, batteryToInverterM: 2 };
const onGrid: DesignInput = {
  systemType: 'ON_GRID', site: { latitudeDeg: -12.05, longitudeDeg: -77.04, altitudeM: 150, azimuthDeg: 0, tiltDeg: 12 },
  resource: LIMA, demand: { mode: 'BILLS', monthlyKwh: Array(12).fill(350), nightFraction: 0.4 }, supply: 'MONO_220', distances: DIST,
};

describe('Catálogo: datos de panel que antes pasaban en silencio', () => {
  const parse = (m: object) => CatalogSchema.safeParse({ ...CATALOG, modules: [{ ...MODULE_550, ...m }] });
  it('rechaza coeficiente de Voc 0 (anularía la subida de Voc en frío) o fuera de rango', () => {
    expect(parse({ tempCoeffVocPct: 0 }).success).toBe(false);
    expect(parse({ tempCoeffPmaxPct: 0 }).success).toBe(false);
    expect(parse({ tempCoeffVocPct: -0.9 }).success).toBe(false);
    expect(parse({}).success).toBe(true);
  });
  it('rechaza fichas físicamente incoherentes', () => {
    expect(parse({ vocV: 40 }).success).toBe(false); // Voc < Vmp
    expect(parse({ iscA: 13 }).success).toBe(false); // Isc < Imp
    expect(parse({ pmaxW: 600 }).success).toBe(false); // Vmp×Imp ≠ Pmax
  });
});

describe('Avisos nuevos del diseño', () => {
  it('mínima de diseño sobre 0 °C en sierra', () => {
    const r = designSystem({ ...onGrid, site: { ...onGrid.site, altitudeM: 3400 }, resource: { ...CUSCO, tMinRecordC: 5 } }, CATALOG, DEFAULT_PARAMS);
    expect(r.checks.some((c) => c.code === 'SITE_TMIN_SUSPECT')).toBe(true);
  });
  it('temperatura del cuarto de baterías no indicada (aislado)', () => {
    const r = designSystem({
      ...onGrid, systemType: 'OFF_GRID', supply: undefined, autonomyDays: 2,
      demand: { mode: 'LOADS', simultaneityFactor: 1, loads: [{ name: 'Foco', quantity: 4, powerW: 9, hoursPerDay: 5, daysPerWeek: 7, kind: 'AC', schedule: 'NIGHT', surgeFactor: 1, critical: true }] },
    }, CATALOG, DEFAULT_PARAMS);
    expect(r.checks.some((c) => c.code === 'BAT_ROOM_TEMP_DEFAULT')).toBe(true);
  });
  it('panel con ficha por confirmar: la alternativa queda con aviso', () => {
    const cat = { ...CATALOG, modules: [{ ...MODULE_550, datasheetToConfirm: 'identificado por descripción' }] };
    const r = designSystem(onGrid, cat, DEFAULT_PARAMS);
    expect(r.alternatives.length).toBeGreaterThan(0);
    for (const a of r.alternatives) {
      expect(a.status).not.toBe('ok');
      expect(a.checks.some((c) => c.code === 'MODULE_DATASHEET_TO_CONFIRM')).toBe(true);
    }
  });
});
