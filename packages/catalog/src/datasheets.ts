/**
 * Biblioteca de fichas técnicas. Una ficha se carga UNA vez por modelo (del fabricante) y se
 * vincula a los productos de cualquier proveedor que vendan ese modelo.
 *
 * Precisión antes que cantidad: una ficha solo se aplica por vínculo explícito (revisado) o
 * cuando el código exacto del modelo aparece en el nombre del producto. Marca + potencia no
 * bastan (un "JA 605 W bifacial" puede ser de varias series con distinto Voc).
 */
import { matchKey } from './text';
import type { CatalogState, ControllerSpecs, InverterSpecs, ModuleSpecs, Product } from './types';

export interface ModuleDatasheet {
  /** Identificador estable, p. ej. "trina-tsm-neg19rc20-620". */
  id: string;
  brand: string;
  /** Código exacto del fabricante, con la potencia (p. ej. "TSM-620NEG19RC.20"). */
  model: string;
  specs: ModuleSpecs & {
    tempCoeffIscPct?: number;
    /** El dato de temperatura nominal es NOCT (800 W/m², 20 °C) o NMOT. */
    noctBasis?: 'NOCT' | 'NMOT';
    bifacial?: boolean;
    bifacialityPct?: number;
    cells?: number;
    weightKg?: number;
  };
  /** MANUFACTURER = ficha oficial; SUPPLIER = tabla publicada por el proveedor. */
  source: 'MANUFACTURER' | 'SUPPLIER';
  /**
   * EXACT: el código o los valores del proveedor coinciden exactamente con la ficha.
   * PROBABLE: identificación por descripción; confirmar con la placa del panel.
   */
  identification: 'EXACT' | 'PROBABLE';
  datasheetUrl?: string;
  /** Fecha de verificación (AAAA-MM-DD). */
  checkedOn: string;
  notes?: string;
}

/** Vínculo revisado entre un producto del proveedor (por su nombre) y una ficha. */
export interface DatasheetLink {
  supplierId: string;
  productName: string;
  datasheetId: string;
}

/** Revisa coherencia física de la ficha. Devuelve los problemas encontrados. */
export function validateModuleDatasheet(d: ModuleDatasheet): string[] {
  const s = d.specs;
  const issues: string[] = [];
  const pos = (v: number | undefined, label: string) => {
    if (!(typeof v === 'number' && v > 0)) issues.push(`${label} debe ser un número positivo`);
  };
  pos(s.pmaxW, 'Pmax');
  pos(s.vocV, 'Voc');
  pos(s.iscA, 'Isc');
  pos(s.vmpV, 'Vmp');
  pos(s.impA, 'Imp');
  pos(s.noctC, 'NOCT');
  pos(s.areaM2, 'Área');
  pos(s.maxSystemVoltageV, 'Voltaje máximo del sistema');
  pos(s.maxSeriesFuseA, 'Fusible máximo en serie');
  if (issues.length) return issues;
  const pmp = s.vmpV * s.impA;
  if (Math.abs(pmp / s.pmaxW - 1) > 0.015) issues.push(`Vmp×Imp = ${pmp.toFixed(1)} W no coincide con Pmax ${s.pmaxW} W (±1,5 %)`);
  if (s.vocV <= s.vmpV) issues.push('Voc debe ser mayor que Vmp');
  if (s.iscA <= s.impA) issues.push('Isc debe ser mayor que Imp');
  if (!(s.tempCoeffPmaxPct < 0 && s.tempCoeffPmaxPct > -0.6)) issues.push('Coef. Pmax fuera de rango (−0,6…0 %/°C)');
  if (!(s.tempCoeffVocPct < 0 && s.tempCoeffVocPct > -0.5)) issues.push('Coef. Voc fuera de rango (−0,5…0 %/°C)');
  if (!(s.noctC >= 38 && s.noctC <= 50)) issues.push('NOCT fuera de rango (38…50 °C)');
  const eff = s.pmaxW / (s.areaM2 * 1000);
  if (!(eff > 0.1 && eff < 0.26)) issues.push(`Eficiencia calculada ${Math.round(eff * 1000) / 10} % no es creíble`);
  if (s.maxSeriesFuseA < s.iscA) issues.push('Fusible máximo menor que Isc');
  return issues;
}

/**
 * Busca la ficha cuyo código de modelo aparece en el texto como código completo (no como parte
 * de un código más largo: "JKM585N-72HL4" no debe tomar "JKM585N-72HL4-BDV" ni "…-XYZ").
 * Si varias coinciden, gana la más larga; si aún hay empate, no se aplica ninguna.
 */
export function findDatasheetByCode<T extends { model: string }>(text: string, library: readonly T[]): T | undefined {
  const t = normalizeCode(text);
  const hits = library.filter((d) => {
    const k = normalizeCode(d.model);
    if (k.replace(/[^a-z0-9]/g, '').length < 6) return false;
    let from = 0;
    for (;;) {
      const i = t.indexOf(k, from);
      if (i < 0) return false;
      const before = t[i - 1];
      const after = t[i + k.length];
      // Límite de código: lo que sigue no puede continuarlo ("-BDV", "X", "2"…).
      const okBefore = before === undefined || !/[a-z0-9]/.test(before);
      const okAfter = after === undefined || !/[a-z0-9-]/.test(after) || (after === '-' && !/[a-z0-9]/.test(t[i + k.length + 1] ?? ''));
      if (okBefore && okAfter) return true;
      from = i + 1;
    }
  });
  if (hits.length <= 1) return hits[0];
  const maxLen = Math.max(...hits.map((d) => normalizeCode(d.model).length));
  const longest = hits.filter((d) => normalizeCode(d.model).length === maxLen);
  return longest.length === 1 ? longest[0] : undefined;
}

/** Minúsculas y espacios simples; conserva guiones, barras y puntos del código. */
function normalizeCode(s: string): string {
  return s.toLowerCase().replace(/\s+/g, ' ').trim();
}

export interface ApplyDatasheetsResult {
  state: CatalogState;
  applied: Array<{ productId: string; datasheetId: string; by: 'LINK' | 'MODEL_CODE'; toConfirm: boolean }>;
  problems: Array<{ productId?: string; datasheetId: string; issues: string[] }>;
}

/**
 * Completa la ficha de los paneles del catálogo. No modifica el estado recibido.
 * Una ficha con problemas de coherencia no se aplica.
 */
export function applyModuleDatasheets(
  state: CatalogState,
  library: readonly ModuleDatasheet[],
  links: readonly DatasheetLink[] = [],
): ApplyDatasheetsResult {
  const byId = new Map(library.map((d) => [d.id, d]));
  const problems: ApplyDatasheetsResult['problems'] = [];
  const invalid = new Set<string>();
  for (const d of library) {
    const issues = validateModuleDatasheet(d);
    if (issues.length) {
      invalid.add(d.id);
      problems.push({ datasheetId: d.id, issues });
    }
  }
  const productSuppliers = new Map<string, Set<string>>();
  for (const sp of state.supplierProducts) {
    if (!productSuppliers.has(sp.productId)) productSuppliers.set(sp.productId, new Set());
    productSuppliers.get(sp.productId)!.add(sp.supplierId);
  }

  const applied: ApplyDatasheetsResult['applied'] = [];
  const products: Product[] = state.products.map((p) => {
    if (p.category !== 'PV_MODULE') return p;
    const link = links.find(
      (l) => matchKey(l.productName) === matchKey(p.name) && (productSuppliers.get(p.id)?.has(l.supplierId) ?? true),
    );
    let d: ModuleDatasheet | undefined;
    let by: 'LINK' | 'MODEL_CODE' = 'LINK';
    if (link) {
      d = byId.get(link.datasheetId);
      if (!d) problems.push({ productId: p.id, datasheetId: link.datasheetId, issues: ['La ficha vinculada no existe'] });
    } else {
      d = findDatasheetByCode(p.name, library);
      by = 'MODEL_CODE';
    }
    if (!d || invalid.has(d.id)) return p;
    // Una ficha de otra potencia indica un vínculo equivocado: no se aplica.
    const pmax = (p.specs as { pmaxW?: number }).pmaxW;
    if (pmax !== undefined && Math.abs(pmax - d.specs.pmaxW) > 1) {
      problems.push({ productId: p.id, datasheetId: d.id, issues: [`La ficha es de ${d.specs.pmaxW} W y el producto dice ${pmax} W`] });
      return p;
    }
    applied.push({ productId: p.id, datasheetId: d.id, by, toConfirm: d.identification === 'PROBABLE' });
    const { noctBasis, bifacial, bifacialityPct, cells, weightKg, tempCoeffIscPct, ...engineSpecs } = d.specs;
    return {
      ...p,
      brand: p.brand ?? d.brand,
      model: p.model ?? d.model,
      datasheetUrl: p.datasheetUrl ?? d.datasheetUrl,
      datasheetToConfirm:
        d.identification === 'PROBABLE'
          ? `${d.notes ?? 'identificada por descripción'}${noctBasis === 'NMOT' ? ' (temperatura nominal NMOT)' : ''}`
          : undefined,
      specs: { ...p.specs, ...engineSpecs },
    };
  });
  return { state: { ...state, products }, applied, problems };
}

// ───────────────────────── Inversores y controladores de carga ─────────────────────────

/** Metadatos comunes a toda ficha de la biblioteca (mismo criterio que los paneles). */
interface DatasheetMeta {
  id: string;
  brand: string;
  /** Código exacto del fabricante. */
  model: string;
  source: 'MANUFACTURER' | 'SUPPLIER';
  identification: 'EXACT' | 'PROBABLE';
  datasheetUrl?: string;
  /** Fecha de verificación (AAAA-MM-DD). */
  checkedOn: string;
  notes?: string;
}

export interface InverterDatasheet extends DatasheetMeta {
  /** Ficha completa para el motor. Inversor-cargador sin entrada FV: mppts [] y maxDcVoltageV 0. */
  specs: InverterSpecs;
}

export interface ControllerDatasheet extends DatasheetMeta {
  specs: ControllerSpecs;
}

const EFF_MIN = 0.8;
const EFF_MAX = 0.995;

/** Voltaje nominal de banco de baterías admitido: múltiplo de 12 V (12, 24, 36, 48, 96…). */
function isBatteryVoltage(v: number): boolean {
  return Number.isFinite(v) && v > 0 && v <= 1000 && v % 12 === 0;
}

function checkEfficiency(eff: unknown, issues: string[]): void {
  if (!(typeof eff === 'number' && eff >= EFF_MIN && eff <= EFF_MAX)) {
    issues.push(`Eficiencia fuera de rango (${EFF_MIN}…${EFF_MAX})`);
  }
}

/** Revisa coherencia física de la ficha de un inversor. Devuelve los problemas encontrados. */
export function validateInverterDatasheet(d: InverterDatasheet): string[] {
  const s = d.specs;
  const issues: string[] = [];
  if (!['ON_GRID', 'OFF_GRID', 'HYBRID'].includes(s.type)) issues.push('Tipo de inversor no indicado');
  if (!(typeof s.acRatedPowerW === 'number' && s.acRatedPowerW > 0)) issues.push('Potencia AC debe ser un número positivo');
  if (s.phases !== 1 && s.phases !== 3) issues.push('Fases debe ser 1 o 3');
  if (s.acPeakPowerW !== undefined && !(s.acPeakPowerW >= s.acRatedPowerW)) issues.push('Potencia pico menor que la nominal');
  if (s.maxPvPowerW !== undefined && !(s.maxPvPowerW > 0)) issues.push('Potencia FV máxima debe ser positiva');
  if (s.batteryVoltageV !== undefined && !isBatteryVoltage(s.batteryVoltageV)) issues.push(`Voltaje de batería ${s.batteryVoltageV} V no es un banco estándar`);
  if (s.maxChargeCurrentA !== undefined && !(s.maxChargeCurrentA > 0)) issues.push('Corriente de carga debe ser positiva');
  if (s.type === 'HYBRID' && s.batteryVoltageV === undefined) issues.push('Un inversor híbrido debe indicar el voltaje de batería');
  checkEfficiency(s.efficiency, issues);
  if (s.altitudeDerating) {
    const a = s.altitudeDerating;
    if (!(a.fullPowerUpToM >= 0)) issues.push('Altitud de potencia plena debe ser ≥ 0');
    let prev = a.fullPowerUpToM;
    for (const pt of a.points) {
      if (!(pt.altitudeM > prev)) issues.push('Curva de altitud: altitudes deben ser crecientes');
      if (!(pt.factor > 0 && pt.factor <= 1)) issues.push('Curva de altitud: factor fuera de (0, 1]');
      prev = pt.altitudeM;
    }
  }
  if (!Array.isArray(s.mppts)) {
    issues.push('Entradas MPPT no indicadas');
    return issues;
  }
  if (s.mppts.length === 0) {
    // Inversor-cargador sin entrada FV: solo tiene sentido aislado.
    if (s.type !== 'OFF_GRID') issues.push('Un inversor sin entradas FV solo puede ser OFF_GRID');
    if (!(typeof s.maxDcVoltageV === 'number' && s.maxDcVoltageV >= 0)) issues.push('Voltaje DC máximo no indicado (0 si no tiene entrada FV)');
    if (s.batteryVoltageV === undefined) issues.push('Un inversor sin entrada FV debe indicar el voltaje de batería');
    return issues;
  }
  if (!(typeof s.maxDcVoltageV === 'number' && s.maxDcVoltageV > 0)) issues.push('Voltaje DC máximo debe ser positivo');
  s.mppts.forEach((m, i) => {
    const n = `MPPT ${i + 1}`;
    if (!(m.vMinV > 0)) issues.push(`${n}: V mín debe ser positivo`);
    if (!(m.vMinV < m.vMaxV)) issues.push(`${n}: V mín debe ser menor que V máx`);
    if (!(m.vMaxV <= s.maxDcVoltageV)) issues.push(`${n}: V máx supera el voltaje DC máximo`);
    if (!(m.maxInputCurrentA > 0)) issues.push(`${n}: corriente de entrada debe ser positiva`);
    if (!(m.maxShortCircuitCurrentA > 0)) issues.push(`${n}: Isc máxima debe ser positiva`);
    else if (!(m.maxShortCircuitCurrentA >= m.maxInputCurrentA)) issues.push(`${n}: Isc máxima menor que la corriente de entrada`);
    if (!(Number.isInteger(m.maxStrings) && m.maxStrings > 0)) issues.push(`${n}: strings debe ser un entero positivo`);
  });
  return issues;
}

/** Revisa coherencia física de la ficha de un controlador de carga. */
export function validateControllerDatasheet(d: ControllerDatasheet): string[] {
  const s = d.specs;
  const issues: string[] = [];
  if (s.type !== 'MPPT' && s.type !== 'PWM') issues.push('Tipo de controlador no indicado (MPPT / PWM)');
  if (!Array.isArray(s.batteryVoltagesV) || s.batteryVoltagesV.length === 0) issues.push('Voltajes de batería no indicados');
  else {
    const bad = s.batteryVoltagesV.filter((v) => !isBatteryVoltage(v));
    if (bad.length) issues.push(`Voltajes de batería no estándar: ${bad.join(', ')} V`);
  }
  if (!(typeof s.maxOutputCurrentA === 'number' && s.maxOutputCurrentA > 0)) issues.push('Corriente de salida debe ser un número positivo');
  if (!(typeof s.maxPvVoltageV === 'number' && s.maxPvVoltageV > 0)) issues.push('Voltaje FV máximo debe ser un número positivo');
  else if (Array.isArray(s.batteryVoltagesV) && s.batteryVoltagesV.length && s.maxPvVoltageV <= Math.max(...s.batteryVoltagesV)) {
    issues.push('Voltaje FV máximo no supera el voltaje de batería');
  }
  if (s.maxPvShortCircuitCurrentA !== undefined && !(s.maxPvShortCircuitCurrentA > 0)) issues.push('Isc FV máxima debe ser positiva');
  checkEfficiency(s.efficiency, issues);
  return issues;
}

interface ApplyConfig<D extends DatasheetMeta> {
  category: Product['category'];
  validate: (d: D) => string[];
  /** Devuelve un problema si la ficha no corresponde al producto (otra potencia/corriente). */
  mismatch: (productSpecs: Record<string, unknown>, d: D) => string | undefined;
}

function applyEquipmentDatasheets<D extends DatasheetMeta & { specs: object }>(
  state: CatalogState,
  library: readonly D[],
  links: readonly DatasheetLink[],
  cfg: ApplyConfig<D>,
): ApplyDatasheetsResult {
  const byId = new Map(library.map((d) => [d.id, d]));
  const problems: ApplyDatasheetsResult['problems'] = [];
  const invalid = new Set<string>();
  for (const d of library) {
    const issues = cfg.validate(d);
    if (issues.length) {
      invalid.add(d.id);
      problems.push({ datasheetId: d.id, issues });
    }
  }
  const productSuppliers = new Map<string, Set<string>>();
  for (const sp of state.supplierProducts) {
    if (!productSuppliers.has(sp.productId)) productSuppliers.set(sp.productId, new Set());
    productSuppliers.get(sp.productId)!.add(sp.supplierId);
  }

  const applied: ApplyDatasheetsResult['applied'] = [];
  const products: Product[] = state.products.map((p) => {
    if (p.category !== cfg.category) return p;
    const link = links.find(
      (l) => matchKey(l.productName) === matchKey(p.name) && (productSuppliers.get(p.id)?.has(l.supplierId) ?? true),
    );
    let d: D | undefined;
    let by: 'LINK' | 'MODEL_CODE' = 'LINK';
    if (link) {
      d = byId.get(link.datasheetId);
      if (!d) problems.push({ productId: p.id, datasheetId: link.datasheetId, issues: ['La ficha vinculada no existe'] });
    } else {
      d = findDatasheetByCode(p.name, library);
      by = 'MODEL_CODE';
    }
    if (!d || invalid.has(d.id)) return p;
    const wrong = cfg.mismatch(p.specs as Record<string, unknown>, d);
    if (wrong) {
      problems.push({ productId: p.id, datasheetId: d.id, issues: [wrong] });
      return p;
    }
    applied.push({ productId: p.id, datasheetId: d.id, by, toConfirm: d.identification === 'PROBABLE' });
    return {
      ...p,
      brand: p.brand ?? d.brand,
      model: p.model ?? d.model,
      datasheetUrl: p.datasheetUrl ?? d.datasheetUrl,
      datasheetToConfirm: d.identification === 'PROBABLE' ? (d.notes ?? 'identificada por descripción') : undefined,
      specs: { ...p.specs, ...d.specs },
    } as Product;
  });
  return { state: { ...state, products }, applied, problems };
}

/**
 * Completa la ficha de los inversores del catálogo (vínculo revisado o código exacto del modelo).
 * No se aplica una ficha de otra potencia: acRatedPowerW del producto, si existe, debe coincidir ±5 %.
 */
export function applyInverterDatasheets(
  state: CatalogState,
  library: readonly InverterDatasheet[],
  links: readonly DatasheetLink[] = [],
): ApplyDatasheetsResult {
  return applyEquipmentDatasheets(state, library, links, {
    category: 'INVERTER',
    validate: validateInverterDatasheet,
    mismatch: (ps, d) => {
      const w = ps.acRatedPowerW;
      if (typeof w !== 'number') return undefined;
      return Math.abs(w - d.specs.acRatedPowerW) > 0.05 * d.specs.acRatedPowerW
        ? `La ficha es de ${d.specs.acRatedPowerW} W y el producto dice ${w} W`
        : undefined;
    },
  });
}

/**
 * Completa la ficha de los controladores de carga del catálogo.
 * No se aplica una ficha de otra corriente: maxOutputCurrentA del producto, si existe, debe coincidir ±1 A.
 */
export function applyControllerDatasheets(
  state: CatalogState,
  library: readonly ControllerDatasheet[],
  links: readonly DatasheetLink[] = [],
): ApplyDatasheetsResult {
  return applyEquipmentDatasheets(state, library, links, {
    category: 'CHARGE_CONTROLLER',
    validate: validateControllerDatasheet,
    mismatch: (ps, d) => {
      const a = ps.maxOutputCurrentA;
      if (typeof a !== 'number') return undefined;
      return Math.abs(a - d.specs.maxOutputCurrentA) > 1
        ? `La ficha es de ${d.specs.maxOutputCurrentA} A y el producto dice ${a} A`
        : undefined;
    },
  });
}
