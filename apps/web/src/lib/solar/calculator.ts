import type { CatalogItem, CategoryMargins, OfflineVisit, ProductCategory, QuoteMode, SavedQuote } from '@/lib/offline/db';
import { inferSpecsFromName } from './datasheetHelper';
import { getPeruZoneProfile } from './peruZoneAlerts';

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

/**
 * Motor de dimensionamiento y cotización 100% offline-first.
 * Soporta HÍBRIDO (2 prioridades), AISLADO (LiFePO4/GEL/AGM) y BOMBEO SOLAR (hidráulico o bomba existente).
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
  },
): SizingProposal[] {
  const {
    penPerUsd,
    mode,
    globalMarginOverridePct,
    categoryMargins,
    discountPct = 0,
    includeCneSafetyKit = false,
    roundStepPen = 1,
  } = opts;
  const zoneProfile = getPeruZoneProfile(visit.department, visit.altitudeM);

  const enrichedCatalog = catalog.map((c) => {
    const inferred = inferSpecsFromName(c.category, c.name, c.specs);
    return { ...c, specs: inferred.specs };
  });

  const panel = enrichedCatalog.find((c) => c.category === 'PV_MODULE') ?? enrichedCatalog[0];
  const panelW = Number(panel?.specs.pmaxW ?? 620);
  const panelVoc = Number(panel?.specs.vocV ?? 49.5);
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

  const dailyDemandKwh =
    visit.systemType === 'OFF_GRID'
      ? Math.max(loadTotalDayKwh, avgMonthlyKwhFromBill / 30, 3)
      : Math.max(avgMonthlyKwhFromBill / 30, loadTotalDayKwh, 8);

  // Si se dimensiona desde recibo y el cuadro de cargas es solo parcial, usar perfil residencial estándar (35% noche)
  const billDominates = avgMonthlyKwhFromBill > 0 && avgMonthlyKwhFromBill / 30 > loadTotalDayKwh * 1.4;
  const nightShare = !billDominates && loadTotalDayKwh > 0 ? loadNightKwh / loadTotalDayKwh : 0.35;
  const pr = visit.systemType === 'OFF_GRID' ? 0.76 : 0.80;
  const hsp = Math.max(visit.hsp || 5.2, 3.0);
  const currentBillPen =
    visit.avgMonthlyBillPen > 0
      ? visit.avgMonthlyBillPen
      : round2(dailyDemandKwh * 30 * (visit.tariffPenKwh || 0.85));

  const makeProposal = (
    id: 'P1' | 'P2',
    title: string,
    subtitle: string,
    badge: string,
    coverage: number,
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

    if (visit.systemType === 'PUMPING') {
      if (visit.pumpingMode === 'EXISTING_PUMP') {
        const pumpKw = visit.existingPumpHp * 0.7457;
        const isMono = visit.existingPumpVoltage === '220V_MONO';
        const vfdKw = Math.ceil(pumpKw * (isMono ? 1.5 : 1.15) * 10) / 10;
        pvKwp = round2(pumpKw * (id === 'P1' ? 1.35 : 1.6));
        panelCount = Math.max(2, Math.ceil((pvKwp * 1000) / panelW));
        pvKwp = round2((panelCount * panelW) / 1000);
        inverterKw = vfdKw;
        inverterLabel = vfdItem?.name ?? `Variador Solar ${vfdKw} kW`;
        vfdLabel = `${vfdKw} kW (${visit.existingPumpVoltage.replace('_', ' ')})`;
        pumpLabel = `Bomba existente ${visit.existingPumpHp} HP (${round2(pumpKw)} kW)`;
        checks.push({
          level: isMono ? 'warn' : 'ok',
          message: isMono
            ? `Bomba existente monofásica ${visit.existingPumpHp} HP: variador solar sobredimensionado a ${vfdKw} kW.`
            : `Bomba existente trifásica ${visit.existingPumpHp} HP: variador solar ${vfdKw} kW verificado.`,
        });
      } else {
        const qPeakM3h = visit.dailyVolumeM3 / hsp;
        const qM3s = qPeakM3h / 3600;
        const dM = Math.max(visit.pipeDiameterMm, 25) / 1000;
        const staticH = visit.dynamicLevelM + visit.dischargeHeightM;
        const frictionM = ((10.67 * visit.pipeLengthM * qM3s ** 1.852) / (150 ** 1.852 * dM ** 4.87)) * 1.1;
        tdhM = round2(staticH + frictionM);
        dailyVolumeM3 = visit.dailyVolumeM3;
        const hydKwh = 0.002725 * visit.dailyVolumeM3 * tdhM;
        const reqPv = (hydKwh / (0.45 * hsp * 0.8)) * (id === 'P1' ? 1.0 : 1.2);
        panelCount = Math.max(2, Math.ceil((reqPv * 1000) / panelW));
        pvKwp = round2((panelCount * panelW) / 1000);
        inverterKw = round2(Math.max(pvKwp * 0.85, 1.5));
        inverterLabel = vfdItem?.name ?? `Variador Bombeo Solar ${inverterKw} kW`;
        vfdLabel = inverterLabel;
        pumpLabel = pumpItem?.name ?? `Bomba Sumergible Solar para TDH ${tdhM} m`;
        checks.push({
          level: 'ok',
          message: `TDH calculado: ${tdhM} m (estática ${round2(staticH)} m + fricción ${round2(frictionM)} m) para ${visit.dailyVolumeM3} m³/día.`,
        });
      }
    } else if (visit.systemType === 'OFF_GRID') {
      const targetKwh = dailyDemandKwh * coverage;
      const reqPv = targetKwh / (hsp * pr);
      panelCount = Math.max(2, Math.ceil((reqPv * 1000) / panelW));
      pvKwp = round2((panelCount * panelW) / 1000);
      inverterKw = Math.max(Number(chosenInverter?.specs.ratedKw ?? 5), Math.ceil((simPowerW * 1.25) / 1000));
      inverterLabel = chosenInverter?.name ?? `Inversor Cargador ${inverterKw} kW ${visit.systemVoltage}V`;
      const dod = visit.batteryChem === 'LIFEPO4' ? 0.85 : 0.5;
      const usefulKwh = (targetKwh * visit.autonomyDays * batteryScale) / 0.92;
      const nominalKwh = usefulKwh / dod;
      const unitKwh = Number(chosenBat?.specs.kwh ?? 5.12);
      const minSeries = visit.batteryChem === 'LIFEPO4' ? 1 : Math.max(1, visit.systemVoltage / 12);
      batteryCount = Math.max(minSeries, Math.ceil(nominalKwh / unitKwh / minSeries) * minSeries);
      batteryKwh = round2(batteryCount * unitKwh);
      batteryLabel = `${batteryCount}× ${chosenBat?.name ?? `${visit.batteryChem} ${unitKwh} kWh`}`;
      checks.push({
        level: peakSurgeW > inverterKw * 2000 ? 'warn' : 'ok',
        message: `Pico de arranque motores: ${Math.round(peakSurgeW)} W vs inversor ${inverterKw * 1000} W (pico 2×).`,
      });
    } else {
      // HYBRID (Zero-export) or ON_GRID
      const effectiveKwh = dailyDemandKwh * coverage;
      const reqPv = effectiveKwh / (hsp * pr);
      panelCount = Math.max(2, Math.ceil((reqPv * 1000) / panelW));
      pvKwp = round2((panelCount * panelW) / 1000);
      inverterKw = Number(chosenInverter?.specs.ratedKw ?? 6);
      inverterLabel = chosenInverter?.name ?? `Inversor Híbrido ${inverterKw} kW Inyección Cero`;
      const unitKwh = Number(chosenBat?.specs.kwh ?? 5.12);
      if (visit.systemType === 'HYBRID') {
        const batNeed =
          visit.hybridPriority === 'SOLAR_BATTERY_THEN_GRID'
            ? (dailyDemandKwh * nightShare * coverage) / 0.85
            : Math.max(unitKwh, (dailyDemandKwh * nightShare * 0.5) / 0.85);
        // Con respaldo de red, Propuesta 1 evita sobredimensionar innecesariamente (redondeo al entero más cercano)
        batteryCount =
          id === 'P1'
            ? Math.max(1, Math.round((batNeed * batteryScale) / unitKwh))
            : Math.max(1, Math.ceil((batNeed * batteryScale) / unitKwh));
        batteryKwh = round2(batteryCount * unitKwh);
        batteryLabel = `${batteryCount}× Litio ${unitKwh} kWh (${batteryKwh} kWh)`;
        checks.push({
          level: 'ok',
          message:
            visit.hybridPriority === 'SOLAR_BATTERY_THEN_GRID'
              ? 'Prioridad SBU: Día paneles → Noche baterías → Red eléctrica solo si falta (sin retorno a red).'
              : 'Prioridad SUB + Backup: Día paneles → Noche red eléctrica + respaldo automático UPS <10ms con baterías.',
        });
      }
    }

    // Verificación de área de techo
    const neededArea = round2(panelCount * panelArea * 1.1);
    if (visit.availableAreaM2 > 0 && neededArea > visit.availableAreaM2) {
      checks.push({
        level: 'warn',
        message: `Área requerida (${neededArea} m²) supera área disponible (${visit.availableAreaM2} m²).`,
      });
    } else {
      checks.push({ level: 'ok', message: `Área requerida: ${neededArea} m² (${panelCount} paneles de ${panelW} W).` });
    }

    // Alertas climáticas/normativas por zona del Perú (Costa Norte / Sierra / Selva)
    for (const za of zoneProfile.alerts) {
      checks.push(za);
    }
    if (panel?.specs.specStatus === 'ESTIMATED' || chosenInverter?.specs.specStatus === 'ESTIMATED') {
      checks.push({
        level: 'warn',
        message: 'Se usaron valores típicos estimados en ficha de panel/inversor: confirmar Voc y rango MPPT antes de instalar.',
      });
    }

    // Strings y conductores (para plano eléctrico)
    const maxVocInv = Number(chosenInverter?.specs.maxVocV ?? 480);
    const maxSeries = Math.max(1, Math.floor((maxVocInv * 0.92) / (panelVoc * 1.08)));
    const stringsParallel = panelCount > maxSeries ? Math.ceil(panelCount / maxSeries) : 1;
    const stringsSeries = Math.ceil(panelCount / stringsParallel);
    const dcBreakerA = Math.ceil((panelIsc * 1.25 * stringsParallel) / 5) * 5;
    const acCurrentA = (inverterKw * 1000) / (visit.gridVoltage === '380V_TRI' ? 658 : 220);
    const acBreakerA = Math.max(16, Math.ceil((acCurrentA * 1.25) / 5) * 5);
    const dcCableMm2 = visit.distancePanelsToInverterM > 25 ? 10 : 6;
    const acCableMm2 = acBreakerA > 40 ? 10 : acBreakerA > 25 ? 6 : 4;
    const batteryCableMm2 = inverterKw >= 5 ? 35 : 25;

    // Armar lista de materiales valorizada desde el catálogo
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
        categoryMargins?.[cat] ?? globalMarginOverridePct ?? catItem?.marginPct ?? 25;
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

    pushItem(panel, `Panel Solar ${panelW}W`, 'PV_MODULE', panelCount, 360);
    if (visit.systemType === 'PUMPING') {
      pushItem(vfdItem, inverterLabel, 'PUMP_VFD', 1, 1300);
      if (visit.pumpingMode === 'HYDRAULIC') {
        pushItem(pumpItem, pumpLabel ?? 'Electrobomba Solar', 'PUMP', 1, 1800);
      }
    } else {
      pushItem(chosenInverter, inverterLabel, 'INVERTER', 1, 4200);
    }
    if (batteryCount > 0) {
      pushItem(chosenBat, batteryLabel, 'BATTERY', batteryCount, 3600);
    }
    pushItem(structItem, 'Estructura Aluminio Anodizado', 'STRUCTURE', panelCount, 85);
    const cableMeters = Math.max(20, Math.round((visit.distancePanelsToInverterM || 15) * 2.2 * stringsParallel));
    pushItem(cableItem, `Cable Solar PV1-F ${dcCableMm2} mm²`, 'CABLE', cableMeters, 5.5);
    pushItem(protItem, 'Tablero Protecciones DC-AC Armado', 'PROTECTION', 1, 227);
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

    // Mano de obra / instalación + traslado (0 si es SOLO_EQUIPOS)
    const suggestedInstall = round2(Math.max(950, pvKwp * 520 + (batteryCount > 0 ? 350 : 0)));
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
    const internalCostPen = round2(equipCost + (mode === 'SOLO_EQUIPOS' ? 0 : (installCostPen + transportCostPen) * 0.55));

    // Producción y ahorro (descontando cargos fijos inevitables de ENSA/distribuidora ≈ S/ 28/mes)
    const dailyKwhMin = round2(pvKwp * (hsp * 0.85) * pr);
    const dailyKwhMax = round2(pvKwp * (hsp * 1.12) * pr);
    const avgGenMonth = ((dailyKwhMin + dailyKwhMax) / 2) * 30;
    const fixedGridChargesPen = 28;
    const avoidableBillPen = Math.max(0, currentBillPen - fixedGridChargesPen);
    const usableMonth = Math.min(avgGenMonth, dailyDemandKwh * 30 * (visit.systemType === 'HYBRID' ? 0.92 : 0.72));
    const marginalTariff = Math.max(0.75, (visit.tariffPenKwh || 0.87) * 0.93);
    const monthlySavingsPen =
      visit.systemType === 'PUMPING'
        ? round2(avgGenMonth * 1.15)
        : round2(Math.min(avoidableBillPen, usableMonth * marginalTariff));
    const estimatedNewBillPen = Math.max(fixedGridChargesPen, round2(currentBillPen - monthlySavingsPen));
    const paybackYears = monthlySavingsPen > 0 ? round2(totalPen / (monthlySavingsPen * 12)) : 0;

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
      makeProposal('P2', 'Propuesta 2 — Alta Autonomía Solar', '+20% potencia FV para días nublados y mayor caudal', 'Premium', 1.2, 1.0),
    ];
  }

  return [
    makeProposal('P1', 'Propuesta 1 — Recomendada', 'Equilibrio óptimo entre inversión y ahorro', 'Híbrida Recomendada', 1.0, 1.0),
    makeProposal('P2', 'Propuesta 2 — Máxima Autonomía', 'Mayor respaldo y cobertura energética día/noche', 'Máximo Respaldo', 1.25, 1.6),
  ];
}
