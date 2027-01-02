import type {
  CatalogItem,
  CategoryMargins,
  OfflineVisit,
  ProductCategory,
  QuoteMode,
  SavedQuote,
} from '@/lib/offline/db';
import { inferSpecsFromName } from './datasheetHelper';
import { getPeruZoneProfile } from './peruZoneAlerts';
import { PERU_LOCATIONS } from './peruLocations';

export type SizingPresetMode = 'COMMERCIAL_PERU' | 'STRICT_ENGINEERING' | 'CUSTOM';

export interface SizingKnobs {
  preset: SizingPresetMode;
  useWorstMonthHsp: boolean;
  pr: number; // 0.65 - 0.88
  coveragePct: number; // 50 - 120
  nightSharePct: number; // 20 - 70
  backupNights: number; // 0.5 - 2.0 (hybrid)
  dodPct: number; // 45 - 95
  includeInverterIdle: boolean; // +1.2 kWh/day standby
  pumpOversizeFactor: number; // 1.2 - 1.5
}

export const COMMERCIAL_PERU_KNOBS: SizingKnobs = {
  preset: 'COMMERCIAL_PERU',
  useWorstMonthHsp: false,
  pr: 0.82,
  coveragePct: 100,
  nightSharePct: 35,
  backupNights: 0.8,
  dodPct: 90,
  includeInverterIdle: false,
  pumpOversizeFactor: 1.25,
};

export const STRICT_ENGINEERING_KNOBS: SizingKnobs = {
  preset: 'STRICT_ENGINEERING',
  useWorstMonthHsp: true,
  pr: 0.72,
  coveragePct: 100,
  nightSharePct: 45,
  backupNights: 1.2,
  dodPct: 80,
  includeInverterIdle: true,
  pumpOversizeFactor: 1.4,
};

export interface NightAutonomyEstimate {
  usableAcKwh: number;
  nightDemandKwh: number;
  avgNightWatts: number;
  estimatedHours: number;
  hoursLight: number;
  hoursTypical: number;
  hoursHeavy: number;
  switchoverTimeLabel: string;
  reachesSunrise: boolean;
}

export interface SizingProposal {
  id: 'P1' | 'P2';
  title: string;
  subtitle: string;
  badge: string;
  pvKwp: number;
  panelCount: number;
  panelWatts: number;
  inverterKw: number;
  inverterLabel: string;
  batteryCount: number;
  batteryKwh: number;
  batteryLabel: string;
  nightAutonomy?: NightAutonomyEstimate;
  dailyKwhMin: number;
  dailyKwhMax: number;
  currentBillPen: number;
  estimatedNewBillPen: number;
  monthlySavingsPen: number;
  paybackYears: number;
  stringsSeries: number;
  stringsParallel: number;
  dcCableMm2: number;
  acCableMm2: number;
  batteryCableMm2: number;
  dcBreakerA: number;
  acBreakerA: number;
  pumpLabel?: string;
  vfdLabel?: string;
  tdhM?: number;
  dailyVolumeM3?: number;
  checks: Array<{ level: 'ok' | 'warn' | 'fail'; message: string }>;
  items: SavedQuote['items'];
  installCostPen: number;
  transportCostPen: number;
  internalCostPen: number;
  subtotalPen: number;
  igvPen: number;
  totalPen: number;
}

export function costInPenNet(item: CatalogItem, penPerUsd: number): number {
  const basePen = item.currency === 'USD' ? item.unitCost * penPerUsd : item.unitCost;
  return item.includesIgv ? basePen / 1.18 : basePen;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function formatClockFrom1800(hoursElapsed: number): string {
  const totalMins = Math.round(18 * 60 + hoursElapsed * 60) % (24 * 60);
  const h24 = Math.floor(totalMins / 60);
  const mins = Math.round((totalMins % 60) / 5) * 5;
  const adjH24 = mins === 60 ? (h24 + 1) % 24 : h24;
  const adjMins = mins === 60 ? 0 : mins;
  const suffix = adjH24 >= 12 ? 'p.m.' : 'a.m.';
  const h12 = adjH24 % 12 === 0 ? 12 : adjH24 % 12;
  return `${h12}:${String(adjMins).padStart(2, '0')} ${suffix}`;
}

/**
 * Estima la duración real nocturna (horas desde las 6:00 p.m.) antes de pasar a red eléctrica.
 * Considera DoD, eficiencia inversor DC→AC (92%) y autoconsumo en vacío (~45 W).
 */
export function estimateNightAutonomy(params: {
  batteryKwh: number;
  dodPct: number;
  dailyKwh: number;
  nightSharePct: number;
  inverterIdleW?: number;
}): NightAutonomyEstimate | undefined {
  const { batteryKwh, dodPct, dailyKwh, nightSharePct, inverterIdleW = 45 } = params;
  if (batteryKwh <= 0 || dailyKwh <= 0) return undefined;

  const dod = Math.min(0.95, Math.max(0.45, dodPct / 100));
  const usableAcKwh = round2(batteryKwh * dod * 0.92);
  const nightHoursWindow = 12.5; // 6:00 p.m. -> 6:30 a.m. en Perú

  const calcHours = (sharePct: number, extraWatts = 0) => {
    const demandKwh = dailyKwh * (sharePct / 100);
    const houseW = (demandKwh * 1000) / nightHoursWindow;
    const totalW = Math.max(120, houseW + inverterIdleW + extraWatts);
    return Math.min(24, Math.round((usableAcKwh / (totalW / 1000)) * 10) / 10);
  };

  const nightDemandKwh = round2(dailyKwh * (nightSharePct / 100));
  const avgNightWatts = Math.round((nightDemandKwh * 1000) / nightHoursWindow + inverterIdleW);
  const estimatedHours = calcHours(nightSharePct);
  const hoursLight = calcHours(35);
  const hoursTypical = calcHours(48);
  const hoursHeavy = calcHours(40, 1000);
  const reachesSunrise = estimatedHours >= nightHoursWindow;
  const switchoverTimeLabel = reachesSunrise
    ? 'Cubre toda la noche (hasta 6:30 a.m.+)'
    : `~${formatClockFrom1800(estimatedHours)}`;

  return {
    usableAcKwh,
    nightDemandKwh,
    avgNightWatts,
    estimatedHours,
    hoursLight,
    hoursTypical,
    hoursHeavy,
    switchoverTimeLabel,
    reachesSunrise,
  };
}

/**
 * Motor Dual-Mode (Comercial Perú vs. Ingeniería Estricta) 100% offline-first.
 * Regla comercial:
 *  - Con Instalación (LLAVE_EN_MANO): equipos a precio de proveedor (0% margen); ganancia en instalación.
 *  - Solo Equipos (SOLO_EQUIPOS): se aplica utilidad por categoría.
 */
export function calculateSolarProposals(
  visit: OfflineVisit,
  catalog: CatalogItem[],
  opts: {
    penPerUsd: number;
    mode: QuoteMode;
    globalMarginOverridePct?: number | null;
    categoryMargins?: Partial<CategoryMargins>;
    discountPct?: number;
    customInstallPen?: number | null;
    customTransportPen?: number | null;
    includeCneSafetyKit?: boolean;
    roundStepPen?: 0 | 1 | 5;
    knobs?: SizingKnobs;
  },
): SizingProposal[] {
  const {
    penPerUsd,
    mode,
    globalMarginOverridePct,
    categoryMargins,
    discountPct = 0,
    includeCneSafetyKit = false,
    roundStepPen = 0,
    knobs = COMMERCIAL_PERU_KNOBS,
  } = opts;

  const zoneProfile = getPeruZoneProfile(visit.department, visit.altitudeM);
  const loc = PERU_LOCATIONS.find((l) => l.district === visit.district) ?? PERU_LOCATIONS[0];

  const enrichedCatalog = catalog.map((c) => {
    const inferred = inferSpecsFromName(c.category, c.name, c.specs);
    return { ...c, specs: inferred.specs };
  });

  const panel = enrichedCatalog.find((c) => c.category === 'PV_MODULE') ?? enrichedCatalog[0];
  const panelW = Number(panel?.specs.pmaxW ?? 620);
  const panelVoc = Number(panel?.specs.vocV ?? 49.5);
  const panelVmp = Number(panel?.specs.vmpV ?? 41.8);
  const panelIsc = Number(panel?.specs.iscA ?? 15.8);
  const panelArea = Number(panel?.specs.areaM2 ?? 2.7);

  const stdInverter =
    enrichedCatalog.find((c) => c.category === 'INVERTER' && c.specs.tier === 'STANDARD') ??
    enrichedCatalog.find((c) => c.category === 'INVERTER');
  const premInverter =
    enrichedCatalog.find((c) => c.category === 'INVERTER' && c.specs.tier === 'PREMIUM') ??
    stdInverter;
  const offInverter = stdInverter;
  const lfpBat =
    enrichedCatalog.find((c) => c.category === 'BATTERY' && c.specs.chemistry === 'LIFEPO4') ??
    enrichedCatalog.find((c) => c.category === 'BATTERY');
  const gelBat =
    enrichedCatalog.find((c) => c.category === 'BATTERY' && c.specs.chemistry !== 'LIFEPO4') ?? lfpBat;
  const vfdItem = enrichedCatalog.find((c) => c.category === 'PUMP_VFD');
  const pumpItem = enrichedCatalog.find((c) => c.category === 'PUMP');
  const structItem = enrichedCatalog.find((c) => c.category === 'STRUCTURE');
  const cableItem = enrichedCatalog.find((c) => c.category === 'CABLE');
  const protItem = enrichedCatalog.find((c) => c.category === 'PROTECTION');

  // 1. Demanda energética (recibo o cuadro de cargas)
  const validMonths = visit.monthlyKwh.filter((m) => m > 0);
  const avgMonthlyKwhFromBill =
    validMonths.length > 0 ? validMonths.reduce((a, b) => a + b, 0) / validMonths.length : 0;

  let loadDayKwh = 0;
  let loadNightKwh = 0;
  let simPowerW = 0;
  let maxSurgeDeltaW = 0;
  for (const l of visit.loads) {
    loadDayKwh += (l.qty * l.watts * l.hoursDay) / 1000;
    loadNightKwh += (l.qty * l.watts * l.hoursNight) / 1000;
    simPowerW += l.qty * l.watts;
    maxSurgeDeltaW = Math.max(maxSurgeDeltaW, l.watts * Math.max(l.surgeFactor - 1, 0));
  }
  const loadTotalDayKwh = loadDayKwh + loadNightKwh;
  const peakSurgeW = simPowerW + maxSurgeDeltaW;

  const idleDrawKwh = knobs.includeInverterIdle ? 1.2 : 0; // ~50W × 24h standby
  const baseDailyKwh =
    visit.systemType === 'OFF_GRID'
      ? Math.max(loadTotalDayKwh, avgMonthlyKwhFromBill / 30, 3)
      : Math.max(avgMonthlyKwhFromBill / 30, loadTotalDayKwh, 8);
  const dailyDemandKwh = baseDailyKwh + idleDrawKwh;

  const nightShare = knobs.nightSharePct / 100;
  const pr = Math.min(0.88, Math.max(0.65, knobs.pr));
  const hsp = knobs.useWorstMonthHsp
    ? Math.max(loc.hspWorst || visit.hsp * 0.82, 2.8)
    : Math.max(visit.hsp || loc.hspAnnual || 5.45, 3.0);

  const currentBillPen =
    visit.avgMonthlyBillPen > 0
      ? visit.avgMonthlyBillPen
      : round2(baseDailyKwh * 30 * (visit.tariffPenKwh || 0.87));

  const makeProposal = (
    id: 'P1' | 'P2',
    title: string,
    subtitle: string,
    badge: string,
    coverageMult: number,
    batteryScale: number,
  ): SizingProposal => {
    const checks: SizingProposal['checks'] = [];
    let pvKwp = 0;
    let panelCount = 0;
    let inverterKw = 0;
    let inverterLabel = '';
    let batteryCount = 0;
    let batteryKwh = 0;
    let batteryLabel = 'Sin baterías';
    let pumpLabel: string | undefined;
    let vfdLabel: string | undefined;
    let tdhM: number | undefined;
    let dailyVolumeM3: number | undefined;

    const chosenInverter =
      visit.systemType === 'OFF_GRID' ? offInverter : id === 'P1' ? stdInverter : premInverter;
    const chosenBat = visit.batteryChem === 'LIFEPO4' ? lfpBat : gelBat;
    const effectiveCoverage = (knobs.coveragePct / 100) * coverageMult;

    if (visit.systemType === 'PUMPING') {
      const targetBusV = visit.existingPumpVoltage === '380V_TRI' ? 540 : 310;
      const vmpHot = panelVmp * 0.864; // 65°C cell
      const minSeriesForBus = Math.ceil(targetBusV / vmpHot);

      if (visit.pumpingMode === 'EXISTING_PUMP') {
        const pumpKw = visit.existingPumpHp * 0.7457;
        const isMono = visit.existingPumpVoltage === '220V_MONO';
        const vfdKw = Math.ceil(pumpKw * (isMono ? 1.5 : 1.15) * 10) / 10;
        const oversize = knobs.pumpOversizeFactor * (id === 'P1' ? 1.0 : 1.15);
        pvKwp = round2(pumpKw * oversize);
        panelCount = Math.max(2, Math.ceil((pvKwp * 1000) / panelW));
        pvKwp = round2((panelCount * panelW) / 1000);
        inverterKw = vfdKw;
        inverterLabel = vfdItem?.name ?? `Variador Solar ${vfdKw} kW`;
        vfdLabel = `${vfdKw} kW (${visit.existingPumpVoltage.replace('_', ' ')})`;
        pumpLabel = `Bomba existente ${visit.existingPumpHp} HP (${round2(pumpKw)} kW)`;

        if (panelCount < minSeriesForBus) {
          checks.push({
            level: 'fail',
            message: `Bus DC Variador (${visit.existingPumpVoltage === '380V_TRI' ? '380V → 540V DC' : '220V → 310V DC'}): con ${panelCount} paneles no alcanzas el voltaje mínimo para llegar a 60 Hz. Requiere ≥ ${minSeriesForBus} paneles en serie o variador con módulo Boost.`,
          });
        } else {
          checks.push({
            level: 'ok',
            message: `Bus DC Variador verificado: ${panelCount} paneles en serie entregan ~${Math.round(panelCount * vmpHot)} Vmp en calor (≥ ${targetBusV} V requeridos).`,
          });
        }
      } else {
        const qPeakM3h = visit.dailyVolumeM3 / hsp;
        const qM3s = qPeakM3h / 3600;
        const dM = Math.max(visit.pipeDiameterMm, 25) / 1000;
        const staticH = visit.dynamicLevelM + visit.dischargeHeightM;
        const frictionM = ((10.67 * visit.pipeLengthM * qM3s ** 1.852) / (150 ** 1.852 * dM ** 4.87)) * 1.1;
        tdhM = round2(staticH + frictionM);
        dailyVolumeM3 = visit.dailyVolumeM3;
        const hydKwh = 0.002725 * visit.dailyVolumeM3 * tdhM;
        const reqPv = (hydKwh / (0.45 * hsp * pr)) * (id === 'P1' ? 1.0 : 1.2);
        panelCount = Math.max(2, Math.ceil((reqPv * 1000) / panelW));
        pvKwp = round2((panelCount * panelW) / 1000);
        inverterKw = round2(Math.max(pvKwp * 0.85, 1.5));
        inverterLabel = vfdItem?.name ?? `Variador Bombeo Solar ${inverterKw} kW`;
        vfdLabel = inverterLabel;
        pumpLabel = pumpItem?.name ?? `Bomba Sumergible Solar para TDH ${tdhM} m`;
        checks.push({
          level: 'ok',
          message: `TDH: ${tdhM} m (estática ${round2(staticH)} m + fricción ${round2(frictionM)} m) para ${visit.dailyVolumeM3} m³/día.`,
        });
      }
    } else if (visit.systemType === 'OFF_GRID') {
      const targetKwh = dailyDemandKwh * effectiveCoverage;
      const reqPv = targetKwh / (hsp * pr);
      panelCount = Math.max(2, Math.ceil((reqPv * 1000) / panelW));
      pvKwp = round2((panelCount * panelW) / 1000);
      inverterKw = Math.max(Number(chosenInverter?.specs.ratedKw ?? 5), Math.ceil((simPowerW * 1.25) / 1000));
      inverterLabel = chosenInverter?.name ?? `Inversor Cargador ${inverterKw} kW ${visit.systemVoltage}V`;
      const dod = visit.batteryChem === 'LIFEPO4' ? knobs.dodPct / 100 : Math.min(0.5, knobs.dodPct / 100);
      const peukertFactor = visit.batteryChem === 'LIFEPO4' ? 1.0 : 0.85;
      const usefulKwh = (targetKwh * visit.autonomyDays * batteryScale) / (0.92 * peukertFactor);
      const nominalKwh = usefulKwh / dod;
      const unitKwh = Number(chosenBat?.specs.kwh ?? 5.12);
      const minSeries = visit.batteryChem === 'LIFEPO4' ? 1 : Math.max(1, visit.systemVoltage / 12);
      batteryCount = Math.max(minSeries, Math.ceil(nominalKwh / unitKwh / minSeries) * minSeries);
      batteryKwh = round2(batteryCount * unitKwh);
      batteryLabel = `${batteryCount}× ${chosenBat?.name ?? `${visit.batteryChem} ${unitKwh} kWh`}`;
      checks.push({
        level: peakSurgeW > inverterKw * 2000 ? 'warn' : 'ok',
        message: `Pico arranque motores: ${Math.round(peakSurgeW)} W vs inversor ${inverterKw * 1000} W.`,
      });
    } else {
      // HYBRID (Zero-export / SBU) or ON_GRID
      const effectiveKwh = dailyDemandKwh * effectiveCoverage;
      const reqPv = effectiveKwh / (hsp * pr);
      panelCount = Math.max(2, Math.ceil((reqPv * 1000) / panelW));
      pvKwp = round2((panelCount * panelW) / 1000);
      inverterKw = Number(chosenInverter?.specs.ratedKw ?? 6);
      inverterLabel = chosenInverter?.name ?? `Inversor ${inverterKw} kW`;
      const unitKwh = Number(chosenBat?.specs.kwh ?? 5.12);
      const dod = knobs.dodPct / 100;

      if (visit.systemType === 'HYBRID') {
        const batNeed =
          visit.hybridPriority === 'SOLAR_BATTERY_THEN_GRID'
            ? (dailyDemandKwh * nightShare * knobs.backupNights * effectiveCoverage) / (dod * 0.92)
            : Math.max(unitKwh * 0.8, (dailyDemandKwh * nightShare * 0.5) / (dod * 0.92));

        batteryCount =
          id === 'P1' && knobs.preset === 'COMMERCIAL_PERU'
            ? Math.max(1, Math.round((batNeed * batteryScale) / unitKwh))
            : Math.max(1, Math.ceil((batNeed * batteryScale) / unitKwh));
        batteryKwh = round2(batteryCount * unitKwh);
        batteryLabel = `${batteryCount}× Litio ${unitKwh} kWh (${batteryKwh} kWh)`;
        checks.push({
          level: 'ok',
          message:
            visit.hybridPriority === 'SOLAR_BATTERY_THEN_GRID'
              ? 'Prioridad SBU: Día paneles → Noche baterías → Red solo si falta.'
              : 'Prioridad SUB + Backup: Día paneles → Noche red + respaldo UPS <10ms.',
        });
      }
    }

    const neededArea = round2(panelCount * panelArea * 1.1);
    if (visit.availableAreaM2 > 0 && neededArea > visit.availableAreaM2) {
      checks.push({
        level: 'warn',
        message: `Área requerida (${neededArea} m²) supera área disponible (${visit.availableAreaM2} m²).`,
      });
    } else {
      checks.push({ level: 'ok', message: `Área requerida: ${neededArea} m² (${panelCount} paneles ${panelW} W).` });
    }

    for (const za of zoneProfile.alerts) {
      checks.push(za);
    }

    // Strings y conductores
    const maxVocInv = Number(chosenInverter?.specs.maxVocV ?? 450);
    const maxSeries = Math.max(1, Math.floor((maxVocInv * 0.92) / (panelVoc * 1.08)));
    const stringsParallel = panelCount > maxSeries ? Math.ceil(panelCount / maxSeries) : 1;
    const stringsSeries = Math.ceil(panelCount / stringsParallel);
    const dcBreakerA = Math.ceil((panelIsc * 1.25 * stringsParallel) / 5) * 5;
    const acCurrentA = (inverterKw * 1000) / (visit.gridVoltage === '380V_TRI' ? 658 : 220);
    const acBreakerA = Math.max(16, Math.ceil((acCurrentA * 1.25) / 5) * 5);
    const dcCableMm2 = visit.distancePanelsToInverterM > 25 ? 6 : 4;
    const acCableMm2 = acBreakerA > 40 ? 10 : acBreakerA > 25 ? 6 : 4;
    const batteryCableMm2 = inverterKw >= 5 ? 35 : 25;

    // REGLA DE NEGOCIO:
    // - Con Instalación (LLAVE_EN_MANO): equipos a precio de proveedor (marginPct = 0%), ganancia va en instalación.
    // - Solo Equipos (SOLO_EQUIPOS): se aplica utilidad por categoría.
    const items: SavedQuote['items'] = [];
    const pushItem = (
      catItem: CatalogItem | undefined,
      fallbackName: string,
      cat: ProductCategory,
      qty: number,
      fallbackCostPen: number,
    ) => {
      if (qty <= 0) return;
      const costPen = catItem ? costInPenNet(catItem, penPerUsd) : fallbackCostPen;
      const marginPct =
        mode === 'LLAVE_EN_MANO'
          ? 0
          : (categoryMargins?.[cat] ?? globalMarginOverridePct ?? catItem?.marginPct ?? 24);
      const unitPricePen = round2(costPen * (1 + marginPct / 100));
      items.push({
        id: `${id}-${cat}-${items.length}`,
        catalogId: catItem?.id,
        supplier: catItem?.supplier ?? 'Eco Solar Perú',
        name: catItem?.name ?? fallbackName,
        category: cat,
        qty,
        unit: catItem?.unit ?? 'und',
        costPen: round2(costPen),
        marginPct,
        unitPricePen,
        totalPen: round2(unitPricePen * qty),
      });
    };

    pushItem(panel, `Panel Solar ${panelW}W`, 'PV_MODULE', panelCount, 364.41);
    if (visit.systemType === 'PUMPING') {
      pushItem(vfdItem, inverterLabel, 'PUMP_VFD', 1, 1300);
      if (visit.pumpingMode === 'HYDRAULIC') {
        pushItem(pumpItem, pumpLabel ?? 'Electrobomba Solar', 'PUMP', 1, 1800);
      }
    } else {
      pushItem(chosenInverter, inverterLabel, 'INVERTER', 1, 1483.05);
    }
    if (batteryCount > 0) {
      pushItem(chosenBat, batteryLabel, 'BATTERY', batteryCount, 2872.88);
    }
    pushItem(structItem, 'Estructura PISAQ Regulable', 'STRUCTURE', panelCount, 129.94);
    // 16m rojo + 16m negro = 32m para distancia estándar 15m (idéntico a cotización Eco Solar Perú)
    const cableMeters = Math.max(20, Math.round((visit.distancePanelsToInverterM || 15) * 2 + 2) * stringsParallel);
    pushItem(cableItem, `Cable Solar 12AWG ${dcCableMm2}mm²`, 'CABLE', cableMeters, 5.93);
    pushItem(protItem, 'Tablero DC-AC Armado', 'PROTECTION', 1, 192.37);
    if (includeCneSafetyKit) {
      pushItem(
        undefined,
        'Kit Seguridad CNE Completo (SPD DC Tipo 2 + SPD AC + Diferencial 30mA + Fusible Batería NH)',
        'PROTECTION',
        1,
        360,
      );
    }

    const equipSubtotal = items.reduce((acc, it) => acc + it.totalPen, 0);
    const equipCost = items.reduce((acc, it) => acc + it.costPen * it.qty, 0);

    // En LLAVE_EN_MANO, tu utilidad principal está en la partida de Instalación (editable en vivo)
    const suggestedInstall = round2(Math.max(1500, pvKwp * 550 + (batteryCount > 0 ? 450 : 0)));
    const suggestedTransport = round2(180 + (visit.distanceKmFromBase || 15) * 4.5);

    const installCostPen = mode === 'SOLO_EQUIPOS' ? 0 : (opts.customInstallPen ?? suggestedInstall);
    const transportCostPen = mode === 'SOLO_EQUIPOS' ? 0 : (opts.customTransportPen ?? suggestedTransport);

    const rawSubtotal = equipSubtotal + installCostPen + transportCostPen;
    const discountAmount = round2(rawSubtotal * (discountPct / 100));
    const rawSubtotalAfterDisc = round2(rawSubtotal - discountAmount);
    const rawTotal = round2(rawSubtotalAfterDisc * 1.18);
    const totalPen = roundStepPen > 0 ? Math.ceil(rawTotal / roundStepPen) * roundStepPen : rawTotal;
    const subtotalPen = round2(totalPen / 1.18);
    const igvPen = round2(totalPen - subtotalPen);
    // Costo operativo interno estimado de cuadrilla+movilidad (~35% de la partida instalación/traslado)
    const internalCostPen = round2(equipCost + (mode === 'SOLO_EQUIPOS' ? 0 : (installCostPen + transportCostPen) * 0.35));

    const dailyKwhMin = round2(pvKwp * (loc.hspWorst || hsp * 0.84) * pr);
    const dailyKwhMax = round2(pvKwp * (loc.hspAnnual * 1.08 || hsp * 1.08) * pr);
    const avgGenMonth = ((dailyKwhMin + dailyKwhMax) / 2) * 30;
    const fixedGridChargesPen = 28;
    const avoidableBillPen = Math.max(0, currentBillPen - fixedGridChargesPen);
    const usableMonth = Math.min(avgGenMonth, baseDailyKwh * 30 * (visit.systemType === 'HYBRID' ? 0.92 : 0.72));
    const marginalTariff = Math.max(0.75, (visit.tariffPenKwh || 0.87) * 0.93);
    const monthlySavingsPen =
      visit.systemType === 'PUMPING'
        ? round2(avgGenMonth * 1.15)
        : round2(Math.min(avoidableBillPen, usableMonth * marginalTariff));
    const estimatedNewBillPen = Math.max(fixedGridChargesPen, round2(currentBillPen - monthlySavingsPen));
    const paybackYears = monthlySavingsPen > 0 ? round2(totalPen / (monthlySavingsPen * 12)) : 0;
    const nightAutonomy = estimateNightAutonomy({
      batteryKwh,
      dodPct: knobs.dodPct,
      dailyKwh: baseDailyKwh,
      nightSharePct: knobs.nightSharePct,
    });

    return {
      id,
      title,
      subtitle,
      badge,
      pvKwp,
      panelCount,
      panelWatts: panelW,
      inverterKw,
      inverterLabel,
      batteryCount,
      batteryKwh,
      batteryLabel,
      nightAutonomy,
      dailyKwhMin,
      dailyKwhMax,
      currentBillPen,
      estimatedNewBillPen,
      monthlySavingsPen,
      paybackYears,
      stringsSeries,
      stringsParallel,
      dcCableMm2,
      acCableMm2,
      batteryCableMm2,
      dcBreakerA,
      acBreakerA,
      pumpLabel,
      vfdLabel,
      tdhM,
      dailyVolumeM3,
      checks,
      items,
      installCostPen,
      transportCostPen,
      internalCostPen,
      subtotalPen,
      igvPen,
      totalPen,
    };
  };

  if (visit.systemType === 'PUMPING') {
    return [
      makeProposal('P1', 'Propuesta 1 — Óptima', 'Dimensionada al requerimiento actual', 'Recomendada', 1.0, 1.0),
      makeProposal('P2', 'Propuesta 2 — Alta Autonomía Solar', '+20% potencia FV para días nublados', 'Premium', 1.2, 1.0),
    ];
  }

  return [
    makeProposal(
      'P1',
      knobs.preset === 'STRICT_ENGINEERING' ? 'Propuesta 1 — Ingeniería Estricta' : 'Propuesta 1 — Comercial Recomendada',
      knobs.preset === 'STRICT_ENGINEERING'
        ? 'Dimensionada para el peor mes (invierno) + standby'
        : 'Calibrada a estándar de proveedores Perú (equilibrio costo/ahorro)',
      knobs.preset === 'STRICT_ENGINEERING' ? 'Ingeniería CNE' : 'Híbrida Recomendada',
      1.0,
      1.0,
    ),
    makeProposal(
      'P2',
      'Propuesta 2 — Máxima Autonomía (Premium)',
      'Inversor Híbrido Inyección Cero CT + mayor banco de baterías',
      'Máximo Respaldo',
      1.2,
      1.6,
    ),
  ];
}
