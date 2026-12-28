/**
 * Lista de materiales eléctricos de la empresa en Excel: plantilla y lectura.
 *
 * La plantilla se genera con los MISMOS valores normalizados que usa el motor (secciones de
 * cable, calibres de fusibles e interruptores), así todo lo que el motor puede pedir tiene una
 * fila. El usuario solo llena el costo de lo que compra; las filas sin costo se ignoran.
 */
import ExcelJS from 'exceljs';
import {
  DEFAULT_PARAMS,
  STANDARD_BATTERY_FUSES_A,
  STANDARD_BREAKERS_A,
  STANDARD_PV_FUSES_A,
} from '@sistema-solar/solar-engine';
import { parseAmount } from '@sistema-solar/catalog';
import type { BosEntry, BosType } from './bom';

export const BOS_TYPE_LABELS: Record<BosType, string> = {
  CABLE_PV: 'Cable solar (DC)',
  CABLE_AC: 'Cable AC',
  CABLE_BATTERY: 'Cable de batería (flexible)',
  FUSE_PV: 'Fusible gPV de string',
  BATTERY_FUSE: 'Fusible de batería / controlador',
  DC_DISCONNECT: 'Seccionador DC',
  DC_SPD: 'Protector de sobretensión DC',
  AC_BREAKER: 'Interruptor termomagnético',
  RCD: 'Interruptor diferencial',
  MC4_PAIR: 'Conector MC4 (par)',
  STRUCTURE: 'Estructura (por panel)',
  EXPORT_METER: 'Medidor de inyección cero',
};

const COLUMNS = [
  { key: 'type', header: 'Tipo', width: 15 },
  { key: 'description', header: 'Descripción', width: 46 },
  { key: 'unit', header: 'Unidad', width: 8 },
  { key: 'sectionMm2', header: 'Sección mm²', width: 11 },
  { key: 'ratingA', header: 'Corriente A', width: 11 },
  { key: 'voltageV', header: 'Voltaje V', width: 10 },
  { key: 'poles', header: 'Polos', width: 7 },
  { key: 'sensitivityMa', header: 'Sensibilidad mA', width: 14 },
  { key: 'rcdType', header: 'Tipo diferencial', width: 14 },
  { key: 'costNet', header: 'Costo sin IGV (S/)', width: 17 },
  { key: 'costGross', header: 'Costo con IGV (S/)', width: 17 },
  { key: 'brand', header: 'Marca / proveedor', width: 22 },
  // Solo para el medidor de inyección cero (al final: no mueve las columnas de listas anteriores).
  { key: 'phases', header: 'Fases', width: 7 },
  { key: 'forBrand', header: 'Marca del inversor', width: 18 },
] as const;

type ColKey = (typeof COLUMNS)[number]['key'];
type TemplateRow = Partial<Record<ColKey, string | number>>;

/** Filas sugeridas, a partir de los valores normalizados del motor. */
export function bosTemplateRows(): TemplateRow[] {
  const sections = DEFAULT_PARAMS.ampacityTable.map((r) => r.sectionMm2);
  const rows: TemplateRow[] = [];
  for (const s of sections.filter((s) => s >= 4 && s <= 25)) {
    rows.push({ type: 'CABLE_PV', description: `Cable solar ${s} mm² (H1Z2Z2-K / PV1-F)`, unit: 'm', sectionMm2: s });
  }
  for (const s of sections.filter((s) => s <= 95)) {
    rows.push({ type: 'CABLE_AC', description: `Cable ${s} mm² (NH-80 / THW-90)`, unit: 'm', sectionMm2: s });
  }
  for (const s of sections.filter((s) => s >= 10)) {
    rows.push({ type: 'CABLE_BATTERY', description: `Cable flexible ${s} mm² (batería)`, unit: 'm', sectionMm2: s });
  }
  for (const a of STANDARD_PV_FUSES_A) {
    rows.push({ type: 'FUSE_PV', description: `Fusible gPV ${a} A 1000 V DC + portafusible`, unit: 'und', ratingA: a, voltageV: 1000 });
  }
  for (const a of STANDARD_BATTERY_FUSES_A) {
    rows.push({ type: 'BATTERY_FUSE', description: `Fusible DC ${a} A + portafusible`, unit: 'und', ratingA: a });
  }
  for (const [v, a] of [[600, 32], [1000, 32], [1000, 63], [1500, 32]] as const) {
    rows.push({ type: 'DC_DISCONNECT', description: `Seccionador DC ${v} V ${a} A`, unit: 'und', ratingA: a, voltageV: v });
  }
  for (const v of [600, 1000, 1500]) {
    rows.push({ type: 'DC_SPD', description: `Protector de sobretensión DC ${v} V (tipo 2)`, unit: 'und', voltageV: v });
  }
  for (const poles of [2, 3, 4]) {
    for (const a of STANDARD_BREAKERS_A.filter((a) => a <= 125 && (poles === 2 || a >= 10))) {
      rows.push({ type: 'AC_BREAKER', description: `Termomagnético ${poles}P ${a} A`, unit: 'und', ratingA: a, poles });
    }
  }
  for (const [poles, a, t] of [
    [2, 25, 'A'], [2, 40, 'A'], [2, 63, 'A'], [2, 40, 'B'], [2, 63, 'B'],
    [3, 40, 'A'], [3, 63, 'A'], [3, 40, 'B'], [3, 63, 'B'],
    [4, 40, 'A'], [4, 63, 'A'], [4, 40, 'B'], [4, 63, 'B'],
  ] as const) {
    rows.push({ type: 'RCD', description: `Diferencial ${poles}P ${a} A 30 mA tipo ${t}`, unit: 'und', ratingA: a, poles, sensitivityMa: 30, rcdType: t });
  }
  rows.push({ type: 'MC4_PAIR', description: 'Conector MC4 (par macho-hembra)', unit: 'par' });
  rows.push({ type: 'STRUCTURE', description: 'Estructura de aluminio por panel (incluye rieles, grapas y anclajes)', unit: 'panel' });
  // Medidores de inyección cero según la documentación de cada fabricante (ver fichas de inversores).
  for (const [forBrand, phases, description] of [
    ['Huawei', 1, 'Medidor Huawei DDSU666-H + Smart Dongle-WLAN-FE'],
    ['Huawei', 3, 'Medidor Huawei DTSU666-H + Smart Dongle-WLAN-FE'],
    ['Growatt', 1, 'Medidor Eastron SDM230-Modbus (MIC) / SDM120CT-M (MIN), o CT Growatt'],
    ['Growatt', 3, 'Medidor Eastron SDM630CT-Modbus V3'],
    ['Solis', 1, 'Medidor/CT Solis para EPM monofásico (ACR10RD16TE + TC)'],
    ['Solis', 3, 'Medidor Solis DTSD1352-C (directo 80 A o con TC)'],
    ['Deye', 1, 'CT limitador Deye o medidor Eastron SDM230 / CHINT DDSU666'],
    ['Deye', 3, 'Medidor trifásico CHINT DTSU666 / Eastron SDM630 (verificar con Deye)'],
    ['Fronius', 1, 'Fronius Smart Meter TS 65A-1'],
    ['Fronius', 3, 'Fronius Smart Meter TS 65A-3'],
    ['Genérico', 1, 'Medidor de inyección cero monofásico (verificar compatibilidad con el inversor)'],
    ['Genérico', 3, 'Medidor de inyección cero trifásico (verificar compatibilidad con el inversor)'],
  ] as const) {
    rows.push({ type: 'EXPORT_METER', description, unit: 'und', phases, forBrand });
  }
  return rows;
}

export function bosTemplateWorkbook(): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Sistema Solar';
  const ws = wb.addWorksheet('Materiales', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = COLUMNS.map((c) => ({ key: c.key, header: c.header, width: c.width }));
  for (const r of bosTemplateRows()) ws.addRow(r);
  ws.getRow(1).font = { bold: true };
  const fill = (argb: string): ExcelJS.Fill => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
  ws.eachRow((row, i) => {
    if (i === 1) return;
    for (const k of ['costNet', 'costGross', 'brand'] as const) {
      const cell = row.getCell(k);
      cell.fill = fill('FFFFF2CC'); // amarillo: lo llena el usuario
      if (k !== 'brand') cell.numFmt = '#,##0.00';
    }
  });
  ws.autoFilter = { from: 'A1', to: { row: 1, column: COLUMNS.length } };

  const help = wb.addWorksheet('Instrucciones');
  help.columns = [{ header: 'Instrucciones', key: 'a', width: 110 }];
  help.addRows(
    [
      'Llena SOLO las celdas amarillas: costo sin IGV o con IGV (uno de los dos) y, si quieres, la marca o proveedor.',
      'Las filas sin costo se ignoran: deja vacío lo que no compras.',
      'Puedes cambiar la descripción o agregar filas (copia una existente y cambia sus datos técnicos).',
      'No cambies el Tipo ni los datos técnicos de una fila salvo que el artículo sea distinto: con ellos se elige el material que pide el diseño.',
      'Cable: precio por metro. El sistema usa la menor sección que cumple con lo calculado.',
      'Fusibles e interruptores: se elige el valor exacto que pide el diseño. Diferencial: tipo A; tipo B solo si el diseño lo exige o no hay tipo A.',
      'Seccionador y protector DC: se elige el de menor voltaje/corriente que cumpla.',
      'Estructura: costo por panel. Si compras kits (p. ej. para 6 paneles), divide el precio del kit entre el número de paneles.',
      'Medidor de inyección cero: uno por sistema conectado a red. Se elige por la marca del inversor y las fases del suministro (1 o 3); si el kit incluye dongle o CT, pon el costo del kit. "Genérico" se usa solo si no hay uno de la marca.',
      'Tipos válidos: ' + Object.keys(BOS_TYPE_LABELS).join(', '),
    ].map((a) => ({ a })),
  );
  help.getRow(1).font = { bold: true };
  return wb;
}

/** Filas máximas que se leen (la plantilla tiene ~110). */
export const MAX_BOS_ROWS = 2000;

export interface BosReadResult {
  entries: BosEntry[];
  /** Filas sin costo (no se usan). */
  withoutCost: number;
  errors: Array<{ row: number; message: string }>;
}

class CellError extends Error {}

function cellValue(v: unknown): unknown {
  if (v && typeof v === 'object') {
    if ('error' in v) throw new CellError(`celda con error de Excel (${String((v as { error: unknown }).error)})`);
    if ('result' in v) return cellValue((v as { result: unknown }).result);
    if ('richText' in v) return (v as { richText: Array<{ text: string }> }).richText.map((t) => t.text).join('');
    if ('text' in v) return cellValue((v as { text: unknown }).text); // hipervínculo
    if (v instanceof Date) return v.toISOString();
  }
  return v;
}
/** Número de una celda: acepta "S/ 1,500", "1.234,50", "1,234.50". Texto no numérico → error (no se ignora). */
const num = (raw: unknown, label: string): number | undefined => {
  const v = cellValue(raw);
  if (v === null || v === undefined || (typeof v === 'string' && v.trim() === '')) return undefined;
  const n = parseAmount(v);
  if (n === undefined) throw new CellError(`${label}: "${String(v).slice(0, 30)}" no es un número`);
  return n;
};
const str = (raw: unknown): string => {
  const v = cellValue(raw);
  return v === null || v === undefined ? '' : String(v).trim().slice(0, 300);
};

/** Datos técnicos sin los que no se puede elegir el material. */
const REQUIRED: Partial<Record<BosType, Array<keyof BosEntry>>> = {
  CABLE_PV: ['sectionMm2'],
  CABLE_AC: ['sectionMm2'],
  CABLE_BATTERY: ['sectionMm2'],
  FUSE_PV: ['ratingA', 'voltageV'],
  BATTERY_FUSE: ['ratingA'],
  DC_DISCONNECT: ['currentA', 'voltageV'],
  DC_SPD: ['voltageV'],
  AC_BREAKER: ['ratingA', 'poles'],
  RCD: ['ratingA', 'poles', 'sensitivityMa', 'rcdType'],
  EXPORT_METER: ['phases', 'forBrand'],
};

export function readBosWorkbook(wb: ExcelJS.Workbook, vatRate = 0.18): BosReadResult {
  const ws = wb.getWorksheet('Materiales') ?? wb.worksheets[0];
  if (!ws) return { entries: [], withoutCost: 0, errors: [{ row: 0, message: 'El archivo no tiene hojas' }] };
  const colOf: Partial<Record<ColKey, number>> = {};
  ws.getRow(1).eachCell((cell, col) => {
    const c = COLUMNS.find((x) => x.header.toLowerCase() === str(cell.value).toLowerCase());
    if (c) colOf[c.key] = col;
  });
  // Opcionales: "Marca / proveedor" y las columnas del medidor (listas subidas antes de existir).
  const OPTIONAL: readonly ColKey[] = ['brand', 'phases', 'forBrand'];
  const missingCols = COLUMNS.filter((c) => !OPTIONAL.includes(c.key) && colOf[c.key] === undefined).map((c) => c.header);
  if (missingCols.length) {
    return { entries: [], withoutCost: 0, errors: [{ row: 1, message: `Faltan columnas: ${missingCols.join(', ')}` }] };
  }
  const entries: BosEntry[] = [];
  const errors: BosReadResult['errors'] = [];
  let withoutCost = 0;
  ws.eachRow((row, i) => {
    if (i === 1) return;
    if (i > MAX_BOS_ROWS) return;
    try {
      const get = (k: ColKey) => (colOf[k] ? row.getCell(colOf[k]!).value : undefined);
      const typeRaw = str(get('type')).toUpperCase();
      if (!typeRaw) return;
      if (!(typeRaw in BOS_TYPE_LABELS)) {
        errors.push({ row: i, message: `Tipo desconocido "${typeRaw}"` });
        return;
      }
      const type = typeRaw as BosType;
      const net = num(get('costNet'), 'Costo sin IGV');
      const gross = num(get('costGross'), 'Costo con IGV');
      if (net === undefined && gross === undefined) {
        withoutCost++;
        return;
      }
      if (net !== undefined && gross !== undefined && Math.abs(net * (1 + vatRate) - gross) > Math.max(0.05, gross * 0.01)) {
        errors.push({ row: i, message: 'Costo sin IGV y con IGV no coinciden: deja solo uno' });
        return;
      }
      const unitCost = net ?? gross! / (1 + vatRate);
      if (!(unitCost > 0)) {
        errors.push({ row: i, message: 'El costo debe ser mayor que cero' });
        return;
      }
      const rating = num(get('ratingA'), 'Corriente');
      const rcd = str(get('rcdType')).toUpperCase();
      const entry: BosEntry = {
        type,
        description: str(get('description')) || BOS_TYPE_LABELS[type],
        unit: str(get('unit')) || 'und',
        sectionMm2: num(get('sectionMm2'), 'Sección'),
        voltageV: num(get('voltageV'), 'Voltaje'),
        poles: num(get('poles'), 'Polos'),
        sensitivityMa: num(get('sensitivityMa'), 'Sensibilidad'),
        rcdType: rcd === 'A' || rcd === 'B' ? rcd : undefined,
        phases: num(get('phases'), 'Fases'),
        forBrand: str(get('forBrand')) || undefined,
        unitCost: Math.round(unitCost * 10000) / 10000,
      };
      // En el seccionador la "Corriente A" es su corriente máxima; en el resto, su calibre.
      if (type === 'DC_DISCONNECT') entry.currentA = rating;
      else entry.ratingA = rating;
      const lacks = (REQUIRED[type] ?? []).filter((k) => entry[k] === undefined);
      if (lacks.length) {
        errors.push({ row: i, message: `${BOS_TYPE_LABELS[type]}: faltan datos técnicos (${lacks.join(', ')})` });
        return;
      }
      if (type === 'EXPORT_METER' && entry.phases !== 1 && entry.phases !== 3) {
        errors.push({ row: i, message: 'Medidor de inyección cero: Fases debe ser 1 o 3' });
        return;
      }
      const brand = str(get('brand'));
      if (brand) entry.description = `${entry.description} — ${brand}`;
      entries.push(entry);
    } catch (e) {
      if (!(e instanceof CellError)) throw e;
      errors.push({ row: i, message: e.message });
    }
  });
  return { entries, withoutCost, errors };
}
