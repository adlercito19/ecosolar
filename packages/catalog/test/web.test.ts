/**
 * Importador web. Datos ficticios con el formato real de WooCommerce Store API y Shopify.
 */
import { describe, expect, it } from 'vitest';
import {
  classify, htmlToText, importFromStore, mapShopifyProduct, mapWooProduct, parseRobots, PoliteClient,
  safeCell, USER_AGENT, WebImportError, webImportToWorkbook, webProductsToRows, type FetchFn,
} from '../src';

const AI_BLOCKING_ROBOTS = `User-agent: *
Content-Signal: search=yes,ai-train=no,use=reference
Allow: /
User-agent: ClaudeBot
Disallow: /
User-agent: GPTBot
Disallow: /
User-agent: *
Disallow: /wp-admin/
Allow: /wp-admin/admin-ajax.php
Disallow: /*?add-to-cart=`;

describe('robots.txt', () => {
  it('aplica reglas y detecta sitios que bloquean agentes de IA', () => {
    const r = parseRobots(AI_BLOCKING_ROBOTS, USER_AGENT);
    expect(r.isAllowed('/wp-json/wc/store/v1/products')).toBe(true);
    expect(r.isAllowed('/wp-admin/')).toBe(false);
    expect(r.isAllowed('/wp-admin/admin-ajax.php')).toBe(true); // regla más específica gana
    expect(r.isAllowed('/tienda?add-to-cart=5')).toBe(false);
    expect(r.blocksAiAgents).toBe(true);
    expect(r.contentSignals).toMatchObject({ 'ai-train': 'no', use: 'reference' });
  });
  it('sitio sin restricciones', () => {
    const r = parseRobots('User-agent: *\nDisallow: /wp-admin/\n\nUser-agent: *\nDisallow:', USER_AGENT);
    expect(r.isAllowed('/wp-json/wc/store/v1/products')).toBe(true);
    expect(r.blocksAiAgents).toBe(false);
  });
  it('un sitio que nos bloquea no se consulta', async () => {
    const calls: string[] = [];
    const fetchFn: FetchFn = async (url) => {
      calls.push(url);
      return { ok: true, status: 200, headers: { get: () => null }, text: async () => 'User-agent: *\nDisallow: /' };
    };
    const c = new PoliteClient('https://tienda.test', { fetchFn, delayMs: 0 });
    await expect(c.get('/wp-json/wc/store/v1/products')).rejects.toBeInstanceOf(WebImportError);
    expect(calls).toEqual(['https://tienda.test/robots.txt']);
  });
});

describe('Cliente educado', () => {
  it('se identifica y espacia las consultas', async () => {
    const headers: Array<Record<string, string> | undefined> = [];
    const sleeps: number[] = [];
    const fetchFn: FetchFn = async (_url, init) => {
      headers.push(init?.headers);
      return { ok: true, status: 200, headers: { get: () => null }, text: async () => '' };
    };
    const c = new PoliteClient('https://tienda.test', { fetchFn, delayMs: 2000, sleep: async (ms) => void sleeps.push(ms) });
    await c.get('/a');
    await c.get('/b');
    expect(headers[0]!['User-Agent']).toBe(USER_AGENT);
    expect(sleeps.length).toBeGreaterThanOrEqual(1);
    expect(sleeps.every((ms) => ms > 0 && ms <= 2000)).toBe(true);
  });
});

const wooItem = (id: number, name: string, price: string, cats: string[], extra: Record<string, unknown> = {}) => ({
  id, name, sku: '', permalink: `https://tienda.test/p/${id}`, short_description: '<p>Ficha <strong>corta</strong></p>',
  description: '<ul><li>Garantía 5 años</li></ul>', is_in_stock: true, categories: cats.map((name) => ({ name })),
  prices: { price, currency_code: 'PEN', currency_minor_unit: 2, price_range: null }, ...extra,
});

describe('WooCommerce', () => {
  it('convierte céntimos, limpia HTML y conserva categorías', () => {
    const p = mapWooProduct(wooItem(1, 'Panel Solar 585Wp Monocristalino', '51562', ['PANELES SOLARES']));
    expect(p.price).toBeCloseTo(515.62, 9);
    expect(p.details).toBe('Ficha corta. | Garantía 5 años.');
    expect(p.categories).toEqual(['PANELES SOLARES']);
    expect(htmlToText('A&amp;B&nbsp;&#8211; C')).toBe('A&B – C');
  });

  it('importa la tienda completa con paginación, quitando IGV', async () => {
    const page1 = [wooItem(1, 'Panel Solar 585Wp Monocristalino', '51562', ['PANELES SOLARES'])];
    const page2 = [wooItem(2, 'Inversor Cargador 6000W 48V MPPT 120A', '214800', ['INVERSORES'], { is_in_stock: false })];
    const fetchFn: FetchFn = async (url) => {
      const u = new URL(url);
      const body = u.pathname === '/robots.txt' ? 'User-agent: *\nDisallow: /wp-admin/'
        : u.searchParams.get('per_page') === '1' ? JSON.stringify(page1)
        : u.searchParams.get('page') === '2' ? JSON.stringify(page2) : JSON.stringify(page1);
      return { ok: true, status: 200, headers: { get: (h: string) => (h.toLowerCase() === 'x-wp-totalpages' ? '2' : null) }, text: async () => body };
    };
    const r = await importFromStore('https://tienda.test/', { defaultCurrency: 'PEN', fetchFn, delayMs: 0 });
    expect(r.platform).toBe('WOOCOMMERCE');
    expect(r.rows).toHaveLength(2);
    expect(r.rows[0]!.unitCost).toBeCloseTo(515.62 / 1.18, 9);
    expect(r.rows[1]!.available).toBe(false);
    expect(r.siteRules.blocksAiAgents).toBe(false);
  });

  it('sin catálogo público avisa y sugiere otra vía', async () => {
    const fetchFn: FetchFn = async (url) => ({
      ok: !url.endsWith('robots.txt'), status: url.endsWith('robots.txt') ? 404 : 404, headers: { get: () => null }, text: async () => 'no',
    });
    await expect(importFromStore('https://web.test', { defaultCurrency: 'PEN', fetchFn, delayMs: 0 })).rejects.toThrow(/Excel/);
  });
});

describe('Shopify', () => {
  it('producto de una variante', () => {
    const [p] = mapShopifyProduct(
      { id: 9, title: 'Batería LiFePO4 12.8V 100Ah', handle: 'bat-100', product_type: 'Baterías', tags: 'litio, solar', variants: [{ sku: 'B100', price: '899.00', available: true }] },
      'https://shop.test',
    );
    expect(p).toMatchObject({ sku: 'B100', price: 899, inStock: true, url: 'https://shop.test/products/bat-100' });
    expect(p!.categories).toEqual(['Baterías', 'litio', 'solar']);
    expect(webProductsToRows([p!], { defaultCurrency: 'PEN', pricesIncludeVat: false })[0]!.unitCost).toBe(899);
  });

  it('una fila por variante (cada potencia con su precio) y sin variantes no se cae', () => {
    const ps = mapShopifyProduct(
      { id: 5, title: 'Panel Solar', handle: 'panel', variants: [{ id: 1, title: '450W', sku: 'P450', price: '400' }, { id: 2, title: '550W', sku: 'P550', price: '480' }] },
      'https://shop.test',
    );
    expect(ps.map((p) => [p.name, p.price])).toEqual([['Panel Solar — 450W', 400], ['Panel Solar — 550W', 480]]);
    expect(ps[0]!.externalId).not.toBe(ps[1]!.externalId);
    expect(mapShopifyProduct({ id: 6, title: 'Sin variantes', handle: 'x' } as never, 'https://shop.test')).toHaveLength(1);
  });
});

describe('Seguridad del importador (revisión ECC)', () => {
  const ok = (body: string, extra: Record<string, string> = {}) => ({ ok: true, status: 200, headers: { get: (h: string) => extra[h.toLowerCase()] ?? null }, text: async () => body });

  it('no permite direcciones internas o locales', () => {
    for (const u of ['http://localhost', 'http://127.0.0.1', 'http://169.254.169.254', 'http://10.0.0.5', 'http://192.168.1.1', 'http://[::1]', 'http://intranet.internal'])
      expect(() => new PoliteClient(u), u).toThrow(/internas o locales/);
    expect(() => new PoliteClient('ftp://tienda.test')).toThrow(/http/);
    expect(() => new PoliteClient('no es url')).toThrow(/inválida/);
    expect(() => new PoliteClient('https://ecosolarperu.com')).not.toThrow();
  });

  it('robots.txt con error 5xx o sin conexión: no continúa; 404: permitido', async () => {
    const r5: FetchFn = async () => ({ ok: false, status: 503, headers: { get: () => null }, text: async () => '' });
    await expect(new PoliteClient('https://t.test', { fetchFn: r5, delayMs: 0 }).loadRobots()).rejects.toThrow(/503/);
    const down: FetchFn = async () => { throw new Error('ECONNRESET'); };
    await expect(new PoliteClient('https://t.test', { fetchFn: down, delayMs: 0 }).loadRobots()).rejects.toThrow(/no se continúa/);
    const r4: FetchFn = async () => ({ ok: false, status: 404, headers: { get: () => null }, text: async () => '' });
    expect((await new PoliteClient('https://t.test', { fetchFn: r4, delayMs: 0 }).loadRobots()).isAllowed('/x')).toBe(true);
  });

  it('redirección a otro dominio no se sigue; a www del mismo sí', async () => {
    const calls: string[] = [];
    const f: FetchFn = async (url) => {
      calls.push(url);
      if (url.endsWith('/robots.txt')) return ok('');
      if (url.includes('evil')) return ok('[]');
      if (url.startsWith('https://t.test/a')) return { ok: false, status: 302, headers: { get: (h: string) => (h === 'location' ? 'https://www.t.test/a2' : null) }, text: async () => '' };
      if (url.startsWith('https://www.t.test/a2')) return ok('{"x":1}');
      return { ok: false, status: 301, headers: { get: (h: string) => (h === 'location' ? 'http://evil.test/' : null) }, text: async () => '' };
    };
    const c = new PoliteClient('https://t.test', { fetchFn: f, delayMs: 0 });
    expect((await c.get('/a')).body).toBe('{"x":1}');
    await expect(c.get('/b')).rejects.toThrow(/otro dominio/);
    expect(calls.some((u) => u.includes('evil'))).toBe(false);
  });

  it('respuesta demasiado grande (declarada o real) se corta', async () => {
    const big: FetchFn = async (url) => (url.endsWith('/robots.txt') ? ok('') : ok('x', { 'content-length': String(50 * 1024 * 1024) }));
    await expect(new PoliteClient('https://t.test', { fetchFn: big, delayMs: 0 }).get('/p')).rejects.toThrow(/demasiado grande/);
  });

  it('HTML en lugar de JSON da un error claro', async () => {
    const html: FetchFn = async (url) => ok(url.endsWith('/robots.txt') ? '' : '<html>error</html>', { 'x-wp-totalpages': '1' });
    await expect(importFromStore('https://t.test', { defaultCurrency: 'PEN', fetchFn: html, delayMs: 0 })).rejects.toThrow(WebImportError);
  });

  it('enlaces del producto solo http(s) y del mismo sitio; textos sin caracteres de control', () => {
    const p = mapWooProduct({ id: 1, name: 'A&#7;B', permalink: 'javascript:alert(1)' }, 'https://t.test');
    expect(p.url).toBeUndefined();
    expect(p.name).toBe('A B');
    expect(mapWooProduct({ id: 2, name: 'x', permalink: 'https://www.t.test/p/2' }, 'https://t.test').url).toBe('https://www.t.test/p/2');
    expect(safeCell('=HYPERLINK("x")')).toBe(`'=HYPERLINK("x")`);
    expect(safeCell('Panel 550W')).toBe('Panel 550W');
  });
});

describe('Clasificación de nombres reales de tiendas (precisión antes que cantidad)', () => {
  it.each([
    ['Inversor SPF 48V 8KW MPPT 120A', 'INVERSORES', { type: 'OFF_GRID', maxChargeCurrentA: 120 }],
    ['Inversor Híbrido 12000W 48V Doble MPPT 160A', '', { type: 'HYBRID', maxChargeCurrentA: 160 }],
    ['INVERSOR 48V 8000VA/8000W / CONTROLADOR MPPT 150A PV 500V', '', { maxDcVoltageV: 500, maxChargeCurrentA: 150 }],
    ['Controlador Carga MPPT 60A 12/24/48V', '', { type: 'MPPT', maxOutputCurrentA: 60, batteryVoltagesV: [12, 24, 48] }],
    ['Controlador MPPT 150V 60A', '', { maxPvVoltageV: 150, maxOutputCurrentA: 60 }],
    ['Controlador MPPT 150/35', '', { maxPvVoltageV: 150, maxOutputCurrentA: 35 }],
    ['Kit Solar Híbrido 4kW con Batería de Litio 5.12kWh y 3 Paneles', 'KITS SOLARES', {}],
    ['PASTORAL SOLAR 300W', 'LUMINARIAS SOLARES', {}],
    ['Terma Solar 150 litros', 'TERMAS SOLARES', {}],
  ])('%s', (name, hint, specs) => {
    const c = classify(name, hint);
    expect(c.specs).toMatchObject(specs);
  });

  it('no inventa datos ambiguos', () => {
    const a = classify('Inversor Onda Pura 300W 12V');
    expect(a.specs.maxDcVoltageV).toBeUndefined();
    const b = classify('Controlador Carga MPPT 60A 12/24/48V');
    expect(b.specs.maxPvVoltageV).toBeUndefined();
    const c = classify('Inversor 5000W 48V', 'INVERSORES', 'Conexión a red eléctrica de respaldo');
    expect(c.specs.type).not.toBe('ON_GRID'); // con batería no es "solo red"
    expect(classify('Kit Solar Litio 3.2kW con 2 Paneles 590W').category).toBe('KIT');
    expect(classify('PASTORAL SOLAR 300W').category).toBe('LIGHTING');
    expect(classify('Terma Solar 150 litros').category).toBe('WATER_HEATER');
  });
});

describe('Exportación a Excel para revisión', () => {
  it('genera hojas Productos, Sin precio e Información con costo sin IGV', async () => {
    const items = [
      wooItem(1, 'Panel Solar 585Wp Monocristalino', '59000', ['PANELES SOLARES']),
      wooItem(2, 'Batería Litio 51.2V 100Ah', '', ['BATERIAS']),
    ];
    const fetchFn: FetchFn = async (url) => {
      const body = url.endsWith('/robots.txt') ? AI_BLOCKING_ROBOTS : JSON.stringify(items);
      return { ok: true, status: 200, headers: { get: () => '1' }, text: async () => body };
    };
    const r = await importFromStore('https://tienda.test', { defaultCurrency: 'PEN', fetchFn, delayMs: 0 });
    const wb = webImportToWorkbook(r, { sourceUrl: 'https://tienda.test', date: new Date('2026-12-03T12:00:00Z') });
    const ws = wb.getWorksheet('Productos')!;
    expect(ws.rowCount).toBe(2);
    expect(ws.getRow(2).getCell('category').value).toBe('PV_MODULE');
    expect(ws.getRow(2).getCell('cost').value).toBe(500);
    expect(ws.getRow(2).getCell('price').value).toBe(590);
    expect(wb.getWorksheet('Sin precio')!.getRow(2).getCell('name').value).toBe('Batería Litio 51.2V 100Ah');
    const info = wb.getWorksheet('Información')!;
    const values = info.getColumn(2).values.map(String).join('|');
    expect(values).toContain('ai-train=no');
    expect(values).toContain('Sí (no se usó IA)');
  });
});
