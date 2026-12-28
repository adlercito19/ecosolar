/**
 * Clasificación de productos por su descripción y extracción de los datos técnicos que
 * suelen venir en ella ("Inversor híbrido 5kW 48V", "Batería LiFePO4 51.2V 100Ah").
 *
 * Es una SUGERENCIA para la vista previa: el usuario confirma la categoría, y la ficha
 * técnica completa (Voc, Isc, rango MPPT…) se completa desde la hoja de datos.
 */
import type { BatteryChemistry } from '@sistema-solar/solar-engine';
import { normalize } from './text';
import type { Category, GenericSpecs } from './types';

export interface Classification {
  category: Category;
  /** 0..1: qué tan segura es la sugerencia. */
  confidence: number;
  specs: Record<string, unknown>;
}

const RULES: Array<{ category: Category; pattern: RegExp; weight: number }> = [
  // Orden: lo más específico primero. Un kit es un conjunto, aunque nombre sus equipos.
  { category: 'KIT', pattern: /^kit\b|\bkit (solar|de bombeo|fotovoltaico|congeladora|hibrido|off.?grid|on.?grid)/, weight: 0.9 },
  { category: 'WATER_HEATER', pattern: /\bterma\b|\bcalentador solar\b|\bthermosifon|\btermosifon/, weight: 0.9 },
  // "Inversor controlador" (todo en uno) es inversor.
  { category: 'INVERTER', pattern: /\b(micro)?inversor|\binverter\b|\bmicroinverter/, weight: 1 },
  { category: 'CHARGE_CONTROLLER', pattern: /\b(controlador|regulador)( de carga)?\b|\bcharge controller\b/, weight: 1 },
  { category: 'LIGHTING', pattern: /\bluminaria\b|\breflector\b|\blampara\b|\bfarola\b|\balumbrado\b|\bpastoral\b/, weight: 0.9 },
  { category: 'PV_MODULE', pattern: /\b(panel|modulo)( solar| fotovoltaico)?\b|\bpv module\b|\bsolar panel\b/, weight: 1 },
  { category: 'BATTERY', pattern: /\bbater(ia|y)\b|\blifepo4\b|\blitio\b|\bagm\b|\bgel\b|\bopzv\b/, weight: 0.9 },
  { category: 'PUMP', pattern: /\bbomba\b|\bpump\b/, weight: 0.9 },
  { category: 'CABLE', pattern: /\bcable\b|\bconductor\b|\bthw\b|\bnh-?80\b|\bpv1-?f\b|\bh1z2z2\b|\bawg\b|\bmm2\b/, weight: 0.9 },
  {
    category: 'PROTECTION',
    pattern: /\bbreaker\b|\binterruptor\b|\btermomagnetico\b|\bfusible\b|\bportafusible\b|\bdps\b|\bspd\b|\bsupresor\b|\bdiferencial\b|\bseccionador\b|\bmcb\b/,
    weight: 0.9,
  },
  { category: 'STRUCTURE', pattern: /\bestructura\b|\briel\b|\brail\b|\bclamp\b|\bgrapa\b|\bsoporte\b|\bperfil\b|\bmid ?clamp\b|\bend ?clamp\b/, weight: 0.8 },
  { category: 'ACCESSORY', pattern: /\bmc4\b|\bconector\b|\bmonitoreo\b|\bwifi\b|\bdongle\b|\bmedidor\b|\bmeter\b|\bct\b/, weight: 0.7 },
  {
    category: 'HARDWARE',
    pattern: /\bperno\b|\btornillo\b|\btuerca\b|\barandela\b|\bcinta\b|\btubo\b|\bconduit\b|\bcaja\b|\bcanaleta\b|\bterminal\b|\bprecinto\b|\bamarra\b|\bvarilla\b|\bpozo a tierra\b|\bthorgel\b/,
    weight: 0.7,
  },
  { category: 'SERVICE', pattern: /\binstalacion\b|\bmano de obra\b|\bflete\b|\btraslado\b|\bservicio\b/, weight: 0.8 },
];

/** Mapea el texto de categoría del proveedor (columna o título de sección). */
function categoryFromHint(hint: string | undefined): Category | undefined {
  if (!hint) return undefined;
  for (const r of RULES) if (r.pattern.test(normalize(hint))) return r.category;
  if (/panel|modul/.test(normalize(hint))) return 'PV_MODULE';
  return undefined;
}

const num = (s: string) => Number(s.replace(',', '.'));

/** Potencia en W ("550W", "5kW", "5.5 kW"); evita confundir con Wh. */
export function extractPowerW(text: string): number | undefined {
  const m = normalize(text).match(/(\d+(?:[.,]\d+)?)\s*(k)?w(?:p)?\b(?!h)/);
  if (!m) return undefined;
  return num(m[1]!) * (m[2] ? 1000 : 1);
}

export function extractVoltage(text: string): number | undefined {
  const m = normalize(text).match(/(\d+(?:[.,]\d+)?)\s*v(?:dc|cc)?\b/);
  return m ? num(m[1]!) : undefined;
}

export function extractAh(text: string): number | undefined {
  const m = normalize(text).match(/(\d+(?:[.,]\d+)?)\s*ah\b/);
  return m ? num(m[1]!) : undefined;
}

export function extractCurrentA(text: string): number | undefined {
  const t = normalize(text);
  // Notación de controladores "150/60" (V máx FV / A salida).
  const slash = t.match(/\b(\d{2,3})\s*\/\s*(\d{1,3})\b/);
  if (slash) return num(slash[2]!);
  const m = t.match(/(\d+(?:[.,]\d+)?)\s*a(?:mp(?:erios)?)?\b/);
  return m ? num(m[1]!) : undefined;
}

function batteryChemistry(t: string): BatteryChemistry | undefined {
  if (/lifepo4|\blfp\b|litio|lithium/.test(t)) return 'LFP';
  if (/\bagm\b/.test(t)) return 'AGM';
  if (/\bgel\b|\bopzv\b/.test(t)) return 'GEL';
  if (/plomo|acido|\bopzs\b|flooded/.test(t)) return 'FLOODED';
  return undefined;
}

/**
 * Voltaje FV máximo SOLO si es explícito: "PV 500V", "PV500V", "MPPT fotovoltaico máximo 500 V",
 * "tensión FV máxima 500 V", "Voc 30-120 V" / "Voc máx 120 V". Un rango MPPT ("90-425 VDC")
 * no es el voltaje máximo y no se usa.
 */
function extractMaxPvVoltage(t: string): number | undefined {
  const m =
    t.match(/\bpv\s*(\d{2,4})\s*v\b/) ??
    t.match(/(?:fv|fotovoltaic[oa]|pv|mppt)[^.;|]{0,30}?max(?:imo|ima)?\.?\s*(?:de\s*)?(\d{2,4})\s*v\b/) ??
    t.match(/(?:tension|voltaje) fv max(?:imo|ima)?\.?\s*(\d{2,4})\s*v\b/) ??
    t.match(/\bvoc\s*(?:max(?:imo)?\.?\s*)?(?:\d+\s*-\s*)?(\d{2,4})\s*v\b/);
  return m ? num(m[1]!) : undefined;
}

/** Corriente de carga FV: "MPPT 160A", "controlador MPPT 150A", "corriente de carga 60 A". */
function extractChargeCurrent(t: string): number | undefined {
  const m =
    t.match(/\bmppt\s*(\d{2,3})\s*a\b/) ??
    t.match(/(?:controlador|cargador|carga)(?: solar)?(?: mppt)?\s*(?:de\s*)?(\d{2,3})\s*a\b/) ??
    t.match(/corriente (?:max(?:ima)?\.? )?de carga[^.;|]{0,20}?(\d{2,3})\s*a\b/);
  return m ? num(m[1]!) : undefined;
}

/** "potencia FV máxima 12 kW" / "800 W". */
function extractMaxPvPower(t: string): number | undefined {
  const m = t.match(/potencia fv max(?:ima)?(?: indicada)?\.?\s*(\d+(?:[.,]\d+)?)\s*(k)?w\b/);
  return m ? num(m[1]!) * (m[2] ? 1000 : 1) : undefined;
}

export function classify(description: string, hint?: string, details?: string): Classification {
  const t = normalize(description);
  const all = normalize([description, hint, details].filter(Boolean).join(' | '));
  let category: Category = 'OTHER';
  let confidence = 0.2;
  for (const r of RULES) {
    if (r.pattern.test(t)) {
      category = r.category;
      confidence = r.weight;
      break;
    }
  }
  const fromHint = categoryFromHint(hint);
  if (fromHint) {
    if (category === 'OTHER') {
      category = fromHint;
      confidence = 0.7;
    } else if (fromHint === category) confidence = Math.min(1, confidence + 0.1);
  }

  const specs: Record<string, unknown> = {};
  const power = extractPowerW(description);
  const voltage = extractVoltage(description);
  const kwh = all.match(/(\d+(?:[.,]\d+)?)\s*kwh\b/);
  switch (category) {
    case 'PV_MODULE':
      if (power) specs.pmaxW = power;
      break;
    case 'INVERTER': {
      if (power) specs.acRatedPowerW = power;
      if (voltage && voltage <= 60) specs.batteryVoltageV = voltage;
      specs.phases = /trifasic|\b3 ?f\b|three ?phase|\b3p\b/.test(all) ? 3 : 1;
      if (/hibrid|hybrid/.test(all)) specs.type = 'HYBRID';
      else if (/off.?grid|aislad|autonom|inversor controlador|inversor cargador|\bspf\b/.test(all)) specs.type = 'OFF_GRID';
      else if (/on.?grid|grid.?tie|conectado a (la )?red|inyeccion a (la )?red|microinversor/.test(all) && !specs.batteryVoltageV) {
        // Un inversor con voltaje de batería no es solo de red.
        specs.type = 'ON_GRID';
      }
      // Precisión antes que cantidad: el NOMBRE manda; la descripción larga solo con contexto explícito.
      const vmax = extractMaxPvVoltage(t) ?? extractMaxPvVoltage(normalize(details ?? ''));
      if (vmax && vmax >= 60 && vmax > 2 * (Number(specs.batteryVoltageV) || 0)) specs.maxDcVoltageV = vmax;
      const pmax = extractMaxPvPower(all);
      if (pmax) specs.maxPvPowerW = pmax;
      const charge = extractChargeCurrent(t) ?? extractChargeCurrent(normalize(details ?? ''));
      if (charge && specs.type !== 'ON_GRID') specs.maxChargeCurrentA = charge;
      break;
    }
    case 'BATTERY': {
      const chem = batteryChemistry(all);
      if (chem) specs.chemistry = chem;
      const v = voltage ?? extractVoltage(all);
      if (v) specs.nominalVoltageV = v;
      const ah = extractAh(description) ?? extractAh(all);
      if (ah) specs.capacityAh = ah;
      else if (kwh && v) {
        // Una LFP "de 48 V" tiene 51,2 V reales (16 celdas × 3,2 V): 8,75 kWh / 51,2 V = 171 Ah.
        const real = chem === 'LFP' ? ({ 12: 12.8, 24: 25.6, 48: 51.2 } as Record<number, number>)[v] ?? v : v;
        specs.capacityAh = Math.round((num(kwh[1]!) * 1000) / real);
      }
      const charge = all.match(/(?<!des)carga max(?:ima)?\.?\s*(\d+(?:[.,]\d+)?)\s*a\b/);
      if (charge) specs.maxChargeCurrentA = num(charge[1]!);
      const peak = all.match(/descarga max(?:ima)?\.?\s*(\d+(?:[.,]\d+)?)\s*a\b(?=[^.]*\b\d+\s*s\b)/);
      if (peak) specs.peakDischargeCurrentA = num(peak[1]!);
      const par = all.match(/hasta (\d+) unidades en paralelo/);
      if (par) specs.maxParallel = num(par[1]!);
      break;
    }
    case 'LIGHTING': {
      if (power) specs.powerW = power;
      const lm = all.match(/(\d+)\s*(?:lm|lumenes)\b/);
      if (lm) specs.lumens = num(lm[1]!);
      break;
    }
    case 'CHARGE_CONTROLLER': {
      specs.type = /\bpwm\b/.test(t) ? 'PWM' : /\bmppt\b/.test(t) ? 'MPPT' : undefined;
      // Notación "150/60" (V FV máx / A) solo si el primer número es un voltaje FV (≥ 50 V);
      // "12/24/48V" son voltajes de batería, no esa notación.
      const slash = t.match(/\b(\d{2,3})\s*\/\s*(\d{1,3})\b(?!\s*\/|\s*v)/);
      if (slash && num(slash[1]!) >= 50) {
        specs.maxPvVoltageV = num(slash[1]!);
        specs.maxOutputCurrentA = num(slash[2]!);
      }
      const pv = t.match(/\b(\d{2,3})\s*v(?:oc|dc)?\b(?!\s*\/)/g)?.map((m) => parseFloat(m)).filter((v) => v >= 50);
      if (specs.maxPvVoltageV === undefined && pv?.length) specs.maxPvVoltageV = Math.max(...pv);
      const amps = t.match(/\b(\d{1,3})\s*a(?:mp(?:erios)?)?\b/);
      if (specs.maxOutputCurrentA === undefined && amps) specs.maxOutputCurrentA = num(amps[1]!);
      const batt = t.match(/\b(12|24|36|48)(?:\s*\/\s*(12|24|36|48))*(?:\s*\/\s*(12|24|36|48))?\s*v\b/);
      if (batt) specs.batteryVoltagesV = batt[0].match(/\d+/g)!.map(Number);
      if (specs.type === undefined) delete specs.type;
      break;
    }
    case 'PUMP':
      if (power) specs.powerW = power;
      break;
    case 'CABLE': {
      const mm = t.match(/(\d+(?:[.,]\d+)?)\s*mm2/);
      if (mm) specs.sectionMm2 = num(mm[1]!);
      const awg = t.match(/(\d+)\s*awg/);
      if (awg) specs.awg = num(awg[1]!);
      break;
    }
    case 'PROTECTION': {
      const a = extractCurrentA(description);
      if (a) specs.ratingA = a;
      if (voltage) specs.voltageV = voltage;
      break;
    }
    default:
      break;
  }
  return { category, confidence, specs: specs as GenericSpecs };
}
