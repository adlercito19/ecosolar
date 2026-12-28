/**
 * Importa el catálogo público de la tienda web de un proveedor y lo guarda en Excel
 * para revisarlo. Programa determinista (no usa IA): respeta robots.txt, se identifica
 * con nombre propio y espacia las consultas.
 *
 * Uso:  npm run importar-web -- https://proveedor.com.pe [carpeta-salida]
 */
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { importFromStore, WebImportError, webImportToWorkbook } from '../src/index';

async function main(): Promise<void> {
  const [url, outDirArg] = process.argv.slice(2);
  if (!url) {
    console.error('Uso: npm run importar-web -- https://proveedor.com.pe [carpeta-salida]');
    process.exit(2);
  }
  const outDir = resolve(outDirArg ?? join(process.env.INIT_CWD ?? process.cwd(), 'importaciones'));
  const host = new URL(url).hostname.replace(/^www\./, '');
  console.log(`Consultando ${host} (con pausas de 2,5 s entre consultas)…`);

  const result = await importFromStore(url, { defaultCurrency: 'PEN', delayMs: 2500 });
  if (result.siteRules.blocksAiAgents) {
    console.log('Aviso: este sitio restringe a los agentes de IA. Este programa no usa IA;');
    console.log('       los datos quedan para tu uso como cliente del proveedor.');
  }

  const date = new Date();
  const wb = webImportToWorkbook(result, { sourceUrl: url, date });
  mkdirSync(outDir, { recursive: true });
  const file = join(outDir, `${host}-${date.toISOString().slice(0, 10)}.xlsx`);
  await wb.xlsx.writeFile(file);

  console.log(`Tienda: ${result.platform}`);
  console.log(`Productos con precio: ${result.rows.length} · sin precio: ${result.withoutPrice.length}`);
  console.log(`Guardado en: ${file}`);
}

main().catch((e: unknown) => {
  console.error(e instanceof WebImportError ? `No se pudo importar: ${e.message}` : e);
  process.exit(1);
});
