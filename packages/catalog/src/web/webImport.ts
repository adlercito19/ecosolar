/**
 * Importación desde la web de un proveedor: detecta la tienda, descarga su catálogo
 * público y lo convierte en filas de importación (mismo flujo que el Excel:
 * vista previa → aprobación → historial).
 */
import { detectCurrency } from '../text';
import type { Currency, ImportedRow } from '../types';
import { PoliteClient, WebImportError, type ClientOptions } from './client';
import { detectStorePlatform, fetchShopifyProducts, fetchWooProducts, type StorePlatform, type WebProduct } from './stores';

export interface WebImportOptions extends ClientOptions {
  defaultCurrency: Currency;
  /**
   * Los precios publicados incluyen IGV. En Perú los precios al consumidor deben mostrarse
   * con impuestos, por eso es `true` por defecto en tiendas web.
   */
  pricesIncludeVat?: boolean;
  vatRate?: number;
}

export interface WebImportResult {
  platform: StorePlatform;
  products: WebProduct[];
  rows: ImportedRow[];
  /** Productos sin precio publicado ("consultar"). */
  withoutPrice: WebProduct[];
  /** Señales del sitio sobre uso por IA (informativo; nunca se usa IA si el sitio la restringe). */
  siteRules: { blocksAiAgents: boolean; contentSignals: Record<string, string> };
}

export function webProductsToRows(products: WebProduct[], opts: WebImportOptions): ImportedRow[] {
  const vat = opts.pricesIncludeVat ?? true;
  const rate = opts.vatRate ?? 0.18;
  return products
    .filter((p) => p.price !== undefined)
    .map((p, i) => {
      const code = p.currency?.toUpperCase();
      const currency: Currency =
        code === 'PEN' || code === 'USD' ? code : (detectCurrency(code ?? '') ?? opts.defaultCurrency);
      return {
        line: i + 1,
        sku: p.sku,
        description: p.name,
        unitCost: vat ? p.price! / (1 + rate) : p.price!,
        currency,
        categoryHint: p.categories.join(' '),
        details: p.details,
        available: p.inStock,
        raw: [p.externalId, p.url ?? ''],
      };
    });
}

export async function importFromStore(baseUrl: string, opts: WebImportOptions): Promise<WebImportResult> {
  const client = new PoliteClient(baseUrl, opts);
  const robots = await client.loadRobots();
  const platform = await detectStorePlatform(client);
  if (!platform) {
    throw new WebImportError(
      'No se encontró un catálogo público (WooCommerce o Shopify). Usa la lista del proveedor en Excel/PDF.',
    );
  }
  const products = platform === 'WOOCOMMERCE' ? await fetchWooProducts(client) : await fetchShopifyProducts(client);
  return {
    platform,
    products,
    rows: webProductsToRows(products, opts),
    withoutPrice: products.filter((p) => p.price === undefined),
    siteRules: { blocksAiAgents: robots.blocksAiAgents, contentSignals: robots.contentSignals },
  };
}
