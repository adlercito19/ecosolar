import { describe, expect, it } from 'vitest';
import { buildImportPreview, buildMatchIndex, findMatch, type CatalogState, type ImportedRow, type Product } from '../src';

const prod = (id: string, name: string, extra: Partial<Product> = {}): Product =>
  ({ id, name, unit: 'und', category: 'OTHER', specs: {}, ...extra }) as Product;

const state: CatalogState = {
  suppliers: [
    { id: 'a', name: 'A', defaultCurrency: 'USD' },
    { id: 'b', name: 'B', defaultCurrency: 'USD' },
  ],
  products: [
    prod('p1', 'Panel Solar 550W Mono', { brand: 'Jinko', model: 'JKM550M' }),
    prod('p2', 'Inversor 5kW'),
    prod('p3', 'Panel Solar 550W mono'), // mismo matchKey que p1: gana el primero
    prod('p4', 'Otro', { brand: 'Jinko', model: 'JKM550M' }), // misma marca+modelo que p1
  ],
  supplierProducts: [
    { supplierId: 'a', productId: 'p2', supplierSku: 'INV-5K' },
    { supplierId: 'a', productId: 'p1', supplierSku: 'inv 5k' }, // misma clave: gana el primero
    { supplierId: 'b', productId: 'p1', supplierSku: 'PAN-550' },
    { supplierId: 'a', productId: 'nope', supplierSku: 'HUERFANO' },
  ],
  prices: [],
};

const row = (r: Partial<ImportedRow>): ImportedRow => ({ line: 1, description: 'x', raw: [], unitCost: 10, currency: 'USD', ...r });

describe('findMatch con índices precalculados', () => {
  const idx = buildMatchIndex(state, 'a');

  it('SKU solo del proveedor, gana el primer vínculo', () => {
    expect(findMatch(idx, row({ sku: 'inv-5k' }))).toMatchObject({ product: { id: 'p2' }, by: 'SKU' });
    // El SKU de otro proveedor no empareja.
    expect(findMatch(idx, row({ sku: 'PAN-550' }))).toBeUndefined();
  });

  it('vínculo a producto inexistente: sigue por marca+modelo o nombre', () => {
    expect(findMatch(idx, row({ sku: 'HUERFANO', description: 'Inversor 5 kW' }))).toMatchObject({ product: { id: 'p2' }, by: 'DESCRIPTION' });
  });

  it('marca + modelo y descripción: gana el primero del catálogo', () => {
    expect(findMatch(idx, row({ brand: 'JINKO', model: 'jkm-550m' }))).toMatchObject({ product: { id: 'p1' }, by: 'BRAND_MODEL' });
    expect(findMatch(idx, row({ description: 'PANEL SOLAR 550W MONO' }))).toMatchObject({ product: { id: 'p1' }, by: 'DESCRIPTION' });
    expect(findMatch(idx, row({ description: 'nada parecido' }))).toBeUndefined();
  });

  it('la vista previa usa el índice (rendimiento con miles de productos)', () => {
    const many: CatalogState = {
      ...state,
      products: Array.from({ length: 20000 }, (_, i) => prod(`q${i}`, `Producto ${i}`)),
      supplierProducts: [],
    };
    const rows = Array.from({ length: 20000 }, (_, i) => row({ line: i + 1, description: `Producto ${i}` }));
    const t = Date.now();
    const p = buildImportPreview(many, rows, { supplierId: 'a', date: '2026-12-01', source: 'EXCEL' });
    expect(Date.now() - t).toBeLessThan(3000);
    expect(p.summary.PRICE_CHANGE).toBe(20000);
  });
});
