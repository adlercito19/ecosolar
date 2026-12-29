'use client';

import { useEffect, useState } from 'react';
import { ShieldCheck, Wrench, Plus, Calendar, Phone, CheckCircle2, Trash2, PackageCheck } from 'lucide-react';
import { offlineDb, type InstallationRecord, type SavedQuote } from '@/lib/offline/db';

function addDaysIso(baseIso: string, days: number): string {
  const d = new Date(baseIso);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function addYearsIso(baseIso: string, years: number): string {
  const d = new Date(baseIso);
  d.setFullYear(d.getFullYear() + years);
  return d.toISOString().slice(0, 10);
}

export default function GarantiasPage() {
  const [records, setRecords] = useState<InstallationRecord[]>([]);
  const [quotes, setQuotes] = useState<SavedQuote[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [notice, setNotice] = useState('');

  const today = new Date().toISOString().slice(0, 10);
  const [quoteCode, setQuoteCode] = useState('');
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [location, setLocation] = useState('Pimentel, Lambayeque');
  const [zone, setZone] = useState<InstallationRecord['zone']>('COSTA_NORTE');
  const [systemSummary, setSystemSummary] = useState('6× Paneles 620W + Inversor 6kW + Litio 5.12 kWh');
  const [installDate, setInstallDate] = useState(today);
  const [inverterSerial, setInverterSerial] = useState('');
  const [batterySerials, setBatterySerials] = useState('');
  const [panelBatchSerial, setPanelBatchSerial] = useState('');

  async function reload() {
    const [inst, q] = await Promise.all([
      offlineDb.installations.orderBy('nextMaintenanceDate').toArray(),
      offlineDb.quotes.orderBy('createdAt').reverse().toArray(),
    ]);
    setRecords(inst);
    setQuotes(q);
  }

  useEffect(() => {
    reload();
  }, []);

  function loadFromQuote(qId: string) {
    const q = quotes.find((x) => x.id === qId);
    if (!q) return;
    setQuoteCode(q.code);
    setClientName(q.clientName);
    setClientPhone(q.clientPhone ?? '');
    setLocation(q.clientLocation);
    setSystemSummary(
      q.summary.pvKwp > 0
        ? `${q.summary.panelCount}× Paneles ${q.summary.panelWatts}W (${q.summary.pvKwp} kWp) + ${q.summary.inverterLabel}`
        : `${q.items.length} equipos (${q.mode})`,
    );
  }

  async function saveInstallation(e: React.FormEvent) {
    e.preventDefault();
    if (!clientName.trim()) return;
    const cleaningIntervalDays = zone === 'COSTA_NORTE' ? 45 : zone === 'COSTA_CENTRO_SUR' ? 60 : 90;
    const rec: InstallationRecord = {
      id: `inst-${Date.now()}`,
      quoteCode: quoteCode || `OBRA-${Date.now().toString().slice(-4)}`,
      clientName: clientName.trim(),
      clientPhone: clientPhone.trim(),
      location: location.trim(),
      zone,
      systemSummary,
      installDate,
      receivedFromSupplier: true,
      inverterSerial: inverterSerial.trim() || 'Por registrar',
      batterySerials: batterySerials.trim() || 'N/A',
      panelBatchSerial: panelBatchSerial.trim() || 'Por registrar',
      warrantyPanelsUntil: addYearsIso(installDate, 12),
      warrantyInverterUntil: addYearsIso(installDate, 5),
      warrantyBatteryUntil: addYearsIso(installDate, 5),
      cleaningIntervalDays,
      nextMaintenanceDate: addDaysIso(installDate, cleaningIntervalDays),
      notes: '',
      status: 'INSTALADO_ACTIVO',
      updatedAt: new Date().toISOString(),
    };
    await offlineDb.installations.put(rec);
    setShowForm(false);
    setClientName('');
    setInverterSerial('');
    setBatterySerials('');
    setPanelBatchSerial('');
    setNotice(`Obra registrada con garantías activas y próxima limpieza programada cada ${cleaningIntervalDays} días.`);
    setTimeout(() => setNotice(''), 3500);
    await reload();
  }

  async function completeMaintenance(rec: InstallationRecord) {
    const nextDate = addDaysIso(today, rec.cleaningIntervalDays);
    await offlineDb.installations.update(rec.id, {
      nextMaintenanceDate: nextDate,
      updatedAt: new Date().toISOString(),
    });
    setNotice(`Mantenimiento marcado como completado. Próxima visita: ${nextDate}.`);
    setTimeout(() => setNotice(''), 3000);
    await reload();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-white">Obras, Números de Serie y Garantías</h1>
          <p className="text-xs text-slate-400">
            Trazabilidad completa: recepción de equipos, series de inversor/baterías, vencimiento de garantías y alertas de limpieza (45 días Costa Norte).
          </p>
        </div>
        <button type="button" onClick={() => setShowForm((v) => !v)} className="btn-solar-lime text-xs">
          <Plus className="h-4 w-4" /> Registrar Obra / Series
        </button>
      </div>

      {notice && (
        <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-4 py-2.5 text-xs text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4" /> {notice}
        </div>
      )}

      {showForm && (
        <form onSubmit={saveInstallation} className="solar-card p-5 space-y-4 border-[#A3FF12]/40">
          <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
            <PackageCheck className="h-4 w-4 text-[#A3FF12]" /> Alta de Obra y Números de Serie
          </h2>

          {quotes.length > 0 && (
            <div>
              <label className="text-[11px] text-slate-400 block mb-1">Importar desde Cotización Emitida (opcional)</label>
              <select className="input-solar text-xs" defaultValue="" onChange={(e) => loadFromQuote(e.target.value)}>
                <option value="">Seleccionar cotización...</option>
                {quotes.map((q) => (
                  <option key={q.id} value={q.id}>{q.code} — {q.clientName} (S/ {q.totalPen.toFixed(0)})</option>
                ))}
              </select>
            </div>
          )}

          <div className="grid md:grid-cols-4 gap-3">
            <input required className="input-solar text-xs" placeholder="Cliente *" value={clientName} onChange={(e) => setClientName(e.target.value)} />
            <input className="input-solar text-xs" placeholder="WhatsApp Cliente" value={clientPhone} onChange={(e) => setClientPhone(e.target.value)} />
            <input className="input-solar text-xs" placeholder="Ubicación" value={location} onChange={(e) => setLocation(e.target.value)} />
            <select className="input-solar text-xs" value={zone} onChange={(e) => setZone(e.target.value as InstallationRecord['zone'])}>
              <option value="COSTA_NORTE">Costa Norte (Limpieza c/45 días)</option>
              <option value="COSTA_CENTRO_SUR">Costa Centro/Sur (c/60 días)</option>
              <option value="SIERRA">Sierra (c/90 días)</option>
              <option value="SELVA">Selva (c/90 días)</option>
            </select>
          </div>

          <div className="grid md:grid-cols-4 gap-3">
            <div className="md:col-span-2">
              <label className="text-[10px] text-slate-400 block mb-1">Resumen del Sistema Instalado</label>
              <input className="input-solar text-xs" value={systemSummary} onChange={(e) => setSystemSummary(e.target.value)} />
            </div>
            <div>
              <label className="text-[10px] text-slate-400 block mb-1">Fecha de Instalación</label>
              <input type="date" className="input-solar text-xs" value={installDate} onChange={(e) => setInstallDate(e.target.value)} />
            </div>
            <div>
              <label className="text-[10px] text-slate-400 block mb-1">Código Cotización / Obra</label>
              <input className="input-solar text-xs" placeholder="COT-2026-0001" value={quoteCode} onChange={(e) => setQuoteCode(e.target.value)} />
            </div>
          </div>

          <div className="grid md:grid-cols-3 gap-3">
            <div>
              <label className="text-[10px] text-amber-300 block mb-1">N° Serie Inversor / Variador</label>
              <input className="input-solar text-xs" placeholder="Ej. GP6K-2026-88412" value={inverterSerial} onChange={(e) => setInverterSerial(e.target.value)} />
            </div>
            <div>
              <label className="text-[10px] text-emerald-300 block mb-1">N° Serie Baterías (separados por coma)</label>
              <input className="input-solar text-xs" placeholder="Ej. GPLB-48100-00192" value={batterySerials} onChange={(e) => setBatterySerials(e.target.value)} />
            </div>
            <div>
              <label className="text-[10px] text-sky-300 block mb-1">Lote / Series Paneles</label>
              <input className="input-solar text-xs" placeholder="Ej. OSDA620-LOTE24 (6 und)" value={panelBatchSerial} onChange={(e) => setPanelBatchSerial(e.target.value)} />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className="rounded-xl bg-slate-800 px-4 py-2 text-xs text-slate-300">Cancelar</button>
            <button type="submit" className="btn-solar-lime text-xs">Activar Garantías y Calendario</button>
          </div>
        </form>
      )}

      {records.length === 0 ? (
        <div className="solar-card p-8 text-center space-y-2">
          <ShieldCheck className="h-8 w-8 text-slate-600 mx-auto" />
          <p className="text-sm text-slate-300 font-semibold">Sin obras registradas todavía</p>
          <p className="text-xs text-slate-500">Registra los números de serie al instalar para controlar garantías y generar ingresos recurrentes por limpieza/mantenimiento.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {records.map((r) => {
            const overdue = r.nextMaintenanceDate <= today;
            const waText = encodeURIComponent(
              `Hola ${r.clientName}, te escribimos de Eco Solar Perú. Toca el mantenimiento y limpieza preventiva de tus paneles (${r.systemSummary}) para mantener al 100% tu generación. ¿Qué día te queda bien?`,
            );
            return (
              <div key={r.id} className="solar-card p-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-sky-400">{r.quoteCode}</span>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${overdue ? 'bg-red-500/20 text-red-300' : 'bg-emerald-500/15 text-emerald-300'}`}>
                        {overdue ? 'Mantenimiento Vencido' : `Próx. limpieza: ${r.nextMaintenanceDate}`}
                      </span>
                    </div>
                    <h3 className="font-display text-base font-bold text-white mt-1">{r.clientName}</h3>
                    <p className="text-xs text-slate-400">{r.location} · {r.systemSummary}</p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await offlineDb.installations.delete(r.id);
                      await reload();
                    }}
                    className="p-1.5 text-slate-500 hover:text-red-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid sm:grid-cols-3 gap-2 text-[11px] bg-slate-900/80 rounded-xl p-3 border border-slate-800">
                  <div>
                    <p className="text-slate-500">Serie Inversor</p>
                    <p className="font-mono text-amber-300 font-semibold">{r.inverterSerial}</p>
                    <p className="text-[10px] text-slate-500">Garantía hasta {r.warrantyInverterUntil}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Series Baterías</p>
                    <p className="font-mono text-emerald-300 font-semibold">{r.batterySerials}</p>
                    <p className="text-[10px] text-slate-500">Garantía hasta {r.warrantyBatteryUntil}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Lote Paneles</p>
                    <p className="font-mono text-sky-300 font-semibold">{r.panelBatchSerial}</p>
                    <p className="text-[10px] text-slate-500">Garantía prod. hasta {r.warrantyPanelsUntil}</p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => completeMaintenance(r)}
                    className="btn-solar-blue text-xs py-1.5"
                  >
                    <Wrench className="h-3.5 w-3.5" /> Marcar Limpieza Realizada (+{r.cleaningIntervalDays}d)
                  </button>
                  {r.clientPhone && (
                    <a
                      href={`https://wa.me/51${r.clientPhone.replace(/\D/g, '')}?text=${waText}`}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-xl bg-emerald-500/20 border border-emerald-500/40 px-3 py-1.5 text-xs font-semibold text-emerald-200 inline-flex items-center gap-1.5"
                    >
                      <Phone className="h-3.5 w-3.5" /> Recordar Limpieza por WhatsApp
                    </a>
                  )}
                  <span className="ml-auto text-[11px] text-slate-500 inline-flex items-center gap-1">
                    <Calendar className="h-3 w-3" /> Instalado: {r.installDate}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
