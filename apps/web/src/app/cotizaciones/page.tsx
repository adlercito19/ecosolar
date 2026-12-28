'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  FileText,
  ShoppingCart,
  Plus,
  Trash2,
  Save,
  CheckCircle2,
  ArrowUpRight,
  MessageCircle,
  Search,
  Download,
  Truck,
  Settings,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  DEFAULT_COMPANY_PROFILE,
  offlineDb,
  type CatalogItem,
  type ClientRecord,
  type CompanyProfile,
  type OfflineVisit,
  type ProductCategory,
  type QuoteLineItem,
  type SavedQuote,
  type SupplierRecord,
  type SystemType,
} from '@/lib/offline/db';
import { costInPenNet } from '@/lib/solar/calculator';
import { PERU_LOCATIONS } from '@/lib/solar/peruLocations';
import { downloadQuotePdf, downloadSupplierOrderPdf } from '@/lib/pdf/quotePdf';
import { useAppRole } from '@/components/AppShell';

const PAYMENT_PRESETS = [
  'Contado 100% (Transferencia / Yape / Plin)',
  '50% adelanto para pedido / 50% contraentrega',
  '50% adelanto / 30% llegada de equipos / 20% entrega final',
  'Crédito 15 días (empresas con RUC evaluado)',
  'Crédito 30 días (orden de compra aprobada)',
];

export default function CotizacionesPage() {
  const router = useRouter();
  const { canSeeCosts } = useAppRole();
  const [quotes, setQuotes] = useState<SavedQuote[]>([]);
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([]);
  const [company, setCompany] = useState<CompanyProfile>(DEFAULT_COMPANY_PROFILE);

  const [view, setView] = useState<'LIST' | 'ECOMMERCE' | 'REMOTE' | 'SETTINGS'>('LIST');
  const [notice, setNotice] = useState('');

  // Remote WhatsApp Quick Quote
  const [remName, setRemName] = useState('');
  const [remPhone, setRemPhone] = useState('');
  const [remLocIdx, setRemLocIdx] = useState(0);
  const [remBill, setRemBill] = useState(373);
  const [remType, setRemType] = useState<SystemType>('HYBRID');

  // E-commerce Cart Equipment-Only Quoter
  const [selectedClientId, setSelectedClientId] = useState('');
  const [clientName, setClientName] = useState('');
  const [clientDoc, setClientDoc] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientAddress, setClientAddress] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [activeCat, setActiveCat] = useState<string>('ALL');
  const [activeSup, setActiveSup] = useState<string>('ALL');
  const [penPerUsd, setPenPerUsd] = useState(3.75);
  const [discountPct, setDiscountPct] = useState(0);
  const [paymentTerms, setPaymentTerms] = useState(PAYMENT_PRESETS[1]);
  const [policies, setPolicies] = useState(DEFAULT_COMPANY_PROFILE.defaultPolicies);
  const [cart, setCart] = useState<Array<{ item: CatalogItem; qty: number; marginPct: number }>>([]);

  async function loadAll() {
    const [q, c, cl, sups, prof] = await Promise.all([
      offlineDb.quotes.orderBy('createdAt').reverse().toArray(),
      offlineDb.catalog.toArray(),
      offlineDb.clients.orderBy('name').toArray(),
      offlineDb.suppliers.orderBy('name').toArray(),
      offlineDb.companyProfile.get('default'),
    ]);
    setQuotes(q);
    setCatalog(c);
    setClients(cl);
    setSuppliers(sups);
    if (prof) {
      setCompany(prof);
      setPolicies(prof.defaultPolicies);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  function pickClient(id: string) {
    setSelectedClientId(id);
    const found = clients.find((c) => c.id === id);
    if (found) {
      setClientName(found.name);
      setClientDoc(`${found.docType} ${found.docNumber}`);
      setClientPhone(found.phone);
      setClientAddress(`${found.address ? `${found.address}, ` : ''}${found.district}, ${found.department}`);
    }
  }

  function addToCart(item: CatalogItem) {
    setCart((prev) => {
      const idx = prev.findIndex((x) => x.item.id === item.id);
      if (idx >= 0) {
        return prev.map((x, i) => (i === idx ? { ...x, qty: x.qty + 1 } : x));
      }
      const catMargin = company.categoryMargins[item.category] ?? item.marginPct;
      return [...prev, { item, qty: 1, marginPct: catMargin }];
    });
  }

  function addFreeLine() {
    const freeItem: CatalogItem = {
      id: `free-${Date.now()}`,
      supplier: suppliers[0]?.name ?? 'Eco Solar Perú',
      category: 'ACCESSORY',
      name: 'Ítem libre (ej. Flete / Embalaje / Material adicional)',
      brand: '',
      model: '',
      unit: 'und',
      currency: 'PEN',
      unitCost: 120,
      includesIgv: true,
      marginPct: 20,
      stock: null,
      specs: {},
      source: 'MANUAL',
      updatedAt: new Date().toISOString(),
    };
    setCart((prev) => [...prev, { item: freeItem, qty: 1, marginPct: 20 }]);
  }

  const rawSub = cart.reduce((acc, l) => {
    const net = costInPenNet(l.item, penPerUsd);
    return acc + net * (1 + l.marginPct / 100) * l.qty;
  }, 0);
  const subtotal = Math.round(rawSub * (1 - discountPct / 100) * 100) / 100;
  const igv = Math.round(subtotal * 0.18 * 100) / 100;
  const total = Math.round((subtotal + igv) * 100) / 100;

  function buildCartLineItems(): QuoteLineItem[] {
    return cart.map((l, idx) => {
      const net = costInPenNet(l.item, penPerUsd);
      const unitPrice = Math.round(net * (1 + l.marginPct / 100) * 100) / 100;
      return {
        id: `eq-${idx}`,
        catalogId: l.item.id,
        supplier: l.item.supplier,
        name: l.item.name,
        category: l.item.category,
        qty: l.qty,
        unit: l.item.unit,
        costPen: Math.round(net * 100) / 100,
        marginPct: l.marginPct,
        unitPricePen: unitPrice,
        totalPen: Math.round(unitPrice * l.qty * 100) / 100,
      };
    });
  }

  async function emitAndDownloadPdf(downloadNow: boolean) {
    if (cart.length === 0) return;
    const code = `EQP-${new Date().getFullYear()}-${String(quotes.length + 1).padStart(4, '0')}`;
    const items = buildCartLineItems();
    const internalCost = items.reduce((acc, it) => acc + it.costPen * it.qty, 0);
    const quote: SavedQuote = {
      id: `q-eq-${Date.now()}`,
      code,
      clientId: selectedClientId || undefined,
      clientName: clientName.trim() || 'Cliente Venta Directa',
      clientDoc: clientDoc.trim(),
      clientPhone: clientPhone.trim(),
      clientAddress: clientAddress.trim(),
      clientLocation: clientAddress.trim() || 'Perú',
      systemType: 'HYBRID',
      mode: 'SOLO_EQUIPOS',
      paymentTerms,
      policies,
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
        pvKwp: 0, panelCount: 0, panelWatts: 0, inverterKw: 0, inverterLabel: 'Solo equipos',
        batteryKwh: 0, batteryLabel: '', dailyKwhMin: 0, dailyKwhMax: 0, currentBillPen: 0,
        estimatedNewBillPen: 0, monthlySavingsPen: 0, paybackYears: 0, monthlyHistoryKwh: [],
        stringsSeries: 0, stringsParallel: 0, dcCableMm2: 4, acCableMm2: 4, batteryCableMm2: 25,
        dcBreakerA: 16, acBreakerA: 32,
      },
      items,
      status: 'EMITIDA',
      synced: false,
      createdAt: new Date().toISOString(),
    };
    await offlineDb.quotes.put(quote);
    if (downloadNow) {
      await downloadQuotePdf({
        code,
        issueDate: new Date().toLocaleDateString('es-PE'),
        company,
        client: {
          name: quote.clientName,
          doc: quote.clientDoc,
          phone: quote.clientPhone,
          address: quote.clientAddress,
        },
        paymentTerms,
        policies,
        items: items.map((it) => ({
          qty: it.qty,
          unit: it.unit,
          name: it.name,
          unitPriceWithIgv: Math.round(it.unitPricePen * 1.18 * 100) / 100,
          totalWithIgv: Math.round(it.totalPen * 1.18 * 100) / 100,
        })),
        subtotalPen: subtotal,
        igvPen: igv,
        totalPen: total,
      });
    }
    setNotice(`Cotización ${code} emitida${downloadNow ? ' y descargada en PDF' : ''}.`);
    setTimeout(() => setNotice(''), 3500);
    await loadAll();
  }

  async function generateSupplierOrders(items: QuoteLineItem[], orderCode: string) {
    const bySup = new Map<string, QuoteLineItem[]>();
    for (const it of items) {
      const sup = it.supplier || 'Eco Solar Perú';
      bySup.set(sup, [...(bySup.get(sup) ?? []), it]);
    }
    for (const [supName, supItems] of bySup.entries()) {
      const supRec = suppliers.find((s) => s.name === supName);
      await downloadSupplierOrderPdf({
        orderCode,
        company,
        supplierName: supName,
        supplier: supRec,
        items: supItems,
        deliveryNote: supRec?.shippingNotes || 'Coordinar despacho por agencia a provincia o recojo en almacén.',
      });
    }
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
      notes: 'Cotización remota preliminar por WhatsApp.',
      status: 'COMPLETA',
      synced: false,
      updatedAt: new Date().toISOString(),
    };
    await offlineDb.visits.put(visit);
    router.push(`/dimensionador?visit=${encodeURIComponent(id)}`);
  }

  const filteredCatalog = catalog.filter((c) => {
    const matchText =
      c.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.brand.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.supplier.toLowerCase().includes(searchTerm.toLowerCase());
    const matchCat = activeCat === 'ALL' || c.category === activeCat;
    const matchSup = activeSup === 'ALL' || c.supplier === activeSup;
    return matchText && matchCat && matchSup;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-white">Cotizaciones y Carrito de Equipos</h1>
          <p className="text-xs text-slate-400">
            Cotizador tipo e-commerce con PDF corporativo (cuentas bancarias, forma de pago, políticas) y pedidos a proveedor.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setView(view === 'ECOMMERCE' ? 'LIST' : 'ECOMMERCE')}
            className="btn-solar-lime text-xs"
          >
            <ShoppingCart className="h-4 w-4" /> Carrito Solo Equipos ({cart.length})
          </button>
          <button
            type="button"
            onClick={() => setView(view === 'REMOTE' ? 'LIST' : 'REMOTE')}
            className="rounded-xl bg-emerald-500/20 border border-emerald-500/40 px-3 py-2 text-xs font-bold text-emerald-200 inline-flex items-center gap-1.5"
          >
            <MessageCircle className="h-4 w-4" /> Remota WhatsApp
          </button>
          <button
            type="button"
            onClick={() => setView(view === 'SETTINGS' ? 'LIST' : 'SETTINGS')}
            className="rounded-xl bg-slate-800 hover:bg-slate-700 px-3 py-2 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5"
          >
            <Settings className="h-4 w-4" /> Datos PDF / Bancos
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-4 py-2.5 text-xs text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4" /> {notice}
        </div>
      )}

      {/* COMPANY / BANK ACCOUNTS / POLICIES SETTINGS */}
      {view === 'SETTINGS' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await offlineDb.companyProfile.put(company);
            setPolicies(company.defaultPolicies);
            setNotice('Datos de empresa, cuentas bancarias y políticas guardados para tus PDF.');
            setView('LIST');
          }}
          className="solar-card p-5 space-y-4 border-sky-500/40"
        >
          <h2 className="font-display text-base font-bold text-white">Configuración del PDF de Cotización (Emisor, Bancos y Políticas)</h2>
          <div className="grid md:grid-cols-3 gap-3">
            <div>
              <label className="text-[11px] text-slate-400 block mb-1">Nombre Comercial / Razón Social</label>
              <input className="input-solar text-xs" value={company.companyName} onChange={(e) => setCompany({ ...company, companyName: e.target.value })} />
            </div>
            <div>
              <label className="text-[11px] text-slate-400 block mb-1">RUC</label>
              <input className="input-solar text-xs" value={company.ruc} onChange={(e) => setCompany({ ...company, ruc: e.target.value })} />
            </div>
            <div>
              <label className="text-[11px] text-slate-400 block mb-1">Atención / Asesor</label>
              <input className="input-solar text-xs" value={company.attentionName} onChange={(e) => setCompany({ ...company, attentionName: e.target.value })} />
            </div>
            <div>
              <label className="text-[11px] text-slate-400 block mb-1">Teléfono / WhatsApp</label>
              <input className="input-solar text-xs" value={company.phone} onChange={(e) => setCompany({ ...company, phone: e.target.value })} />
            </div>
            <div>
              <label className="text-[11px] text-slate-400 block mb-1">Correo</label>
              <input className="input-solar text-xs" value={company.email} onChange={(e) => setCompany({ ...company, email: e.target.value })} />
            </div>
            <div>
              <label className="text-[11px] text-slate-400 block mb-1">Dirección</label>
              <input className="input-solar text-xs" value={company.address} onChange={(e) => setCompany({ ...company, address: e.target.value })} />
            </div>
          </div>
          <div>
            <label className="text-[11px] text-slate-400 block mb-1">Cuentas Bancarias y CCI (saldrán en el PDF)</label>
            <textarea rows={3} className="input-solar text-xs" value={company.bankAccounts} onChange={(e) => setCompany({ ...company, bankAccounts: e.target.value })} />
          </div>
          <div>
            <label className="text-[11px] text-slate-400 block mb-1">Políticas, Garantías y Condiciones por defecto</label>
            <textarea rows={3} className="input-solar text-xs" value={company.defaultPolicies} onChange={(e) => setCompany({ ...company, defaultPolicies: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setView('LIST')} className="rounded-xl bg-slate-800 px-4 py-2 text-xs text-slate-300">Cancelar</button>
            <button type="submit" className="btn-solar-lime text-xs"><Save className="h-4 w-4" /> Guardar Datos PDF</button>
          </div>
        </form>
      )}

      {/* REMOTE WHATSAPP QUOTE */}
      {view === 'REMOTE' && (
        <form onSubmit={createRemoteWhatsAppQuote} className="solar-card p-5 space-y-4 border-emerald-500/40">
          <h2 className="font-display text-base font-bold text-white">Cotización Remota Rápida (WhatsApp)</h2>
          <div className="grid md:grid-cols-5 gap-3">
            <input className="input-solar text-xs" placeholder="Nombre cliente" value={remName} onChange={(e) => setRemName(e.target.value)} />
            <input className="input-solar text-xs" placeholder="WhatsApp" value={remPhone} onChange={(e) => setRemPhone(e.target.value)} />
            <select className="input-solar text-xs" value={remLocIdx} onChange={(e) => setRemLocIdx(Number(e.target.value))}>
              {PERU_LOCATIONS.map((loc, idx) => (
                <option key={`${loc.department}-${loc.district}`} value={idx}>{loc.district}, {loc.department}</option>
              ))}
            </select>
            <input type="number" className="input-solar text-xs font-bold text-sky-300" placeholder="Recibo S/ mes" value={remBill} onChange={(e) => setRemBill(Number(e.target.value))} />
            <select className="input-solar text-xs" value={remType} onChange={(e) => setRemType(e.target.value as SystemType)}>
              <option value="HYBRID">Híbrido (sin retorno)</option>
              <option value="OFF_GRID">Aislado (Off-Grid)</option>
              <option value="PUMPING">Bombeo Solar</option>
            </select>
          </div>
          <div className="flex justify-end">
            <button type="submit" className="btn-solar-lime text-xs">Generar Propuestas + Video 9:16 →</button>
          </div>
        </form>
      )}

      {/* E-COMMERCE SHOPPING CART QUOTER (SOLO EQUIPOS) */}
      {view === 'ECOMMERCE' && (
        <div className="grid lg:grid-cols-12 gap-5 items-start">
          {/* Left 7 cols: Product Catalog Browser */}
          <div className="lg:col-span-7 solar-card p-4 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex-1 min-w-[200px] flex items-center gap-2 rounded-xl bg-[#0F172A] border border-slate-800 px-3 py-2">
                <Search className="h-4 w-4 text-slate-400" />
                <input
                  className="w-full bg-transparent text-xs text-white outline-none"
                  placeholder="Buscar panel, inversor, batería, cable, marca..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>
              <select className="input-solar text-xs w-auto" value={activeSup} onChange={(e) => setActiveSup(e.target.value)}>
                <option value="ALL">Todos los proveedores</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.name}>{s.name}</option>
                ))}
              </select>
            </div>

            {/* Category Pills */}
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setActiveCat('ALL')}
                className={`rounded-full px-3 py-1 text-[11px] font-semibold ${activeCat === 'ALL' ? 'bg-[#2563FF] text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}
              >
                Todos ({catalog.length})
              </button>
              {(Object.entries(CATEGORY_LABELS) as Array<[ProductCategory, string]>).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveCat(key)}
                  className={`rounded-full px-3 py-1 text-[11px] font-semibold ${activeCat === key ? 'bg-[#2563FF] text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Product Cards Grid */}
            <div className="grid sm:grid-cols-2 gap-3 max-h-[540px] overflow-y-auto pr-1">
              {filteredCatalog.map((item) => {
                const net = costInPenNet(item, penPerUsd);
                const catMargin = company.categoryMargins[item.category] ?? item.marginPct;
                const priceIncIgv = net * (1 + catMargin / 100) * 1.18;
                return (
                  <div key={item.id} className="rounded-xl bg-slate-900/90 border border-slate-800 p-3 flex flex-col justify-between gap-2.5 hover:border-sky-500/40">
                    <div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-bold text-sky-300">
                          {CATEGORY_LABELS[item.category]}
                        </span>
                        <span className="text-[10px] text-slate-500 truncate">{item.supplier}</span>
                      </div>
                      <p className="text-xs font-semibold text-white mt-1.5 leading-snug">{item.name}</p>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-slate-800/80">
                      <div>
                        <p className="font-display text-sm font-black text-[#A3FF12]">S/ {priceIncIgv.toFixed(2)}</p>
                        {canSeeCosts && <p className="text-[10px] text-slate-500">Costo c/IGV: S/ {(net * 1.18).toFixed(2)}</p>}
                      </div>
                      <button
                        type="button"
                        onClick={() => addToCart(item)}
                        className="rounded-lg bg-[#2563FF] hover:bg-blue-500 px-2.5 py-1.5 text-[11px] font-bold text-white inline-flex items-center gap-1"
                      >
                        <Plus className="h-3.5 w-3.5" /> Agregar
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right 5 cols: Shopping Cart + Client + Terms + PDF */}
          <div className="lg:col-span-5 solar-card p-4 space-y-4 border-[#A3FF12]/35">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
                <ShoppingCart className="h-4 w-4 text-[#A3FF12]" /> Carrito de Cotización
              </h2>
              <button type="button" onClick={addFreeLine} className="text-[11px] font-semibold text-sky-400 hover:text-sky-300">
                + Línea libre
              </button>
            </div>

            {/* Client Picker */}
            <div className="space-y-2 rounded-xl bg-slate-900/70 p-3 border border-slate-800">
              <select className="input-solar text-xs" value={selectedClientId} onChange={(e) => pickClient(e.target.value)}>
                <option value="">Seleccionar cliente registrado (o escribe abajo)...</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>{c.name} ({c.docType} {c.docNumber})</option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input className="input-solar text-xs" placeholder="Nombre / Razón Social" value={clientName} onChange={(e) => setClientName(e.target.value)} />
                <input className="input-solar text-xs" placeholder="DNI / RUC" value={clientDoc} onChange={(e) => setClientDoc(e.target.value)} />
                <input className="input-solar text-xs" placeholder="Teléfono" value={clientPhone} onChange={(e) => setClientPhone(e.target.value)} />
                <input className="input-solar text-xs" placeholder="Dirección / Ciudad" value={clientAddress} onChange={(e) => setClientAddress(e.target.value)} />
              </div>
            </div>

            {/* Cart Items */}
            <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
              {cart.length === 0 ? (
                <p className="text-center text-xs text-slate-500 py-6">Haz clic en &ldquo;+ Agregar&rdquo; en cualquier equipo del catálogo.</p>
              ) : (
                cart.map((l, idx) => {
                  const net = costInPenNet(l.item, penPerUsd);
                  const lineTotalInc = net * (1 + l.marginPct / 100) * 1.18 * l.qty;
                  return (
                    <div key={`${l.item.id}-${idx}`} className="rounded-xl bg-slate-900/90 p-2.5 border border-slate-800 space-y-2 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <input
                          className="w-full bg-transparent text-white font-medium outline-none text-xs"
                          value={l.item.name}
                          onChange={(e) =>
                            setCart((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, item: { ...x.item, name: e.target.value } } : x)),
                            )
                          }
                        />
                        <button type="button" onClick={() => setCart((prev) => prev.filter((_, i) => i !== idx))} className="text-slate-500 hover:text-red-400">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="text-[10px] text-slate-400">Cant:</label>
                        <input
                          type="number"
                          min="1"
                          className="w-14 rounded-lg bg-[#0F172A] border border-slate-700 px-2 py-1 text-xs text-white"
                          value={l.qty}
                          onChange={(e) =>
                            setCart((prev) => prev.map((x, i) => (i === idx ? { ...x, qty: Math.max(1, Number(e.target.value)) } : x)))
                          }
                        />
                        {canSeeCosts && (
                          <>
                            <label className="text-[10px] text-amber-300">Util%:</label>
                            <input
                              type="number"
                              className="w-14 rounded-lg bg-[#0F172A] border border-slate-700 px-2 py-1 text-xs text-amber-300"
                              value={l.marginPct}
                              onChange={(e) =>
                                setCart((prev) => prev.map((x, i) => (i === idx ? { ...x, marginPct: Number(e.target.value) } : x)))
                              }
                            />
                          </>
                        )}
                        <span className="ml-auto font-bold text-[#A3FF12]">S/ {lineTotalInc.toFixed(2)}</span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Payment Terms & Policies */}
            <div className="space-y-2 pt-2 border-t border-slate-800">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] text-slate-400 block mb-1">Forma de pago</label>
                  <select className="input-solar text-xs" value={paymentTerms} onChange={(e) => setPaymentTerms(e.target.value)}>
                    {PAYMENT_PRESETS.map((p) => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[10px] text-slate-400 block mb-1">Descuento (%)</label>
                  <input type="number" min="0" max="40" className="input-solar text-xs" value={discountPct} onChange={(e) => setDiscountPct(Number(e.target.value))} />
                </div>
              </div>
              <div>
                <label className="text-[10px] text-slate-400 block mb-1">Políticas y notas (editables para este PDF)</label>
                <textarea rows={2} className="input-solar text-[11px]" value={policies} onChange={(e) => setPolicies(e.target.value)} />
              </div>
            </div>

            {/* Totals + Actions */}
            <div className="pt-2 border-t border-slate-800 space-y-3">
              <div className="flex justify-between text-xs text-slate-400">
                <span>Subtotal: S/ {subtotal.toFixed(2)}</span>
                <span>IGV 18%: S/ {igv.toFixed(2)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-300 font-semibold">TOTAL (inc. IGV)</span>
                <span className="font-display text-2xl font-black text-[#A3FF12]">
                  S/ {total.toLocaleString('es-PE', { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={cart.length === 0}
                  onClick={() => emitAndDownloadPdf(true)}
                  className="btn-solar-lime text-xs"
                >
                  <Download className="h-4 w-4" /> Emitir y Bajar PDF
                </button>
                <button
                  type="button"
                  disabled={cart.length === 0}
                  onClick={() => generateSupplierOrders(buildCartLineItems(), `PED-${Date.now().toString().slice(-5)}`)}
                  className="btn-solar-blue text-xs"
                >
                  <Truck className="h-4 w-4" /> Pedido a Proveedor
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SAVED QUOTES LIST */}
      <section className="space-y-3">
        <h2 className="font-display text-sm font-bold text-slate-300 uppercase tracking-wider">Historial de Cotizaciones ({quotes.length})</h2>
        {quotes.length === 0 ? (
          <div className="solar-card p-8 text-center space-y-2">
            <FileText className="h-8 w-8 text-slate-600 mx-auto" />
            <p className="text-sm text-slate-300 font-semibold">Aún no hay cotizaciones emitidas</p>
            <p className="text-xs text-slate-500">Usa el Carrito Solo Equipos, Cotización Remota o el Dimensionador.</p>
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
                </div>
                <p className="font-display text-base font-bold text-white">{q.clientName}</p>
                <p className="text-xs text-slate-400">
                  {q.clientLocation} · {q.items.length} ítems · {new Date(q.createdAt).toLocaleDateString('es-PE')}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="text-right mr-2">
                  <p className="font-display text-lg font-black text-[#A3FF12]">
                    S/ {q.totalPen.toLocaleString('es-PE', { minimumFractionDigits: 2 })}
                  </p>
                  {canSeeCosts && <p className="text-[11px] text-amber-300">Utilidad: S/ {q.grossMarginPen.toFixed(2)}</p>}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    downloadQuotePdf({
                      code: q.code,
                      issueDate: new Date(q.createdAt).toLocaleDateString('es-PE'),
                      company,
                      client: { name: q.clientName, doc: q.clientDoc, phone: q.clientPhone, address: q.clientAddress || q.clientLocation },
                      paymentTerms: q.paymentTerms || company.defaultPaymentTerms,
                      policies: q.policies || company.defaultPolicies,
                      items: q.items.map((it) => ({
                        qty: it.qty,
                        unit: it.unit,
                        name: it.name,
                        unitPriceWithIgv: Math.round(it.unitPricePen * 1.18 * 100) / 100,
                        totalWithIgv: Math.round(it.totalPen * 1.18 * 100) / 100,
                      })),
                      subtotalPen: q.subtotalPen,
                      igvPen: q.igvPen,
                      totalPen: q.totalPen,
                    })
                  }
                  className="rounded-xl bg-slate-800 hover:bg-slate-700 px-3 py-2 text-xs font-semibold text-white inline-flex items-center gap-1"
                >
                  <Download className="h-3.5 w-3.5" /> PDF
                </button>
                {canSeeCosts && (
                  <button
                    type="button"
                    onClick={() => generateSupplierOrders(q.items, q.code)}
                    className="rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 px-3 py-2 text-xs font-semibold text-emerald-200 inline-flex items-center gap-1"
                  >
                    <Truck className="h-3.5 w-3.5" /> Pedido Proveedor
                  </button>
                )}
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
