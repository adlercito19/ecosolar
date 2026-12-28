/**
 * Regla de precios de la empresa (igual a su preciario):
 *   valor de venta sin IGV = costo sin IGV / (1 − margen)      (margen sobre la venta)
 *   precio con IGV         = valor de venta × (1 + IGV), redondeado HACIA ARRIBA al siguiente sol
 *   valor sin IGV final    = precio con IGV / (1 + IGV)          (valor unitario de la factura)
 */
import type { Category } from '@sistema-solar/catalog';

export interface PricingConfig {
  vatRate: number;
  /** Margen sobre el valor de venta sin IGV, por categoría (0,25 = 25 %). */
  marginByCategory: Partial<Record<Category, number>>;
  /** Para categorías sin margen definido (se avisa en la cotización). */
  defaultMargin: number;
  /** Paso de redondeo del precio con IGV, en soles (1 = siguiente sol entero). */
  roundingStep: number;
}

export const DEFAULT_PRICING: PricingConfig = {
  vatRate: 0.18,
  marginByCategory: { BATTERY: 0.25, INVERTER: 0.25, LIGHTING: 0.3 },
  defaultMargin: 0.25,
  roundingStep: 1,
};

export interface UnitPrice {
  margin: number;
  /** Valor de venta antes de redondear. */
  saleNetExact: number;
  /** Precio unitario con IGV, redondeado. */
  priceWithVat: number;
  /** Valor unitario sin IGV equivalente al precio redondeado (2 decimales). */
  priceNet: number;
  /** Utilidad unitaria sin IGV y margen real después del redondeo. */
  profit: number;
  realMargin: number;
}

/** Redondea hacia arriba al múltiplo del paso, tolerando el error de coma flotante (800,0000001 → 800). */
export function roundUp(value: number, step: number): number {
  if (step <= 0) throw new RangeError('El paso de redondeo debe ser positivo');
  return Math.ceil(value / step - 1e-9) * step;
}

export function marginFor(category: Category, cfg: PricingConfig): { margin: number; isDefault: boolean } {
  const m = cfg.marginByCategory[category];
  return m === undefined ? { margin: cfg.defaultMargin, isDefault: true } : { margin: m, isDefault: false };
}

export function unitPrice(costNet: number, margin: number, cfg: PricingConfig): UnitPrice {
  if (!(costNet >= 0)) throw new RangeError('El costo debe ser un número ≥ 0');
  if (!(margin >= 0 && margin < 1)) throw new RangeError('El margen debe estar entre 0 y 99 %');
  const saleNetExact = costNet / (1 - margin);
  const priceWithVat = roundUp(saleNetExact * (1 + cfg.vatRate), cfg.roundingStep);
  const netExact = priceWithVat / (1 + cfg.vatRate);
  const priceNet = Math.round(netExact * 100) / 100;
  const profit = netExact - costNet;
  return { margin, saleNetExact, priceWithVat, priceNet, profit, realMargin: netExact > 0 ? profit / netExact : 0 };
}
