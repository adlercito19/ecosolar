/** Plantilla y lectura de la lista de materiales. */
import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { DEFAULT_PARAMS, designSystem, type DesignInput } from '@sistema-solar/solar-engine';
import { CATALOG, CUSCO, LIMA } from '../../solar-engine/test/fixtures';
import { bosTemplateRows, bosTemplateWorkbook, designToBom, matchBos, readBosWorkbook } from '../src';

async function roundTrip(fill: (ws: ExcelJS.Worksheet) => void) {
  const wb = bosTemplateWorkbook();
  fill(wb.getWorksheet('Materiales')!);
  const buf = await wb.xlsx.writeBuffer();
  const back = new ExcelJS.Workbook();
  await back.xlsx.load(buf as ArrayBuffer);
  return readBosWorkbook(back);
}

describe('Lista de materiales en Excel', () => {
  it('la plantilla vacía no produce materiales (todo sin costo)', async () => {
    const r = await roundTrip(() => {});
    expect(r.entries).toEqual([]);
    expect(r.withoutCost).toBe(bosTemplateRows().length);
    expect(r.errors).toEqual([]);
  });

  it('lee costo sin IGV o con IGV (lo convierte) y agrega la marca', async () => {
    const r = await roundTrip((ws) => {
      ws.getRow(2).getCell(10).value = 3.5; // sin IGV
      ws.getRow(3).getCell(11).value = 5.9; // con IGV → 5,00
      ws.getRow(3).getCell(12).value = 'Indeco';
    });
    expect(r.entries).toHaveLength(2);
    expect(r.entries[0]!.unitCost).toBe(3.5);
    expect(r.entries[1]!.unitCost).toBeCloseTo(5, 4);
    expect(r.entries[1]!.description).toMatch(/— Indeco$/);
    expect(r.entries[0]!.type).toBe('CABLE_PV');
  });

  it('informa errores: costos que no coinciden, tipo desconocido, datos técnicos faltantes', async () => {
    const r = await roundTrip((ws) => {
      ws.getRow(2).getCell(10).value = 10;
      ws.getRow(2).getCell(11).value = 15; // 10 × 1,18 ≠ 15
      ws.getRow(3).getCell(1).value = 'CABLE_RARO';
      ws.getRow(4).getCell(4).value = null; // sin sección
      ws.getRow(4).getCell(10).value = 2;
    });
    const msgs = r.errors.map((e) => e.message).join('\n');
    expect(msgs).toMatch(/no coinciden/);
    expect(msgs).toMatch(/Tipo desconocido/);
    expect(msgs).toMatch(/faltan datos técnicos \(sectionMm2\)/);
  });

  it('rechaza un archivo sin las columnas de la plantilla', () => {
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet('Materiales').addRow(['Producto', 'Precio']);
    expect(readBosWorkbook(wb).errors[0]!.message).toMatch(/Faltan columnas/);
  });

  it('con todas las filas llenas, cubre todo lo que piden los diseños de prueba', async () => {
    const r = await roundTrip((ws) => ws.eachRow((row, i) => { if (i > 1) row.getCell(10).value = 1; }));
    expect(r.errors).toEqual([]);
    const DIST = { pvToInverterM: 15, inverterToBoardM: 8, batteryToInverterM: 2 };
    const inputs: DesignInput[] = [
      { systemType: 'ON_GRID', site: { latitudeDeg: -12.05, longitudeDeg: -77.04, altitudeM: 150, azimuthDeg: 0, tiltDeg: 12 }, resource: LIMA,
        demand: { mode: 'BILLS', monthlyKwh: Array(12).fill(350), nightFraction: 0.4 }, supply: 'MONO_220', distances: DIST },
      { systemType: 'ON_GRID', site: { latitudeDeg: -12.05, longitudeDeg: -77.04, altitudeM: 150, azimuthDeg: 0, tiltDeg: 12 }, resource: LIMA,
        demand: { mode: 'BILLS', monthlyKwh: Array(12).fill(1800), nightFraction: 0.3 }, supply: 'TRI_380', distances: DIST },
      { systemType: 'OFF_GRID', site: { latitudeDeg: -13.53, longitudeDeg: -71.97, altitudeM: 3400, azimuthDeg: 0, tiltDeg: 20 }, resource: CUSCO,
        demand: { mode: 'LOADS', simultaneityFactor: 1, loads: [
          { name: 'Focos', quantity: 6, powerW: 9, hoursPerDay: 5, daysPerWeek: 7, kind: 'AC', schedule: 'NIGHT', surgeFactor: 1, critical: true },
          { name: 'Refrigeradora', quantity: 1, powerW: 150, hoursPerDay: 10, daysPerWeek: 7, kind: 'AC', schedule: 'BOTH', surgeFactor: 4, critical: true } ] },
        autonomyDays: 2, distances: DIST },
    ];
    let checked = 0;
    for (const input of inputs) {
      for (const alt of designSystem(input, CATALOG, DEFAULT_PARAMS).alternatives) {
        for (const item of designToBom(alt, { supply: input.supply })) {
          if (item.kind !== 'BOS') continue;
          checked++;
          expect(matchBos(item.spec, r.entries), `${item.description} ${JSON.stringify(item.spec)}`).toBeDefined();
        }
      }
    }
    expect(checked).toBeGreaterThan(20);
  });
});
