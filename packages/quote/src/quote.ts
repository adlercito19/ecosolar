/**
 * Cotización: equipos del catálogo (costo vigente más bajo entre proveedores) + mano de obra,
 * traslado, viáticos y otros, con la regla de precios de la empresa.
 *
 * Todos los costos se manejan SIN IGV; cada precio unitario con IGV se redondea al siguiente
 * sol (como en el preciario) y el total es la suma de esos precios. El IGV de la cotización
 * se obtiene del total: subtotal = total / 1,18; IGV = total − subtotal.
 */
import { bestOffer, type CatalogState, type Category } from '@sistema-solar/catalog';
import { marginFor, unitPrice, type PricingConfig } from './pricing';

export type QuoteSection = 'EQUIPMENT' | 'LABOR' | 'TRAVEL' | 'OTHER';

export const SECTION_LABELS: Record<QuoteSection, string> = {
  EQUIPMENT: 'Equipos y materiales',
  LABOR: 'Mano de obra e instalación',
  TRAVEL: 'Traslado y viáticos',
  OTHER: 'Otros',
};

export interface ProductItem {
  productId: string;
  quantity: number;
  /** Margen especial para esta línea (si no, el de su categoría). */
  margin?: number;
}

export interface ServiceItem {
  section: Exclude<QuoteSection, 'EQUIPMENT'>;
  description: string;
  quantity: number;
  unit: string;
  /** Costo unitario para la empresa, SIN IGV. */
  unitCost: number;
  /** Margen de la línea (si no, el de la categoría SERVICE o el margen por defecto). */
  margin?: number;
}

/** Material con costo manual (sin IGV), p. ej. de la lista de materiales de la empresa. */
export interface MaterialItem {
  description: string;
  quantity: number;
  unit: string;
  unitCost: number;
  /** Define el margen (CABLE, PROTECTION, STRUCTURE…). */
  category: Category;
  margin?: number;
}

export interface QuoteInput {
  /** Fecha de los costos (AAAA-MM-DD). */
  date: string;
  /** Soles por dólar, para costos del proveedor en USD. */
  penPerUsd: number;
  products: ProductItem[];
  materials?: MaterialItem[];
  services?: ServiceItem[];
}

export interface QuoteLine {
  section: QuoteSection;
  description: string;
  productId?: string;
  supplierId?: string;
  category?: Category;
  quantity: number;
  unit: string;
  unitCost: number;
  margin: number;
  unitPriceWithVat: number;
  unitPriceNet: number;
  totalWithVat: number;
  totalCost: number;
}

export interface QuoteTotals {
  bySection: Record<QuoteSection, number>;
  /** Total a pagar (con IGV). */
  total: number;
  /** Operación gravada (sin IGV). */
  subtotal: number;
  vat: number;
  totalCost: number;
  /** Utilidad bruta sin IGV y margen real sobre la venta. */
  profit: number;
  realMargin: number;
}

export interface Quote {
  date: string;
  currency: 'PEN';
  lines: QuoteLine[];
  totals: QuoteTotals;
  /** Avisos que el usuario debe revisar antes de enviar la cotización. */
  warnings: string[];
  /** Ítems pedidos que NO entraron (sin precio o inexistentes): el total está incompleto. */
  missingItems: string[];
  /** true solo si todo lo pedido tiene precio. No enviar al cliente una cotización incompleta. */
  complete: boolean;
}

const r2 = (x: number) => Math.round(x * 100) / 100;

/** Sobreprecio por redondeo a partir del cual se avisa (precios unitarios bajos: cable por metro…). */
const ROUNDING_WARN = 0.05;

function roundingWarning(description: string, saleNetExact: number, priceNet: number): string | undefined {
  if (saleNetExact <= 0) return undefined;
  const extra = priceNet / saleNetExact - 1;
  return extra > ROUNDING_WARN
    ? `"${description}": el redondeo al sol sube su precio ${Math.round(extra * 100)} %. Considera cotizarlo por rollo o global.`
    : undefined;
}

function checkQuantity(q: number, what: string): void {
  if (!(q > 0) || !Number.isFinite(q)) throw new RangeError(`Cantidad inválida en "${what}"`);
}

export function buildQuote(state: CatalogState, input: QuoteInput, cfg: PricingConfig): Quote {
  const lines: QuoteLine[] = [];
  const warnings: string[] = [];
  const missingItems: string[] = [];
  const defaultMarginCats = new Set<Category>();

  for (const item of input.products) {
    const product = state.products.find((p) => p.id === item.productId);
    if (!product) {
      warnings.push(`Producto ${item.productId} no existe en el catálogo; no se incluyó.`);
      missingItems.push(item.productId);
      continue;
    }
    checkQuantity(item.quantity, product.name);
    const offer = bestOffer(state, product.id, input.date, 'PEN', input.penPerUsd);
    if (!offer) {
      warnings.push(`"${product.name}" no tiene precio vigente; no se incluyó.`);
      missingItems.push(product.name);
      continue;
    }
    if (offer.price.stock === 0) warnings.push(`"${product.name}": el proveedor no tiene stock.`);
    let margin = item.margin;
    if (margin === undefined) {
      const m = marginFor(product.category, cfg);
      margin = m.margin;
      if (m.isDefault) defaultMarginCats.add(product.category);
    }
    const p = unitPrice(offer.unitCost, margin, cfg);
    const rw = roundingWarning(product.name, p.saleNetExact, p.priceNet);
    if (rw) warnings.push(rw);
    lines.push({
      section: 'EQUIPMENT',
      description: product.name,
      productId: product.id,
      supplierId: offer.supplierId,
      category: product.category,
      quantity: item.quantity,
      unit: product.unit,
      unitCost: offer.unitCost,
      margin,
      unitPriceWithVat: p.priceWithVat,
      unitPriceNet: p.priceNet,
      totalWithVat: r2(p.priceWithVat * item.quantity),
      totalCost: offer.unitCost * item.quantity,
    });
  }

  for (const m of input.materials ?? []) {
    checkQuantity(m.quantity, m.description);
    let margin = m.margin;
    if (margin === undefined) {
      const mm = marginFor(m.category, cfg);
      margin = mm.margin;
      if (mm.isDefault) defaultMarginCats.add(m.category);
    }
    const p = unitPrice(m.unitCost, margin, cfg);
    const rw = roundingWarning(m.description, p.saleNetExact, p.priceNet);
    if (rw) warnings.push(rw);
    lines.push({
      section: 'EQUIPMENT',
      description: m.description,
      category: m.category,
      quantity: m.quantity,
      unit: m.unit,
      unitCost: m.unitCost,
      margin,
      unitPriceWithVat: p.priceWithVat,
      unitPriceNet: p.priceNet,
      totalWithVat: r2(p.priceWithVat * m.quantity),
      totalCost: m.unitCost * m.quantity,
    });
  }

  for (const s of input.services ?? []) {
    checkQuantity(s.quantity, s.description);
    let margin = s.margin;
    if (margin === undefined) {
      const m = marginFor('SERVICE', cfg);
      margin = m.margin;
      if (m.isDefault) defaultMarginCats.add('SERVICE');
    }
    const p = unitPrice(s.unitCost, margin, cfg);
    const rw = roundingWarning(s.description, p.saleNetExact, p.priceNet);
    if (rw) warnings.push(rw);
    lines.push({
      section: s.section,
      description: s.description,
      category: 'SERVICE',
      quantity: s.quantity,
      unit: s.unit,
      unitCost: s.unitCost,
      margin,
      unitPriceWithVat: p.priceWithVat,
      unitPriceNet: p.priceNet,
      totalWithVat: r2(p.priceWithVat * s.quantity),
      totalCost: s.unitCost * s.quantity,
    });
  }

  if (defaultMarginCats.size) {
    warnings.push(
      `Se usó el margen por defecto (${Math.round(cfg.defaultMargin * 100)} %) en: ${[...defaultMarginCats].join(', ')}. ` +
        'Defínelo en la configuración de precios si corresponde otro.',
    );
  }

  const bySection: Record<QuoteSection, number> = { EQUIPMENT: 0, LABOR: 0, TRAVEL: 0, OTHER: 0 };
  for (const l of lines) bySection[l.section] += l.totalWithVat;
  for (const k of Object.keys(bySection) as QuoteSection[]) bySection[k] = r2(bySection[k]);
  const total = r2(lines.reduce((a, l) => a + l.totalWithVat, 0));
  const subtotalExact = total / (1 + cfg.vatRate);
  const subtotal = r2(subtotalExact);
  const totalCost = lines.reduce((a, l) => a + l.totalCost, 0);
  const profit = subtotalExact - totalCost;
  return {
    date: input.date,
    currency: 'PEN',
    lines,
    totals: {
      bySection,
      total,
      subtotal,
      vat: r2(total - subtotal), // subtotal + IGV = total, al céntimo
      totalCost: r2(totalCost),
      profit: r2(profit),
      realMargin: subtotalExact > 0 ? profit / subtotalExact : 0,
    },
    warnings: missingItems.length
      ? [...warnings, `COTIZACIÓN INCOMPLETA: faltan ${missingItems.length} ítem(s) sin precio; el total no los incluye.`]
      : warnings,
    missingItems,
    complete: missingItems.length === 0,
  };
}

/** Datos de un viaje a obra, para generar las líneas de traslado y viáticos. */
export interface TripInput {
  /** Distancia de ida, en km. */
  distanceKm: number;
  /** Costo por km del vehículo (combustible + desgaste), sin IGV. */
  costPerKm: number;
  /** Número de viajes de ida y vuelta. */
  roundTrips: number;
  people: number;
  /** Días de trabajo fuera de la base. */
  days: number;
  /** Viático por persona y día (alimentación), sin IGV. */
  perDiem: number;
  /** Hospedaje por persona y noche, sin IGV (0 si regresan cada día). */
  lodgingPerNight?: number;
  nights?: number;
  /** Peajes por viaje de ida y vuelta. */
  tollsPerRoundTrip?: number;
  margin?: number;
}

export function tripServices(t: TripInput): ServiceItem[] {
  const out: ServiceItem[] = [];
  const base = { section: 'TRAVEL' as const, ...(t.margin !== undefined ? { margin: t.margin } : {}) };
  if (t.distanceKm > 0 && t.roundTrips > 0) {
    // Una sola línea global: redondear cada km al siguiente sol inflaría el costo.
    const km = t.roundTrips * 2 * t.distanceKm;
    out.push({ ...base, description: `Movilidad: ${t.roundTrips} viaje(s) ida y vuelta, ${km} km`, quantity: 1, unit: 'global', unitCost: km * t.costPerKm });
  }
  if (t.tollsPerRoundTrip && t.roundTrips > 0) {
    out.push({ ...base, description: 'Peajes', quantity: t.roundTrips, unit: 'viaje', unitCost: t.tollsPerRoundTrip });
  }
  if (t.people > 0 && t.days > 0 && t.perDiem > 0) {
    out.push({ ...base, description: `Viáticos (${t.people} persona(s))`, quantity: t.people * t.days, unit: 'persona-día', unitCost: t.perDiem });
  }
  if (t.lodgingPerNight && t.nights && t.people > 0) {
    out.push({ ...base, description: `Hospedaje (${t.people} persona(s))`, quantity: t.people * t.nights, unit: 'persona-noche', unitCost: t.lodgingPerNight });
  }
  return out;
}
