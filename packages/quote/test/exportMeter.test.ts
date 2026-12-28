/** Medidor de inyección cero: en la lista de materiales de los sistemas conectados a red. */
import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { DEFAULT_PARAMS, designSystem, type Alternative, type DesignInput } from '@sistema-solar/solar-engine';
import { CATALOG, CUSCO, LIMA } from '../../solar-engine/test/fixtures';
import { bosTemplateWorkbook, brandKey, designToBom, matchBos, matchBosAll, readBosWorkbook, type BosEntry, type BosSpec } from '../src';

const DIST = { pvToInverterM: 15, inverterToBoardM: 8, batteryToInverterM: 2 };
const onGrid = (supply: 'MONO_220' | 'TRI_380'): DesignInput => ({
  systemType: 'ON_GRID', site: { latitudeDeg: -12.05, longitudeDeg: -77.04, altitudeM: 150, azimuthDeg: 0, tiltDeg: 12 }, resource: LIMA,
  demand: { mode: 'BILLS', monthlyKwh: Array(12).fill(supply === 'MONO_220' ? 350 : 1800), nightFraction: 0.4 }, supply, distances: DIST,
});
const firstAlt = (input: DesignInput): Alternative => {
  const a = designSystem(input, CATALOG, DEFAULT_PARAMS).alternatives[0];
  if (!a) throw new Error('sin alternativas');
  return a;
};
const meters = (alt: Alternative, opts: Parameters<typeof designToBom>[1] = {}) =>
  designToBom(alt, opts).filter((b) => b.kind === 'BOS' && b.spec.type === 'EXPORT_METER');

const meter = (forBrand: string, phases: number, unitCost: number): BosEntry => ({
  type: 'EXPORT_METER', description: `Medidor ${forBrand} ${phases}F`, unit: 'und', forBrand, phases, unitCost,
});

describe('Medidor de inyección cero en la lista de materiales', () => {
  it('sistema de red con inversor con inyección cero: 1 medidor con la marca del inversor y las fases del suministro', () => {
    const alt = firstAlt(onGrid('MONO_220'));
    expect(alt.inverter.zeroExport).toBe(true);
    const m = meters(alt, { supply: 'MONO_220' });
    expect(m).toHaveLength(1);
    expect(m[0]!.quantity).toBe(1);
    expect(m[0]!.kind === 'BOS' && m[0]!.spec).toMatchObject({ inverterBrand: alt.inverter.brand, phases: 1 });
    const tri = meters(firstAlt(onGrid('TRI_380')), { supply: 'TRI_380' });
    expect(tri[0]!.kind === 'BOS' && tri[0]!.spec.phases).toBe(3);
  });

  it('se puede desactivar (zeroExport: false) y no se agrega en sistemas aislados', () => {
    expect(meters(firstAlt(onGrid('MONO_220')), { supply: 'MONO_220', zeroExport: false })).toHaveLength(0);
    const off = firstAlt({
      systemType: 'OFF_GRID', site: { latitudeDeg: -13.53, longitudeDeg: -71.97, altitudeM: 3400, azimuthDeg: 0, tiltDeg: 20 }, resource: CUSCO,
      demand: { mode: 'LOADS', simultaneityFactor: 1, loads: [
        { name: 'Focos', quantity: 6, powerW: 9, hoursPerDay: 5, daysPerWeek: 7, kind: 'AC', schedule: 'NIGHT', surgeFactor: 1, critical: true }] },
      autonomyDays: 2, distances: DIST,
    });
    expect(meters(off)).toHaveLength(0);
  });

  it('inversor sin inyección cero declarada: no se inventa un medidor (el motor ya avisa)', () => {
    const alt = firstAlt(onGrid('MONO_220'));
    const noZe = { ...alt, inverter: { ...alt.inverter, zeroExport: false } };
    expect(meters(noZe, { supply: 'MONO_220' })).toHaveLength(0);
  });

  it('elige el de la marca del inversor antes que el genérico, y respeta las fases', () => {
    const list = [meter('Genérico', 1, 150), meter('HUAWEI', 1, 600), meter('Huawei', 3, 900), meter('Growatt', 1, 200)];
    const spec: BosSpec = { type: 'EXPORT_METER', inverterBrand: 'Huawei', phases: 1 };
    expect(matchBosAll(spec, list).map((e) => e.description)).toEqual(['Medidor HUAWEI 1F', 'Medidor Genérico 1F']);
    expect(matchBos({ ...spec, phases: 3 }, list)?.description).toBe('Medidor Huawei 3F');
    expect(matchBos({ ...spec, inverterBrand: 'Fronius' }, list)?.description).toBe('Medidor Genérico 1F');
    expect(matchBos({ ...spec, inverterBrand: 'Fronius', phases: 3 }, list)).toBeUndefined();
  });

  it('normaliza la marca', () => {
    expect(brandKey(' Genérico ')).toBe('generico');
    expect(brandKey('HUAWEI')).toBe(brandKey('Huawei'));
  });
});

describe('Medidor en la plantilla Excel', () => {
  async function roundTrip(fill: (ws: ExcelJS.Worksheet) => void, wb = bosTemplateWorkbook()) {
    fill(wb.getWorksheet('Materiales')!);
    const back = new ExcelJS.Workbook();
    await back.xlsx.load((await wb.xlsx.writeBuffer()) as ArrayBuffer);
    return readBosWorkbook(back);
  }
  const col = (ws: ExcelJS.Worksheet, header: string) => {
    let c = 0;
    ws.getRow(1).eachCell((cell, i) => { if (cell.value === header) c = i; });
    return c;
  };

  it('la plantilla trae medidores por marca y fases, y se leen con costo', async () => {
    const r = await roundTrip((ws) => {
      const cost = col(ws, 'Costo sin IGV (S/)');
      ws.eachRow((row, i) => { if (i > 1 && row.getCell(1).value === 'EXPORT_METER') row.getCell(cost).value = 500; });
    });
    expect(r.errors).toEqual([]);
    const brands = new Set(r.entries.map((e) => `${e.forBrand}-${e.phases}`));
    for (const b of ['Huawei', 'Growatt', 'Solis', 'Deye', 'Fronius', 'Genérico']) {
      expect(brands.has(`${b}-1`)).toBe(true);
      expect(brands.has(`${b}-3`)).toBe(true);
    }
  });

  it('medidor sin marca o con fases inválidas: error de fila', async () => {
    const r = await roundTrip((ws) => {
      const [cost, fases, marca] = [col(ws, 'Costo sin IGV (S/)'), col(ws, 'Fases'), col(ws, 'Marca del inversor')];
      ws.addRow([]).getCell(1).value = 'EXPORT_METER';
      const a = ws.lastRow!; a.getCell(cost).value = 300; a.getCell(fases).value = 1;
      const b = ws.addRow([]); b.getCell(1).value = 'EXPORT_METER'; b.getCell(cost).value = 300; b.getCell(fases).value = 2; b.getCell(marca).value = 'Huawei';
    });
    expect(r.errors.map((e) => e.message)).toEqual([
      expect.stringMatching(/faltan datos técnicos \(forBrand\)/),
      expect.stringMatching(/Fases debe ser 1 o 3/),
    ]);
  });

  it('una lista subida antes (sin columnas Fases ni Marca del inversor) se sigue leyendo', async () => {
    const wb = bosTemplateWorkbook();
    const ws = wb.getWorksheet('Materiales')!;
    for (const h of ['Marca del inversor', 'Fases']) ws.spliceColumns(col(ws, h), 1);
    const r = await roundTrip((w) => {
      const cost = col(w, 'Costo sin IGV (S/)');
      w.getRow(2).getCell(cost).value = 4;
    }, wb);
    expect(r.errors).toEqual([]);
    expect(r.entries).toHaveLength(1);
  });
});
