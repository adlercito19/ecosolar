'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FileText, Package, Plus, Trash2, Save, CheckCircle2, ArrowUpRight, MessageCircle } from 'lucide-react';
import { offlineDb, type CatalogItem, type OfflineVisit, type SavedQuote, type SystemType } from '@/lib/offline/db';
import { costInPenNet } from '@/lib/solar/calculator';
import { PERU_LOCATIONS } from '@/lib/solar/peruLocations';
import { useAppRole } from '@/components/AppShell';

export default function CotizacionesPage() {
  const router = useRouter();
  const { canSeeCosts } = useAppRole();
  const [quotes, setQuotes] = useState<SavedQuote[]>([]);
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [showQuickBuilder, setShowQuickBuilder] = useState(false);
  const [showRemoteBuilder, setShowRemoteBuilder] = useState(false);

  // Remote WhatsApp Quick Quote
  const [remName, setRemName] = useState('');
  const [remPhone, setRemPhone] = useState('');
  const [remLocIdx, setRemLocIdx] = useState(0);
  const [remBill, setRemBill] = useState(373);
  const [remType, setRemType] = useState<SystemType>('HYBRID');

  // Quick Equipment-Only Builder
  const [clientName, setClientName] = useState('');
  const [penPerUsd, setPenPerUsd] = useState(3.75);
  const [discountPct, setDiscountPct] = useState(0);
  const [lines, setLines] = useState<Array<{ item: CatalogItem; qty: number; marginPct: number }>>([]);
  const [notice, setNotice] = useState('');

  async function loadAll() {
    const [q, c] = await Promise.all([
      offlineDb.quotes.orderBy('createdAt').reverse().toArray(),
      offlineDb.catalog.toArray(),
    ]);
    setQuotes(q);
    setCatalog(c);
  }

  useEffect(() => {
    loadAll();
  }, []);

  function addCatalogLine(itemId: string) {
    const item = catalog.find((c) => c.id === itemId);
    if (!item) return;
    setLines((prev) => [...prev, { item, qty: 1, marginPct: item.marginPct }]);
  }

  function addFreeLine() {
    const freeItem: CatalogItem = {
      id: `free-${Date.now()}`,
      supplier: 'Libre',
      category: 'ACCESSORY',
      name: 'Ítem libre (ej. Flete / Pozo a tierra / Material extra)',
      brand: '',
      model: '',
      unit: 'und',
      currency: 'PEN',
      unitCost: 150,
      includesIgv: true,
      marginPct: 20,
      stock: null,
      specs: {},
      source: 'MANUAL',
      updatedAt: new Date().toISOString(),
    };
    setLines((prev) => [...prev, { item: freeItem, qty: 1, marginPct: 20 }]);
  }

  async function createRemoteWhatsAppQuote(e: React.FormEvent) {
    e.preventDefault();
    const loc = PERU_LOCATIONS[remLocIdx] ?? PERU_LOCATIONS[0];
    const estKwh = Math.round(remBill / loc.tariffPenKwh);
    const id = `rem-${Date.now()}`;
    const visit: OfflineVisit = {
      id,
      clientName: remName.trim() || `Lead WhatsApp — ${loc.district}`,
      clientPhone: remPhone.trim(),
      clientDoc: '',
      department: loc.department,
      province: loc.province,
      district: loc.district,
      latitude: loc.lat,
      longitude: loc.lon,
      altitudeM: loc.altitudeM,
      hsp: remType === 'OFF_GRID' || remType === 'PUMPING' ? loc.hspWorst : loc.hspAnnual,
      systemType: remType,
      hybridPriority: 'SOLAR_BATTERY_THEN_GRID',
      distributor: loc.distributor,
      monthlyKwh: [estKwh, estKwh, estKwh, estKwh, estKwh, estKwh],
      avgMonthlyBillPen: remBill,
      tariffPenKwh: loc.tariffPenKwh,
      gridVoltage: '220V_MONO',
      loads: [],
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
      availableAreaM2: 40,
      distancePanelsToInverterM: 15,
      distanceInverterToPanelBoardM: 10,
      distanceKmFromBase: 15,
      notes: 'Cotización remota preliminar por WhatsApp (validar techo, tablero y metraje en visita técnica).',
      status: 'COMPLETA',
      synced: false,
      updatedAt: new Date().toISOString(),
    };
    await offlineDb.visits.put(visit);
    router.push(`/dimensionador?visit=${encodeURIComponent(id)}`);
  }

  const rawSub = lines.reduce((acc, l) => {
    const net = costInPenNet(l.item, penPerUsd);
    return acc + net * (1 + l.marginPct / 100) * l.qty;
  }, 0);
  const subtotal = Math.round(rawSub * (1 - discountPct / 100) * 100) / 100;
  const igv = Math.round(subtotal * 0.18 * 100) / 100;
  const total = Math.round((subtotal + igv) * 100) / 100;

  async function saveEquipmentOnlyQuote() {
    if (lines.length === 0) return;
    const code = `EQP-${new Date().getFullYear()}-${String(quotes.length + 1).padStart(4, '0')}`;
    const internalCost = lines.reduce((acc, l) => acc + costInPenNet(l.item, penPerUsd) * l.qty, 0);
    const quote: SavedQuote = {
      id: `q-eq-${Date.now()}`,
      code,
      clientName: clientName.trim() || 'Cliente Venta Directa',
      clientLocation: 'Perú',
      systemType: 'HYBRID',
      mode: 'SOLO_EQUIPOS',
      penPerUsd,
      discountPct,
      promoLabel: discountPct > 0 ? `Desc. ${discountPct}%` : '',
      installCostPen: 0,
      transportCostPen: 0,
      subtotalPen: subtotal,
      igvPen: igv,
      totalPen: total,
      internalCostPen: Math.round(internalCost * 100) / 100,
      grossMarginPen: Math.round((subtotal - internalCost) * 100) / 100,
      summary: {
        pvKwp: 0,
        panelCount: 0,
        panelWatts: 0,
        inverterKw: 0,
        inverterLabel: 'Venta solo equipos',
        batteryKwh: 0,
        batteryLabel: '',
        dailyKwhMin: 0,
        dailyKwhMax: 0,
        currentBillPen: 0,
        estimatedNewBillPen: 0,
        monthlySavingsPen: 0,
        paybackYears: 0,
        monthlyHistoryKwh: [],
        stringsSeries: 0,
        stringsParallel: 0,
        dcCableMm2: 6,
        acCableMm2: 6,
        batteryCableMm2: 25,
        dcBreakerA: 20,
        acBreakerA: 32,
      },
      items: lines.map((l, idx) => {
        const net = costInPenNet(l.item, penPerUsd);
        const unitPrice = Math.round(net * (1 + l.marginPct / 100) * 100) / 100;
        return {
          id: `eq-${idx}`,
          name: l.item.name,
          category: l.item.category,
          qty: l.qty,
          unit: l.item.unit,
          costPen: Math.round(net * 100) / 100,
          marginPct: l.marginPct,
          unitPricePen: unitPrice,
          totalPen: Math.round(unitPrice * l.qty * 100) / 100,
        };
      }),
      status: 'EMITIDA',
      synced: false,
      createdAt: new Date().toISOString(),
    };
    await offlineDb.quotes.put(quote);
    setLines([]);
    setClientName('');
    setShowQuickBuilder(false);
    setNotice(`Cotización solo equipos ${code} emitida.`);
    setTimeout(() => setNotice(''), 3000);
    await loadAll();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-white">Cotizaciones</h1>
          <p className="text-xs text-slate-400">
            Historial de proyectos llave en mano y cotizaciones rápidas de venta solo de equipos.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setShowRemoteBuilder((v) => !v);
              setShowQuickBuilder(false);
            }}
            className="rounded-xl bg-emerald-500/20 border border-emerald-500/40 px-3.5 py-2 text-xs font-bold text-emerald-200 hover:bg-emerald-500/30 inline-flex items-center gap-1.5"
          >
            <MessageCircle className="h-4 w-4" /> Cotización Remota (WhatsApp)
          </button>
          <button
            type="button"
            onClick={() => {
              setShowQuickBuilder((v) => !v);
              setShowRemoteBuilder(false);
            }}
            className="btn-solar-lime text-xs"
          >
            <Package className="h-4 w-4" /> Solo Equipos
          </button>
          <Link href="/dimensionador" className="btn-solar-blue text-xs">
            <Plus className="h-4 w-4" /> Desde Dimensionador
          </Link>
        </div>
      </div>

      {notice && (
        <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-4 py-2.5 text-xs text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4" /> {notice}
        </div>
      )}

      {/* Quick Remote WhatsApp Quote */}
      {showRemoteBuilder && (
        <form onSubmit={createRemoteWhatsAppQuote} className="solar-card p-5 space-y-4 border-emerald-500/40">
          <div>
            <h2 className="font-display text-base font-bold text-white">Cotización Remota Rápida (WhatsApp)</h2>
            <p className="text-xs text-slate-400">
              Para responder en 60 segundos con Propuesta 1 vs 2 + Video 9:16 antes de visitar el sitio.
            </p>
          </div>
          <div className="grid md:grid-cols-5 gap-3">
            <input className="input-solar text-xs" placeholder="Nombre cliente" value={remName} onChange={(e) => setRemName(e.target.value)} />
            <input className="input-solar text-xs" placeholder="WhatsApp" value={remPhone} onChange={(e) => setRemPhone(e.target.value)} />
            <select className="input-solar text-xs" value={remLocIdx} onChange={(e) => setRemLocIdx(Number(e.target.value))}>
              {PERU_LOCATIONS.map((loc, idx) => (
                <option key={`${loc.department}-${loc.district}`} value={idx}>
                  {loc.district}, {loc.department}
                </option>
              ))}
            </select>
            <input
              type="number"
              className="input-solar text-xs font-bold text-sky-300"
              placeholder="Recibo S/ mes"
              value={remBill}
              onChange={(e) => setRemBill(Number(e.target.value))}
            />
            <select className="input-solar text-xs" value={remType} onChange={(e) => setRemType(e.target.value as SystemType)}>
              <option value="HYBRID">Híbrido (sin retorno)</option>
              <option value="OFF_GRID">Aislado (Off-Grid)</option>
              <option value="PUMPING">Bombeo Solar</option>
            </select>
          </div>
          <div className="flex justify-end">
            <button type="submit" className="btn-solar-lime text-xs">
              Generar Propuestas + Video 9:16 →
            </button>
          </div>
        </form>
      )}

      {/* Quick Equipment-Only Quote Builder */}
      {showQuickBuilder && (
        <section className="solar-card p-5 space-y-4 border-[#A3FF12]/40">
          <h2 className="font-display text-base font-bold text-white">Cotizador Rápido — Solo Venta de Equipos</h2>
          <div className="grid md:grid-cols-3 gap-3">
            <input
              className="input-solar text-xs"
              placeholder="Nombre del cliente"
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
            />
            <select
              className="input-solar text-xs"
              defaultValue=""
              onChange={(e) => {
                if (e.target.value) {
                  addCatalogLine(e.target.value);
                  e.target.value = '';
                }
              }}
            >
              <option value="">+ Agregar equipo del catálogo...</option>
              {catalog.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.currency} {c.unitCost})
                </option>
              ))}
            </select>
            <div className="flex gap-2">
              <input
                type="number"
                className="input-solar text-xs"
                placeholder="Descuento %"
                value={discountPct}
                onChange={(e) => setDiscountPct(Number(e.target.value))}
              />
              <button
                type="button"
                onClick={addFreeLine}
                className="rounded-xl bg-slate-800 hover:bg-slate-700 px-3 text-xs font-semibold text-sky-300 whitespace-nowrap"
              >
                + Línea libre
              </button>
            </div>
          </div>

          {lines.length > 0 && (
            <div className="space-y-2">
              {lines.map((l, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-slate-900/80 p-2.5 rounded-xl border border-slate-800 text-xs">
                  <span className="col-span-6 text-white font-medium truncate">{l.item.name}</span>
                  <input
                    type="number"
                    min="1"
                    className="col-span-2 input-solar text-xs"
                    value={l.qty}
                    onChange={(e) =>
                      setLines((prev) => prev.map((x, i) => (i === idx ? { ...x, qty: Number(e.target.value) } : x)))
                    }
                  />
                  {canSeeCosts && (
                    <input
                      type="number"
                      className="col-span-2 input-solar text-xs text-amber-300"
                      value={l.marginPct}
                      onChange={(e) =>
                        setLines((prev) => prev.map((x, i) => (i === idx ? { ...x, marginPct: Number(e.target.value) } : x)))
                      }
                    />
                  )}
                  <div className="col-span-2 flex justify-end">
                    <button
                      type="button"
                      onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-slate-400 hover:text-red-400 p-1"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
              <div className="flex items-center justify-between pt-2">
                <p className="text-sm font-display font-black text-[#A3FF12]">
                  Total (inc. IGV): S/ {total.toLocaleString('es-PE', { minimumFractionDigits: 2 })}
                </p>
                <button type="button" onClick={saveEquipmentOnlyQuote} className="btn-solar-lime text-xs">
                  <Save className="h-4 w-4" /> Emitir Cotización
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Saved Quotes List */}
      <section className="space-y-3">
        {quotes.length === 0 ? (
          <div className="solar-card p-8 text-center space-y-2">
            <FileText className="h-8 w-8 text-slate-600 mx-auto" />
            <p className="text-sm text-slate-300 font-semibold">Aún no hay cotizaciones guardadas</p>
            <p className="text-xs text-slate-500">Crea una desde el Dimensionador o usa el Cotizador Rápido Solo Equipos.</p>
          </div>
        ) : (
          quotes.map((q) => (
            <div key={q.id} className="solar-card p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold text-sky-400">{q.code}</span>
                  <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                    {q.mode === 'SOLO_EQUIPOS' ? 'Solo Equipos' : 'Llave en Mano'}
                  </span>
                  <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                    {q.status}
                  </span>
                </div>
                <p className="font-display text-base font-bold text-white">{q.clientName}</p>
                <p className="text-xs text-slate-400">
                  {q.clientLocation} · {q.items.length} ítems · {new Date(q.createdAt).toLocaleDateString('es-PE')}
                </p>
              </div>
              <div className="flex items-center gap-4">
                <div className="text-right">
                  <p className="font-display text-lg font-black text-[#A3FF12]">
                    S/ {q.totalPen.toLocaleString('es-PE', { minimumFractionDigits: 2 })}
                  </p>
                  {canSeeCosts && (
                    <p className="text-[11px] text-amber-300">
                      Utilidad bruta: S/ {q.grossMarginPen.toFixed(2)}
                    </p>
                  )}
                </div>
                {q.visitId && (
                  <Link href={`/dimensionador?visit=${encodeURIComponent(q.visitId)}`} className="btn-solar-blue text-xs">
                    Abrir <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                )}
              </div>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
