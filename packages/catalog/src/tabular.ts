/**
 * Lectura de archivos tabulares (Excel .xlsx y CSV) a una matriz de textos.
 * Límites de tamaño para proteger la memoria con archivos maliciosos o corruptos.
 */
import ExcelJS from 'exceljs';

export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_ROWS = 20_000;
export const MAX_COLS = 60;

export interface Sheet {
  name: string;
  rows: string[][];
}

export class ImportFileError extends Error {}

function cellToString(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'object') {
    const v = value as Record<string, unknown>;
    // Fórmula (normal o compartida): se usa el resultado guardado; sin resultado → vacío.
    if ('formula' in v || 'sharedFormula' in v || 'result' in v) return cellToString(v.result);
    if ('text' in v) return cellToString(v.text); // hipervínculo
    if (Array.isArray(v.richText)) return v.richText.map((r: { text?: string }) => r.text ?? '').join('').trim();
    if ('error' in v) return '';
  }
  return String(value);
}

/** Límites contra archivos maliciosos o enormes. */
export const MAX_SHEETS = 30;
export const MAX_CELL_CHARS = 2000;

/** Lee todas las hojas de un .xlsx. */
export async function readXlsx(data: ArrayBuffer | Uint8Array): Promise<Sheet[]> {
  const size = data.byteLength;
  if (size > MAX_FILE_BYTES) throw new ImportFileError('El archivo supera los 10 MB permitidos');
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(data instanceof Uint8Array ? data : new Uint8Array(data));
  } catch {
    throw new ImportFileError('No se pudo leer el archivo: no parece un Excel (.xlsx) válido');
  }
  if (wb.worksheets.length > MAX_SHEETS) throw new ImportFileError(`El archivo tiene más de ${MAX_SHEETS} hojas`);
  const sheets: Sheet[] = [];
  wb.eachSheet((ws) => {
    const rows: string[][] = [];
    ws.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      // Una celda suelta en la fila 1 000 000 no debe crear un millón de filas vacías.
      if (rowNumber > MAX_ROWS) return;
      const cells: string[] = [];
      const count = Math.min(row.cellCount, MAX_COLS);
      for (let c = 1; c <= count; c++) cells.push(cellToString(row.getCell(c).value).slice(0, MAX_CELL_CHARS));
      // Conserva la posición real de la fila (para mostrar "fila 15" al usuario).
      while (rows.length < rowNumber - 1) rows.push([]);
      rows.push(cells);
    });
    sheets.push({ name: ws.name, rows });
  });
  return sheets;
}

/** Detecta el separador más probable de un CSV (en Perú, Excel suele exportar con ";"). */
export function detectDelimiter(text: string): ',' | ';' | '\t' {
  const sample = text.split(/\r?\n/).slice(0, 20).join('\n');
  const counts = { ',': 0, ';': 0, '\t': 0 } as Record<',' | ';' | '\t', number>;
  let inQuotes = false;
  for (const ch of sample) {
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes && ch in counts) counts[ch as ',' | ';' | '\t']++;
  }
  return (Object.entries(counts).sort((a, b) => b[1] - a[1])[0]![0] as ',' | ';' | '\t');
}

/** Parser CSV con comillas (RFC 4180). */
export function readCsv(text: string): Sheet {
  if (text.length > MAX_FILE_BYTES) throw new ImportFileError('El archivo supera los 10 MB permitidos');
  const delim = detectDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delim) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell.trim());
      rows.push(row.slice(0, MAX_COLS));
      row = [];
      cell = '';
      if (rows.length >= MAX_ROWS) break;
    } else cell += ch;
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell.trim());
    rows.push(row.slice(0, MAX_COLS));
  }
  return { name: 'CSV', rows };
}
