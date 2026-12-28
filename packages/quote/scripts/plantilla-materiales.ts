/**
 * Genera la plantilla Excel de la lista de materiales eléctricos de la empresa.
 * Uso:  npm run plantilla-materiales [-- ruta.xlsx]
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { bosTemplateRows, bosTemplateWorkbook } from '../src/index';

const out = resolve(process.argv[2] ?? join(process.env.INIT_CWD ?? process.cwd(), 'importaciones', 'lista-materiales.xlsx'));
if (existsSync(out)) {
  console.error(`Ya existe ${out}: no lo sobrescribo para no borrar tus precios. Indica otra ruta.`);
  process.exit(1);
}
mkdirSync(dirname(out), { recursive: true });
const buf = await bosTemplateWorkbook().xlsx.writeBuffer();
writeFileSync(out, Buffer.from(buf as ArrayBuffer), { flag: 'wx' }); // 'wx': nunca sobrescribe
console.log(`Plantilla con ${bosTemplateRows().length} materiales guardada en: ${out}`);
console.log('Llena el costo (celdas amarillas) de lo que compras; las filas vacías se ignoran.');
