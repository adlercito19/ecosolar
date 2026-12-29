'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  MapPin,
  Navigation,
  Plus,
  Trash2,
  Camera,
  Save,
  Zap,
  Droplets,
  BatteryCharging,
  Sun,
  CheckCircle2,
} from 'lucide-react';
import {
  offlineDb,
  type HybridPriority,
  type LoadItem,
  type OfflineVisit,
  type SystemType,
  type VisitPhoto,
} from '@/lib/offline/db';
import { findNearestLocation, LOAD_PRESETS, PERU_LOCATIONS } from '@/lib/solar/peruLocations';
import { parsePeruvianReceiptText, PERU_TARIFFS, type PeruTariffCode } from '@/lib/solar/peruTariffs';
import { SatelliteRoofViewer } from '@/components/solar/SatelliteRoofViewer';

function createInitialVisit(): OfflineVisit {
  const loc = PERU_LOCATIONS[0]; // Pimentel, Lambayeque
  return {
    id: `vis-${Date.now()}`,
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
      { id: 'l-3', name: 'Televisor Smart 50"', qty: 1, watts: 110, hoursDay: 2, hoursNight: 4, surgeFactor: 1, critical: true },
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
    status: 'BORRADOR',
    synced: false,
    updatedAt: new Date().toISOString(),
  };
}

export default function VisitasPage() {
  const router = useRouter();
  const [visit, setVisit] = useState<OfflineVisit>(createInitialVisit);
  const [savedVisits, setSavedVisits] = useState<OfflineVisit[]>([]);
  const [photos, setPhotos] = useState<VisitPhoto[]>([]);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [tariffCode, setTariffCode] = useState<PeruTariffCode>('BT5B');
  const [showReceiptParser, setShowReceiptParser] = useState(false);
  const [receiptRawText, setReceiptRawText] = useState('');

  useEffect(() => {
    offlineDb.visits.orderBy('updatedAt').reverse().toArray().then(setSavedVisits);
  }, []);

  function update<K extends keyof OfflineVisit>(key: K, value: OfflineVisit[K]) {
    setVisit((prev) => ({ ...prev, [key]: value, updatedAt: new Date().toISOString() }));
  }

  function handleLocationSelect(idxStr: string) {
    const loc = PERU_LOCATIONS[Number(idxStr)];
    if (!loc) return;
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

  function captureGps() {
    if (!('geolocation' in navigator)) {
      alert('Tu dispositivo no soporta GPS en el navegador.');
      return;
    }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude, altitude } = pos.coords;
        const nearest = findNearestLocation(latitude, longitude);
        setVisit((prev) => ({
          ...prev,
          latitude: Math.round(latitude * 10000) / 10000,
          longitude: Math.round(longitude * 10000) / 10000,
          altitudeM: altitude ? Math.round(altitude) : nearest.altitudeM,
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
        alert('No se pudo obtener GPS. Selecciona la ubicación manualmente.');
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  }

  function addLoadFromPreset(presetIdx: number) {
    const p = LOAD_PRESETS[presetIdx];
    if (!p) return;
    const item: LoadItem = {
      id: `l-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: p.name,
      qty: 1,
      watts: p.watts,
      hoursDay: p.hoursDay,
      hoursNight: p.hoursNight,
      surgeFactor: p.surgeFactor,
      critical: p.critical,
    };
    update('loads', [...visit.loads, item]);
  }

  function updateLoad(id: string, patch: Partial<LoadItem>) {
    update(
      'loads',
      visit.loads.map((l) => (l.id === id ? { ...l, ...patch } : l)),
    );
  }

  function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>, kind: VisitPhoto['kind']) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const photo: VisitPhoto = {
        id: `ph-${Date.now()}`,
        visitId: visit.id,
        kind,
        dataUrl: String(reader.result),
        caption: `${kind} · ${file.name}`,
        takenAt: new Date().toISOString(),
        synced: false,
      };
      setPhotos((prev) => [...prev, photo]);
    };
    reader.readAsDataURL(file);
  }

  async function saveVisit(goToSizer: boolean) {
    const toSave: OfflineVisit = {
      ...visit,
      clientName: visit.clientName.trim() || 'Cliente Visita Campo',
      status: 'COMPLETA',
      updatedAt: new Date().toISOString(),
    };
    await offlineDb.visits.put(toSave);
    if (photos.length > 0) {
      await offlineDb.photos.bulkPut(photos.map((p) => ({ ...p, visitId: toSave.id })));
    }
    const all = await offlineDb.visits.orderBy('updatedAt').reverse().toArray();
    setSavedVisits(all);
    setSavedMsg('Guardado en modo offline correctamente.');
    setTimeout(() => setSavedMsg(''), 3000);
    if (goToSizer) {
      router.push(`/dimensionador?visit=${encodeURIComponent(toSave.id)}`);
    }
  }

  const totalDayKwh = visit.loads.reduce((acc, l) => acc + (l.qty * l.watts * (l.hoursDay + l.hoursNight)) / 1000, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-white">Visita Técnica en Campo (Offline)</h1>
          <p className="text-xs text-slate-400">
            Todos los datos, fotos y coordenadas GPS se guardan en tu dispositivo aunque no tengas señal móvil.
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => saveVisit(false)} className="btn-solar-blue text-xs">
            <Save className="h-4 w-4" /> Guardar Borrador
          </button>
          <button type="button" onClick={() => saveVisit(true)} className="btn-solar-lime text-xs">
            <Zap className="h-4 w-4" /> Guardar y Dimensionar
          </button>
        </div>
      </div>

      {savedMsg && (
        <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-4 py-2.5 text-xs text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4" /> {savedMsg}
        </div>
      )}

      {/* 1. Tipo de Sistema */}
      <section className="solar-card p-5 space-y-4">
        <h2 className="font-display text-sm font-bold text-white uppercase tracking-wider">1. Tipo de Sistema Fotovoltaico</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {(
            [
              { id: 'HYBRID', label: 'Híbrido (Sin retorno a red)', desc: 'Paneles + Baterías + Red (Inyección Cero)', icon: Sun },
              { id: 'OFF_GRID', label: 'Aislado (Off-Grid Rural)', desc: '100% independiente con banco de baterías', icon: BatteryCharging },
              { id: 'PUMPING', label: 'Bombeo Solar', desc: 'Caudal/TDH o bomba existente + variador MPPT', icon: Droplets },
            ] as const
          ).map((opt) => {
            const Icon = opt.icon;
            const active = visit.systemType === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => update('systemType', opt.id as SystemType)}
                className={`text-left rounded-2xl p-4 border transition ${
                  active
                    ? 'bg-[#2563FF]/15 border-[#38BDF8] shadow-lg shadow-sky-500/10'
                    : 'bg-slate-900/70 border-slate-800 hover:border-slate-700'
                }`}
              >
                <Icon className={`h-5 w-5 mb-2 ${active ? 'text-[#A3FF12]' : 'text-slate-400'}`} />
                <p className="font-display text-sm font-bold text-white">{opt.label}</p>
                <p className="text-[11px] text-slate-400 mt-0.5">{opt.desc}</p>
              </button>
            );
          })}
        </div>

        {visit.systemType === 'HYBRID' && (
          <div className="rounded-xl bg-slate-900/80 p-3.5 border border-slate-800 space-y-2">
            <p className="text-xs font-semibold text-sky-300">Prioridad de operación del sistema híbrido:</p>
            <div className="grid md:grid-cols-2 gap-2.5">
              {(
                [
                  {
                    id: 'SOLAR_BATTERY_THEN_GRID',
                    title: 'Día Paneles → Noche Baterías → Al final Red',
                    desc: 'Máximo ahorro mensual. La red pública entra solo cuando se agota la batería.',
                  },
                  {
                    id: 'DAY_SOLAR_NIGHT_GRID_BACKUP',
                    title: 'Día Paneles → Noche Red + Respaldo Baterías',
                    desc: 'Baterías reservadas para cortes de luz (UPS <10ms) y respaldo crítico.',
                  },
                ] as const
              ).map((mode) => (
                <label
                  key={mode.id}
                  className={`cursor-pointer rounded-xl p-3 border text-xs ${
                    visit.hybridPriority === mode.id
                      ? 'border-[#A3FF12]/60 bg-[#A3FF12]/10 text-white'
                      : 'border-slate-800 bg-[#0F172A] text-slate-300'
                  }`}
                >
                  <input
                    type="radio"
                    name="hybridPriority"
                    className="sr-only"
                    checked={visit.hybridPriority === mode.id}
                    onChange={() => update('hybridPriority', mode.id as HybridPriority)}
                  />
                  <p className="font-bold">{mode.title}</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">{mode.desc}</p>
                </label>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 2. Cliente y Ubicación GPS / HSP Perú */}
      <section className="solar-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-sm font-bold text-white uppercase tracking-wider">2. Cliente y Ubicación (HSP Perú Offline)</h2>
          <button
            type="button"
            onClick={captureGps}
            disabled={gpsLoading}
            className="rounded-xl bg-sky-500/15 border border-sky-500/40 px-3 py-1.5 text-xs font-semibold text-sky-300 hover:bg-sky-500/25 inline-flex items-center gap-1.5"
          >
            <Navigation className="h-3.5 w-3.5" />
            {gpsLoading ? 'Obteniendo GPS...' : 'Usar mi GPS para HSP'}
          </button>
        </div>

        <div className="grid md:grid-cols-3 gap-3">
          <div>
            <label className="text-xs text-slate-400 mb-1 block">Nombre / Razón Social</label>
            <input
              className="input-solar text-sm"
              placeholder="Ej. Fundo San José / Juan Pérez"
              value={visit.clientName}
              onChange={(e) => update('clientName', e.target.value)}
            />
          </div>
          <div>
            <label className="text-xs text-slate-400 mb-1 block">WhatsApp / Teléfono</label>
            <input
              className="input-solar text-sm"
              placeholder="987 654 321"
              value={visit.clientPhone}
              onChange={(e) => update('clientPhone', e.target.value)}
            />
          </div>
          <div>
            <label className="text-xs text-slate-400 mb-1 block">DNI / RUC</label>
            <input
              className="input-solar text-sm"
              placeholder="10... / 20..."
              value={visit.clientDoc}
              onChange={(e) => update('clientDoc', e.target.value)}
            />
          </div>
        </div>

        <div className="grid md:grid-cols-4 gap-3">
          <div className="md:col-span-2">
            <label className="text-xs text-slate-400 mb-1 block">Región / Provincia / Distrito (Perú)</label>
            <select
              className="input-solar text-sm"
              onChange={(e) => handleLocationSelect(e.target.value)}
              defaultValue="0"
            >
              {PERU_LOCATIONS.map((loc, idx) => (
                <option key={`${loc.department}-${loc.district}`} value={idx}>
                  {loc.department} — {loc.province} / {loc.district} (HSP {loc.hspAnnual} · {loc.altitudeM} msnm)
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs text-slate-400 mb-1 block">HSP Diseño (h/día)</label>
            <input
              type="number"
              step="0.05"
              className="input-solar text-sm font-bold text-amber-300"
              value={visit.hsp}
              onChange={(e) => update('hsp', Number(e.target.value))}
            />
          </div>
          <div>
            <label className="text-xs text-slate-400 mb-1 block">Altitud (m s. n. m.)</label>
            <input
              type="number"
              className="input-solar text-sm"
              value={visit.altitudeM}
              onChange={(e) => update('altitudeM', Number(e.target.value))}
            />
          </div>
        </div>
        {visit.latitude && visit.longitude && (
          <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 text-sky-400" />
            Coordenadas: {visit.latitude}, {visit.longitude} · Distribuidora: {visit.distributor}
          </p>
        )}
      </section>

      {/* 3. Consumo (Recibo + Cuadro de Cargas o Bombeo) */}
      {visit.systemType === 'PUMPING' ? (
        <section className="solar-card p-5 space-y-4">
          <h2 className="font-display text-sm font-bold text-white uppercase tracking-wider">3. Datos de Bombeo Solar</h2>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => update('pumpingMode', 'HYDRAULIC')}
              className={`rounded-xl px-4 py-2 text-xs font-bold ${
                visit.pumpingMode === 'HYDRAULIC' ? 'bg-[#2563FF] text-white' : 'bg-slate-800 text-slate-300'
              }`}
            >
              Calcular por Caudal y Altura (TDH)
            </button>
            <button
              type="button"
              onClick={() => update('pumpingMode', 'EXISTING_PUMP')}
              className={`rounded-xl px-4 py-2 text-xs font-bold ${
                visit.pumpingMode === 'EXISTING_PUMP' ? 'bg-[#2563FF] text-white' : 'bg-slate-800 text-slate-300'
              }`}
            >
              Tengo Bomba Existente (HP / kW)
            </button>
          </div>

          {visit.pumpingMode === 'HYDRAULIC' ? (
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Caudal (m³/día)</label>
                <input type="number" className="input-solar text-sm" value={visit.dailyVolumeM3} onChange={(e) => update('dailyVolumeM3', Number(e.target.value))} />
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Nivel Dinámico (m)</label>
                <input type="number" className="input-solar text-sm" value={visit.dynamicLevelM} onChange={(e) => update('dynamicLevelM', Number(e.target.value))} />
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Altura Descarga (m)</label>
                <input type="number" className="input-solar text-sm" value={visit.dischargeHeightM} onChange={(e) => update('dischargeHeightM', Number(e.target.value))} />
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Long. Tubería (m)</label>
                <input type="number" className="input-solar text-sm" value={visit.pipeLengthM} onChange={(e) => update('pipeLengthM', Number(e.target.value))} />
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Diámetro (mm)</label>
                <input type="number" className="input-solar text-sm" value={visit.pipeDiameterMm} onChange={(e) => update('pipeDiameterMm', Number(e.target.value))} />
              </div>
            </div>
          ) : (
            <div className="grid md:grid-cols-3 gap-3">
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Potencia Bomba Existente (HP)</label>
                <input type="number" step="0.5" className="input-solar text-sm" value={visit.existingPumpHp} onChange={(e) => update('existingPumpHp', Number(e.target.value))} />
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Voltaje / Fases Motor</label>
                <select
                  className="input-solar text-sm"
                  value={visit.existingPumpVoltage}
                  onChange={(e) => update('existingPumpVoltage', e.target.value as OfflineVisit['existingPumpVoltage'])}
                >
                  <option value="220V_MONO">220V Monofásico</option>
                  <option value="220V_TRI">220V Trifásico</option>
                  <option value="380V_TRI">380V Trifásico</option>
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Altura Estimada TDH (m)</label>
                <input type="number" className="input-solar text-sm" value={visit.dynamicLevelM + visit.dischargeHeightM} onChange={(e) => update('dischargeHeightM', Number(e.target.value))} />
              </div>
            </div>
          )}
        </section>
      ) : (
        <section className="solar-card p-5 space-y-5">
          <h2 className="font-display text-sm font-bold text-white uppercase tracking-wider">3. Consumo Eléctrico (Recibo + Cuadro de Cargas)</h2>

          {visit.systemType === 'HYBRID' && (
            <div className="space-y-3 pb-4 border-b border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-slate-400">Tarifa Perú:</span>
                  <select
                    className="rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1 text-xs text-sky-300 font-semibold"
                    value={tariffCode}
                    onChange={(e) => {
                      const code = e.target.value as PeruTariffCode;
                      setTariffCode(code);
                      update('tariffPenKwh', PERU_TARIFFS[code].energyOffPeakPenKwh);
                    }}
                  >
                    {Object.values(PERU_TARIFFS).map((t) => (
                      <option key={t.code} value={t.code}>{t.label}</option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  onClick={() => setShowReceiptParser((v) => !v)}
                  className="rounded-lg bg-sky-500/15 border border-sky-500/40 px-3 py-1 text-xs font-semibold text-sky-300"
                >
                  {showReceiptParser ? 'Ocultar Lector de Recibo' : '⚡ Leer Recibo (ENSA / ENOSA / Luz del Sur)'}
                </button>
              </div>

              {showReceiptParser && (
                <div className="rounded-xl bg-slate-900/90 border border-sky-500/30 p-3 space-y-2">
                  <p className="text-[11px] text-slate-300">
                    Pega el texto copiado del recibo PDF/app (ej. &ldquo;ENSA BT5B Consumo 483 kWh TOTAL A PAGAR S/ 421.90&rdquo;):
                  </p>
                  <textarea
                    rows={2}
                    className="input-solar text-xs"
                    placeholder="Pega aquí el texto del recibo eléctrico..."
                    value={receiptRawText}
                    onChange={(e) => setReceiptRawText(e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const parsed = parsePeruvianReceiptText(receiptRawText);
                      if (parsed.distributor) update('distributor', parsed.distributor);
                      if (parsed.tariffCode) setTariffCode(parsed.tariffCode);
                      if (parsed.totalBillPen) update('avgMonthlyBillPen', parsed.totalBillPen);
                      if (parsed.monthlyKwh) {
                        const k = parsed.monthlyKwh;
                        update('monthlyKwh', [k, k, k, k, k, k]);
                      }
                      setSavedMsg(
                        `Recibo leído: ${parsed.distributor ?? 'Distribuidora'} · ${parsed.monthlyKwh ?? '—'} kWh · S/ ${parsed.totalBillPen ?? '—'}`,
                      );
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
                  <label className="text-xs text-slate-400 mb-1 block">Recibo Promedio (S/ mes)</label>
                  <input type="number" className="input-solar text-sm font-bold text-sky-300" value={visit.avgMonthlyBillPen} onChange={(e) => update('avgMonthlyBillPen', Number(e.target.value))} />
                </div>
                <div>
                  <label className="text-xs text-slate-400 mb-1 block">Tarifa (S/ kWh)</label>
                  <input type="number" step="0.01" className="input-solar text-sm" value={visit.tariffPenKwh} onChange={(e) => update('tariffPenKwh', Number(e.target.value))} />
                </div>
                <div>
                  <label className="text-xs text-slate-400 mb-1 block">Suministro Eléctrico</label>
                  <select className="input-solar text-sm" value={visit.gridVoltage} onChange={(e) => update('gridVoltage', e.target.value as OfflineVisit['gridVoltage'])}>
                    <option value="220V_MONO">220V Monofásico</option>
                    <option value="220V_TRI">220V Trifásico</option>
                    <option value="380V_TRI">380V Trifásico</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs text-slate-400 mb-1 block">Último mes (kWh)</label>
                  <input
                    type="number"
                    className="input-solar text-sm"
                    value={visit.monthlyKwh[visit.monthlyKwh.length - 1] ?? 450}
                    onChange={(e) => {
                      const next = [...visit.monthlyKwh];
                      next[next.length - 1] = Number(e.target.value);
                      update('monthlyKwh', next);
                    }}
                  />
                </div>
              </div>
            </div>
          )}

          {visit.systemType === 'OFF_GRID' && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pb-4 border-b border-slate-800">
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Tecnología Baterías</label>
                <select className="input-solar text-sm" value={visit.batteryChem} onChange={(e) => update('batteryChem', e.target.value as OfflineVisit['batteryChem'])}>
                  <option value="LIFEPO4">Litio LiFePO4 (DoD 85%)</option>
                  <option value="GEL">GEL Ciclo Profundo (DoD 50%)</option>
                  <option value="AGM">AGM (DoD 50%)</option>
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Voltaje Banco</label>
                <select className="input-solar text-sm" value={visit.systemVoltage} onChange={(e) => update('systemVoltage', Number(e.target.value) as 12 | 24 | 48)}>
                  <option value={12}>12 V</option>
                  <option value={24}>24 V</option>
                  <option value={48}>48 V (Recomendado)</option>
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Días de Autonomía</label>
                <input type="number" step="0.5" min="0.5" className="input-solar text-sm" value={visit.autonomyDays} onChange={(e) => update('autonomyDays', Number(e.target.value))} />
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Demanda Cargas</label>
                <div className="input-solar text-sm font-bold text-[#A3FF12]">{totalDayKwh.toFixed(2)} kWh/día</div>
              </div>
            </div>
          )}

          {/* Cuadro de Cargas */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-300">
                Cuadro de Cargas (horas día/noche + picos de arranque de motores)
              </p>
              <select
                className="rounded-xl bg-slate-900 border border-slate-700 px-3 py-1.5 text-xs text-sky-300"
                defaultValue=""
                onChange={(e) => {
                  if (e.target.value !== '') {
                    addLoadFromPreset(Number(e.target.value));
                    e.target.value = '';
                  }
                }}
              >
                <option value="">+ Agregar equipo típico...</option>
                {LOAD_PRESETS.map((p, idx) => (
                  <option key={p.name} value={idx}>
                    {p.name} ({p.watts}W · pico {p.surgeFactor}×)
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              {visit.loads.map((load) => (
                <div key={load.id} className="grid grid-cols-12 gap-2 items-center rounded-xl bg-slate-900/75 p-2.5 border border-slate-800">
                  <input
                    className="col-span-12 md:col-span-4 input-solar text-xs"
                    value={load.name}
                    onChange={(e) => updateLoad(load.id, { name: e.target.value })}
                  />
                  <div className="col-span-3 md:col-span-1">
                    <label className="text-[10px] text-slate-500 block">Cant</label>
                    <input type="number" min="1" className="input-solar text-xs" value={load.qty} onChange={(e) => updateLoad(load.id, { qty: Number(e.target.value) })} />
                  </div>
                  <div className="col-span-3 md:col-span-2">
                    <label className="text-[10px] text-slate-500 block">Watts (W)</label>
                    <input type="number" className="input-solar text-xs" value={load.watts} onChange={(e) => updateLoad(load.id, { watts: Number(e.target.value) })} />
                  </div>
                  <div className="col-span-3 md:col-span-1">
                    <label className="text-[10px] text-slate-500 block">h Día</label>
                    <input type="number" step="0.5" className="input-solar text-xs" value={load.hoursDay} onChange={(e) => updateLoad(load.id, { hoursDay: Number(e.target.value) })} />
                  </div>
                  <div className="col-span-3 md:col-span-1">
                    <label className="text-[10px] text-slate-500 block">h Noche</label>
                    <input type="number" step="0.5" className="input-solar text-xs" value={load.hoursNight} onChange={(e) => updateLoad(load.id, { hoursNight: Number(e.target.value) })} />
                  </div>
                  <div className="col-span-6 md:col-span-2">
                    <label className="text-[10px] text-slate-500 block">Pico Arranque (×)</label>
                    <input type="number" step="0.5" min="1" className="input-solar text-xs" value={load.surgeFactor} onChange={(e) => updateLoad(load.id, { surgeFactor: Number(e.target.value) })} />
                  </div>
                  <div className="col-span-6 md:col-span-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() => update('loads', visit.loads.filter((x) => x.id !== load.id))}
                      className="rounded-lg p-2 text-slate-400 hover:text-red-400 hover:bg-red-500/10"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={() =>
                update('loads', [
                  ...visit.loads,
                  { id: `l-${Date.now()}`, name: 'Nuevo equipo', qty: 1, watts: 200, hoursDay: 4, hoursNight: 2, surgeFactor: 1, critical: true },
                ])
              }
              className="text-xs font-semibold text-sky-400 hover:text-sky-300 inline-flex items-center gap-1"
            >
              <Plus className="h-3.5 w-3.5" /> Añadir equipo manual
            </button>
          </div>
        </section>
      )}

      {/* 4. Sitio, Metraje, Fotos y Notas */}
      <section className="solar-card p-5 space-y-4">
        <h2 className="font-display text-sm font-bold text-white uppercase tracking-wider">4. Sitio de Instalación, Metraje y Evidencias (Offline)</h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div>
            <label className="text-xs text-slate-400 mb-1 block">Tipo de Techo / Montaje</label>
            <select className="input-solar text-sm" value={visit.roofType} onChange={(e) => update('roofType', e.target.value as OfflineVisit['roofType'])}>
              <option value="LOSA">Losa de concreto</option>
              <option value="CALAMINA">Techo calamina / aluzinc</option>
              <option value="TEJA">Teja / inclinado</option>
              <option value="SUELO">Estructura en suelo</option>
            </select>
          </div>
          <div>
            <label className="text-xs text-slate-400 mb-1 block">Área útil disponible (m²)</label>
            <input type="number" className="input-solar text-sm" value={visit.availableAreaM2} onChange={(e) => update('availableAreaM2', Number(e.target.value))} />
          </div>
          <div>
            <label className="text-xs text-slate-400 mb-1 block">Distancia Paneles→Inversor (m)</label>
            <input type="number" className="input-solar text-sm" value={visit.distancePanelsToInverterM} onChange={(e) => update('distancePanelsToInverterM', Number(e.target.value))} />
          </div>
          <div>
            <label className="text-xs text-slate-400 mb-1 block">Traslado desde base (km)</label>
            <input type="number" className="input-solar text-sm" value={visit.distanceKmFromBase} onChange={(e) => update('distanceKmFromBase', Number(e.target.value))} />
          </div>
        </div>

        <SatelliteRoofViewer
          latitude={visit.latitude}
          longitude={visit.longitude}
          locationLabel={`${visit.district}, ${visit.department}`}
          onAreaCalculated={(areaM2, maxPanels) => {
            update('availableAreaM2', areaM2);
            setSavedMsg(`Área útil actualizada a ${areaM2} m² (caben hasta ${maxPanels} paneles 620W).`);
            setTimeout(() => setSavedMsg(''), 3000);
          }}
        />

        <div>
          <label className="text-xs text-slate-400 mb-1 block">Notas técnicas de campo (sombras, acceso, tablero existente)</label>
          <textarea
            rows={2}
            className="input-solar text-sm"
            placeholder="Ej. Techo libre de sombras mirando al norte, tablero trifásico a 10m..."
            value={visit.notes}
            onChange={(e) => update('notes', e.target.value)}
          />
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            {(['TECHO', 'TABLERO', 'RECIBO', 'POZO'] as const).map((kind) => (
              <label
                key={kind}
                className="cursor-pointer rounded-xl bg-slate-800 hover:bg-slate-700 px-3 py-2 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5"
              >
                <Camera className="h-3.5 w-3.5 text-amber-400" />
                Foto {kind}
                <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => handlePhotoUpload(e, kind)} />
              </label>
            ))}
          </div>
          {photos.length > 0 && (
            <div className="grid grid-cols-3 md:grid-cols-6 gap-2 pt-2">
              {photos.map((ph) => (
                <div key={ph.id} className="rounded-xl overflow-hidden border border-slate-700 bg-slate-900">
                  <img src={ph.dataUrl} alt={ph.caption} className="h-20 w-full object-cover" />
                  <p className="p-1 text-[10px] text-slate-400 truncate">{ph.kind}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Saved Visits List */}
      {savedVisits.length > 0 && (
        <section className="solar-card p-5 space-y-3">
          <h2 className="font-display text-sm font-bold text-white uppercase tracking-wider">Visitas Guardadas en este Dispositivo</h2>
          <div className="grid md:grid-cols-2 gap-3">
            {savedVisits.map((v) => (
              <div key={v.id} className="rounded-xl bg-slate-900/80 p-3.5 border border-slate-800 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-sm text-white truncate">{v.clientName}</p>
                  <p className="text-[11px] text-slate-400">
                    {v.systemType} · {v.district}, {v.department} · HSP {v.hsp}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => router.push(`/dimensionador?visit=${encodeURIComponent(v.id)}`)}
                  className="btn-solar-blue text-xs shrink-0"
                >
                  Dimensionar
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
