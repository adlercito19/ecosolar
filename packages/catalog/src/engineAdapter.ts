/**
 * Convierte el catálogo en el `Catalog` del motor de dimensionamiento.
 * Solo entran los productos con ficha técnica completa y precio vigente; el resto se
 * informa con los campos que faltan, para que el usuario complete la ficha.
 */
import { CatalogSchema, type Catalog } from '@sistema-solar/solar-engine';
import { bestOffer } from './prices';
import type { CatalogState, Category, Currency, Product } from './types';

export const REQUIRED_SPECS: Partial<Record<Category, Array<{ key: string; label: string }>>> = {
  PV_MODULE: [
    { key: 'pmaxW', label: 'Potencia máxima (W)' },
    { key: 'vocV', label: 'Voc (V)' },
    { key: 'iscA', label: 'Isc (A)' },
    { key: 'vmpV', label: 'Vmp (V)' },
    { key: 'impA', label: 'Imp (A)' },
    { key: 'tempCoeffPmaxPct', label: 'Coef. temperatura Pmax (%/°C)' },
    { key: 'tempCoeffVocPct', label: 'Coef. temperatura Voc (%/°C)' },
    { key: 'noctC', label: 'NOCT (°C)' },
    { key: 'areaM2', label: 'Área (m²)' },
    { key: 'maxSystemVoltageV', label: 'Voltaje máximo del sistema (V)' },
    { key: 'maxSeriesFuseA', label: 'Fusible máximo en serie (A)' },
  ],
  INVERTER: [
    { key: 'type', label: 'Tipo (red / aislado / híbrido)' },
    { key: 'acRatedPowerW', label: 'Potencia AC continua (W)' },
    { key: 'phases', label: 'Fases' },
    { key: 'maxDcVoltageV', label: 'Voltaje DC máximo (V)' },
    { key: 'mppts', label: 'Entradas MPPT (rango y corrientes)' },
    { key: 'efficiency', label: 'Eficiencia' },
  ],
  BATTERY: [
    { key: 'chemistry', label: 'Tecnología (LFP, AGM, GEL…)' },
    { key: 'nominalVoltageV', label: 'Voltaje nominal (V)' },
    { key: 'capacityAh', label: 'Capacidad (Ah)' },
  ],
  CHARGE_CONTROLLER: [
    { key: 'type', label: 'Tipo (MPPT / PWM)' },
    { key: 'batteryVoltagesV', label: 'Voltajes de batería admitidos' },
    { key: 'maxOutputCurrentA', label: 'Corriente de salida (A)' },
    { key: 'maxPvVoltageV', label: 'Voltaje FV máximo (V)' },
    { key: 'efficiency', label: 'Eficiencia' },
  ],
};

export function missingSpecs(product: Product): string[] {
  const req = REQUIRED_SPECS[product.category];
  if (!req) return [];
  const specs = product.specs as Record<string, unknown>;
  return req.filter(({ key }) => specs[key] === undefined || specs[key] === null).map((r) => r.label);
}

export interface EngineCatalogResult {
  catalog: Catalog;
  /** Productos dimensionables que no pudieron entrar y por qué. */
  excluded: Array<{ productId: string; name: string; reasons: string[] }>;
  /** Proveedor elegido (más barato) por producto incluido. */
  supplierByProduct: Record<string, string>;
}

export interface EngineCatalogOptions {
  date: string;
  currency: Currency;
  /** Soles por dólar. */
  penPerUsd: number;
  /** Excluir productos que todos sus proveedores marcan explícitamente como agotados (desconocido cuenta como disponible). */
  avoidOutOfStock?: boolean;
}

/** true si el producto tiene proveedores y TODOS lo marcan agotado (available === false). Desconocido = disponible. */
export function unavailableEverywhere(state: Pick<CatalogState, 'supplierProducts'>, productId: string): boolean {
  const links = state.supplierProducts.filter((l) => l.productId === productId);
  return links.length > 0 && links.every((l) => l.available === false);
}

export function toEngineCatalog(state: CatalogState, opts: EngineCatalogOptions): EngineCatalogResult {
  const catalog: Catalog = { modules: [], inverters: [], batteries: [], chargeControllers: [] };
  const excluded: EngineCatalogResult['excluded'] = [];
  const supplierByProduct: Record<string, string> = {};

  for (const p of state.products) {
    if (!REQUIRED_SPECS[p.category]) continue;
    const reasons: string[] = [];
    const missing = missingSpecs(p);
    if (missing.length) reasons.push(`Ficha técnica incompleta: ${missing.join(', ')}`);
    const offer = bestOffer(state, p.id, opts.date, opts.currency, opts.penPerUsd);
    if (!offer) reasons.push('Sin precio vigente');
    if (opts.avoidOutOfStock && unavailableEverywhere(state, p.id)) reasons.push('Agotado en todos los proveedores');
    if (reasons.length) {
      excluded.push({ productId: p.id, name: p.name, reasons });
      continue;
    }
    const base = {
      id: p.id,
      brand: p.brand ?? '',
      model: p.model ?? p.name,
      unitCost: offer!.unitCost,
      ...(p.category === 'PV_MODULE' && p.datasheetToConfirm ? { datasheetToConfirm: p.datasheetToConfirm } : {}),
    };
    const item = { ...p.specs, ...base };
    // Validación con el esquema del motor (rangos y tipos).
    const one = CatalogSchema.safeParse({
      modules: p.category === 'PV_MODULE' ? [item] : [],
      inverters: p.category === 'INVERTER' ? [item] : [],
      batteries: p.category === 'BATTERY' ? [item] : [],
      chargeControllers: p.category === 'CHARGE_CONTROLLER' ? [item] : [],
    });
    if (!one.success) {
      excluded.push({
        productId: p.id,
        name: p.name,
        reasons: one.error.issues.map((i) => `Dato inválido en ${String(i.path[i.path.length - 1])}: ${i.message}`),
      });
      continue;
    }
    supplierByProduct[p.id] = offer!.supplierId;
    if (p.category === 'PV_MODULE') catalog.modules.push(one.data.modules[0]!);
    else if (p.category === 'INVERTER') catalog.inverters.push(one.data.inverters[0]!);
    else if (p.category === 'BATTERY') catalog.batteries.push(one.data.batteries[0]!);
    else catalog.chargeControllers.push(one.data.chargeControllers[0]!);
  }
  return { catalog, excluded, supplierByProduct };
}
