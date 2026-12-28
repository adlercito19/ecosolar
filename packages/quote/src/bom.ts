/**
 * Lista de materiales (BOM) a partir de una alternativa del motor de dimensionamiento.
 *
 * Equipos principales: van directo al producto del catálogo (el motor usa los mismos ids).
 * Materiales eléctricos (cables, protecciones, conectores, estructura): el motor da la
 * ESPECIFICACIÓN (sección, corriente, voltaje); `matchBos` busca en la lista de materiales de
 * la empresa el artículo que la cumple. Lo que no se encuentra queda como faltante: nunca
 * se inventa un precio.
 */
import type { Alternative, CircuitRole, SupplyType } from '@sistema-solar/solar-engine';
import type { Category } from '@sistema-solar/catalog';

export type BosType =
  | 'CABLE_PV'
  | 'CABLE_AC'
  | 'CABLE_BATTERY'
  | 'FUSE_PV'
  | 'BATTERY_FUSE'
  | 'DC_DISCONNECT'
  | 'DC_SPD'
  | 'AC_BREAKER'
  | 'RCD'
  | 'MC4_PAIR'
  | 'STRUCTURE'
  | 'EXPORT_METER';

/** Requisito técnico de un material eléctrico. */
export interface BosSpec {
  type: BosType;
  /** Cables: sección mínima [mm²]. */
  sectionMm2?: number;
  /** Fusibles e interruptores: corriente nominal exacta [A] (diferencial: mínima). */
  ratingA?: number;
  /** Seccionador: corriente mínima [A]. */
  minCurrentA?: number;
  /** Seccionador, SPD, fusible FV: voltaje DC mínimo [V]. */
  minVoltageV?: number;
  poles?: number;
  sensitivityMa?: number;
  rcdType?: 'A' | 'B';
  /** Medidor de inyección cero: marca del inversor con la que debe ser compatible. */
  inverterBrand?: string;
  /** Medidor de inyección cero: fases del suministro que mide. */
  phases?: 1 | 3;
}

export type BomItem =
  | { kind: 'EQUIPMENT'; productId: string; description: string; quantity: number }
  | { kind: 'BOS'; spec: BosSpec; description: string; quantity: number; unit: string; detail?: string };

export interface BomOptions {
  /** Suministro (para los polos del interruptor AC). Si falta, se deduce de las fases del inversor. */
  supply?: SupplyType;
  /** Reserva de cable (0,10 = 10 %). */
  cableReserve?: number;
  /**
   * Sistemas con red: incluir el medidor de inyección cero (por defecto sí: en Perú la energía
   * inyectada no se paga y la distribuidora puede exigir que no se inyecte).
   */
  zeroExport?: boolean;
}

/** Marca normalizada para comparar ("Huawei", "HUAWEI " → "huawei"; "Genérico" → "generico"). */
export function brandKey(s: string | undefined): string {
  return (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
}
/** Medidor válido para cualquier marca de inversor (se usa solo si no hay uno de la marca). */
export const GENERIC_BRAND = 'generico';

function acConductors(phases: 1 | 3, supply: SupplyType | undefined): { conductors: number; poles: number } {
  if (phases === 1) return { conductors: 3, poles: 2 }; // L + N + PE
  return supply === 'TRI_220' ? { conductors: 4, poles: 3 } : { conductors: 5, poles: 4 }; // 3L (+N) + PE
}

export function designToBom(alt: Alternative, opts: BomOptions = {}): BomItem[] {
  const reserve = 1 + (opts.cableReserve ?? 0.1);
  const items: BomItem[] = [];
  const invQty = alt.inverterQuantity;
  const ctrl = alt.controllerArray;

  // ── Equipos principales ──
  items.push({ kind: 'EQUIPMENT', productId: alt.module.id, description: `${alt.module.brand} ${alt.module.model}`.trim(), quantity: alt.totalModules });
  items.push({ kind: 'EQUIPMENT', productId: alt.inverter.id, description: `${alt.inverter.brand} ${alt.inverter.model}`.trim(), quantity: invQty });
  if (alt.batteryBank) {
    const b = alt.batteryBank.battery;
    items.push({ kind: 'EQUIPMENT', productId: b.id, description: `${b.brand} ${b.model}`.trim(), quantity: alt.batteryBank.totalUnits });
  }
  if (ctrl) {
    const c = ctrl.controller;
    items.push({ kind: 'EQUIPMENT', productId: c.id, description: `${c.brand} ${c.model}`.trim(), quantity: ctrl.quantity });
  }

  // ── Strings y entradas DC ──
  const totalStrings = alt.strings
    ? alt.strings.totalStrings * invQty
    : ctrl
      ? ctrl.stringsPerController * ctrl.quantity
      : 0;
  const dcInputs = alt.strings
    ? alt.strings.stringsPerMppt.filter((n) => n > 0).length * invQty
    : ctrl
      ? ctrl.quantity
      : 0;

  // ── Cables (ida y vuelta por circuito + reserva) ──
  // Redondeo hacia arriba tolerando el error de coma flotante (110,00000000000001 → 110).
  const meters = (x: number) => Math.ceil(x - 1e-9);
  for (const c of alt.conductors) {
    const role: CircuitRole = c.role;
    switch (role) {
      case 'AC_OUTPUT': {
        const { conductors } = acConductors(alt.inverter.phases, opts.supply);
        items.push({
          kind: 'BOS', spec: { type: 'CABLE_AC', sectionMm2: c.sectionMm2 },
          description: `Cable AC ${c.sectionMm2} mm²`,
          detail: `${conductors} conductores × ${c.lengthM} m × ${invQty} + reserva`,
          quantity: meters(conductors * c.lengthM * invQty * reserve), unit: 'm',
        });
        break;
      }
      case 'PV_STRING':
      case 'BATTERY':
      case 'CONTROLLER_BATTERY': {
        const runs = role === 'PV_STRING' ? totalStrings : role === 'CONTROLLER_BATTERY' ? (ctrl?.quantity ?? 1) : invQty;
        if (runs === 0) break;
        const type: BosType = role === 'PV_STRING' ? 'CABLE_PV' : 'CABLE_BATTERY';
        items.push({
          kind: 'BOS', spec: { type, sectionMm2: c.sectionMm2 },
          description: `${type === 'CABLE_PV' ? 'Cable solar' : 'Cable de batería'} ${c.sectionMm2} mm²`,
          detail: `2 × ${c.lengthM} m × ${runs} + reserva`,
          quantity: meters(2 * c.lengthM * runs * reserve), unit: 'm',
        });
        break;
      }
      default: {
        const never: never = role;
        throw new Error(`Circuito sin clasificar: ${String(never)}`);
      }
    }
  }

  // ── Protecciones ──
  const p = alt.protections;
  const vocCold = p.dc.disconnectMinVoltageV;
  if (p.stringFuseA !== undefined && totalStrings > 0) {
    items.push({
      kind: 'BOS', spec: { type: 'FUSE_PV', ratingA: p.stringFuseA, minVoltageV: vocCold },
      description: `Fusible gPV ${p.stringFuseA} A con portafusible (ambos polos)`,
      quantity: totalStrings * 2, unit: 'und',
    });
  }
  if (dcInputs > 0) {
    items.push({
      kind: 'BOS', spec: { type: 'DC_DISCONNECT', minCurrentA: p.dc.disconnectMinCurrentA, minVoltageV: vocCold },
      description: `Seccionador DC ≥ ${Math.ceil(vocCold)} V / ≥ ${Math.ceil(p.dc.disconnectMinCurrentA)} A`,
      quantity: dcInputs, unit: 'und',
    });
    items.push({
      kind: 'BOS', spec: { type: 'DC_SPD', minVoltageV: p.dc.spdMinUcpvV },
      description: `Protector de sobretensión DC Ucpv ≥ ${Math.ceil(p.dc.spdMinUcpvV)} V`,
      quantity: dcInputs, unit: 'und',
    });
  }
  const { poles } = acConductors(alt.inverter.phases, opts.supply);
  if (p.acBreakerA !== undefined) {
    items.push({
      kind: 'BOS', spec: { type: 'AC_BREAKER', ratingA: p.acBreakerA, poles },
      description: `Interruptor termomagnético ${poles}P ${p.acBreakerA} A`,
      quantity: invQty, unit: 'und',
    });
  }
  items.push({
    kind: 'BOS', spec: { type: 'RCD', ratingA: p.acBreakerA, poles, sensitivityMa: p.rcd.sensitivityMa, rcdType: p.rcd.type },
    description: `Interruptor diferencial ${poles}P ${p.rcd.sensitivityMa} mA tipo ${p.rcd.type}`,
    quantity: invQty, unit: 'und',
  });
  if (p.batteryFuseA !== undefined) {
    items.push({
      kind: 'BOS', spec: { type: 'BATTERY_FUSE', ratingA: p.batteryFuseA },
      description: `Fusible de batería ${p.batteryFuseA} A con portafusible`,
      quantity: invQty, unit: 'und',
    });
  }
  if (p.controllerFuseA !== undefined && ctrl) {
    items.push({
      kind: 'BOS', spec: { type: 'BATTERY_FUSE', ratingA: p.controllerFuseA },
      description: `Fusible salida de controlador ${p.controllerFuseA} A con portafusible`,
      quantity: ctrl.quantity, unit: 'und',
    });
  }

  // ── Medidor de inyección cero (uno por punto de conexión a la red) ──
  const inv = alt.inverter;
  if ((inv.type === 'ON_GRID' || inv.type === 'HYBRID') && inv.zeroExport && opts.zeroExport !== false) {
    const phases: 1 | 3 = opts.supply ? (opts.supply === 'MONO_220' ? 1 : 3) : inv.phases;
    items.push({
      kind: 'BOS', spec: { type: 'EXPORT_METER', inverterBrand: inv.brand, phases },
      description: `Medidor de inyección cero ${phases === 1 ? 'monofásico' : 'trifásico'} compatible con ${inv.brand}`,
      detail: invQty > 1 ? `${invQty} inversores: verificar si el fabricante pide un equipo de control adicional` : undefined,
      quantity: 1, unit: 'und',
    });
  }

  // ── Conectores y estructura ──
  if (totalStrings > 0) {
    items.push({ kind: 'BOS', spec: { type: 'MC4_PAIR' }, description: 'Par de conectores MC4', quantity: totalStrings * 2, unit: 'par' });
  }
  items.push({ kind: 'BOS', spec: { type: 'STRUCTURE' }, description: 'Estructura de montaje (por panel)', quantity: alt.totalModules, unit: 'panel' });
  return items;
}

// ───────────────────── Lista de materiales de la empresa ─────────────────────

/** Artículo de la lista de materiales de la empresa (precio por producto del catálogo o costo manual). */
export interface BosEntry {
  type: BosType;
  description: string;
  unit: string;
  sectionMm2?: number;
  ratingA?: number;
  currentA?: number;
  voltageV?: number;
  poles?: number;
  sensitivityMa?: number;
  rcdType?: 'A' | 'B';
  /** Medidor de inyección cero: fases (1 o 3). */
  phases?: number;
  /** Medidor de inyección cero: marca de inversor compatible ("Genérico" = cualquiera). */
  forBrand?: string;
  /** Producto del catálogo (precio vigente del proveedor) o… */
  productId?: string;
  /** …costo unitario sin IGV, en soles. */
  unitCost?: number;
}

export const BOS_CATEGORY: Record<BosType, Category> = {
  CABLE_PV: 'CABLE',
  CABLE_AC: 'CABLE',
  CABLE_BATTERY: 'CABLE',
  FUSE_PV: 'PROTECTION',
  BATTERY_FUSE: 'PROTECTION',
  DC_DISCONNECT: 'PROTECTION',
  DC_SPD: 'PROTECTION',
  AC_BREAKER: 'PROTECTION',
  RCD: 'PROTECTION',
  MC4_PAIR: 'ACCESSORY',
  STRUCTURE: 'STRUCTURE',
  EXPORT_METER: 'ACCESSORY',
};

const ge = (have: number | undefined, need: number | undefined) => need === undefined || (have !== undefined && have >= need - 1e-9);
const eq = (have: number | undefined, need: number | undefined) => need === undefined || have === need;

/**
 * Artículos que cumplen la especificación, del más adecuado al menos: primero el de menor
 * capacidad que cumple (sección, corriente, voltaje, en ese orden), a igualdad el más barato.
 * El diferencial tipo A va antes que el B (el B solo si el diseño lo exige o no hay A).
 */
export function matchBosAll(spec: BosSpec, list: readonly BosEntry[]): BosEntry[] {
  const ok = list.filter((e) => {
    if (e.type !== spec.type) return false;
    switch (spec.type) {
      case 'CABLE_PV':
      case 'CABLE_AC':
      case 'CABLE_BATTERY':
        return ge(e.sectionMm2, spec.sectionMm2);
      case 'FUSE_PV':
        return eq(e.ratingA, spec.ratingA) && ge(e.voltageV, spec.minVoltageV);
      case 'BATTERY_FUSE':
        return eq(e.ratingA, spec.ratingA);
      case 'AC_BREAKER':
        return eq(e.ratingA, spec.ratingA) && eq(e.poles, spec.poles);
      case 'RCD':
        return (
          eq(e.poles, spec.poles) &&
          eq(e.sensitivityMa, spec.sensitivityMa) &&
          (e.rcdType === spec.rcdType || e.rcdType === 'B') &&
          ge(e.ratingA, spec.ratingA)
        );
      case 'DC_DISCONNECT':
        return ge(e.currentA, spec.minCurrentA) && ge(e.voltageV, spec.minVoltageV);
      case 'DC_SPD':
        return ge(e.voltageV, spec.minVoltageV);
      case 'EXPORT_METER': {
        const b = brandKey(e.forBrand);
        return eq(e.phases, spec.phases) && b !== '' && (b === brandKey(spec.inverterBrand) || b === GENERIC_BRAND);
      }
      default:
        return true;
    }
  });
  const keys = (e: BosEntry): number[] => [
    e.rcdType === 'B' && spec.rcdType !== 'B' ? 1 : 0,
    // Medidor: primero el de la marca del inversor; el genérico solo si no hay.
    spec.type === 'EXPORT_METER' && brandKey(e.forBrand) === GENERIC_BRAND && brandKey(spec.inverterBrand) !== GENERIC_BRAND ? 1 : 0,
    e.sectionMm2 ?? 0,
    e.currentA ?? e.ratingA ?? 0,
    e.voltageV ?? 0,
    e.unitCost ?? Number.MAX_SAFE_INTEGER,
  ];
  return ok.sort((a, b) => {
    const ka = keys(a), kb = keys(b);
    for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i]! - kb[i]!;
    return 0;
  });
}

/** El artículo más adecuado que cumple la especificación. */
export function matchBos(spec: BosSpec, list: readonly BosEntry[]): BosEntry | undefined {
  return matchBosAll(spec, list)[0];
}
