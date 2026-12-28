/**
 * Diseño → cotización: toma una alternativa del motor, arma la lista de materiales y la
 * cotiza con la regla de precios de la empresa. Lo que no tiene precio se informa como
 * faltante y la cotización queda marcada como incompleta.
 */
import { bestOffer, type CatalogState } from '@sistema-solar/catalog';
import type { DesignResult, SupplyType } from '@sistema-solar/solar-engine';
import { BOS_CATEGORY, designToBom, matchBosAll, type BomItem, type BosEntry } from './bom';
import type { PricingConfig } from './pricing';
import { buildQuote, type MaterialItem, type ProductItem, type Quote, type ServiceItem } from './quote';

export interface QuoteFromDesignOptions {
  date: string;
  penPerUsd: number;
  /** Alternativa elegida (por defecto la primera, la recomendada por el motor). */
  alternativeIndex?: number;
  supply?: SupplyType;
  cableReserve?: number;
  /** Lista de materiales eléctricos de la empresa (cables, protecciones, conectores, estructura). */
  bosList: readonly BosEntry[];
  services?: ServiceItem[];
}

export interface DesignSummary {
  engineVersion: string;
  systemType: DesignResult['systemType'];
  pvKwp: number;
  totalModules: number;
  annualProductionKwh: number;
  batteryUsableKwh?: number;
  status: 'ok' | 'warn' | 'fail';
}

export interface DesignQuote {
  quote: Quote;
  bom: BomItem[];
  /** Materiales que la lista de la empresa no cubre (sin precio). */
  missing: BomItem[];
  /** true solo si TODO el material tiene precio. */
  complete: boolean;
  design: DesignSummary;
}

export class DesignQuoteError extends Error {}

export function quoteFromDesign(
  result: DesignResult,
  state: CatalogState,
  opts: QuoteFromDesignOptions,
  cfg: PricingConfig,
): DesignQuote {
  const idx = opts.alternativeIndex ?? 0;
  const alt = result.alternatives[idx];
  if (!alt) {
    const why = result.rejected.slice(0, 3).map((r) => r.reason).join('; ');
    throw new DesignQuoteError(
      result.alternatives.length === 0
        ? `El diseño no tiene alternativas válidas${why ? `: ${why}` : ''}`
        : `No existe la alternativa ${idx + 1}`,
    );
  }

  const bom = designToBom(alt, { supply: opts.supply, cableReserve: opts.cableReserve });
  const products: ProductItem[] = [];
  const materials: MaterialItem[] = [];
  const missing: BomItem[] = [];
  for (const item of bom) {
    if (item.kind === 'EQUIPMENT') {
      products.push({ productId: item.productId, quantity: item.quantity });
      continue;
    }
    // Se prueban los artículos que cumplen, del más adecuado al menos, hasta uno con precio.
    let placed = false;
    for (const entry of matchBosAll(item.spec, opts.bosList)) {
      let unitCost = entry.unitCost;
      if (entry.productId) {
        const offer = bestOffer(state, entry.productId, opts.date, 'PEN', opts.penPerUsd);
        if (!offer) continue;
        // Producto por pieza (no por metro): va como producto del catálogo.
        if (item.unit !== 'm') {
          products.push({ productId: entry.productId, quantity: item.quantity });
          placed = true;
          break;
        }
        unitCost = offer.unitCost;
      }
      if (unitCost === undefined) continue;
      // Cable por metro: una línea global por circuito (redondear cada metro al sol lo inflaría).
      const perMeter = item.unit === 'm';
      materials.push({
        description: perMeter ? `${entry.description}: ${item.quantity} m (${item.detail ?? ''})`.replace(' ()', '') : entry.description,
        quantity: perMeter ? 1 : item.quantity,
        unit: perMeter ? 'global' : item.unit,
        unitCost: perMeter ? unitCost * item.quantity : unitCost,
        category: BOS_CATEGORY[item.spec.type],
      });
      placed = true;
      break;
    }
    if (!placed) missing.push(item);
  }

  const quote = buildQuote(
    state,
    { date: opts.date, penPerUsd: opts.penPerUsd, products, materials, services: opts.services },
    cfg,
  );
  for (const m of missing) {
    quote.warnings.push(`Sin precio en la lista de materiales: ${m.description} (${m.quantity} ${m.kind === 'BOS' ? m.unit : 'und'}).`);
  }
  for (const c of alt.checks) if (c.status === 'warn') quote.warnings.push(`Diseño: ${c.message}`);


  return {
    quote,
    bom,
    missing,
    complete: missing.length === 0 && quote.complete,
    design: {
      engineVersion: result.engineVersion,
      systemType: result.systemType,
      pvKwp: alt.pvKwp,
      totalModules: alt.totalModules,
      annualProductionKwh: alt.productionAnnualKwh,
      batteryUsableKwh: alt.batteryBank?.usableKwh,
      status: alt.status,
    },
  };
}
