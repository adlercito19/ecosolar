'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Users,
  MapPin,
  Phone,
  Plus,
  Navigation,
  ExternalLink,
  Trash2,
  Edit3,
  Search,
  Building2,
  CheckCircle2,
  X,
  Package,
  Wrench,
  Calculator,
  Sun,
  BatteryCharging,
  Droplets,
  Camera,
  ShoppingCart,
} from 'lucide-react';
import {
  offlineDb,
  type ClientRecord,
  type HybridPriority,
  type LoadItem,
  type OfflineVisit,
  type SystemType,
  type VisitPhoto,
} from '@/lib/offline/db';
import { findNearestLocation, LOAD_PRESETS, PERU_LOCATIONS } from '@/lib/solar/peruLocations';
import { parsePeruvianReceiptText, PERU_TARIFFS, type PeruTariffCode } from '@/lib/solar/peruTariffs';
import { SatelliteRoofViewer } from '@/components/solar/SatelliteRoofViewer';

type ServiceScope = 'SOLO_SUMINISTRO' | 'SUMINISTRO_INSTALACION';

function emptyClient(): ClientRecord {
  const now = new Date().toISOString();
  return {
    id: `cli-${Date.now()}`,
    name: '',
    docType: 'DNI',
    docNumber: '',
    phone: '',
    email: '',
    address: '',
    department: PERU_LOCATIONS[0].department,
    province: PERU_LOCATIONS[0].province,
    district: PERU_LOCATIONS[0].district,
    latitude: PERU_LOCATIONS[0].lat,
    longitude: PERU_LOCATIONS[0].lon,
    mapsUrl: '',
    notes: '',
    createdAt: now,
    updatedAt: now,
  };
}

function emptyVisit(clientId: string): OfflineVisit {
  const loc = PERU_LOCATIONS[0];
  return {
    id: `vis-${Date.now()}`,
    clientId,
    clientName: '',
    clientPhone: '',
    clientDoc: '',
    department: loc.department,
    province: loc.province,
    district: loc.district,
    latitude: loc.lat,
    longitude: loc.lon,
    altitudeM: loc.altitudeM,
    hsp: loc.hspAnnual,
    systemType: 'HYBRID',
    hybridPriority: 'SOLAR_BATTERY_THEN_GRID',
    distributor: loc.distributor,
    monthlyKwh: [390, 404, 371, 424, 469, 483],
    avgMonthlyBillPen: 373,
    tariffPenKwh: loc.tariffPenKwh,
    gridVoltage: '220V_MONO',
    loads: [
      { id: 'l-1', name: 'Refrigeradora doméstica (24h)', qty: 1, watts: 150, hoursDay: 6, hoursNight: 6, surgeFactor: 4, critical: true },
      { id: 'l-2', name: 'Focos LED (pack x10)', qty: 1, watts: 100, hoursDay: 1, hoursNight: 5, surgeFactor: 1, critical: true },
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
    availableAreaM2: 40,
    distancePanelsToInverterM: 15,
    distanceInverterToPanelBoardM: 10,
    distanceKmFromBase: 18,
    notes: '',
    status: 'COMPLETA',
    synced: false,
    updatedAt: new Date().toISOString(),
  };
}

function ClientesContent() {
  const router = useRouter();
  const params = useSearchParams();
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [visits, setVisits] = useState<OfflineVisit[]>([]);
  const [query, setQuery] = useState('');
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);

  // Unified Form State (New / Edit Client + Optional Technical Visit)
  const [showForm, setShowForm] = useState(false);
  const [scope, setScope] = useState<ServiceScope>('SUMINISTRO_INSTALACION');
  const [form, setForm] = useState<ClientRecord>(emptyClient);
  const [visit, setVisit] = useState<OfflineVisit>(() => emptyVisit(''));
  const [photos, setPhotos] = useState<VisitPhoto[]>([]);
  const [tariffCode, setTariffCode] = useState<PeruTariffCode>('BT5B');
  const [showReceiptParser, setShowReceiptParser] = useState(false);
  const [receiptRawText, setReceiptRawText] = useState('');
  const [gpsLoading, setGpsLoading] = useState(false);
  const [notice, setNotice] = useState('');

  async function reload() {
    const [allClients, allVisits] = await Promise.all([
      offlineDb.clients.orderBy('updatedAt').reverse().toArray(),
      offlineDb.visits.orderBy('updatedAt').reverse().toArray(),
    ]);
    // Auto-surface legacy visits that didn't have a ClientRecord yet
    const clientNames = new Set(allClients.map((c) => c.name.toLowerCase()));
    const mergedClients = [...allClients];
    for (const v of allVisits) {
      if (v.clientId && allClients.some((c) => c.id === v.clientId)) continue;
      if (v.clientName && !clientNames.has(v.clientName.toLowerCase())) {
        const synthesized: ClientRecord = {
          id: v.clientId || `cli-v-${v.id}`,
          name: v.clientName,
          docType: 'DNI',
          docNumber: v.clientDoc || '',
          phone: v.clientPhone || '',
          email: '',
          address: '',
          department: v.department,
          province: v.province,
          district: v.district,
          latitude: v.latitude,
          longitude: v.longitude,
          mapsUrl:
            v.latitude && v.longitude
              ? `https://www.google.com/maps/dir/?api=1&destination=${v.latitude},${v.longitude}`
              : '',
          notes: v.notes,
          createdAt: v.updatedAt,
          updatedAt: v.updatedAt,
        };
        mergedClients.push(synthesized);
        clientNames.add(v.clientName.toLowerCase());
      }
    }
    setClients(mergedClients);
    setVisits(allVisits);
  }

  useEffect(() => {
    reload();
    if (params.get('nuevo') === '1') {
      startNewClient();
    }
  }, [params]);

  function startNewClient() {
    const c = emptyClient();
    setForm(c);
    setVisit(emptyVisit(c.id));
    setPhotos([]);
    setScope('SUMINISTRO_INSTALACION');
    setShowForm(true);
    setSelectedClientId(null);
  }

  function findClientVisit(c: ClientRecord): OfflineVisit | undefined {
    return visits.find(
      (v) => v.clientId === c.id || v.clientName.toLowerCase() === c.name.toLowerCase(),
    );
  }

  function editClient(c: ClientRecord) {
    const existingVisit = findClientVisit(c);
    setForm(c);
    if (existingVisit) {
      setVisit(existingVisit);
      setScope('SUMINISTRO_INSTALACION');
    } else {
      setVisit(emptyVisit(c.id));
      setScope('SOLO_SUMINISTRO');
    }
    setPhotos([]);
    setShowForm(true);
  }

  async function deleteClient(c: ClientRecord) {
    if (!window.confirm(`¿Eliminar al cliente "${c.name}" y su ficha técnica asociada?`)) return;
    await offlineDb.clients.delete(c.id);
    const linkedVisit = findClientVisit(c);
    if (linkedVisit) {
      await offlineDb.visits.delete(linkedVisit.id);
    }
    if (selectedClientId === c.id) setSelectedClientId(null);
    setNotice(`Cliente "${c.name}" eliminado.`);
    setTimeout(() => setNotice(''), 3000);
    await reload();
  }

  function captureGps() {
    if (!('geolocation' in navigator)) {
      alert('Tu dispositivo no soporta GPS en el navegador.');
      return;
    }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Math.round(pos.coords.latitude * 100000) / 100000;
        const lon = Math.round(pos.coords.longitude * 100000) / 100000;
        const nearest = findNearestLocation(lat, lon);
        setForm((prev) => ({
          ...prev,
          latitude: lat,
          longitude: lon,
          department: nearest.department,
          province: nearest.province,
          district: nearest.district,
          mapsUrl: `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`,
        }));
        setVisit((prev) => ({
          ...prev,
          latitude: lat,
          longitude: lon,
          altitudeM: pos.coords.altitude ? Math.round(pos.coords.altitude) : nearest.altitudeM,
          department: nearest.department,
          province: nearest.province,
          district: nearest.district,
          hsp: prev.systemType === 'OFF_GRID' || prev.systemType === 'PUMPING' ? nearest.hspWorst : nearest.hspAnnual,
          distributor: nearest.distributor,
          tariffPenKwh: nearest.tariffPenKwh,
        }));
        setGpsLoading(false);
      },
      () => {
        setGpsLoading(false);
        alert('No se pudo capturar GPS. Puedes elegir la ciudad manualmente o pegar el enlace de Google Maps.');
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  }

  function handleLocationChange(locIdxStr: string) {
    const loc = PERU_LOCATIONS[Number(locIdxStr)];
    if (!loc) return;
    setForm((prev) => ({
      ...prev,
      department: loc.department,
      province: loc.province,
      district: loc.district,
      latitude: loc.lat,
      longitude: loc.lon,
    }));
    setVisit((prev) => ({
      ...prev,
      department: loc.department,
      province: loc.province,
      district: loc.district,
      latitude: loc.lat,
      longitude: loc.lon,
      altitudeM: loc.altitudeM,
      hsp: prev.systemType === 'OFF_GRID' || prev.systemType === 'PUMPING' ? loc.hspWorst : loc.hspAnnual,
      distributor: loc.distributor,
      tariffPenKwh: loc.tariffPenKwh,
    }));
  }

  function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>, kind: VisitPhoto['kind']) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setPhotos((prev) => [
        ...prev,
        {
          id: `ph-${Date.now()}`,
          visitId: visit.id,
          kind,
          dataUrl: String(reader.result),
          caption: `${kind} · ${file.name}`,
          takenAt: new Date().toISOString(),
          synced: false,
        },
      ]);
    };
    reader.readAsDataURL(file);
  }

  async function saveUnifiedClient(goNext: boolean) {
    if (!form.name.trim()) {
      alert('Ingresa el nombre o razón social del cliente.');
      return;
    }
    const mapsUrl =
      form.mapsUrl.trim() ||
      (form.latitude !== null && form.longitude !== null
        ? `https://www.google.com/maps/dir/?api=1&destination=${form.latitude},${form.longitude}`
        : form.address
          ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${form.address}, ${form.district}, ${form.department}, Peru`)}`
          : '');

    const clientToSave: ClientRecord = {
      ...form,
      name: form.name.trim(),
      mapsUrl,
      updatedAt: new Date().toISOString(),
    };
    await offlineDb.clients.put(clientToSave);

    let savedVisitId = '';
    if (scope === 'SUMINISTRO_INSTALACION') {
      const visitToSave: OfflineVisit = {
        ...visit,
        clientId: clientToSave.id,
        clientName: clientToSave.name,
        clientPhone: clientToSave.phone,
        clientDoc: `${clientToSave.docType} ${clientToSave.docNumber}`.trim(),
        department: clientToSave.department,
        province: clientToSave.province,
        district: clientToSave.district,
        latitude: clientToSave.latitude,
        longitude: clientToSave.longitude,
        status: 'COMPLETA',
        updatedAt: new Date().toISOString(),
      };
      await offlineDb.visits.put(visitToSave);
      if (photos.length > 0) {
        await offlineDb.photos.bulkPut(photos.map((p) => ({ ...p, visitId: visitToSave.id })));
      }
      savedVisitId = visitToSave.id;
    }

    setShowForm(false);
    setSelectedClientId(clientToSave.id);
    setNotice(`Cliente "${clientToSave.name}" guardado correctamente.`);
    setTimeout(() => setNotice(''), 3000);
    await reload();

    if (goNext) {
      if (scope === 'SUMINISTRO_INSTALACION' && savedVisitId) {
        router.push(`/dimensionador?visit=${encodeURIComponent(savedVisitId)}`);
      } else {
        router.push('/cotizaciones');
      }
    }
  }

  const filtered = clients.filter(
    (c) =>
      c.name.toLowerCase().includes(query.toLowerCase()) ||
      c.docNumber.toLowerCase().includes(query.toLowerCase()) ||
      c.phone.toLowerCase().includes(query.toLowerCase()) ||
      c.district.toLowerCase().includes(query.toLowerCase()),
  );

  const selectedClient = clients.find((c) => c.id === selectedClientId) ?? null;
  const selectedVisit = selectedClient ? findClientVisit(selectedClient) : undefined;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-white">Clientes y Proyectos</h1>
          <p className="text-xs text-slate-400">
            Registra clientes para Solo Suministro o Suministro e Instalación (con visita técnica offline y Google Maps).
          </p>
        </div>
        <button type="button" onClick={startNewClient} className="btn-solar-lime text-xs">
          <Plus className="h-4 w-4" /> Nuevo Cliente
        </button>
      </div>

      {notice && (
        <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-4 py-2.5 text-xs text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4" /> {notice}
        </div>
      )}

      {/* UNIFIED NEW / EDIT CLIENT + TECHNICAL VISIT FORM */}
      {showForm && (
        <div className="solar-card p-5 space-y-5 border-[#38BDF8]/45">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Building2 className="h-4 w-4 text-[#A3FF12]" />
              {clients.some((c) => c.id === form.id) ? 'Editar Cliente y Ficha Técnica' : 'Nuevo Cliente'}
            </h2>
            <button type="button" onClick={() => setShowForm(false)} className="text-slate-400 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Step 1: Scope Choice */}
          <div className="grid md:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setScope('SOLO_SUMINISTRO')}
              className={`text-left rounded-2xl p-4 border-2 transition ${
                scope === 'SOLO_SUMINISTRO'
                  ? 'border-[#A3FF12] bg-[#A3FF12]/10'
                  : 'border-slate-800 bg-slate-900/70 hover:border-slate-700'
              }`}
            >
              <Package className={`h-5 w-5 mb-1.5 ${scope === 'SOLO_SUMINISTRO' ? 'text-[#A3FF12]' : 'text-slate-400'}`} />
              <p className="font-display text-sm font-bold text-white">Solo Suministro (Venta de Equipos)</p>
              <p className="text-[11px] text-slate-400">Solo pide datos del cliente y te lleva al carrito de equipos.</p>
            </button>
            <button
              type="button"
              onClick={() => setScope('SUMINISTRO_INSTALACION')}
              className={`text-left rounded-2xl p-4 border-2 transition ${
                scope === 'SUMINISTRO_INSTALACION'
                  ? 'border-[#38BDF8] bg-[#2563FF]/15'
                  : 'border-slate-800 bg-slate-900/70 hover:border-slate-700'
              }`}
            >
              <Wrench className={`h-5 w-5 mb-1.5 ${scope === 'SUMINISTRO_INSTALACION' ? 'text-sky-400' : 'text-slate-400'}`} />
              <p className="font-display text-sm font-bold text-white">Suministro e Instalación (Visita Técnica)</p>
              <p className="text-[11px] text-slate-400">Despliega toda la ficha técnica offline (HSP, recibo, cargas, satélite y fotos).</p>
            </button>
          </div>

          {/* Client Basic Info + GPS Maps */}
          <div className="space-y-3 pt-2 border-t border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-300">Datos del Cliente y Ubicación</p>
              <button
                type="button"
                onClick={captureGps}
                disabled={gpsLoading}
                className="rounded-xl bg-sky-500/20 border border-sky-500/40 px-3 py-1.5 text-xs font-semibold text-sky-300 inline-flex items-center gap-1.5"
              >
                <Navigation className="h-3.5 w-3.5" /> {gpsLoading ? 'Capturando GPS...' : 'Capturar GPS + Google Maps'}
              </button>
            </div>

            <div className="grid md:grid-cols-4 gap-3">
              <div className="md:col-span-2">
                <label className="text-[11px] text-slate-400 block mb-1">Nombre / Razón Social *</label>
                <input className="input-solar text-xs" placeholder="Ej. Fundo San José / Juan Pérez" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div>
                <label className="text-[11px] text-slate-400 block mb-1">Documento</label>
                <select className="input-solar text-xs" value={form.docType} onChange={(e) => setForm({ ...form, docType: e.target.value as ClientRecord['docType'] })}>
                  <option value="DNI">DNI</option>
                  <option value="RUC">RUC (Empresa)</option>
                  <option value="CE">CE</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] text-slate-400 block mb-1">N° DNI / RUC</label>
                <input className="input-solar text-xs" placeholder="10... / 20..." value={form.docNumber} onChange={(e) => setForm({ ...form, docNumber: e.target.value })} />
              </div>
            </div>

            <div className="grid md:grid-cols-3 gap-3">
              <input className="input-solar text-xs" placeholder="WhatsApp / Teléfono" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              <input className="input-solar text-xs" placeholder="Dirección / Referencia" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
              <select className="input-solar text-xs" defaultValue="0" onChange={(e) => handleLocationChange(e.target.value)}>
                {PERU_LOCATIONS.map((loc, idx) => (
                  <option key={`${loc.department}-${loc.district}`} value={idx}>
                    {loc.district}, {loc.province} ({loc.department}) · HSP {loc.hspAnnual}
                  </option>
                ))}
              </select>
            </div>

            <input
              className="input-solar text-xs"
              placeholder="Enlace Google Maps (se llena solo con GPS o pégalo aquí para llegar en ruta)"
              value={form.mapsUrl}
              onChange={(e) => setForm({ ...form, mapsUrl: e.target.value })}
            />
          </div>

          {/* TECHNICAL VISIT SECTION (Only when SUMINISTRO_INSTALACION) */}
          {scope === 'SUMINISTRO_INSTALACION' && (
            <div className="space-y-4 pt-4 border-t border-slate-800">
              <p className="text-xs font-bold uppercase tracking-wider text-sky-400">Ficha Técnica de Visita en Campo</p>

              {/* System Type */}
              <div className="grid grid-cols-3 gap-2.5">
                {(
                  [
                    { id: 'HYBRID', label: 'Híbrido (Sin retorno)', icon: Sun },
                    { id: 'OFF_GRID', label: 'Aislado (Off-Grid)', icon: BatteryCharging },
                    { id: 'PUMPING', label: 'Bombeo Solar', icon: Droplets },
                  ] as const
                ).map((s) => {
                  const Icon = s.icon;
                  const active = visit.systemType === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setVisit((prev) => ({ ...prev, systemType: s.id as SystemType }))}
                      className={`rounded-xl p-3 border text-left text-xs font-bold flex items-center gap-2 ${
                        active ? 'bg-[#2563FF]/20 border-sky-400 text-white' : 'bg-slate-900 border-slate-800 text-slate-400'
                      }`}
                    >
                      <Icon className={`h-4 w-4 ${active ? 'text-[#A3FF12]' : 'text-slate-500'}`} />
                      {s.label}
                    </button>
                  );
                })}
              </div>

              {visit.systemType === 'HYBRID' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <select
                        className="rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-sky-300"
                        value={tariffCode}
                        onChange={(e) => {
                          const code = e.target.value as PeruTariffCode;
                          setTariffCode(code);
                          setVisit((p) => ({ ...p, tariffPenKwh: PERU_TARIFFS[code].energyOffPeakPenKwh }));
                        }}
                      >
                        {Object.values(PERU_TARIFFS).map((t) => (
                          <option key={t.code} value={t.code}>{t.label}</option>
                        ))}
                      </select>
                      <select
                        className="rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-200"
                        value={visit.hybridPriority}
                        onChange={(e) => setVisit((p) => ({ ...p, hybridPriority: e.target.value as HybridPriority }))}
                      >
                        <option value="SOLAR_BATTERY_THEN_GRID">Día Paneles → Noche Baterías → Red</option>
                        <option value="DAY_SOLAR_NIGHT_GRID_BACKUP">Día Paneles → Noche Red + Respaldo Baterías</option>
                      </select>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowReceiptParser((v) => !v)}
                      className="rounded-lg bg-sky-500/15 border border-sky-500/40 px-3 py-1.5 text-xs font-semibold text-sky-300"
                    >
                      ⚡ Leer Recibo (ENSA / ENOSA / Luz del Sur)
                    </button>
                  </div>

                  {showReceiptParser && (
                    <div className="rounded-xl bg-slate-900/90 border border-sky-500/30 p-3 space-y-2">
                      <textarea
                        rows={2}
                        className="input-solar text-xs"
                        placeholder="Pega aquí el texto del recibo eléctrico (ej. ENSA BT5B 483 kWh S/ 421.90)..."
                        value={receiptRawText}
                        onChange={(e) => setReceiptRawText(e.target.value)}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const parsed = parsePeruvianReceiptText(receiptRawText);
                          setVisit((prev) => ({
                            ...prev,
                            distributor: parsed.distributor ?? prev.distributor,
                            avgMonthlyBillPen: parsed.totalBillPen ?? prev.avgMonthlyBillPen,
                            monthlyKwh: parsed.monthlyKwh
                              ? [parsed.monthlyKwh, parsed.monthlyKwh, parsed.monthlyKwh, parsed.monthlyKwh, parsed.monthlyKwh, parsed.monthlyKwh]
                              : prev.monthlyKwh,
                          }));
                          if (parsed.tariffCode) setTariffCode(parsed.tariffCode);
                          setShowReceiptParser(false);
                        }}
                        className="btn-solar-lime text-xs py-1.5"
                      >
                        Aplicar Datos del Recibo
                      </button>
                    </div>
                  )}

                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    <div>
                      <label className="text-[10px] text-slate-400 block mb-1">Recibo Promedio (S/ mes)</label>
                      <input type="number" className="input-solar text-xs font-bold text-sky-300" value={visit.avgMonthlyBillPen} onChange={(e) => setVisit((p) => ({ ...p, avgMonthlyBillPen: Number(e.target.value) }))} />
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-400 block mb-1">Consumo Prom. (kWh/mes)</label>
                      <input
                        type="number"
                        className="input-solar text-xs"
                        value={Math.round(visit.monthlyKwh.reduce((a, b) => a + b, 0) / Math.max(visit.monthlyKwh.length, 1))}
                        onChange={(e) => {
                          const k = Number(e.target.value);
                          setVisit((p) => ({ ...p, monthlyKwh: [k, k, k, k, k, k] }));
                        }}
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-400 block mb-1">HSP Diseño</label>
                      <input type="number" step="0.05" className="input-solar text-xs font-bold text-amber-300" value={visit.hsp} onChange={(e) => setVisit((p) => ({ ...p, hsp: Number(e.target.value) }))} />
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-400 block mb-1">Suministro</label>
                      <select className="input-solar text-xs" value={visit.gridVoltage} onChange={(e) => setVisit((p) => ({ ...p, gridVoltage: e.target.value as OfflineVisit['gridVoltage'] }))}>
                        <option value="220V_MONO">220V Monofásico</option>
                        <option value="220V_TRI">220V Trifásico</option>
                        <option value="380V_TRI">380V Trifásico</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}

              {visit.systemType === 'OFF_GRID' && (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <div>
                    <label className="text-[10px] text-slate-400 block mb-1">Batería</label>
                    <select className="input-solar text-xs" value={visit.batteryChem} onChange={(e) => setVisit((p) => ({ ...p, batteryChem: e.target.value as OfflineVisit['batteryChem'] }))}>
                      <option value="LIFEPO4">Litio LiFePO4</option>
                      <option value="GEL">GEL</option>
                      <option value="AGM">AGM</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-400 block mb-1">Voltaje Banco</label>
                    <select className="input-solar text-xs" value={visit.systemVoltage} onChange={(e) => setVisit((p) => ({ ...p, systemVoltage: Number(e.target.value) as 12 | 24 | 48 }))}>
                      <option value={12}>12V</option>
                      <option value={24}>24V</option>
                      <option value={48}>48V</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-400 block mb-1">Días Autonomía</label>
                    <input type="number" step="0.5" className="input-solar text-xs" value={visit.autonomyDays} onChange={(e) => setVisit((p) => ({ ...p, autonomyDays: Number(e.target.value) }))} />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-400 block mb-1">HSP Peor Mes</label>
                    <input type="number" step="0.05" className="input-solar text-xs text-amber-300 font-bold" value={visit.hsp} onChange={(e) => setVisit((p) => ({ ...p, hsp: Number(e.target.value) }))} />
                  </div>
                </div>
              )}

              {visit.systemType === 'PUMPING' && (
                <div className="space-y-3">
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setVisit((p) => ({ ...p, pumpingMode: 'HYDRAULIC' }))} className={`rounded-lg px-3 py-1.5 text-xs font-bold ${visit.pumpingMode === 'HYDRAULIC' ? 'bg-[#2563FF] text-white' : 'bg-slate-800 text-slate-400'}`}>
                      Por Caudal y Altura (TDH)
                    </button>
                    <button type="button" onClick={() => setVisit((p) => ({ ...p, pumpingMode: 'EXISTING_PUMP' }))} className={`rounded-lg px-3 py-1.5 text-xs font-bold ${visit.pumpingMode === 'EXISTING_PUMP' ? 'bg-[#2563FF] text-white' : 'bg-slate-800 text-slate-400'}`}>
                      Bomba Existente (HP)
                    </button>
                  </div>
                  {visit.pumpingMode === 'HYDRAULIC' ? (
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                      <div>
                        <label className="text-[10px] text-slate-400 block mb-1">Caudal (m³/día)</label>
                        <input type="number" className="input-solar text-xs" value={visit.dailyVolumeM3} onChange={(e) => setVisit((p) => ({ ...p, dailyVolumeM3: Number(e.target.value) }))} />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-400 block mb-1">Nivel Dinámico (m)</label>
                        <input type="number" className="input-solar text-xs" value={visit.dynamicLevelM} onChange={(e) => setVisit((p) => ({ ...p, dynamicLevelM: Number(e.target.value) }))} />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-400 block mb-1">Altura Descarga (m)</label>
                        <input type="number" className="input-solar text-xs" value={visit.dischargeHeightM} onChange={(e) => setVisit((p) => ({ ...p, dischargeHeightM: Number(e.target.value) }))} />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-400 block mb-1">Tubería (m)</label>
                        <input type="number" className="input-solar text-xs" value={visit.pipeLengthM} onChange={(e) => setVisit((p) => ({ ...p, pipeLengthM: Number(e.target.value) }))} />
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-[10px] text-slate-400 block mb-1">Potencia Bomba (HP)</label>
                        <input type="number" step="0.5" className="input-solar text-xs" value={visit.existingPumpHp} onChange={(e) => setVisit((p) => ({ ...p, existingPumpHp: Number(e.target.value) }))} />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-400 block mb-1">Voltaje Motor</label>
                        <select className="input-solar text-xs" value={visit.existingPumpVoltage} onChange={(e) => setVisit((p) => ({ ...p, existingPumpVoltage: e.target.value as OfflineVisit['existingPumpVoltage'] }))}>
                          <option value="220V_MONO">220V Monofásico</option>
                          <option value="220V_TRI">220V Trifásico</option>
                          <option value="380V_TRI">380V Trifásico</option>
                        </select>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Quick Load Table for Hybrid/Off-Grid */}
              {visit.systemType !== 'PUMPING' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-300">Cuadro de Cargas (opcional si tienes recibo)</span>
                    <select
                      className="rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1 text-xs text-sky-300"
                      defaultValue=""
                      onChange={(e) => {
                        if (e.target.value !== '') {
                          const p = LOAD_PRESETS[Number(e.target.value)];
                          if (p) {
                            const item: LoadItem = { id: `l-${Date.now()}`, name: p.name, qty: 1, watts: p.watts, hoursDay: p.hoursDay, hoursNight: p.hoursNight, surgeFactor: p.surgeFactor, critical: p.critical };
                            setVisit((prev) => ({ ...prev, loads: [...prev.loads, item] }));
                          }
                          e.target.value = '';
                        }
                      }}
                    >
                      <option value="">+ Agregar equipo...</option>
                      {LOAD_PRESETS.map((p, idx) => (
                        <option key={p.name} value={idx}>{p.name} ({p.watts}W)</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    {visit.loads.map((l) => (
                      <div key={l.id} className="grid grid-cols-12 gap-1.5 items-center bg-slate-900/70 p-2 rounded-xl text-xs">
                        <span className="col-span-5 truncate text-white">{l.name}</span>
                        <input type="number" min="1" className="col-span-2 input-solar text-xs py-1" value={l.qty} onChange={(e) => setVisit((p) => ({ ...p, loads: p.loads.map((x) => (x.id === l.id ? { ...x, qty: Number(e.target.value) } : x)) }))} />
                        <span className="col-span-2 text-slate-400 text-right">{l.watts}W</span>
                        <span className="col-span-2 text-slate-400 text-right">{l.hoursDay}d/{l.hoursNight}n</span>
                        <button type="button" onClick={() => setVisit((p) => ({ ...p, loads: p.loads.filter((x) => x.id !== l.id) }))} className="col-span-1 text-slate-500 hover:text-red-400 flex justify-end">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Satellite Roof Viewer + Photos */}
              <SatelliteRoofViewer
                latitude={form.latitude}
                longitude={form.longitude}
                locationLabel={`${form.district}, ${form.department}`}
                onAreaCalculated={(areaM2) => setVisit((p) => ({ ...p, availableAreaM2: areaM2 }))}
              />

              <div className="flex flex-wrap gap-2">
                {(['TECHO', 'TABLERO', 'RECIBO', 'POZO'] as const).map((kind) => (
                  <label key={kind} className="cursor-pointer rounded-xl bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-xs text-slate-200 inline-flex items-center gap-1.5">
                    <Camera className="h-3.5 w-3.5 text-amber-400" /> Foto {kind}
                    <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => handlePhotoUpload(e, kind)} />
                  </label>
                ))}
                {photos.length > 0 && <span className="text-xs text-emerald-300 self-center">{photos.length} foto(s) adjuntas</span>}
              </div>
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-slate-800">
            <button type="button" onClick={() => setShowForm(false)} className="rounded-xl bg-slate-800 px-4 py-2 text-xs text-slate-300">
              Cancelar
            </button>
            <button type="button" onClick={() => saveUnifiedClient(false)} className="btn-solar-blue text-xs">
              Guardar Cliente
            </button>
            <button type="button" onClick={() => saveUnifiedClient(true)} className="btn-solar-lime text-xs">
              {scope === 'SUMINISTRO_INSTALACION' ? 'Guardar y Abrir Dimensionador →' : 'Guardar e Ir a Carrito Equipos →'}
            </button>
          </div>
        </div>
      )}

      {/* SELECTED CLIENT FULL DOSSIER (Technical Data + Direct Sizer + Delete) */}
      {selectedClient && !showForm && (
        <section className="solar-card p-5 space-y-4 border-[#A3FF12]/45">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-sky-300">
                  {selectedClient.docType} {selectedClient.docNumber || 'S/N'}
                </span>
                <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
                  {selectedVisit ? `Proyecto ${selectedVisit.systemType}` : 'Solo Suministro'}
                </span>
              </div>
              <h2 className="font-display text-xl font-extrabold text-white mt-1">{selectedClient.name}</h2>
              <p className="text-xs text-slate-400">
                {selectedClient.address ? `${selectedClient.address} · ` : ''}{selectedClient.district}, {selectedClient.department}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {selectedClient.mapsUrl && (
                <a href={selectedClient.mapsUrl} target="_blank" rel="noreferrer" className="rounded-xl bg-sky-500/20 border border-sky-500/40 px-3 py-2 text-xs font-bold text-sky-200 inline-flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5" /> Google Maps <ExternalLink className="h-3 w-3" />
                </a>
              )}
              {selectedVisit ? (
                <button type="button" onClick={() => router.push(`/dimensionador?visit=${encodeURIComponent(selectedVisit.id)}`)} className="btn-solar-lime text-xs">
                  <Calculator className="h-4 w-4" /> Abrir su Dimensionador
                </button>
              ) : (
                <button type="button" onClick={() => router.push('/cotizaciones')} className="btn-solar-lime text-xs">
                  <ShoppingCart className="h-4 w-4" /> Cotizar Solo Equipos
                </button>
              )}
              <button type="button" onClick={() => editClient(selectedClient)} className="rounded-xl bg-slate-800 hover:bg-slate-700 px-3 py-2 text-xs text-white inline-flex items-center gap-1">
                <Edit3 className="h-3.5 w-3.5" /> Editar
              </button>
              <button type="button" onClick={() => deleteClient(selectedClient)} className="rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 px-3 py-2 text-xs font-semibold text-red-300 inline-flex items-center gap-1">
                <Trash2 className="h-3.5 w-3.5" /> Eliminar
              </button>
            </div>
          </div>

          {selectedVisit && (
            <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5 pt-3 border-t border-slate-800 text-xs">
              <div className="rounded-xl bg-slate-900/80 p-3">
                <p className="text-[10px] text-slate-400">Sistema</p>
                <p className="font-bold text-white mt-0.5">{selectedVisit.systemType}</p>
              </div>
              <div className="rounded-xl bg-slate-900/80 p-3">
                <p className="text-[10px] text-slate-400">HSP / Altitud</p>
                <p className="font-bold text-amber-300 mt-0.5">{selectedVisit.hsp} h · {selectedVisit.altitudeM} m</p>
              </div>
              <div className="rounded-xl bg-slate-900/80 p-3">
                <p className="text-[10px] text-slate-400">Recibo / Consumo</p>
                <p className="font-bold text-sky-300 mt-0.5">
                  S/ {selectedVisit.avgMonthlyBillPen} ({Math.round(selectedVisit.monthlyKwh.reduce((a, b) => a + b, 0) / Math.max(selectedVisit.monthlyKwh.length, 1))} kWh)
                </p>
              </div>
              <div className="rounded-xl bg-slate-900/80 p-3">
                <p className="text-[10px] text-slate-400">Techo / Área</p>
                <p className="font-bold text-white mt-0.5">{selectedVisit.roofType} · {selectedVisit.availableAreaM2} m²</p>
              </div>
              <div className="rounded-xl bg-slate-900/80 p-3">
                <p className="text-[10px] text-slate-400">Suministro</p>
                <p className="font-bold text-white mt-0.5">{selectedVisit.gridVoltage.replace('_', ' ')}</p>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Search */}
      <div className="flex items-center gap-2 rounded-xl bg-[#151F38] border border-slate-800 px-3.5 py-2.5">
        <Search className="h-4 w-4 text-slate-400" />
        <input
          className="w-full bg-transparent text-xs text-white outline-none"
          placeholder="Buscar cliente por nombre, DNI/RUC, teléfono o distrito..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {/* Clients List */}
      {filtered.length === 0 ? (
        <div className="solar-card p-8 text-center space-y-2">
          <Users className="h-8 w-8 text-slate-600 mx-auto" />
          <p className="text-sm text-slate-300 font-semibold">Sin clientes registrados aún</p>
          <p className="text-xs text-slate-500">Haz clic en &ldquo;+ Nuevo Cliente&rdquo; para elegir Solo Suministro o Suministro e Instalación.</p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {filtered.map((c) => {
            const v = findClientVisit(c);
            const active = selectedClientId === c.id;
            return (
              <div
                key={c.id}
                onClick={() => setSelectedClientId(c.id)}
                className={`cursor-pointer solar-card p-4 space-y-3 border-2 transition ${
                  active ? 'border-[#A3FF12] bg-[#15223D]' : 'border-transparent hover:border-sky-500/40'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-sky-300">
                        {c.docType} {c.docNumber || 'S/N'}
                      </span>
                      <span className="text-[10px] font-semibold text-emerald-300">
                        {v ? `${v.systemType} · HSP ${v.hsp}` : 'Solo Suministro'}
                      </span>
                    </div>
                    <p className="font-display text-base font-bold text-white truncate mt-1">{c.name}</p>
                    <p className="text-xs text-slate-400 truncate">{c.district}, {c.department}</p>
                  </div>
                  <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                    <button type="button" onClick={() => editClient(c)} className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800" title="Editar">
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" onClick={() => deleteClient(c)} className="p-1.5 rounded-lg text-slate-400 hover:text-red-400 hover:bg-red-500/10" title="Eliminar cliente">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800/80 text-xs" onClick={(e) => e.stopPropagation()}>
                  {c.phone && (
                    <a href={`https://wa.me/51${c.phone.replace(/\D/g, '')}`} target="_blank" rel="noreferrer" className="rounded-lg bg-emerald-500/15 text-emerald-300 px-2.5 py-1 inline-flex items-center gap-1">
                      <Phone className="h-3 w-3" /> {c.phone}
                    </a>
                  )}
                  {c.mapsUrl && (
                    <a href={c.mapsUrl} target="_blank" rel="noreferrer" className="rounded-lg bg-sky-500/15 text-sky-300 px-2.5 py-1 inline-flex items-center gap-1 font-semibold">
                      <MapPin className="h-3 w-3" /> Maps
                    </a>
                  )}
                  {v && (
                    <button
                      type="button"
                      onClick={() => router.push(`/dimensionador?visit=${encodeURIComponent(v.id)}`)}
                      className="ml-auto rounded-lg bg-[#2563FF] text-white px-2.5 py-1 font-semibold hover:bg-blue-500"
                    >
                      Dimensionador →
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function ClientesPage() {
  return (
    <Suspense fallback={<div className="solar-card p-6 text-sm text-slate-400">Cargando clientes...</div>}>
      <ClientesContent />
    </Suspense>
  );
}
