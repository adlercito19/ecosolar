/** Correcciones de la revisión ECC (2026-12-04): costos redondeados, tope de costo, SKU y cliente web. */
import { describe, expect, it } from 'vitest';
import { applyImport, buildImportPreview, MAX_UNIT_COST, round4 } from '../src/importPreview';
import type { CatalogState, ImportedRow } from '../src/types';
import { PoliteClient, readBodyLimited, type FetchFn } from '../src/web/client';

const row = (line: number, description: string, unitCost: number | undefined, sku?: string): ImportedRow => ({
  line,
  description,
  unitCost,
  currency: 'USD',
  raw: [],
  ...(sku ? { sku } : {}),
});

const state = (): CatalogState => ({
  suppliers: [{ id: 's1', name: 'Prov', defaultCurrency: 'USD' }],
  products: [{ id: 'p1', name: 'Cable solar 6 mm2', category: 'CABLE', unit: 'm', specs: {} } as CatalogState['products'][number]],
  supplierProducts: [{ supplierId: 's1', productId: 'p1' }],
  prices: [{ supplierId: 's1', productId: 'p1', currency: 'USD', unitCost: 1.2345, validFrom: '2026-01-01', source: 'CSV' }],
});
const opts = { supplierId: 's1', date: '2026-12-01', source: 'CSV' as const };

describe('TS 3: costos con 4 decimales', () => {
  it('un costo que redondea igual al guardado es "Sin cambio"', () => {
    const p = buildImportPreview(state(), [row(2, 'Cable solar 6 mm2', 1.23452)], opts);
    expect(p.rows[0]!.status).toBe('UNCHANGED');
  });
  it('un costo que redondea a cero es ERROR', () => {
    const p = buildImportPreview(state(), [row(2, 'Algo nuevo', 0.00004)], opts);
    expect(p.rows[0]).toMatchObject({ status: 'ERROR' });
    expect(p.rows[0]!.issues[0]).toMatch(/bajo/);
  });
  it('se guarda el costo redondeado', () => {
    const p = buildImportPreview(state(), [row(2, 'Inversor 5kW', 650.123456)], opts);
    const r = applyImport(state(), p, { batchId: 'b', newId: () => 'n1' });
    expect(r.state.prices.at(-1)!.unitCost).toBe(round4(650.123456));
  });
});

describe('TS 4: costo enorme', () => {
  it('se marca ERROR en la vista previa (no rompe el aplicar)', () => {
    const p = buildImportPreview(state(), [row(2, 'Panel 550W', MAX_UNIT_COST), row(3, 'Panel 600W', 1e15), row(4, 'Panel 610W', 120)], opts);
    expect(p.rows.map((r) => r.status)).toEqual(['ERROR', 'ERROR', 'NEW']);
    expect(p.rows[0]!.issues[0]).toMatch(/alto/);
    const r = applyImport(state(), p, { batchId: 'b', newId: () => 'n1' });
    expect(r.pricesAdded).toBe(1);
  });
});

describe('TS 9: completar el código del proveedor', () => {
  it('un vínculo existente sin SKU recibe el de la fila (sin mutar el estado original)', () => {
    const st = state();
    const p = buildImportPreview(st, [row(2, 'Cable solar 6 mm2', 1.5, 'CAB-6')], opts);
    const r = applyImport(st, p, { batchId: 'b', newId: () => 'n1' });
    expect(r.state.supplierProducts).toEqual([{ supplierId: 's1', productId: 'p1', supplierSku: 'CAB-6' }]);
    expect(st.supplierProducts[0]!.supplierSku).toBeUndefined();
  });
  it('no pisa un SKU ya registrado', () => {
    const st = { ...state(), supplierProducts: [{ supplierId: 's1', productId: 'p1', supplierSku: 'OLD' }] };
    const p = buildImportPreview(st, [row(2, 'Cable solar 6 mm2', 1.5)], opts);
    const r = applyImport(st, p, { batchId: 'b', newId: () => 'n1' });
    expect(r.state.supplierProducts[0]!.supplierSku).toBe('OLD');
  });
});

const res = (body: string | undefined, stream?: AsyncIterable<Uint8Array> | ReadableStream<Uint8Array>, headers: Record<string, string> = {}) => ({
  ok: true,
  status: 200,
  headers: { get: (h: string) => headers[h.toLowerCase()] ?? null },
  body: stream ?? null,
  text: async () => body ?? '',
});

describe('Seguridad 3: cuerpo leído en streaming con tope', () => {
  it('corta un stream infinito al pasar maxBytes y lo cancela', async () => {
    let produced = 0;
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>({
      pull(c) {
        produced += 1024;
        c.enqueue(new Uint8Array(1024));
      },
      cancel() {
        cancelled = true;
      },
    });
    await expect(readBodyLimited(res(undefined, stream), 10 * 1024)).rejects.toThrow(/demasiado grande/);
    expect(cancelled).toBe(true);
    expect(produced).toBeLessThan(64 * 1024);
  });
  it('acepta iterables asíncronos (respuesta de node:https) y textos dentro del tope', async () => {
    let returned = false;
    async function* gen() {
      try {
        for (let i = 0; ; i++) yield new TextEncoder().encode('ab');
      } finally {
        returned = true;
      }
    }
    await expect(readBodyLimited(res(undefined, gen()), 100)).rejects.toThrow(/demasiado grande/);
    expect(returned).toBe(true);
    async function* small() {
      yield new TextEncoder().encode('hola ');
      yield new TextEncoder().encode('mundo');
    }
    expect(await readBodyLimited(res(undefined, small()), 100)).toBe('hola mundo');
    expect(await readBodyLimited(res('sin stream'), 100)).toBe('sin stream');
  });
  it('PoliteClient usa el streaming (no res.text()) cuando hay cuerpo', async () => {
    const f: FetchFn = async (url) => {
      if (url.endsWith('/robots.txt')) return res('');
      return { ...res(undefined, new ReadableStream({ pull: (c) => c.enqueue(new Uint8Array(1024 * 1024)) })), text: async () => { throw new Error('no debe usarse'); } };
    };
    await expect(new PoliteClient('https://t.test', { fetchFn: f, delayMs: 0 }).get('/p')).rejects.toThrow(/demasiado grande/);
  });
});

describe('Seguridad 2: redirecciones solo al mismo puerto y sin bajar a http', () => {
  it.each(['https://t.test:8443/x', 'http://t.test/x'])('no sigue %s', async (loc) => {
    const calls: string[] = [];
    const f: FetchFn = async (url) => {
      calls.push(url);
      if (url.endsWith('/robots.txt')) return res('');
      return { ok: false, status: 302, headers: { get: (h: string) => (h === 'location' ? loc : null) }, text: async () => '' };
    };
    await expect(new PoliteClient('https://t.test', { fetchFn: f, delayMs: 0 }).get('/a')).rejects.toThrow(/puerto o protocolo/);
    expect(calls).toEqual(['https://t.test/robots.txt', 'https://t.test/a']);
  });

  it('cierra el cuerpo de la redirección y de una respuesta declarada demasiado grande', async () => {
    let closed = 0;
    const closing = () => new ReadableStream<Uint8Array>({ pull: (c) => c.enqueue(new Uint8Array(1)), cancel: () => void closed++ });
    const f: FetchFn = async (url) => {
      if (url.endsWith('/robots.txt')) return res('');
      if (url.endsWith('/a')) return { ...res(undefined, closing()), status: 302, ok: false, headers: { get: (h: string) => (h === 'location' ? '/big' : null) } };
      return res(undefined, closing(), { 'content-length': String(50 * 1024 * 1024) });
    };
    await expect(new PoliteClient('https://t.test', { fetchFn: f, delayMs: 0 }).get('/a')).rejects.toThrow(/demasiado grande/);
    expect(closed).toBe(2);
  });
});
