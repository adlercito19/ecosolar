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
  Printer,
} from 'lucide-react';
import {
  DEFAULT_CATALOG_SEED,
  offlineDb,
  type CatalogItem,
  type OfflineVisit,
  type QuoteMode,
  type SavedQuote,
} from '@/lib/offline/db';
import { calculateSolarProposals } from '@/lib/solar/calculator';
import { QuotePresentation916 } from '@/components/presentation/QuotePresentation916';
import { ElectricalSchematic } from '@/components/schematic/ElectricalSchematic';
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

function DimensionadorContent() {
  const params = useSearchParams();
  const { canSeeCosts } = useAppRole();
  const [visit, setVisit] = useState<OfflineVisit>(DEMO_VISIT);
  const [catalog, setCatalog] = useState<CatalogItem[]>(DEFAULT_CATALOG_SEED);
  const [tab, setTab] = useState<'QUOTE' | 'VIDEO' | 'SCHEMATIC'>('QUOTE');
  const [selectedIdx, setSelectedIdx] = useState(0);

  // Pricing controls
  const [mode, setMode] = useState<QuoteMode>('LLAVE_EN_MANO');
  const [penPerUsd, setPenPerUsd] = useState(3.75);
  const [marginOverride, setMarginOverride] = useState<number>(22);
  const [discountPct, setDiscountPct] = useState<number>(0);
  const [promoLabel, setPromoLabel] = useState('');
  const [customInstall, setCustomInstall] = useState<string>('');
  const [customTransport, setCustomTransport] = useState<string>('');
  const [includeCneSafetyKit, setIncludeCneSafetyKit] = useState(false);
  const [roundStepPen, setRoundStepPen] = useState<0 | 1 | 5>(1);
  const [savedNotice, setSavedNotice] = useState('');

  useEffect(() => {
    const visitId = params.get('visit');
    offlineDb.catalog.toArray().then((items) => {
      if (items.length > 0) setCatalog(items);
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
        globalMarginOverridePct: marginOverride,
        discountPct,
        customInstallPen: customInstall !== '' ? Number(customInstall) : null,
        customTransportPen: customTransport !== '' ? Number(customTransport) : null,
        includeCneSafetyKit,
        roundStepPen,
      }),
    [visit, catalog, penPerUsd, mode, marginOverride, discountPct, customInstall, customTransport, includeCneSafetyKit, roundStepPen],
  );

  const active = proposals[selectedIdx] ?? proposals[0];

  async function saveQuote() {
    if (!active) return;
    const count = await offlineDb.quotes.count();
    const code = `COT-${new Date().getFullYear()}-${String(count + 1).padStart(4, '0')}`;
    const quote: SavedQuote = {
      id: `q-${Date.now()}`,
      code,
      visitId: visit.id,
      clientName: visit.clientName,
      clientLocation: `${visit.district}, ${visit.department}`,
      systemType: visit.systemType,
      mode,
      penPerUsd,
      discountPct,
      promoLabel,
      installCostPen: active.installCostPen,
      transportCostPen: active.transportCostPen,
      subtotalPen: active.subtotalPen,
      igvPen: active.igvPen,
      totalPen: active.totalPen,
      internalCostPen: active.internalCostPen,
      grossMarginPen: Math.round((active.subtotalPen - active.internalCostPen) * 100) / 100,
      summary: {
        pvKwp: active.pvKwp,
        panelCount: active.panelCount,
        panelWatts: active.panelWatts,
        inverterKw: active.inverterKw,
        inverterLabel: active.inverterLabel,
        batteryKwh: active.batteryKwh,
        batteryLabel: active.batteryLabel,
        dailyKwhMin: active.dailyKwhMin,
        dailyKwhMax: active.dailyKwhMax,
        currentBillPen: active.currentBillPen,
        estimatedNewBillPen: active.estimatedNewBillPen,
        monthlySavingsPen: active.monthlySavingsPen,
        paybackYears: active.paybackYears,
        monthlyHistoryKwh: visit.monthlyKwh,
        stringsSeries: active.stringsSeries,
        stringsParallel: active.stringsParallel,
        dcCableMm2: active.dcCableMm2,
        acCableMm2: active.acCableMm2,
        batteryCableMm2: active.batteryCableMm2,
        dcBreakerA: active.dcBreakerA,
        acBreakerA: active.acBreakerA,
        pumpLabel: active.pumpLabel,
        vfdLabel: active.vfdLabel,
        tdhM: active.tdhM,
        dailyVolumeM3: active.dailyVolumeM3,
      },
      items: active.items,
      status: 'EMITIDA',
      synced: false,
      createdAt: new Date().toISOString(),
    };
    await offlineDb.quotes.put(quote);
    setSavedNotice(`Cotización ${code} guardada correctamente (offline-ready).`);
    setTimeout(() => setSavedNotice(''), 3500);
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
          <button type="button" onClick={() => window.print()} className="btn-solar-blue text-xs">
            <Printer className="h-4 w-4" /> PDF Cotización
          </button>
          <button type="button" onClick={saveQuote} className="btn-solar-lime text-xs">
            <Save className="h-4 w-4" /> Emitir y Guardar Cotización
          </button>
        </div>
      </div>

      {savedNotice && (
        <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-4 py-2.5 text-xs text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4" /> {savedNotice}
        </div>
      )}

      {/* Commercial Controls Bar */}
      <section className="solar-card p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setMode('LLAVE_EN_MANO')}
              className={`rounded-xl px-3.5 py-2 text-xs font-bold inline-flex items-center gap-1.5 ${
                mode === 'LLAVE_EN_MANO' ? 'bg-[#2563FF] text-white' : 'bg-slate-800 text-slate-300'
              }`}
            >
              <Wrench className="h-3.5 w-3.5" /> Con Instalación y Traslado
            </button>
            <button
              type="button"
              onClick={() => setMode('SOLO_EQUIPOS')}
              className={`rounded-xl px-3.5 py-2 text-xs font-bold inline-flex items-center gap-1.5 ${
                mode === 'SOLO_EQUIPOS' ? 'bg-[#2563FF] text-white' : 'bg-slate-800 text-slate-300'
              }`}
            >
              <Package className="h-3.5 w-3.5" /> Solo Venta de Equipos
            </button>
            <button
              type="button"
              onClick={() => setIncludeCneSafetyKit((v) => !v)}
              className={`rounded-xl px-3 py-2 text-xs font-semibold border transition ${
                includeCneSafetyKit
                  ? 'border-emerald-400 bg-emerald-500/15 text-emerald-200'
                  : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
              }`}
            >
              {includeCneSafetyKit ? '✓ Kit Seguridad CNE (SPD+Dif)' : '+ Kit Seguridad CNE'}
            </button>
            <select
              aria-label="Redondeo comercial"
              value={roundStepPen}
              onChange={(e) => setRoundStepPen(Number(e.target.value) as 0 | 1 | 5)}
              className="rounded-xl bg-slate-900 border border-slate-700 px-2.5 py-2 text-xs text-slate-200"
            >
              <option value={1}>Redondeo S/ 1</option>
              <option value={5}>Redondeo S/ 5</option>
              <option value={0}>Exacto</option>
            </select>
          </div>

          <div className="flex gap-1.5 bg-slate-900/90 p-1 rounded-xl border border-slate-800">
            <button
              type="button"
              onClick={() => setTab('QUOTE')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 ${
                tab === 'QUOTE' ? 'bg-[#A3FF12] text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              <Calculator className="h-3.5 w-3.5" /> Cotización
            </button>
            <button
              type="button"
              onClick={() => setTab('VIDEO')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 ${
                tab === 'VIDEO' ? 'bg-[#A3FF12] text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              <PlayCircle className="h-3.5 w-3.5" /> Animación 9:16
            </button>
            <button
              type="button"
              onClick={() => setTab('SCHEMATIC')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 ${
                tab === 'SCHEMATIC' ? 'bg-[#A3FF12] text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              <CircuitBoard className="h-3.5 w-3.5" /> Plano Eléctrico
            </button>
          </div>
        </div>

        {/* Variable Margin, Discounts, Exchange Rate (Protected for TECNICO) */}
        {canSeeCosts ? (
          <div className="grid grid-cols-2 md:grid-cols-6 gap-3 pt-3 border-t border-slate-800/80">
            <div>
              <label className="text-[11px] text-slate-400 block mb-1">Tipo Cambio (S/ USD)</label>
              <input type="number" step="0.01" className="input-solar text-xs" value={penPerUsd} onChange={(e) => setPenPerUsd(Number(e.target.value))} />
            </div>
            <div>
              <label className="text-[11px] text-amber-300 block mb-1 flex items-center gap-1">
                <Percent className="h-3 w-3" /> Utilidad Equipos (%)
              </label>
              <input type="number" className="input-solar text-xs font-bold text-amber-300" value={marginOverride} onChange={(e) => setMarginOverride(Number(e.target.value))} />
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
                  <label className="text-[11px] text-slate-400 block mb-1">Instalación (S/ editable)</label>
                  <input
                    type="number"
                    className="input-solar text-xs"
                    placeholder={`Sugerido ${active?.installCostPen}`}
                    value={customInstall}
                    onChange={(e) => setCustomInstall(e.target.value)}
                  />
                </div>
                <div>
                  <label className="text-[11px] text-slate-400 block mb-1">Traslado (S/ editable)</label>
                  <input
                    type="number"
                    className="input-solar text-xs"
                    placeholder={`Sugerido ${active?.transportCostPen}`}
                    value={customTransport}
                    onChange={(e) => setCustomTransport(e.target.value)}
                  />
                </div>
              </>
            )}
          </div>
        ) : (
          <div className="rounded-xl bg-slate-900/90 px-3.5 py-2 text-xs text-slate-400 border border-slate-800">
            Modo Técnico activo: los costos de proveedor y márgenes de utilidad están ocultos.
          </div>
        )}
      </section>

      {/* TAB 1: QUOTE & PROPOSALS */}
      {tab === 'QUOTE' && active && (
        <div className="space-y-5">
          {/* Proposal Selector Cards */}
          <div className="grid md:grid-cols-2 gap-4">
            {proposals.map((p, idx) => {
              const selected = idx === selectedIdx;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedIdx(idx)}
                  className={`text-left solar-card p-5 border-2 transition ${
                    selected ? 'border-[#A3FF12] bg-[#15223D]' : 'border-slate-800 opacity-85 hover:opacity-100'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-sky-500/15 text-sky-300 px-2.5 py-0.5 text-[11px] font-bold">
                      {p.badge}
                    </span>
                    <span className="font-display text-xl font-black text-[#A3FF12]">
                      S/ {p.totalPen.toLocaleString('es-PE', { minimumFractionDigits: 2 })}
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
                      <p className="font-display text-sm font-bold text-emerald-400">
                        {p.batteryKwh > 0 ? `${p.batteryKwh} kWh` : `${p.inverterKw} kW`}
                      </p>
                      <p className="text-[10px] text-slate-400">{p.batteryKwh > 0 ? 'batería' : 'salida'}</p>
                    </div>
                    <div className="rounded-xl bg-slate-900/80 p-2">
                      <p className="font-display text-sm font-bold text-amber-400">
                        S/ {Math.round(p.monthlySavingsPen)}/m
                      </p>
                      <p className="text-[10px] text-slate-400">ahorro est.</p>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Itemized BOM Table */}
          <div className="solar-card p-5 overflow-x-auto">
            <h3 className="font-display text-sm font-bold text-white mb-3">
              Detalle de Equipos y Servicios — {active.title} ({mode === 'SOLO_EQUIPOS' ? 'Solo Equipos' : 'Llave en Mano'})
            </h3>
            <table className="w-full text-xs text-left">
              <thead className="text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-2 pr-3">Descripción</th>
                  <th className="py-2 px-2 text-right">Cant.</th>
                  {canSeeCosts && <th className="py-2 px-2 text-right text-amber-300">Costo S/</th>}
                  {canSeeCosts && <th className="py-2 px-2 text-right text-amber-300">Margen</th>}
                  <th className="py-2 px-2 text-right">P. Unit S/</th>
                  <th className="py-2 pl-2 text-right">Total S/</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {active.items.map((it) => (
                  <tr key={it.id} className="text-slate-200">
                    <td className="py-2.5 pr-3 font-medium">{it.name}</td>
                    <td className="py-2.5 px-2 text-right">{it.qty} {it.unit}</td>
                    {canSeeCosts && <td className="py-2.5 px-2 text-right text-amber-300/90">{it.costPen.toFixed(2)}</td>}
                    {canSeeCosts && <td className="py-2.5 px-2 text-right text-amber-300/90">{it.marginPct}%</td>}
                    <td className="py-2.5 px-2 text-right">{it.unitPricePen.toFixed(2)}</td>
                    <td className="py-2.5 pl-2 text-right font-semibold">{it.totalPen.toFixed(2)}</td>
                  </tr>
                ))}
                {mode === 'LLAVE_EN_MANO' && (
                  <>
                    <tr className="text-sky-200">
                      <td className="py-2.5 pr-3 font-medium">Instalación, montaje mecánico, cableado y puesta en marcha</td>
                      <td className="py-2.5 px-2 text-right">1 serv</td>
                      {canSeeCosts && <td className="py-2.5 px-2 text-right text-slate-500">—</td>}
                      {canSeeCosts && <td className="py-2.5 px-2 text-right text-slate-500">—</td>}
                      <td className="py-2.5 px-2 text-right">{active.installCostPen.toFixed(2)}</td>
                      <td className="py-2.5 pl-2 text-right font-semibold">{active.installCostPen.toFixed(2)}</td>
                    </tr>
                    <tr className="text-sky-200">
                      <td className="py-2.5 pr-3 font-medium">Traslado de equipos y movilidad técnica ({visit.distanceKmFromBase} km)</td>
                      <td className="py-2.5 px-2 text-right">1 serv</td>
                      {canSeeCosts && <td className="py-2.5 px-2 text-right text-slate-500">—</td>}
                      {canSeeCosts && <td className="py-2.5 px-2 text-right text-slate-500">—</td>}
                      <td className="py-2.5 px-2 text-right">{active.transportCostPen.toFixed(2)}</td>
                      <td className="py-2.5 pl-2 text-right font-semibold">{active.transportCostPen.toFixed(2)}</td>
                    </tr>
                  </>
                )}
              </tbody>
            </table>

            <div className="mt-4 pt-4 border-t border-slate-800 flex flex-col md:flex-row md:items-end justify-between gap-4">
              {canSeeCosts ? (
                <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-4 py-3 text-xs space-y-1">
                  <p className="text-amber-300 font-bold">Desglose Interno (Solo Gerencia — compara vs. tu proveedor)</p>
                  <p className="text-slate-300">
                    Costo equipos proveedor (inc. IGV):{' '}
                    <strong className="text-white">
                      S/ {(active.items.reduce((a, it) => a + it.costPen * it.qty, 0) * 1.18).toFixed(2)}
                    </strong>
                  </p>
                  <p className="text-slate-300">
                    Tu utilidad + margen total (sin IGV):{' '}
                    <strong className="text-[#A3FF12]">
                      S/ {(active.subtotalPen - active.internalCostPen).toFixed(2)}
                    </strong>
                  </p>
                </div>
              ) : (
                <div />
              )}

              <div className="text-right space-y-1 text-sm">
                <p className="text-slate-400">
                  Subtotal: <span className="text-white font-semibold">S/ {active.subtotalPen.toFixed(2)}</span>
                </p>
                <p className="text-slate-400">
                  IGV (18%): <span className="text-white font-semibold">S/ {active.igvPen.toFixed(2)}</span>
                </p>
                <p className="font-display text-xl font-black text-[#A3FF12]">
                  Total: S/ {active.totalPen.toLocaleString('es-PE', { minimumFractionDigits: 2 })}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ANIMATED 9:16 PRESENTATION */}
      {tab === 'VIDEO' && (
        <QuotePresentation916
          clientLocation={`${visit.district}, ${visit.department}`}
          distributor={visit.distributor}
          systemType={visit.systemType}
          monthlyHistoryKwh={visit.monthlyKwh}
          proposals={proposals}
        />
      )}

      {/* TAB 3: ELECTRICAL SCHEMATIC */}
      {tab === 'SCHEMATIC' && active && (
        <ElectricalSchematic
          projectTitle={`${visit.clientName} — ${visit.district}`}
          systemType={visit.systemType}
          proposal={active}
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
