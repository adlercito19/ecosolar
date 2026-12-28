/** Consulta de precios vigentes y conversión de moneda. */
import type { CatalogState, Currency, PriceEntry } from './types';

/** Precio vigente de un producto con un proveedor en una fecha (el más reciente ≤ fecha). */
export function currentPrice(
  prices: readonly PriceEntry[],
  productId: string,
  supplierId: string,
  date: string,
): PriceEntry | undefined {
  let best: PriceEntry | undefined;
  for (const p of prices) {
    if (p.productId !== productId || p.supplierId !== supplierId || p.validFrom > date) continue;
    if (!best || p.validFrom >= best.validFrom) best = p;
  }
  return best;
}

export function convert(amount: number, from: Currency, to: Currency, penPerUsd: number): number {
  if (from === to) return amount;
  if (penPerUsd <= 0) throw new RangeError('Tipo de cambio inválido');
  return from === 'USD' ? amount * penPerUsd : amount / penPerUsd;
}

export interface BestOffer {
  supplierId: string;
  price: PriceEntry;
  /** Costo convertido a la moneda pedida. */
  unitCost: number;
}

/** Mejor (más barato) precio vigente entre todos los proveedores del producto. */
export function bestOffer(
  state: CatalogState,
  productId: string,
  date: string,
  currency: Currency,
  penPerUsd: number,
): BestOffer | undefined {
  let best: BestOffer | undefined;
  for (const s of state.suppliers) {
    const p = currentPrice(state.prices, productId, s.id, date);
    if (!p) continue;
    const unitCost = convert(p.unitCost, p.currency, currency, penPerUsd);
    if (!best || unitCost < best.unitCost) best = { supplierId: s.id, price: p, unitCost };
  }
  return best;
}

/** Historial de precios de un producto con un proveedor, del más antiguo al más reciente. */
export function priceHistory(prices: readonly PriceEntry[], productId: string, supplierId: string): PriceEntry[] {
  return prices
    .filter((p) => p.productId === productId && p.supplierId === supplierId)
    .sort((a, b) => a.validFrom.localeCompare(b.validFrom));
}
