/**
 * Flujo completo de la visita: completitud → clima (en línea o tabla offline, más fuente
 * validada si se ingresó) → perfil de zona → entrada del motor → dimensionamiento →
 * revisiones del perfil → cotización (opcional).
 *
 * Funciona sin internet: si la consulta a NASA falla o no hay señal, usa la tabla precargada.
 */
import type { CatalogState } from '@sistema-solar/catalog';
import {
  applyManualIrradiance,
  buildSiteProfile,
  getSolarResourceOnline,
  profileModuleChecks,
  type Coastline,
  type JsonFetch,
  type OfflineTable,
  type ResourceResult,
  type SiteProfile,
} from '@sistema-solar/climate';
import {
  DAYS_IN_MONTH,
  DEFAULT_PARAMS,
  designSystemSafe,
  optimalTiltDeg,
  resolveParams,
  type Catalog,
  type DeepPartial,
  type DemandInput,
  type DesignInput,
  type Alternative,
  type DesignResult,
  type EngineParams,
} from '@sistema-solar/solar-engine';
import {
  laborServices,
  quoteFromDesign,
  tripServices,
  tripServicesFor,
  workDays,
  type BosEntry,
  type DesignQuote,
  type LaborRates,
  type PricingConfig,
  type ServiceItem,
  type TripRates,
} from '@sistema-solar/quote';
import { checkVisitCompleteness, type Completeness } from './completeness';
import { applyRemoteAssumptions } from './remote';
import type { Visit } from './schema';

export interface RunVisitDeps {
  /** Catálogo técnico para el motor (productos con ficha completa y precio). */
  catalog: Catalog;
  paramOverrides?: DeepPartial<EngineParams>;
  climate: {
    /** Hay señal: intentar NASA POWER (si falla, se usa la tabla). */
    online: boolean;
    fetchFn?: JsonFetch;
    offlineTable: OfflineTable;
    coastline?: Coastline;
  };
  commercial?: {
    state: CatalogState;
    bosList: readonly BosEntry[];
    pricing: PricingConfig;
    date: string;
    penPerUsd: number;
    alternativeIndex?: number;
    /** Mano de obra y otros servicios fijos (iguales para todas las opciones). */
    labor?: ServiceItem[];
    /** Tarifas de mano de obra por empresa: se calculan por opción según sus paneles, inversores y baterías. */
    laborRates?: LaborRates;
    /** Tarifas de traslado por empresa: días según los paneles de cada opción y distancia de la visita. */
    tripRates?: TripRates;
    /** Costos de traslado (se usan con la distancia de la visita). */
    trip?: { costPerKm: number; crew: number; days: number; perDiem: number; lodgingPerNight?: number; nights?: number; roundTrips?: number };
  };
}

export type VisitOptionKey = 'DAY' | 'HYBRID_NIGHT' | 'GRID_BACKUP';

/** Una opción para mostrar al cliente conectado a red (solo de día, híbrido, respaldo de red). */
export interface VisitOption {
  key: VisitOptionKey;
  label: string;
  description: string;
  design?: DesignResult;
  /** Cotización de la alternativa 1 de esta opción (en DAY, la alternativa elegida). */
  quote?: DesignQuote;
  quoteStatus: VisitResult['quoteStatus'];
  errors: string[];
  /** Avisos del motor para la alternativa cotizada. */
  warnings: string[];
  /** Energía FV que llega a las cargas el año 1 [kWh/año]. */
  usefulAnnualKwh?: number;
  /** Solo si la visita tiene el monto del recibo: ahorro año 1 [S/]. */
  savingsPerYearPen?: number;
  /** Retorno simple = total de la cotización (con IGV) / ahorro anual [años]. */
  paybackYears?: number;
}

export const VISIT_OPTION_INFO: Record<VisitOptionKey, { label: string; description: string }> = {
  DAY: {
    label: 'Solo de día (sin baterías)',
    description: 'Inversor de red con inyección cero: cubre el consumo mientras hay sol. La opción más económica.',
  },
  HYBRID_NIGHT: {
    label: 'Día y noche con inversor híbrido',
    description:
      'Inversor híbrido con inyección cero y baterías: el excedente del día carga la batería para la noche; la red completa lo que falte.',
  },
  GRID_BACKUP: {
    label: 'Respaldo de red con inversor cargador (sin conexión en paralelo)',
    description:
      'Inversor-cargador aislado con baterías: la red solo entra como respaldo (carga la batería y pasa directo cuando falta sol o batería); nunca se conecta en paralelo ni inyecta.',
  },
};

export interface VisitResult {
  status: 'INCOMPLETE' | 'NO_DESIGN' | 'DESIGNED';
  /** Estado de la cotización: NONE (no se pidió), COMPLETE, INCOMPLETE (falta precio de algo), FAILED. */
  quoteStatus: 'NONE' | 'COMPLETE' | 'INCOMPLETE' | 'FAILED';
  completeness: Completeness;
  climateMode?: 'ONLINE' | 'OFFLINE';
  climate?: ResourceResult;
  profile?: SiteProfile;
  designInput?: DesignInput;
  design?: DesignResult;
  /** Avisos del perfil para el panel de cada alternativa. */
  moduleChecks?: string[][];
  quote?: DesignQuote;
  /**
   * Solo visitas ON_GRID que llegan al dimensionamiento: opciones para comparar con el cliente.
   * La opción DAY repite design/quote de arriba (que se mantienen por compatibilidad).
   */
  options?: VisitOption[];
  /** Avisos para el ingeniero (completitud, clima, perfil, panel elegido). */
  warnings: string[];
  errors: string[];
}

function demandFor(v: Visit, warnings: string[]): DemandInput {
  const bills = v.supply?.monthlyKwh ?? [];
  const loads = v.loads?.items ?? [];
  const useLoads = v.systemType === 'OFF_GRID' || (loads.length > 0 && (v.systemType === 'HYBRID' || bills.length === 0));
  if (useLoads) {
    if (loads.length > 10 && v.loads?.simultaneityFactor === undefined) {
      warnings.push('Muchas cargas y simultaneidad 100 %: el inversor puede quedar sobredimensionado; ajusta el factor de simultaneidad.');
    }
    return {
      mode: 'LOADS',
      loads: loads.map(({ libraryKey: _k, ...l }) => l),
      simultaneityFactor: v.loads?.simultaneityFactor ?? 1,
    };
  }
  if (v.supply?.nightFraction === undefined) warnings.push('Sin fracción de consumo nocturno: se asume 40 %.');
  return {
    mode: 'BILLS',
    monthlyKwh: bills,
    nightFraction: v.supply?.nightFraction ?? 0.4,
    peakPowerW: v.supply?.peakPowerW,
  };
}

async function climateFor(v: Visit, deps: RunVisitDeps, warnings: string[]): Promise<{ mode: 'ONLINE' | 'OFFLINE'; result: ResourceResult }> {
  const site = { latitudeDeg: v.location.latitudeDeg!, longitudeDeg: v.location.longitudeDeg!, altitudeM: v.location.altitudeM! };
  const opts = { stationRecordC: v.environment.stationRecordMinC };
  let mode: 'ONLINE' | 'OFFLINE' = 'OFFLINE';
  let result: ResourceResult | undefined;
  if (deps.climate.online) {
    try {
      result = await getSolarResourceOnline(site, { ...opts, fetchFn: deps.climate.fetchFn });
      mode = 'ONLINE';
    } catch (e) {
      warnings.push(`No se pudo consultar NASA POWER (${(e as Error).message}): se usó la tabla precargada.`);
    }
  }
  result ??= deps.climate.offlineTable.lookup(site, opts);
  if (v.environment.manualGhi) {
    result = applyManualIrradiance(result, v.environment.manualGhi.values, v.environment.manualGhi.source);
  }
  return { mode, result };
}

function tiltFor(v: Visit, climate: ResourceResult, profile: SiteProfile, params: EngineParams, warnings: string[]): number {
  const m = v.installation.mounting;
  if (m === 'CALAMINA' || m === 'TEJA') {
    const t = v.installation.roofTiltDeg ?? profile.siteDefaults.minTiltDeg;
    if (t < profile.siteDefaults.minTiltDeg) {
      warnings.push(`El techo tiene ${t}°, menos que los ${profile.siteDefaults.minTiltDeg}° recomendados para la zona: considera una estructura con ángulo.`);
    }
    return t;
  }
  return optimalTiltDeg(
    climate.resource.ghiKwhM2Day,
    v.location.latitudeDeg!,
    v.installation.azimuthDeg ?? 0,
    params.albedo,
    v.systemType === 'OFF_GRID' ? 'WORST_MONTH' : 'ANNUAL',
    profile.siteDefaults.minTiltDeg,
  );
}

export async function runVisit(input: Visit, deps: RunVisitDeps): Promise<VisitResult> {
  const completeness = checkVisitCompleteness(input);
  const warnings = [...completeness.warnings];
  const errors: string[] = [];
  if (!completeness.complete) return { status: 'INCOMPLETE', quoteStatus: 'NONE', completeness, warnings, errors };
  // Cotización remota: la ciudad y los supuestos completan lo que no se midió en sitio.
  const v = applyRemoteAssumptions(input);

  let climateData: { mode: 'ONLINE' | 'OFFLINE'; result: ResourceResult };
  try {
    climateData = await climateFor(v, deps, warnings);
  } catch (e) {
    // Sin señal y fuera de la tabla (p. ej. GPS mal tomado): error claro, no excepción.
    return { status: 'NO_DESIGN', quoteStatus: 'NONE', completeness, warnings, errors: [`Clima: ${(e as Error).message}`] };
  }

  const { mode, result: climate } = climateData;
  warnings.push(...climate.warnings);

  const site = { latitudeDeg: v.location.latitudeDeg!, longitudeDeg: v.location.longitudeDeg!, altitudeM: v.location.altitudeM! };
  const profile = buildSiteProfile({
    site,
    resource: climate.resource,
    zone: v.environment.zone,
    distanceToSeaKm: v.environment.distanceToSeaKm,
    coastline: deps.climate.coastline,
  });

  const overrides: DeepPartial<EngineParams> = { ...(deps.paramOverrides ?? {}) };
  if (v.goals.growthPct !== undefined) overrides.growthMargin = v.goals.growthPct / 100;
  const params = resolveParams(overrides);

  const designInput: DesignInput = {
    systemType: v.systemType,
    site: {
      ...site,
      azimuthDeg: v.installation.azimuthDeg ?? 0,
      tiltDeg: tiltFor(v, climate, profile, params, warnings),
      availableAreaM2: v.installation.availableAreaM2,
      shadingLoss: (v.installation.shadingLossPct ?? 0) / 100,
      dustyEnvironment: profile.siteDefaults.dustyEnvironment,
    },
    resource: climate.resource,
    demand: demandFor(v, warnings),
    supply: v.supply?.type,
    coverage: v.goals.coveragePct !== undefined ? v.goals.coveragePct / 100 : undefined,
    autonomyDays: v.goals.autonomyDays,
    backupHours: v.goals.backupHours,
    distances: {
      pvToInverterM: v.installation.distances.pvToInverterM!,
      inverterToBoardM: v.installation.distances.inverterToBoardM!,
      batteryToInverterM: v.installation.distances.batteryToInverterM,
    },
  };

  const safe = designSystemSafe(designInput, deps.catalog, overrides);
  const base = { completeness, climateMode: mode, climate, profile, designInput };
  if (!safe.ok) {
    return { status: 'NO_DESIGN', quoteStatus: 'NONE', ...base, warnings, errors: safe.errors.map((e) => `${e.path}: ${e.message}`) };
  }
  const design = safe.result;
  const c = deps.commercial;
  // Opciones B y C (solo clientes conectados a red): se calculan aunque la opción A no tenga diseño.
  const extra = v.systemType === 'ON_GRID' ? otherOptions(v, designInput, deps, overrides, warnings) : undefined;
  const withOptions = (day: Omit<VisitOption, 'key' | 'label' | 'description'>): VisitOption[] | undefined =>
    extra ? [{ key: 'DAY', ...VISIT_OPTION_INFO.DAY, ...day }, ...extra] : undefined;

  if (design.alternatives.length === 0) {
    const reasons = [...new Set(design.rejected.map((r) => r.reason))].slice(0, 5);
    const errs = ['Ninguna combinación del catálogo cumple con este sitio.', ...reasons];
    return {
      status: 'NO_DESIGN', quoteStatus: 'NONE', ...base, design, warnings,
      options: withOptions({ design, quoteStatus: 'NONE', errors: errs, warnings: [] }),
      errors: errs,
    };
  }

  const moduleChecks = design.alternatives.map((a) => profileModuleChecks(profile, a.module));
  const chosen = c?.alternativeIndex ?? 0;
  if (!Number.isInteger(chosen) || chosen < 0 || chosen >= design.alternatives.length) {
    errors.push(`La alternativa ${chosen + 1} no existe (hay ${design.alternatives.length}).`);
    const quoteStatus = c ? 'FAILED' : 'NONE';
    return {
      status: 'DESIGNED', quoteStatus, ...base, design, moduleChecks, warnings, errors,
      options: withOptions({ design, quoteStatus, errors: [...errors], warnings: [] }),
    };
  }
  warnings.push(...moduleChecks[chosen]!);
  // Avisos del motor para la alternativa elegida (p. ej. ficha del panel por confirmar).
  const designWarnings = design.alternatives[chosen]!.checks.filter((k) => k.status === 'warn').map((k) => `Diseño: ${k.message}`);
  warnings.push(...designWarnings);

  const q = c ? quoteAlternative(design, v, c, chosen) : undefined;
  const quote = q?.quote;
  if (q?.error) errors.push(q.error);

  const quoteStatus: VisitResult['quoteStatus'] = !c ? 'NONE' : !quote ? 'FAILED' : quote.complete ? 'COMPLETE' : 'INCOMPLETE';
  if (quoteStatus === 'INCOMPLETE') {
    warnings.push('Cotización INCOMPLETA: hay equipos o materiales sin precio; no enviarla al cliente hasta completarla.');
  }
  const options = withOptions({
    design, quote, quoteStatus, errors: q?.error ? [q.error] : [], warnings: designWarnings,
    ...savingsFor(v, design, chosen, quote),
  });
  return { status: 'DESIGNED', quoteStatus, ...base, design, moduleChecks, quote, options, warnings, errors };
}

// ───────────────────────────── cotización y opciones ─────────────────────────────

type Commercial = NonNullable<RunVisitDeps['commercial']>;

/**
 * Mano de obra y traslado de UNA alternativa: las tarifas por empresa se aplican a sus
 * paneles, inversores y baterías; `labor` y `trip` (fijos) se mantienen por compatibilidad.
 */
function servicesFor(v: Visit, c: Commercial, alt: Alternative): ServiceItem[] {
  // Solo venta de equipos: sin mano de obra ni traslado.
  if (v.saleScope === 'SUPPLY_ONLY') return [];
  const services: ServiceItem[] = [...(c.labor ?? [])];
  const panels = alt.totalModules;
  const days = workDays(panels, c.laborRates ?? { panelsPerDay: 0 });
  if (c.laborRates) {
    services.push(...laborServices({ panels, inverters: alt.inverterQuantity, batteries: alt.batteryBank?.totalUnits ?? 0 }, c.laborRates));
  }
  const travel = v.location.travel;
  if (c.tripRates) {
    services.push(...tripServicesFor(travel?.distanceKm, days, travel?.tollsPerRoundTrip, c.tripRates));
  } else if (c.trip && travel) {
    services.push(
      ...tripServices({
        distanceKm: travel.distanceKm,
        costPerKm: c.trip.costPerKm,
        roundTrips: c.trip.roundTrips ?? 1,
        people: c.trip.crew,
        days: c.trip.days,
        perDiem: c.trip.perDiem,
        lodgingPerNight: c.trip.lodgingPerNight,
        nights: c.trip.nights,
        tollsPerRoundTrip: travel.tollsPerRoundTrip,
      }),
    );
  }
  return services;
}

function quoteAlternative(
  design: DesignResult,
  v: Visit,
  c: Commercial,
  alternativeIndex: number,
): { quote?: DesignQuote; error?: string } {
  try {
    const services = servicesFor(v, c, design.alternatives[alternativeIndex]!);
    return {
      quote: quoteFromDesign(
        design,
        c.state,
        // El suministro se pasa siempre: define los polos del interruptor AC.
        { date: c.date, penPerUsd: c.penPerUsd, supply: v.supply?.type, bosList: c.bosList, services, alternativeIndex },
        c.pricing,
      ),
    };
  } catch (e) {
    return { error: `Cotización: ${(e as Error).message}` };
  }
}

/**
 * Energía útil del año 1 y, si hay monto del recibo, ahorro y retorno simple.
 * Útil = lo aprovechable que informa el motor (sin inyección), o Σ min(producción, consumo) por mes;
 * nunca más que el consumo real (sin margen de crecimiento).
 * Tarifa media = monto del recibo / consumo mensual promedio (incluye cargos fijos: estimación).
 */
function savingsFor(
  v: Visit,
  design: DesignResult,
  index: number,
  quote: DesignQuote | undefined,
): Pick<VisitOption, 'usefulAnnualKwh' | 'savingsPerYearPen' | 'paybackYears'> {
  const alt = design.alternatives[index];
  if (!alt) return {};
  // El ahorro se calcula con el consumo REAL (sin el margen de crecimiento del diseño).
  // Sin baterías solo se ahorra lo que se consume de día; con baterías, también lo de la noche.
  const d = design.demand;
  const dayShare = d.designDailyKwh > 0 ? d.designDayKwh / d.designDailyKwh : 1;
  const withStorage = alt.batteryBank !== undefined || design.systemType === 'OFF_GRID';
  const realDailyKwh = d.dailyKwh * (withStorage ? 1 : dayShare);
  // Pérdidas de lo que pasa por la batería (la parte nocturna) y, en el aislado, del inversor
  // (su producción se mide en el lado DC).
  let factor = 1;
  if (withStorage) {
    const bat = alt.batteryBank?.battery;
    const etaBat = bat ? (bat.roundTripEfficiency ?? DEFAULT_PARAMS.batteryEfficiency[bat.chemistry]) : 1;
    factor = dayShare + (1 - dayShare) * etaBat;
    if (design.systemType === 'OFF_GRID') factor *= alt.inverter.efficiency;
  }
  const capped = alt.productionMonthlyKwh.reduce((a, p, m) => a + Math.min(p * factor, realDailyKwh * DAYS_IN_MONTH[m]!), 0);
  const usefulAnnualKwh = Math.min(alt.selfConsumedAnnualKwh ?? capped, capped);
  const out: Pick<VisitOption, 'usefulAnnualKwh' | 'savingsPerYearPen' | 'paybackYears'> = { usefulAnnualKwh };
  const bills = (v.supply?.monthlyKwh ?? []).filter((x) => x > 0);
  const amount = v.supply?.billAmountPen;
  if (amount !== undefined && amount > 0 && bills.length > 0) {
    const tariff = amount / (bills.reduce((a, b) => a + b, 0) / bills.length);
    out.savingsPerYearPen = usefulAnnualKwh * tariff;
    if (quote && out.savingsPerYearPen > 0) out.paybackYears = quote.quote.totals.total / out.savingsPerYearPen;
  }
  return out;
}

/** Opciones B (híbrido para la noche) y C (inversor-cargador con respaldo de red). */
function otherOptions(
  v: Visit,
  designInput: DesignInput,
  deps: RunVisitDeps,
  overrides: DeepPartial<EngineParams>,
  warnings: string[],
): VisitOption[] {
  const distances = { ...designInput.distances, batteryToInverterM: designInput.distances.batteryToInverterM ?? 2 };
  if (designInput.distances.batteryToInverterM === undefined) {
    warnings.push('Opciones con baterías: distancia batería–inversor no indicada, se asumen 2 m.');
  }
  const variants: Array<{ key: VisitOptionKey; input: DesignInput; noEquipment?: string }> = [
    {
      key: 'HYBRID_NIGHT',
      input: { ...designInput, systemType: 'HYBRID', storageGoal: 'NIGHT', distances },
      noEquipment: deps.catalog.inverters.some((i) => i.type === 'HYBRID' && i.zeroExport)
        ? undefined
        : 'No hay inversores híbridos con inyección cero en el catálogo.',
    },
    {
      key: 'GRID_BACKUP',
      input: { ...designInput, systemType: 'OFF_GRID', gridBackup: true, autonomyDays: undefined, backupHours: undefined, distances },
      noEquipment: deps.catalog.inverters.some((i) => i.type === 'OFF_GRID' && i.maxChargeCurrentA !== undefined)
        ? undefined
        : 'No hay inversores-cargadores aislados con cargador/entrada de red en el catálogo.',
    },
  ];
  if (deps.catalog.batteries.length === 0) {
    for (const x of variants) x.noEquipment ??= 'No hay baterías en el catálogo.';
  }

  return variants.map(({ key, input, noEquipment }): VisitOption => {
    const info = VISIT_OPTION_INFO[key];
    const safe = designSystemSafe(input, deps.catalog, overrides);
    if (!safe.ok) {
      return { key, ...info, quoteStatus: 'NONE', warnings: [], errors: safe.errors.map((e) => `${e.path}: ${e.message}`) };
    }
    const design = safe.result;
    if (design.alternatives.length === 0) {
      const fails = design.checks.filter((k) => k.status === 'fail' && k.code !== 'NO_ALTERNATIVES').map((k) => k.message);
      const reasons = [...new Set(design.rejected.map((r) => r.reason))].slice(0, 4);
      return {
        key, ...info, design, quoteStatus: 'NONE', warnings: [],
        errors: [...(noEquipment ? [noEquipment] : []), ...fails, ...(reasons.length > 0 ? reasons : ['Ninguna combinación del catálogo cumple con este sitio.'])],
      };
    }
    const optWarnings = design.alternatives[0]!.checks.filter((k) => k.status === 'warn').map((k) => k.message);
    const c = deps.commercial;
    const q = c ? quoteAlternative(design, v, c, 0) : undefined;
    const quote = q?.quote;
    const quoteStatus: VisitResult['quoteStatus'] = !c ? 'NONE' : !quote ? 'FAILED' : quote.complete ? 'COMPLETE' : 'INCOMPLETE';
    return {
      key, ...info, design, quote, quoteStatus, warnings: optWarnings,
      errors: q?.error ? [q.error] : [],
      ...savingsFor(v, design, 0, quote),
    };
  });
}
