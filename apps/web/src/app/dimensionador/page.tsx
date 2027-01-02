'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Calculator,
  PlayCircle,
  CircuitBoard,
  Save,
  CheckCircle2,
  Percent,
  Wrench,
  Package,
  Download,
  Trash2,
  Plus,
  Truck,
  RotateCcw,
  Share2,
  ClipboardList,
  Moon,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  DEFAULT_CATALOG_SEED,
  DEFAULT_CATEGORY_MARGINS,
  DEFAULT_COMPANY_PROFILE,
  offlineDb,
  type CatalogItem,
  type CategoryMargins,
  type CompanyProfile,
  type OfflineVisit,
  type ProductCategory,
  type QuoteLineItem,
  type QuoteMode,
  type SavedQuote,
  type SupplierRecord,
} from '@/lib/offline/db';
import {
  calculateSolarProposals,
  COMMERCIAL_PERU_KNOBS,
  costInPenNet,
  estimateNightAutonomy,
  STRICT_ENGINEERING_KNOBS,
  type SizingKnobs,
} from '@/lib/solar/calculator';
import { QuotePresentation916 } from '@/components/presentation/QuotePresentation916';
import { ElectricalSchematic } from '@/components/schematic/ElectricalSchematic';
import { downloadQuotePdf, downloadSupplierOrderPdf } from '@/lib/pdf/quotePdf';
import { evaluateStringGuardrails } from '@/lib/solar/stringGuardrails';
import { StringGuardrailsCard } from '@/components/solar/StringGuardrailsCard';
import { SupplierRfqCard } from '@/components/solar/SupplierRfqCard';
import { calculatePeakShaving, PERU_TARIFFS, type PeruTariffCode } from '@/lib/solar/peruTariffs';
import { useAppRole } from '@/components/AppShell';
import { PERU_LOCATIONS } from '@/lib/solar/peruLocations';

const DEMO_VISIT: OfflineVisit = {
  id: 'demo-pimentel',
  clientName: 'Cliente Demo — Pimentel',
  clientPhone: '987654321',
  clientDoc: '',
  department: PERU_LOCATIONS[0].department,
  province: PERU_LOCATIONS[0].province,
  district: PERU_LOCATIONS[0].district,
  latitude: PERU_LOCATIONS[0].lat,
  longitude: PERU_LOCATIONS[0].lon,
  altitudeM: PERU_LOCATIONS[0].altitudeM,
  hsp: PERU_LOCATIONS[0].hspAnnual,
  systemType: 'HYBRID',
  hybridPriority: 'SOLAR_BATTERY_THEN_GRID',
  distributor: 'ENSA',
  monthlyKwh: [390, 404, 371, 424, 469, 483],
  avgMonthlyBillPen: 373,
  tariffPenKwh: 0.87,
  gridVoltage: '220V_MONO',
  loads: [
    { id: 'd1', name: 'Refrigeradora 24h', qty: 1, watts: 150, hoursDay: 6, hoursNight: 6, surgeFactor: 4, critical: true },
    { id: 'd2', name: 'Iluminación LED + TV + Router', qty: 1, watts: 260, hoursDay: 4, hoursNight: 6, surgeFactor: 1, critical: true },
  ],
  batteryChem: 'LIFEPO4',
  systemVoltage: 48,
  autonomyDays: 1,
  dod: 0.85,
  pumpingMode: 'HYDRAULIC',
  dailyVolumeM3: 30,
  dynamicLevelM: 25,
  dischargeHeightM: 15,
  pipeLengthM: 80,
  pipeDiameterMm: 50,
  existingPumpHp: 2,
  existingPumpVoltage: '220V_MONO',
  roofType: 'LOSA',
  availableAreaM2: 45,
  distancePanelsToInverterM: 15,
  distanceInverterToPanelBoardM: 10,
  distanceKmFromBase: 18,
  notes: '',
  status: 'COMPLETA',
  synced: false,
  updatedAt: new Date().toISOString(),
};

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

function DimensionadorContent() {
  const params = useSearchParams();
  const { canSeeCosts } = useAppRole();
  const [visit, setVisit] = useState<OfflineVisit>(DEMO_VISIT);
  const [catalog, setCatalog] = useState<CatalogItem[]>(DEFAULT_CATALOG_SEED);
  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([]);
  const [company, setCompany] = useState<CompanyProfile>(DEFAULT_COMPANY_PROFILE);

  const [tab, setTab] = useState<'QUOTE' | 'RFQ' | 'VIDEO' | 'SCHEMATIC'>('QUOTE');
  const [selectedIdx, setSelectedIdx] = useState(0);

  // Commercial & Per-Category Margin Controls
  const [mode, setMode] = useState<QuoteMode>('LLAVE_EN_MANO');
  const [penPerUsd, setPenPerUsd] = useState(3.75);
  const [catMargins, setCatMargins] = useState<CategoryMargins>(DEFAULT_CATEGORY_MARGINS);
  const [showMarginsPanel, setShowMarginsPanel] = useState(false);
  const [discountPct, setDiscountPct] = useState<number>(0);
  const [promoLabel, setPromoLabel] = useState('');
  const [customInstall, setCustomInstall] = useState<string>('');
  const [customTransport, setCustomTransport] = useState<string>('');
  const [includeCneSafetyKit, setIncludeCneSafetyKit] = useState(false);
  const [roundStepPen, setRoundStepPen] = useState<0 | 1 | 5>(0);
  const [tariffCode, setTariffCode] = useState<PeruTariffCode>('BT5B');
  const [knobs, setKnobs] = useState<SizingKnobs>(COMMERCIAL_PERU_KNOBS);
  const [showConsole, setShowConsole] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');

  // Editable BOM Overrides (allows swapping equipment, changing qty/meters, adding/deleting rows!)
  const [editedItems, setEditedItems] = useState<QuoteLineItem[] | null>(null);
  const [addCatalogId, setAddCatalogId] = useState('');

  useEffect(() => {
    const visitId = params.get('visit');
    Promise.all([
      offlineDb.catalog.toArray(),
      offlineDb.suppliers.toArray(),
      offlineDb.companyProfile.get('default'),
    ]).then(([items, sups, prof]) => {
      if (items.length > 0) setCatalog(items);
      setSuppliers(sups);
      if (prof) {
        setCompany(prof);
        if (prof.categoryMargins) setCatMargins(prof.categoryMargins);
      }
    });
    if (visitId) {
      offlineDb.visits.get(visitId).then((found) => {
        if (found) setVisit(found);
      });
    } else {
      offlineDb.visits
        .orderBy('updatedAt')
        .reverse()
        .first()
        .then((latest) => {
          if (latest) setVisit(latest);
        });
    }
  }, [params]);

  const proposals = useMemo(
    () =>
      calculateSolarProposals(visit, catalog, {
        penPerUsd,
        mode,
        categoryMargins: catMargins,
        discountPct,
        customInstallPen: customInstall !== '' ? Number(customInstall) : null,
        customTransportPen: customTransport !== '' ? Number(customTransport) : null,
        includeCneSafetyKit,
        roundStepPen,
        knobs,
      }),
    [visit, catalog, penPerUsd, mode, catMargins, discountPct, customInstall, customTransport, includeCneSafetyKit, roundStepPen, knobs],
  );

  // Referencia paralela para mostrar el delta exacto Comercial Perú vs. Ingeniería Estricta
  const comparisonPair = useMemo(() => {
    const comm = calculateSolarProposals(visit, catalog, {
      penPerUsd,
      mode,
      categoryMargins: catMargins,
      includeCneSafetyKit,
      knobs: COMMERCIAL_PERU_KNOBS,
    })[0];
    const strict = calculateSolarProposals(visit, catalog, {
      penPerUsd,
      mode,
      categoryMargins: catMargins,
      includeCneSafetyKit,
      knobs: STRICT_ENGINEERING_KNOBS,
    })[0];
    return { comm, strict };
  }, [visit, catalog, penPerUsd, mode, catMargins, includeCneSafetyKit]);

  const baseActive = proposals[selectedIdx] ?? proposals[0];

  // Reset manual edits when switching proposal
  const activeItems = editedItems ?? baseActive?.items ?? [];

  // Live Victron-style string & cold-Voc guardrails reacting to any BOM edit
  const liveGuardrails = useMemo(() => {
    const panelRow = activeItems.find((i) => i.category === 'PV_MODULE');
    const invRow = activeItems.find((i) => i.category === 'INVERTER' || i.category === 'PUMP_VFD');
    const panelCat = catalog.find((c) => c.id === panelRow?.catalogId) ?? catalog.find((c) => c.category === 'PV_MODULE');
    const invCat = catalog.find((c) => c.id === invRow?.catalogId) ?? catalog.find((c) => c.category === 'INVERTER');
    const loc = PERU_LOCATIONS.find((l) => l.district === visit.district) ?? PERU_LOCATIONS[0];
    return evaluateStringGuardrails({
      panelCount: Math.max(1, Math.round(panelRow?.qty ?? baseActive?.panelCount ?? 6)),
      panelWatts: Number(panelCat?.specs.pmaxW ?? baseActive?.panelWatts ?? 620),
      panelVocV: Number(panelCat?.specs.vocV ?? 49.5),
      panelVmpV: Number(panelCat?.specs.vmpV ?? 41.8),
      panelIscA: Number(panelCat?.specs.iscA ?? 15.8),
      inverterKw: Number(invCat?.specs.ratedKw ?? baseActive?.inverterKw ?? 6),
      inverterMaxVocV: Number(invCat?.specs.maxVocV ?? 450),
      inverterMpptMinV: Number(invCat?.specs.mpptVmin ?? 120),
      inverterMpptMaxV: Number(invCat?.specs.mpptVmax ?? 430),
      inverterMpptMaxA: Number(invCat?.specs.mpptMaxA ?? 22),
      mpptCount: Number(invCat?.specs.mpptCount ?? 1),
      siteTMinC: visit.altitudeM >= 3000 ? -8 : visit.altitudeM >= 2000 ? 0 : loc.tMinC,
    });
  }, [activeItems, catalog, visit.district, visit.altitudeM, baseActive]);

  const peakShaving = useMemo(
    () => calculatePeakShaving(tariffCode, baseActive?.batteryKwh ?? 0, baseActive?.inverterKw ?? 6),
    [tariffCode, baseActive],
  );

  // Live night autonomy reacting immediately to BOM battery edits & DoD / % Nocturno sliders
  const liveNightAutonomy = useMemo(() => {
    const batRows = activeItems.filter((i) => i.category === 'BATTERY');
    const liveBatKwh =
      batRows.length > 0
        ? batRows.reduce((sum, r) => {
            const cat = catalog.find((c) => c.id === r.catalogId);
            const unitKwh = Number(cat?.specs.kwh ?? 5.12);
            return sum + unitKwh * r.qty;
          }, 0)
        : (baseActive?.batteryKwh ?? 0);
    const validMonths = visit.monthlyKwh.filter((m) => m > 0);
    const avgMonthKwh = validMonths.length > 0 ? validMonths.reduce((a, b) => a + b, 0) / validMonths.length : 0;
    const loadsDayKwh = visit.loads.reduce((a, l) => a + (l.qty * l.watts * (l.hoursDay + l.hoursNight)) / 1000, 0);
    const dailyKwh = Math.max(avgMonthKwh / 30, loadsDayKwh, 8);
    return {
      liveBatKwh: round2(liveBatKwh),
      estimate: estimateNightAutonomy({
        batteryKwh: liveBatKwh,
        dodPct: knobs.dodPct,
        dailyKwh,
        nightSharePct: knobs.nightSharePct,
      }),
    };
  }, [activeItems, catalog, baseActive, visit.monthlyKwh, visit.loads, knobs.dodPct, knobs.nightSharePct]);

  function shareInteractiveProposal() {
    const payload = {
      company: company.companyName,
      companyPhone: company.phone,
      clientName: visit.clientName,
      location: `${visit.district}, ${visit.department}`,
      penPerUsd,
      tariffLabel: PERU_TARIFFS[tariffCode].label,
      options: proposals.map((p, idx) => {
        const auto = idx === selectedIdx ? liveNightAutonomy.estimate : p.nightAutonomy;
        return {
          title: p.title,
          badge: p.badge,
          pvKwp: p.pvKwp,
          panelCount: p.panelCount,
          panelWatts: p.panelWatts,
          inverterLabel: p.inverterLabel,
          batteryKwh: idx === selectedIdx ? liveNightAutonomy.liveBatKwh : p.batteryKwh,
          batteryLabel: p.batteryLabel,
          nightAutonomyHours: auto?.estimatedHours,
          nightSwitchoverLabel: auto?.switchoverTimeLabel,
          nightReachesSunrise: auto?.reachesSunrise,
          dailyKwhMin: p.dailyKwhMin,
          dailyKwhMax: p.dailyKwhMax,
          monthlySavingsPen: Math.round(p.monthlySavingsPen + peakShaving.totalMonthlyPeakShavingPen),
          currentBillPen: p.currentBillPen,
          newBillPen: p.estimatedNewBillPen,
          totalPen: idx === selectedIdx ? liveTotals.totalPen : p.totalPen,
          paybackYears: p.paybackYears,
        };
      }),
    };
    const encoded = btoa(unescape(encodeURIComponent(JSON.stringify(payload))))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    const url = `${window.location.origin}/propuesta?d=${encoded}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    window.open(url, '_blank');
    setSavedNotice('Enlace de Propuesta Web Interactiva (Sales Mode) copiado y abierto en nueva pestaña.');
    setTimeout(() => setSavedNotice(''), 4000);
  }

  // Recompute live totals from activeItems
  const liveTotals = useMemo(() => {
    const equipSubtotal = activeItems.reduce((a, it) => a + it.totalPen, 0);
    const equipCostNet = activeItems.reduce((a, it) => a + it.costPen * it.qty, 0);
    const install = mode === 'SOLO_EQUIPOS' ? 0 : (customInstall !== '' ? Number(customInstall) : baseActive?.installCostPen ?? 0);
    const transport = mode === 'SOLO_EQUIPOS' ? 0 : (customTransport !== '' ? Number(customTransport) : baseActive?.transportCostPen ?? 0);
    const rawSub = equipSubtotal + install + transport;
    const afterDisc = round2(rawSub * (1 - discountPct / 100));
    const rawTotal = round2(afterDisc * 1.18);
    const totalPen = roundStepPen > 0 ? Math.ceil(rawTotal / roundStepPen) * roundStepPen : rawTotal;
    const subtotalPen = round2(totalPen / 1.18);
    const igvPen = round2(totalPen - subtotalPen);
    const internalCostPen = round2(equipCostNet + (mode === 'SOLO_EQUIPOS' ? 0 : (install + transport) * 0.55));
    return {
      equipCostIncIgv: round2(equipCostNet * 1.18),
      install,
      transport,
      subtotalPen,
      igvPen,
      totalPen,
      internalCostPen,
      grossMarginPen: round2(subtotalPen - internalCostPen),
    };
  }, [activeItems, mode, customInstall, customTransport, baseActive, discountPct, roundStepPen]);

  function ensureMutableItems(): QuoteLineItem[] {
    return editedItems ? [...editedItems] : (baseActive?.items ?? []).map((x) => ({ ...x }));
  }

  function updateRowQty(idx: number, qty: number) {
    const next = ensureMutableItems();
    const row = next[idx];
    if (!row) return;
    row.qty = Math.max(0.5, qty);
    row.totalPen = round2(row.unitPricePen * row.qty);
    setEditedItems(next);
  }

  function updateRowMargin(idx: number, marginPct: number) {
    const next = ensureMutableItems();
    const row = next[idx];
    if (!row) return;
    row.marginPct = marginPct;
    row.unitPricePen = round2(row.costPen * (1 + marginPct / 100));
    row.totalPen = round2(row.unitPricePen * row.qty);
    setEditedItems(next);
  }

  function swapRowProduct(idx: number, newCatalogId: string) {
    const catItem = catalog.find((c) => c.id === newCatalogId);
    if (!catItem) return;
    const next = ensureMutableItems();
    const row = next[idx];
    if (!row) return;
    const costPen = round2(costInPenNet(catItem, penPerUsd));
    const marginPct = catMargins[catItem.category] ?? catItem.marginPct;
    const unitPricePen = round2(costPen * (1 + marginPct / 100));
    next[idx] = {
      ...row,
      catalogId: catItem.id,
      supplier: catItem.supplier,
      name: catItem.name,
      category: catItem.category,
      unit: catItem.unit,
      costPen,
      marginPct,
      unitPricePen,
      totalPen: round2(unitPricePen * row.qty),
    };
    setEditedItems(next);
  }

  function removeRow(idx: number) {
    const next = ensureMutableItems().filter((_, i) => i !== idx);
    setEditedItems(next);
  }

  function addCatalogRow() {
    const catItem = catalog.find((c) => c.id === addCatalogId);
    if (!catItem) return;
    const costPen = round2(costInPenNet(catItem, penPerUsd));
    const marginPct = catMargins[catItem.category] ?? catItem.marginPct;
    const unitPricePen = round2(costPen * (1 + marginPct / 100));
    const next = ensureMutableItems();
    next.push({
      id: `add-${Date.now()}`,
      catalogId: catItem.id,
      supplier: catItem.supplier,
      name: catItem.name,
      category: catItem.category,
      qty: 1,
      unit: catItem.unit,
      costPen,
      marginPct,
      unitPricePen,
      totalPen: unitPricePen,
    });
    setEditedItems(next);
    setAddCatalogId('');
  }

  function addFreeRow() {
    const next = ensureMutableItems();
    next.push({
      id: `free-${Date.now()}`,
      supplier: suppliers[0]?.name ?? 'Eco Solar Perú',
      name: 'Material / Servicio adicional (editable)',
      category: 'ACCESSORY',
      qty: 1,
      unit: 'und',
      costPen: 100,
      marginPct: catMargins.ACCESSORY,
      unitPricePen: round2(100 * (1 + catMargins.ACCESSORY / 100)),
      totalPen: round2(100 * (1 + catMargins.ACCESSORY / 100)),
    });
    setEditedItems(next);
  }

  async function saveAndExportQuote(downloadPdf: boolean) {
    if (!baseActive) return;
    const count = await offlineDb.quotes.count();
    const code = `COT-${new Date().getFullYear()}-${String(count + 1).padStart(4, '0')}`;
    const quote: SavedQuote = {
      id: `q-${Date.now()}`,
      code,
      visitId: visit.id,
      clientName: visit.clientName,
      clientDoc: visit.clientDoc,
      clientPhone: visit.clientPhone,
      clientLocation: `${visit.district}, ${visit.department}`,
      systemType: visit.systemType,
      mode,
      paymentTerms: company.defaultPaymentTerms,
      policies: company.defaultPolicies,
      penPerUsd,
      discountPct,
      promoLabel,
      installCostPen: liveTotals.install,
      transportCostPen: liveTotals.transport,
      subtotalPen: liveTotals.subtotalPen,
      igvPen: liveTotals.igvPen,
      totalPen: liveTotals.totalPen,
      internalCostPen: liveTotals.internalCostPen,
      grossMarginPen: liveTotals.grossMarginPen,
      summary: {
        pvKwp: baseActive.pvKwp,
        panelCount: baseActive.panelCount,
        panelWatts: baseActive.panelWatts,
        inverterKw: baseActive.inverterKw,
        inverterLabel: baseActive.inverterLabel,
        batteryKwh: baseActive.batteryKwh,
        batteryLabel: baseActive.batteryLabel,
        dailyKwhMin: baseActive.dailyKwhMin,
        dailyKwhMax: baseActive.dailyKwhMax,
        currentBillPen: baseActive.currentBillPen,
        estimatedNewBillPen: baseActive.estimatedNewBillPen,
        monthlySavingsPen: baseActive.monthlySavingsPen,
        paybackYears: baseActive.paybackYears,
        monthlyHistoryKwh: visit.monthlyKwh,
        stringsSeries: baseActive.stringsSeries,
        stringsParallel: baseActive.stringsParallel,
        dcCableMm2: baseActive.dcCableMm2,
        acCableMm2: baseActive.acCableMm2,
        batteryCableMm2: baseActive.batteryCableMm2,
        dcBreakerA: baseActive.dcBreakerA,
        acBreakerA: baseActive.acBreakerA,
        pumpLabel: baseActive.pumpLabel,
        vfdLabel: baseActive.vfdLabel,
        tdhM: baseActive.tdhM,
        dailyVolumeM3: baseActive.dailyVolumeM3,
      },
      items: activeItems,
      status: 'EMITIDA',
      synced: false,
      createdAt: new Date().toISOString(),
    };
    await offlineDb.quotes.put(quote);

    if (downloadPdf) {
      const pdfRows = activeItems.map((it) => ({
        qty: it.qty,
        unit: it.unit,
        name: it.name,
        unitPriceWithIgv: round2(it.unitPricePen * 1.18),
        totalWithIgv: round2(it.totalPen * 1.18),
      }));
      if (mode === 'LLAVE_EN_MANO') {
        if (liveTotals.install > 0) {
          pdfRows.push({
            qty: 1,
            unit: 'serv',
            name: 'Instalación, montaje, cableado y puesta en marcha',
            unitPriceWithIgv: round2(liveTotals.install * 1.18),
            totalWithIgv: round2(liveTotals.install * 1.18),
          });
        }
        if (liveTotals.transport > 0) {
          pdfRows.push({
            qty: 1,
            unit: 'serv',
            name: `Traslado de equipos y movilidad (${visit.distanceKmFromBase} km)`,
            unitPriceWithIgv: round2(liveTotals.transport * 1.18),
            totalWithIgv: round2(liveTotals.transport * 1.18),
          });
        }
      }
      await downloadQuotePdf({
        code,
        issueDate: new Date().toLocaleDateString('es-PE'),
        company,
        client: {
          name: visit.clientName,
          doc: visit.clientDoc,
          phone: visit.clientPhone,
          location: `${visit.district}, ${visit.department}`,
        },
        paymentTerms: company.defaultPaymentTerms,
        policies: company.defaultPolicies,
        items: pdfRows,
        subtotalPen: liveTotals.subtotalPen,
        igvPen: liveTotals.igvPen,
        totalPen: liveTotals.totalPen,
      });
    }
    setSavedNotice(`Cotización ${code} guardada${downloadPdf ? ' y descargada en PDF' : ''}.`);
    setTimeout(() => setSavedNotice(''), 3500);
  }

  async function generateSupplierPurchaseOrders() {
    const bySup = new Map<string, QuoteLineItem[]>();
    for (const it of activeItems) {
      const sup = it.supplier || 'Eco Solar Perú';
      bySup.set(sup, [...(bySup.get(sup) ?? []), it]);
    }
    const orderCode = `PED-${Date.now().toString().slice(-5)}`;
    for (const [supName, supItems] of bySup.entries()) {
      const supRec = suppliers.find((s) => s.name === supName);
      await downloadSupplierOrderPdf({
        orderCode,
        company,
        supplierName: supName,
        supplier: supRec,
        items: supItems,
        deliveryNote:
          supRec?.shippingNotes ||
          `Despacho para proyecto en ${visit.district}, ${visit.department}. Confirmar stock y cuenta de pago.`,
      });
    }
    setSavedNotice(`Orden de Pedido PDF generada para ${bySup.size} proveedor(es) (sin márgenes ni datos del cliente).`);
    setTimeout(() => setSavedNotice(''), 4000);
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-sky-400">
            {visit.systemType} · {visit.district}, {visit.department} (HSP {visit.hsp})
          </p>
          <h1 className="font-display text-2xl font-extrabold text-white">{visit.clientName}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={shareInteractiveProposal}
            className="rounded-xl bg-violet-500/20 hover:bg-violet-500/30 border border-violet-400/40 px-3.5 py-2 text-xs font-bold text-violet-200 inline-flex items-center gap-1.5"
          >
            <Share2 className="h-4 w-4" /> Propuesta Web (Sales Mode)
          </button>
          {canSeeCosts && (
            <button
              type="button"
              onClick={generateSupplierPurchaseOrders}
              className="rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 px-3.5 py-2 text-xs font-bold text-emerald-200 inline-flex items-center gap-1.5"
            >
              <Truck className="h-4 w-4" /> Generar Pedido a Proveedor
            </button>
          )}
          <button type="button" onClick={() => saveAndExportQuote(true)} className="btn-solar-blue text-xs">
            <Download className="h-4 w-4" /> Descargar PDF Cotización
          </button>
          <button type="button" onClick={() => saveAndExportQuote(false)} className="btn-solar-lime text-xs">
            <Save className="h-4 w-4" /> Guardar Cotización
          </button>
        </div>
      </div>

      {savedNotice && (
        <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-4 py-2.5 text-xs text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4" /> {savedNotice}
        </div>
      )}

      {/* DUAL-MODE SIZER CONSOLE (Comercial Perú vs Ingeniería Estricta + Live Sliders) */}
      <section className="solar-card p-4 space-y-3 border-sky-500/35">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setKnobs(COMMERCIAL_PERU_KNOBS);
                setEditedItems(null);
              }}
              className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                knobs.preset === 'COMMERCIAL_PERU'
                  ? 'bg-[#A3FF12] text-slate-950'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              Modo Comercial / Proveedor Perú
            </button>
            <button
              type="button"
              onClick={() => {
                setKnobs(STRICT_ENGINEERING_KNOBS);
                setEditedItems(null);
              }}
              className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                knobs.preset === 'STRICT_ENGINEERING'
                  ? 'bg-sky-400 text-slate-950'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              Modo Ingeniería Estricta (Peor Mes)
            </button>
            {knobs.preset === 'CUSTOM' && (
              <span className="rounded-full bg-amber-500/20 border border-amber-400/40 px-2.5 py-1 text-[10px] font-bold text-amber-300">
                Personalizado
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setShowConsole((v) => !v)}
            className="text-xs font-semibold text-sky-400 hover:text-sky-300"
          >
            {showConsole ? 'Ocultar Perillas de Cálculo ▲' : 'Ajustar Perillas (HSP / PR / DoD / Noches) ▼'}
          </button>
        </div>

        {/* Delta Comparison Strip */}
        {comparisonPair.comm && comparisonPair.strict && (
          <div className="rounded-xl bg-slate-900/90 border border-slate-800 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="text-slate-300">
              <strong className="text-[#A3FF12]">Comercial Perú:</strong> {comparisonPair.comm.panelCount} paneles ({comparisonPair.comm.pvKwp} kWp) · {comparisonPair.comm.batteryKwh} kWh ·{' '}
              <strong>S/ {comparisonPair.comm.totalPen.toLocaleString('es-PE', { minimumFractionDigits: 2 })}</strong>
            </span>
            <span className="text-slate-400">vs.</span>
            <span className="text-slate-300">
              <strong className="text-sky-300">Ingeniería Estricta (Invierno):</strong> {comparisonPair.strict.panelCount} paneles ({comparisonPair.strict.pvKwp} kWp) · {comparisonPair.strict.batteryKwh} kWh ·{' '}
              <strong>S/ {comparisonPair.strict.totalPen.toLocaleString('es-PE', { minimumFractionDigits: 2 })}</strong>
            </span>
          </div>
        )}

        {showConsole && (
          <div className="grid grid-cols-2 md:grid-cols-6 gap-3 pt-2 border-t border-slate-800 text-xs">
            <div>
              <label className="text-[10px] text-slate-400 block mb-1">Base HSP</label>
              <select
                className="input-solar text-xs"
                value={knobs.useWorstMonthHsp ? 'WORST' : 'ANNUAL'}
                onChange={(e) => {
                  setKnobs({ ...knobs, preset: 'CUSTOM', useWorstMonthHsp: e.target.value === 'WORST' });
                  setEditedItems(null);
                }}
              >
                <option value="ANNUAL">Promedio Anual</option>
                <option value="WORST">Peor Mes (Invierno)</option>
              </select>
            </div>
            <div>
              <label className="text-[10px] text-slate-400 block mb-1">PR Eficiencia ({knobs.pr})</label>
              <input
                type="range"
                min="0.65"
                max="0.88"
                step="0.01"
                className="w-full accent-[#A3FF12]"
                value={knobs.pr}
                onChange={(e) => {
                  setKnobs({ ...knobs, preset: 'CUSTOM', pr: Number(e.target.value) });
                  setEditedItems(null);
                }}
              />
            </div>
            <div>
              <label className="text-[10px] text-slate-400 block mb-1">Cobertura ({knobs.coveragePct}%)</label>
              <input
                type="range"
                min="50"
                max="120"
                step="5"
                className="w-full accent-[#A3FF12]"
                value={knobs.coveragePct}
                onChange={(e) => {
                  setKnobs({ ...knobs, preset: 'CUSTOM', coveragePct: Number(e.target.value) });
                  setEditedItems(null);
                }}
              />
            </div>
            <div>
              <label className="text-[10px] text-slate-400 block mb-1">% Nocturno ({knobs.nightSharePct}%)</label>
              <input
                type="range"
                min="20"
                max="70"
                step="5"
                className="w-full accent-sky-400"
                value={knobs.nightSharePct}
                onChange={(e) => {
                  setKnobs({ ...knobs, preset: 'CUSTOM', nightSharePct: Number(e.target.value) });
                  setEditedItems(null);
                }}
              />
            </div>
            <div>
              <label className="text-[10px] text-slate-400 block mb-1">DoD Batería ({knobs.dodPct}%)</label>
              <input
                type="range"
                min="50"
                max="95"
                step="5"
                className="w-full accent-emerald-400"
                value={knobs.dodPct}
                onChange={(e) => {
                  setKnobs({ ...knobs, preset: 'CUSTOM', dodPct: Number(e.target.value) });
                  setEditedItems(null);
                }}
              />
            </div>
            <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer pt-3">
              <input
                type="checkbox"
                checked={knobs.includeInverterIdle}
                onChange={(e) => {
                  setKnobs({ ...knobs, preset: 'CUSTOM', includeInverterIdle: e.target.checked });
                  setEditedItems(null);
                }}
              />
              Incluir standby (+1.2 kWh/d)
            </label>
          </div>
        )}
      </section>

      {/* Commercial Controls Bar */}
      <section className="solar-card p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setMode('LLAVE_EN_MANO');
                setEditedItems(null);
              }}
              className={`rounded-xl px-3 py-2 text-xs font-bold inline-flex items-center gap-1.5 ${mode === 'LLAVE_EN_MANO' ? 'bg-[#2563FF] text-white' : 'bg-slate-800 text-slate-300'}`}
            >
              <Wrench className="h-3.5 w-3.5" /> Con Instalación (Equipos a Costo Proveedor)
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('SOLO_EQUIPOS');
                setEditedItems(null);
              }}
              className={`rounded-xl px-3 py-2 text-xs font-bold inline-flex items-center gap-1.5 ${mode === 'SOLO_EQUIPOS' ? 'bg-[#2563FF] text-white' : 'bg-slate-800 text-slate-300'}`}
            >
              <Package className="h-3.5 w-3.5" /> Solo Equipos (Con Utilidad por Categoría)
            </button>
            <button
              type="button"
              onClick={() => {
                setIncludeCneSafetyKit((v) => !v);
                setEditedItems(null);
              }}
              className={`rounded-xl px-3 py-2 text-xs font-semibold border ${includeCneSafetyKit ? 'border-emerald-400 bg-emerald-500/15 text-emerald-200' : 'border-slate-700 bg-slate-900 text-slate-400'}`}
            >
              {includeCneSafetyKit ? '✓ Kit Seguridad CNE' : '+ Kit Seguridad CNE'}
            </button>
            <select
              value={roundStepPen}
              onChange={(e) => setRoundStepPen(Number(e.target.value) as 0 | 1 | 5)}
              className="rounded-xl bg-slate-900 border border-slate-700 px-2.5 py-2 text-xs text-slate-200"
            >
              <option value={1}>Redondeo S/ 1</option>
              <option value={5}>Redondeo S/ 5</option>
              <option value={0}>Exacto</option>
            </select>
            <select
              aria-label="Tarifa eléctrica Perú"
              value={tariffCode}
              onChange={(e) => setTariffCode(e.target.value as PeruTariffCode)}
              className="rounded-xl bg-slate-900 border border-sky-500/40 px-2.5 py-2 text-xs font-semibold text-sky-300"
            >
              {Object.values(PERU_TARIFFS).map((t) => (
                <option key={t.code} value={t.code}>{t.code} ({t.peakDemandPenKwMonth > 0 ? 'con HP' : 'Resid.'})</option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap gap-1.5 bg-slate-900/90 p-1 rounded-xl border border-slate-800">
            <button type="button" onClick={() => setTab('QUOTE')} className={`rounded-lg px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 ${tab === 'QUOTE' ? 'bg-[#A3FF12] text-slate-950' : 'text-slate-300'}`}>
              <Calculator className="h-3.5 w-3.5" /> Cotización
            </button>
            <button type="button" onClick={() => setTab('RFQ')} className={`rounded-lg px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 ${tab === 'RFQ' ? 'bg-[#A3FF12] text-slate-950' : 'text-slate-300'}`}>
              <ClipboardList className="h-3.5 w-3.5" /> Pedir a Proveedor (Sin Precios)
            </button>
            <button type="button" onClick={() => setTab('VIDEO')} className={`rounded-lg px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 ${tab === 'VIDEO' ? 'bg-[#A3FF12] text-slate-950' : 'text-slate-300'}`}>
              <PlayCircle className="h-3.5 w-3.5" /> Animación 9:16
            </button>
            <button type="button" onClick={() => setTab('SCHEMATIC')} className={`rounded-lg px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 ${tab === 'SCHEMATIC' ? 'bg-[#A3FF12] text-slate-950' : 'text-slate-300'}`}>
              <CircuitBoard className="h-3.5 w-3.5" /> Plano Eléctrico
            </button>
          </div>
        </div>

        {/* Per-category margins & commercial params */}
        {canSeeCosts ? (
          <div className="space-y-3 pt-3 border-t border-slate-800/80">
            <div className="grid grid-cols-2 md:grid-cols-6 gap-3 items-end">
              <div>
                <label className="text-[11px] text-slate-400 block mb-1">Tipo Cambio (S/ USD)</label>
                <input type="number" step="0.01" className="input-solar text-xs" value={penPerUsd} onChange={(e) => setPenPerUsd(Number(e.target.value))} />
              </div>
              <div>
                <label className="text-[11px] text-slate-400 block mb-1">Descuento / Promo (%)</label>
                <input type="number" min="0" max="40" className="input-solar text-xs" value={discountPct} onChange={(e) => setDiscountPct(Number(e.target.value))} />
              </div>
              <div>
                <label className="text-[11px] text-slate-400 block mb-1">Etiqueta Promo</label>
                <input className="input-solar text-xs" placeholder="Ej. Promo Mes" value={promoLabel} onChange={(e) => setPromoLabel(e.target.value)} />
              </div>
              {mode === 'LLAVE_EN_MANO' && (
                <>
                  <div>
                    <label className="text-[11px] text-slate-400 block mb-1">Instalación (S/)</label>
                    <input type="number" className="input-solar text-xs" placeholder={`Sug. ${baseActive?.installCostPen}`} value={customInstall} onChange={(e) => setCustomInstall(e.target.value)} />
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-400 block mb-1">Traslado (S/)</label>
                    <input type="number" className="input-solar text-xs" placeholder={`Sug. ${baseActive?.transportCostPen}`} value={customTransport} onChange={(e) => setCustomTransport(e.target.value)} />
                  </div>
                </>
              )}
              <button
                type="button"
                onClick={() => setShowMarginsPanel((v) => !v)}
                className="rounded-xl bg-amber-500/15 border border-amber-500/40 px-3 py-2 text-xs font-bold text-amber-300 inline-flex items-center justify-center gap-1.5 h-[36px]"
              >
                <Percent className="h-3.5 w-3.5" /> Utilidad por Categoría
              </button>
            </div>

            {showMarginsPanel && (
              <div className="rounded-xl bg-slate-900/90 p-3.5 border border-amber-500/30 space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-amber-300">Porcentaje de utilidad por categoría (%)</p>
                  <button
                    type="button"
                    onClick={async () => {
                      await offlineDb.companyProfile.put({ ...company, categoryMargins: catMargins });
                      setSavedNotice('Márgenes por categoría guardados como predeterminados.');
                      setTimeout(() => setSavedNotice(''), 2500);
                    }}
                    className="text-[11px] font-semibold text-[#A3FF12] hover:underline"
                  >
                    Guardar como predeterminados
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {(Object.entries(CATEGORY_LABELS) as Array<[ProductCategory, string]>).map(([cat, label]) => (
                    <div key={cat} className="rounded-lg bg-[#0F172A] border border-slate-800 px-2.5 py-1.5">
                      <label className="text-[10px] text-slate-400 block truncate">{label}</label>
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          className="w-full bg-transparent text-xs font-bold text-amber-300 outline-none"
                          value={catMargins[cat]}
                          onChange={(e) => {
                            setCatMargins((prev) => ({ ...prev, [cat]: Number(e.target.value) }));
                            setEditedItems(null);
                          }}
                        />
                        <span className="text-[10px] text-slate-500">%</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-xl bg-slate-900/90 px-3.5 py-2 text-xs text-slate-400 border border-slate-800">
            Modo Técnico activo: costos de proveedor, márgenes y órdenes de compra están ocultos.
          </div>
        )}
      </section>

      {/* TAB 1: QUOTE & EDITABLE BOM */}
      {tab === 'QUOTE' && baseActive && (
        <div className="space-y-5">
          <div className="grid md:grid-cols-2 gap-4">
            {proposals.map((p, idx) => {
              const selected = idx === selectedIdx;
              const shownTotal = selected ? liveTotals.totalPen : p.totalPen;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setSelectedIdx(idx);
                    setEditedItems(null);
                  }}
                  className={`text-left solar-card p-5 border-2 transition ${selected ? 'border-[#A3FF12] bg-[#15223D]' : 'border-slate-800 opacity-85 hover:opacity-100'}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-sky-500/15 text-sky-300 px-2.5 py-0.5 text-[11px] font-bold">{p.badge}</span>
                    <span className="font-display text-xl font-black text-[#A3FF12]">
                      S/ {shownTotal.toLocaleString('es-PE', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                  <h3 className="font-display text-base font-bold text-white mt-2">{p.title}</h3>
                  <p className="text-xs text-slate-400">{p.subtitle}</p>
                  <div className="grid grid-cols-3 gap-2 mt-4 text-center">
                    <div className="rounded-xl bg-slate-900/80 p-2">
                      <p className="font-display text-sm font-bold text-white">{p.pvKwp} kWp</p>
                      <p className="text-[10px] text-slate-400">{p.panelCount} paneles</p>
                    </div>
                    <div className="rounded-xl bg-slate-900/80 p-2">
                      <p className="font-display text-sm font-bold text-emerald-400">{p.batteryKwh > 0 ? `${p.batteryKwh} kWh` : `${p.inverterKw} kW`}</p>
                      <p className="text-[10px] text-slate-400">{p.batteryKwh > 0 ? 'batería' : 'salida'}</p>
                    </div>
                    <div className="rounded-xl bg-slate-900/80 p-2">
                      <p className="font-display text-sm font-bold text-amber-400">S/ {Math.round(p.monthlySavingsPen)}/m</p>
                      <p className="text-[10px] text-slate-400">ahorro est.</p>
                    </div>
                  </div>
                  {(() => {
                    const auto = selected ? liveNightAutonomy.estimate : p.nightAutonomy;
                    if (!auto) return null;
                    return (
                      <div className="mt-3 rounded-xl bg-[#0B1222]/90 border border-slate-800 px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
                        <span className="inline-flex items-center gap-1.5 text-slate-300">
                          <Moon className="h-3.5 w-3.5 text-indigo-400 shrink-0" />
                          <span>
                            Batería de noche: <strong className="text-white">~{auto.estimatedHours} h</strong>
                          </span>
                        </span>
                        <span className={auto.reachesSunrise ? 'text-emerald-400 font-semibold' : 'text-amber-300 font-semibold'}>
                          {auto.reachesSunrise ? 'Hasta el amanecer' : `Red entra ${auto.switchoverTimeLabel}`}
                        </span>
                      </div>
                    );
                  })()}
                </button>
              );
            })}
          </div>

          {/* Live Night Autonomy Breakdown Card */}
          {liveNightAutonomy.estimate && (
            <div className="solar-card p-4 border-indigo-500/35 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="h-9 w-9 rounded-xl bg-indigo-500/15 border border-indigo-400/30 flex items-center justify-center text-indigo-300 shrink-0">
                    <Moon className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-white">
                      Autonomía Nocturna Estimada ({liveNightAutonomy.liveBatKwh} kWh · DoD {knobs.dodPct}% →{' '}
                      <span className="text-emerald-400">{liveNightAutonomy.estimate.usableAcKwh} kWh AC útiles</span>)
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Desde las 6:00 p.m. (fin de sol) con consumo nocturno {knobs.nightSharePct}% (~{liveNightAutonomy.estimate.avgNightWatts} W prom. inc. inversor).
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="font-display text-lg font-black text-indigo-300">
                    ~{liveNightAutonomy.estimate.estimatedHours} horas
                  </p>
                  <p className={`text-[11px] font-semibold ${liveNightAutonomy.estimate.reachesSunrise ? 'text-emerald-400' : 'text-amber-300'}`}>
                    {liveNightAutonomy.estimate.reachesSunrise
                      ? liveNightAutonomy.estimate.switchoverTimeLabel
                      : `Traspaso a red aprox.: ${liveNightAutonomy.estimate.switchoverTimeLabel}`}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 text-[11px]">
                <div className="rounded-xl bg-slate-900/80 border border-slate-800 px-3 py-2">
                  <p className="text-slate-400">Noche ligera (35%)</p>
                  <p className="font-bold text-emerald-300">~{liveNightAutonomy.estimate.hoursLight} h</p>
                </div>
                <div className="rounded-xl bg-slate-900/80 border border-slate-800 px-3 py-2">
                  <p className="text-slate-400">Noche familiar (48%)</p>
                  <p className="font-bold text-sky-300">~{liveNightAutonomy.estimate.hoursTypical} h</p>
                </div>
                <div className="rounded-xl bg-slate-900/80 border border-slate-800 px-3 py-2">
                  <p className="text-slate-400">Con A/C o terma (+1 kW)</p>
                  <p className="font-bold text-amber-300">~{liveNightAutonomy.estimate.hoursHeavy} h</p>
                </div>
              </div>
            </div>
          )}

          {/* Peak-Shaving Banner for Commercial/Industrial Tariffs (BT4 / MT3 / MT2) */}
          {peakShaving.totalMonthlyPeakShavingPen > 0 && (
            <div className="rounded-2xl bg-gradient-to-r from-sky-500/15 to-emerald-500/15 border border-sky-400/35 p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold text-sky-300 uppercase tracking-wider">
                  Simulación Peak-Shaving ({peakShaving.tariff.code} · Hora Punta 18:00–23:00)
                </p>
                <p className="text-xs text-slate-300 mt-0.5">
                  Recorte de potencia con baterías: <strong>{peakShaving.shavableKw} kW</strong> → Ahorro potencia{' '}
                  <strong>S/ {peakShaving.monthlyDemandSavingsPen}/mes</strong> + arbitraje HP/HFP{' '}
                  <strong>S/ {peakShaving.monthlyEnergyShiftSavingsPen}/mes</strong>.
                </p>
              </div>
              <div className="text-right">
                <p className="text-[10px] text-slate-400">Ahorro Extra Peak-Shaving</p>
                <p className="font-display text-lg font-black text-[#A3FF12]">
                  +S/ {peakShaving.totalMonthlyPeakShavingPen}/mes
                </p>
              </div>
            </div>
          )}

          {/* Live Victron-style String & Cold-Voc Electrical Guardrails */}
          <StringGuardrailsCard result={liveGuardrails} />

          {/* EDITABLE BOM TABLE */}
          <div className="solar-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-bold text-white">
                  Equipos y Materiales Editables — {baseActive.title}
                </h3>
                <p className="text-[11px] text-slate-400">
                  Puedes cambiar cualquier equipo por otro del catálogo, ajustar cantidades/metrajes, agregar o eliminar líneas.
                </p>
              </div>
              {editedItems && (
                <button
                  type="button"
                  onClick={() => setEditedItems(null)}
                  className="rounded-lg bg-slate-800 px-2.5 py-1.5 text-[11px] text-slate-300 hover:text-white inline-flex items-center gap-1"
                >
                  <RotateCcw className="h-3 w-3" /> Restaurar cálculo automático
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="py-2 pr-2">Equipo / Cambiar del catálogo</th>
                    <th className="py-2 px-2">Proveedor</th>
                    <th className="py-2 px-2 text-right">Cant / Metraje</th>
                    {canSeeCosts && <th className="py-2 px-2 text-right text-amber-300">Costo Neto S/</th>}
                    {canSeeCosts && <th className="py-2 px-2 text-right text-amber-300">Util %</th>}
                    <th className="py-2 px-2 text-right">Total S/ (s/IGV)</th>
                    <th className="py-2 pl-2 text-right">Quitar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {activeItems.map((it, idx) => {
                    const alternatives = catalog.filter((c) => c.category === it.category);
                    return (
                      <tr key={`${it.id}-${idx}`} className="text-slate-200">
                        <td className="py-2.5 pr-2 min-w-[240px]">
                          {alternatives.length > 1 ? (
                            <select
                              className="input-solar text-xs py-1.5"
                              value={it.catalogId ?? ''}
                              onChange={(e) => swapRowProduct(idx, e.target.value)}
                            >
                              {!it.catalogId && <option value="">{it.name}</option>}
                              {alternatives.map((alt) => (
                                <option key={alt.id} value={alt.id}>
                                  {alt.name} ({alt.currency} {alt.unitCost})
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              className="input-solar text-xs py-1.5"
                              value={it.name}
                              onChange={(e) => {
                                const next = ensureMutableItems();
                                next[idx].name = e.target.value;
                                setEditedItems(next);
                              }}
                            />
                          )}
                        </td>
                        <td className="py-2.5 px-2 text-[11px] text-slate-400 whitespace-nowrap">{it.supplier || 'Eco Solar Perú'}</td>
                        <td className="py-2.5 px-2 text-right whitespace-nowrap">
                          <input
                            type="number"
                            step="0.5"
                            min="0.5"
                            className="w-16 rounded-lg bg-[#0F172A] border border-slate-700 px-2 py-1 text-right text-xs text-white"
                            value={it.qty}
                            onChange={(e) => updateRowQty(idx, Number(e.target.value))}
                          />{' '}
                          <span className="text-[10px] text-slate-500">{it.unit}</span>
                        </td>
                        {canSeeCosts && <td className="py-2.5 px-2 text-right text-amber-300/90">{it.costPen.toFixed(2)}</td>}
                        {canSeeCosts && (
                          <td className="py-2.5 px-2 text-right">
                            <input
                              type="number"
                              className="w-14 rounded-lg bg-[#0F172A] border border-slate-700 px-1.5 py-1 text-right text-xs text-amber-300"
                              value={it.marginPct}
                              onChange={(e) => updateRowMargin(idx, Number(e.target.value))}
                            />
                          </td>
                        )}
                        <td className="py-2.5 px-2 text-right font-semibold">{it.totalPen.toFixed(2)}</td>
                        <td className="py-2.5 pl-2 text-right">
                          <button type="button" onClick={() => removeRow(idx)} className="text-slate-500 hover:text-red-400 p-1">
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {mode === 'LLAVE_EN_MANO' && (
                    <>
                      <tr className="text-sky-200">
                        <td className="py-2.5 pr-2 font-medium" colSpan={2}>Instalación, montaje mecánico, cableado y puesta en marcha</td>
                        <td className="py-2.5 px-2 text-right">1 serv</td>
                        {canSeeCosts && <td className="py-2.5 px-2 text-right text-slate-500">—</td>}
                        {canSeeCosts && <td className="py-2.5 px-2 text-right text-slate-500">—</td>}
                        <td className="py-2.5 px-2 text-right font-semibold">{liveTotals.install.toFixed(2)}</td>
                        <td />
                      </tr>
                      <tr className="text-sky-200">
                        <td className="py-2.5 pr-2 font-medium" colSpan={2}>Traslado de equipos y movilidad técnica ({visit.distanceKmFromBase} km)</td>
                        <td className="py-2.5 px-2 text-right">1 serv</td>
                        {canSeeCosts && <td className="py-2.5 px-2 text-right text-slate-500">—</td>}
                        {canSeeCosts && <td className="py-2.5 px-2 text-right text-slate-500">—</td>}
                        <td className="py-2.5 px-2 text-right font-semibold">{liveTotals.transport.toFixed(2)}</td>
                        <td />
                      </tr>
                    </>
                  )}
                </tbody>
              </table>
            </div>

            {/* Add equipment / free row bar */}
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800/80">
              <select
                className="input-solar text-xs flex-1 min-w-[220px]"
                value={addCatalogId}
                onChange={(e) => setAddCatalogId(e.target.value)}
              >
                <option value="">+ Agregar otro equipo del catálogo...</option>
                {catalog.map((c) => (
                  <option key={c.id} value={c.id}>
                    [{CATEGORY_LABELS[c.category]}] {c.name} ({c.supplier} · {c.currency} {c.unitCost})
                  </option>
                ))}
              </select>
              <button type="button" disabled={!addCatalogId} onClick={addCatalogRow} className="btn-solar-blue text-xs py-2">
                <Plus className="h-3.5 w-3.5" /> Agregar Equipo
              </button>
              <button type="button" onClick={addFreeRow} className="rounded-xl bg-slate-800 hover:bg-slate-700 px-3 py-2 text-xs font-semibold text-sky-300">
                + Línea Libre
              </button>
            </div>

            {/* Totals & Cost Breakdown */}
            <div className="mt-4 pt-4 border-t border-slate-800 flex flex-col md:flex-row md:items-end justify-between gap-4">
              {canSeeCosts ? (
                <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-4 py-3 text-xs space-y-1">
                  <p className="text-amber-300 font-bold">Desglose Interno (Solo Gerencia — compara vs. tu proveedor)</p>
                  <p className="text-slate-300">
                    Costo equipos proveedor (inc. IGV):{' '}
                    <strong className="text-white">S/ {liveTotals.equipCostIncIgv.toFixed(2)}</strong>
                  </p>
                  <p className="text-slate-300">
                    Tu utilidad bruta total (sin IGV):{' '}
                    <strong className="text-[#A3FF12]">S/ {liveTotals.grossMarginPen.toFixed(2)}</strong>
                  </p>
                </div>
              ) : (
                <div />
              )}

              <div className="text-right space-y-1 text-sm">
                <p className="text-slate-400">
                  Subtotal: <span className="text-white font-semibold">S/ {liveTotals.subtotalPen.toFixed(2)}</span>
                </p>
                <p className="text-slate-400">
                  IGV (18%): <span className="text-white font-semibold">S/ {liveTotals.igvPen.toFixed(2)}</span>
                </p>
                <p className="font-display text-xl font-black text-[#A3FF12]">
                  Total: S/ {liveTotals.totalPen.toLocaleString('es-PE', { minimumFractionDigits: 2 })}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SUPPLIER RFQ (WITHOUT PRICE DATABASE) */}
      {tab === 'RFQ' && baseActive && (
        <SupplierRfqCard
          visit={visit}
          proposal={baseActive}
          company={company}
          suppliers={suppliers}
        />
      )}

      {/* TAB 3: ANIMATED 9:16 PRESENTATION */}
      {tab === 'VIDEO' && (
        <QuotePresentation916
          companyName={company.companyName}
          clientLocation={`${visit.district}, ${visit.department}`}
          distributor={visit.distributor}
          systemType={visit.systemType}
          monthlyHistoryKwh={visit.monthlyKwh}
          proposals={proposals.map((p, idx) => (idx === selectedIdx ? { ...p, totalPen: liveTotals.totalPen } : p))}
        />
      )}

      {/* TAB 3: ELECTRICAL SCHEMATIC */}
      {tab === 'SCHEMATIC' && baseActive && (
        <ElectricalSchematic
          projectTitle={`${visit.clientName} — ${visit.district}`}
          systemType={visit.systemType}
          proposal={baseActive}
        />
      )}
    </div>
  );
}

export default function DimensionadorPage() {
  return (
    <Suspense fallback={<div className="solar-card p-6 text-sm text-slate-400">Cargando motor de dimensionamiento...</div>}>
      <DimensionadorContent />
    </Suspense>
  );
}
