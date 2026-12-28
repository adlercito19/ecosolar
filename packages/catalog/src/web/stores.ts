/**
 * Lectura del catálogo público de tiendas WooCommerce (Store API) y Shopify (products.json).
 * No se "lee" el diseño de la página: se usan los datos estructurados que la tienda publica.
 */
import type { PoliteClient } from './client';
import { WebImportError } from './client';

export type StorePlatform = 'WOOCOMMERCE' | 'SHOPIFY';

/** Producto tal como lo publica la tienda, normalizado. */
export interface WebProduct {
  externalId: string;
  sku?: string;
  name: string;
  /** Texto plano de la descripción corta + descripción. */
  details?: string;
  /** Precio en unidades monetarias (no céntimos). */
  price?: number;
  currency?: string;
  inStock?: boolean;
  categories: string[];
  url?: string;
}

/** Quita etiquetas HTML y entidades comunes. */
export function htmlToText(html: string | undefined | null): string {
  if (!html) return '';
  return String(html)
    .slice(0, MAX_HTML_CHARS)
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|li|div|h\d)>/gi, '. ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&rsquo;|&lsquo;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, d: string) => {
      const n = Number(d);
      return n >= 32 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : ' ';
    })
    // Caracteres de control (no válidos en Excel/XML).
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ')
    .replace(/\s*\.\s*(\.\s*)+/g, '. ')
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,;:])/g, '$1')
    .trim();
}

const MAX_PAGES = 50;
/** Límites contra respuestas enormes o maliciosas. */
export const MAX_PRODUCTS = 20_000;
const MAX_HTML_CHARS = 60_000;
const cap = (x: unknown, n: number): string | undefined => (typeof x === 'string' && x.trim() ? x.trim().slice(0, n) : undefined);

/** Enlace solo si es http(s) y del mismo sitio que la tienda. */
export function safeProductUrl(url: unknown, origin: string): string | undefined {
  if (typeof url !== 'string') return undefined;
  try {
    const u = new URL(url, origin);
    const host = (h: string) => h.toLowerCase().replace(/^www\./, '');
    if ((u.protocol !== 'https:' && u.protocol !== 'http:') || host(u.hostname) !== host(new URL(origin).hostname)) return undefined;
    return u.href.slice(0, 500);
  } catch {
    return undefined;
  }
}

function parseJson(body: string): unknown {
  try {
    return JSON.parse(body);
  } catch {
    throw new WebImportError('La tienda devolvió una respuesta que no es JSON (¿página de error?)');
  }
}

// ── WooCommerce ──

interface WooProduct {
  id: number;
  sku?: string;
  name: string;
  permalink?: string;
  short_description?: string;
  description?: string;
  is_in_stock?: boolean;
  categories?: Array<{ name: string }>;
  prices?: { price?: string; currency_code?: string; currency_minor_unit?: number; price_range?: { min_amount?: string } | null };
}

export function mapWooProduct(p: WooProduct, origin?: string): WebProduct {
  const minor = p.prices?.currency_minor_unit ?? 2;
  const rawPrice = p.prices?.price_range?.min_amount ?? p.prices?.price;
  const price = rawPrice !== undefined && rawPrice !== '' ? Number(rawPrice) / 10 ** minor : undefined;
  const details = [htmlToText(p.short_description), htmlToText(p.description)].filter(Boolean).join(' | ');
  return {
    externalId: String(p.id).slice(0, 64),
    sku: cap(p.sku, 100),
    name: htmlToText(p.name).slice(0, 300),
    details: details ? details.slice(0, 4000) : undefined,
    price: price !== undefined && Number.isFinite(price) && price > 0 ? price : undefined,
    currency: cap(p.prices?.currency_code, 3),
    inStock: typeof p.is_in_stock === 'boolean' ? p.is_in_stock : undefined,
    categories: (Array.isArray(p.categories) ? p.categories : []).slice(0, 20).map((c) => htmlToText(c?.name).slice(0, 100)),
    url: origin ? safeProductUrl(p.permalink, origin) : cap(p.permalink, 500),
  };
}

export async function fetchWooProducts(client: PoliteClient): Promise<WebProduct[]> {
  const out: WebProduct[] = [];
  let totalPages = 1;
  for (let page = 1; page <= Math.min(totalPages, MAX_PAGES); page++) {
    const res = await client.get(`/wp-json/wc/store/v1/products?per_page=100&page=${page}`);
    if (res.status !== 200) throw new WebImportError(`La tienda respondió ${res.status}`);
    const data = parseJson(res.body) as WooProduct[];
    if (!Array.isArray(data)) throw new WebImportError('Respuesta inesperada de la tienda');
    totalPages = Number(res.headers.get('x-wp-totalpages') ?? '1') || 1;
    out.push(...data.filter((p) => p && typeof p === 'object').map((p) => mapWooProduct(p, client.origin)));
    if (out.length > MAX_PRODUCTS) throw new WebImportError(`La tienda tiene más de ${MAX_PRODUCTS} productos`);
    if (data.length === 0) break;
  }
  return out;
}

// ── Shopify ──

interface ShopifyProduct {
  id: number;
  title: string;
  handle: string;
  body_html?: string;
  product_type?: string;
  tags?: string[] | string;
  variants?: Array<{ sku?: string; price?: string; available?: boolean; title?: string; id?: number }>;
}

/** Un producto por variante (p. ej. distintas potencias o kits con precio propio). */
export function mapShopifyProduct(p: ShopifyProduct, origin: string): WebProduct[] {
  const variants = Array.isArray(p.variants) && p.variants.length ? p.variants : [{}];
  const tags = Array.isArray(p.tags) ? p.tags : String(p.tags ?? '').split(',').map((t) => t.trim()).filter(Boolean);
  const baseName = (cap(p.title, 300) ?? '').trim();
  const details = htmlToText(p.body_html).slice(0, 4000) || undefined;
  const categories = [p.product_type, ...tags].filter((x): x is string => typeof x === 'string' && !!x).slice(0, 20).map((x) => x.slice(0, 100));
  return variants.slice(0, 100).map((v: { sku?: string; price?: string; available?: boolean; title?: string; id?: number }, i) => {
    const price = v?.price ? Number(v.price) : undefined;
    const vt = cap(v?.title, 100);
    const multi = variants.length > 1;
    return {
      externalId: multi ? `${p.id}-${v?.id ?? i}` : String(p.id),
      sku: cap(v?.sku, 100),
      name: multi && vt && vt !== 'Default Title' ? `${baseName} — ${vt}` : baseName,
      details,
      price: price !== undefined && Number.isFinite(price) && price > 0 ? price : undefined,
      inStock: typeof v?.available === 'boolean' ? v.available : undefined,
      categories,
      url: safeProductUrl(`/products/${encodeURIComponent(String(p.handle ?? ''))}`, origin),
    };
  });
}

export async function fetchShopifyProducts(client: PoliteClient): Promise<WebProduct[]> {
  const out: WebProduct[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const res = await client.get(`/products.json?limit=250&page=${page}`);
    if (res.status !== 200) throw new WebImportError(`La tienda respondió ${res.status}`);
    const data = parseJson(res.body) as { products?: ShopifyProduct[] };
    const products = Array.isArray(data?.products) ? data.products : [];
    out.push(...products.filter((p) => p && typeof p === 'object').flatMap((p) => mapShopifyProduct(p, client.origin)));
    if (out.length > MAX_PRODUCTS) throw new WebImportError(`La tienda tiene más de ${MAX_PRODUCTS} productos`);
    if (products.length < 250) break;
  }
  return out;
}

/** Detecta la plataforma probando sus catálogos públicos (sin descargar todo). */
export async function detectStorePlatform(client: PoliteClient): Promise<StorePlatform | undefined> {
  try {
    const woo = await client.get('/wp-json/wc/store/v1/products?per_page=1');
    if (woo.status === 200 && Array.isArray(parseJson(woo.body))) return 'WOOCOMMERCE';
  } catch (e) {
    if (e instanceof WebImportError && /robots/.test(e.message)) throw e;
  }
  try {
    const shop = await client.get('/products.json?limit=1');
    if (shop.status === 200 && Array.isArray((parseJson(shop.body) as { products?: unknown }).products)) return 'SHOPIFY';
  } catch (e) {
    if (e instanceof WebImportError && /robots/.test(e.message)) throw e;
  }
  return undefined;
}
