/**
 * Genera la tabla offline de Perú (rejilla de 0,5°) desde NASA POWER.
 * Una sola vez; ~1 100 consultas con pausas de 1 s. Si se interrumpe, retoma donde quedó.
 *   npm run generar-tabla-peru
 */
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchPowerAbsoluteMin, fetchPowerClimatology, gridPointsInside, packPoint, type OfflineTableFile, type PackedPoint } from '../src/index';

const dataDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const outline = JSON.parse(readFileSync(join(dataDir, 'peru-outline.json'), 'utf8')) as { coordinates: number[][] };
const partialPath = join(dataDir, 'peru-grid.partial.json');
const finalPath = join(dataDir, 'peru-grid.json');
const STEP = 0.5;
const PAUSE_MS = 1000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function retry<T>(f: () => Promise<T>, what: string): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await f();
    } catch (e) {
      if (i >= 4) throw e;
      console.warn(`  ${what}: ${(e as Error).message} — reintento ${i}`);
      await sleep(5000 * i);
    }
  }
}

const grid = gridPointsInside(outline.coordinates, STEP);
const done: Record<string, PackedPoint> = existsSync(partialPath) ? JSON.parse(readFileSync(partialPath, 'utf8')) : {};
console.log(`Puntos: ${grid.length} · ya descargados: ${Object.keys(done).length}`);

let n = 0;
for (const { lat, lon } of grid) {
  const key = `${lat},${lon}`;
  n++;
  if (done[key]) continue;
  const clim = await retry(() => fetchPowerClimatology(lat, lon), key);
  await sleep(PAUSE_MS);
  const daily = await retry(() => fetchPowerAbsoluteMin(lat, lon), key);
  await sleep(PAUSE_MS);
  done[key] = packPoint({
    lat, lon, elev: clim.cellElevationM, absMinC: daily.absMinC,
    ghi: clim.ghiKwhM2Day, tAvg: clim.tAvgC, tMax: clim.tMaxC,
  });
  if (n % 10 === 0 || n === grid.length) {
    writeFileSync(partialPath, JSON.stringify(done));
    console.log(`${n}/${grid.length}`);
  }
}
writeFileSync(partialPath, JSON.stringify(done));

const file: OfflineTableFile = {
  source: 'NASA POWER (power.larc.nasa.gov), climatología 2001–2025 y mínima absoluta diaria; rejilla 0,5° sobre Perú',
  generatedOn: new Date().toISOString().slice(0, 10),
  resolutionDeg: STEP,
  points: grid.map(({ lat, lon }) => done[`${lat},${lon}`]!),
};
writeFileSync(finalPath + '.tmp', JSON.stringify(file));
renameSync(finalPath + '.tmp', finalPath);
console.log(`Tabla guardada: ${finalPath} (${file.points.length} puntos)`);
