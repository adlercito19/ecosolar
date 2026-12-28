'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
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
} from 'lucide-react';
import { offlineDb, type ClientRecord } from '@/lib/offline/db';
import { PERU_LOCATIONS } from '@/lib/solar/peruLocations';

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
    latitude: null,
    longitude: null,
    mapsUrl: '',
    notes: '',
    createdAt: now,
    updatedAt: now,
  };
}

export default function ClientesPage() {
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [query, setQuery] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<ClientRecord>(emptyClient);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [notice, setNotice] = useState('');

  async function reload() {
    const all = await offlineDb.clients.orderBy('updatedAt').reverse().toArray();
    setClients(all);
  }

  useEffect(() => {
    reload();
  }, []);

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
        setForm((prev) => ({
          ...prev,
          latitude: lat,
          longitude: lon,
          mapsUrl: `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`,
        }));
        setGpsLoading(false);
      },
      () => {
        setGpsLoading(false);
        alert('No se pudo capturar GPS. Puedes ingresar lat/lon o pegar el enlace de Google Maps.');
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  }

  async function saveClient(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) return;
    const mapsUrl =
      form.mapsUrl.trim() ||
      (form.latitude !== null && form.longitude !== null
        ? `https://www.google.com/maps/dir/?api=1&destination=${form.latitude},${form.longitude}`
        : form.address
          ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${form.address}, ${form.district}, ${form.department}, Peru`)}`
          : '');
    await offlineDb.clients.put({
      ...form,
      name: form.name.trim(),
      mapsUrl,
      updatedAt: new Date().toISOString(),
    });
    setShowForm(false);
    setForm(emptyClient());
    setNotice('Cliente guardado correctamente (listo para ruta en Google Maps y cotizaciones).');
    setTimeout(() => setNotice(''), 3000);
    await reload();
  }

  const filtered = clients.filter(
    (c) =>
      c.name.toLowerCase().includes(query.toLowerCase()) ||
      c.docNumber.toLowerCase().includes(query.toLowerCase()) ||
      c.phone.toLowerCase().includes(query.toLowerCase()) ||
      c.district.toLowerCase().includes(query.toLowerCase()),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-white">Clientes y Rutas GPS</h1>
          <p className="text-xs text-slate-400">
            Registra personas o empresas (DNI/RUC), dirección y ubicación GPS enlazada a Google Maps para llegar en ruta.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setForm(emptyClient());
            setShowForm(true);
          }}
          className="btn-solar-lime text-xs"
        >
          <Plus className="h-4 w-4" /> Nuevo Cliente
        </button>
      </div>

      {notice && (
        <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-4 py-2.5 text-xs text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4" /> {notice}
        </div>
      )}

      {showForm && (
        <form onSubmit={saveClient} className="solar-card p-5 space-y-4 border-[#38BDF8]/40">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Building2 className="h-4 w-4 text-[#A3FF12]" />
              {clients.some((c) => c.id === form.id) ? 'Editar Cliente' : 'Registrar Nuevo Cliente'}
            </h2>
            <button type="button" onClick={() => setShowForm(false)} className="text-slate-400 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid md:grid-cols-4 gap-3">
            <div className="md:col-span-2">
              <label className="text-[11px] text-slate-400 block mb-1">Nombre completo / Razón Social *</label>
              <input
                required
                className="input-solar text-xs"
                placeholder="Ej. Agroindustria del Norte S.A.C. / Juan Pérez"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-400 block mb-1">Tipo Documento</label>
              <select
                className="input-solar text-xs"
                value={form.docType}
                onChange={(e) => setForm({ ...form, docType: e.target.value as ClientRecord['docType'] })}
              >
                <option value="DNI">DNI (Persona)</option>
                <option value="RUC">RUC (Empresa)</option>
                <option value="CE">Carnet Extranjería</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] text-slate-400 block mb-1">N° DNI / RUC</label>
              <input
                className="input-solar text-xs"
                placeholder={form.docType === 'RUC' ? '20...' : '8 dígitos'}
                value={form.docNumber}
                onChange={(e) => setForm({ ...form, docNumber: e.target.value })}
              />
            </div>
          </div>

          <div className="grid md:grid-cols-3 gap-3">
            <div>
              <label className="text-[11px] text-slate-400 block mb-1">Teléfono / WhatsApp</label>
              <input
                className="input-solar text-xs"
                placeholder="987 654 321"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-400 block mb-1">Correo electrónico</label>
              <input
                type="email"
                className="input-solar text-xs"
                placeholder="cliente@correo.com"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-400 block mb-1">Distrito / Provincia / Región</label>
              <select
                className="input-solar text-xs"
                value={`${form.department}|${form.province}|${form.district}`}
                onChange={(e) => {
                  const [department, province, district] = e.target.value.split('|');
                  setForm({ ...form, department, province, district });
                }}
              >
                {PERU_LOCATIONS.map((loc) => (
                  <option
                    key={`${loc.department}-${loc.district}`}
                    value={`${loc.department}|${loc.province}|${loc.district}`}
                  >
                    {loc.district}, {loc.province} ({loc.department})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] text-slate-400 block mb-1">Dirección / Referencia de acceso</label>
              <input
                className="input-solar text-xs"
                placeholder="Ej. Ca. José Quiñones 029 — frente al parque"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-400 block mb-1">Enlace Google Maps (o usa GPS)</label>
              <div className="flex gap-2">
                <input
                  className="input-solar text-xs"
                  placeholder="https://maps.google.com/..."
                  value={form.mapsUrl}
                  onChange={(e) => setForm({ ...form, mapsUrl: e.target.value })}
                />
                <button
                  type="button"
                  onClick={captureGps}
                  disabled={gpsLoading}
                  className="rounded-xl bg-sky-500/20 border border-sky-500/40 px-3 text-xs font-semibold text-sky-300 whitespace-nowrap inline-flex items-center gap-1"
                >
                  <Navigation className="h-3.5 w-3.5" /> {gpsLoading ? 'GPS...' : 'GPS'}
                </button>
              </div>
            </div>
          </div>

          <div className="grid md:grid-cols-3 gap-3">
            <div>
              <label className="text-[11px] text-slate-400 block mb-1">Latitud GPS (opcional)</label>
              <input
                type="number"
                step="0.00001"
                className="input-solar text-xs"
                value={form.latitude ?? ''}
                onChange={(e) => setForm({ ...form, latitude: e.target.value ? Number(e.target.value) : null })}
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-400 block mb-1">Longitud GPS (opcional)</label>
              <input
                type="number"
                step="0.00001"
                className="input-solar text-xs"
                value={form.longitude ?? ''}
                onChange={(e) => setForm({ ...form, longitude: e.target.value ? Number(e.target.value) : null })}
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-400 block mb-1">Notas adicionales</label>
              <input
                className="input-solar text-xs"
                placeholder="Horario de visita, contacto en obra..."
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className="rounded-xl bg-slate-800 px-4 py-2 text-xs text-slate-300">
              Cancelar
            </button>
            <button type="submit" className="btn-solar-lime text-xs">
              Guardar Cliente
            </button>
          </div>
        </form>
      )}

      {/* Search */}
      <div className="flex items-center gap-2 rounded-xl bg-[#151F38] border border-slate-800 px-3.5 py-2.5">
        <Search className="h-4 w-4 text-slate-400" />
        <input
          className="w-full bg-transparent text-xs text-white outline-none"
          placeholder="Buscar por nombre, DNI/RUC, teléfono o distrito..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {/* Clients Cards */}
      {filtered.length === 0 ? (
        <div className="solar-card p-8 text-center space-y-2">
          <Users className="h-8 w-8 text-slate-600 mx-auto" />
          <p className="text-sm text-slate-300 font-semibold">No hay clientes registrados aún</p>
          <p className="text-xs text-slate-500">Haz clic en &ldquo;+ Nuevo Cliente&rdquo; para guardar su DNI/RUC y ubicación en Google Maps.</p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {filtered.map((c) => (
            <div key={c.id} className="solar-card p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-sky-300">
                      {c.docType} {c.docNumber || 'S/N'}
                    </span>
                    <span className="text-[11px] text-slate-400">{c.district}, {c.department}</span>
                  </div>
                  <p className="font-display text-base font-bold text-white truncate mt-1">{c.name}</p>
                  {c.address && <p className="text-xs text-slate-400 truncate">{c.address}</p>}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setForm(c);
                      setShowForm(true);
                    }}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
                    title="Editar"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await offlineDb.clients.delete(c.id);
                      await reload();
                    }}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-400 hover:bg-red-500/10"
                    title="Eliminar"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800/80 text-xs">
                {c.phone && (
                  <a
                    href={`https://wa.me/51${c.phone.replace(/\D/g, '')}`}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-lg bg-emerald-500/15 text-emerald-300 px-2.5 py-1.5 inline-flex items-center gap-1 hover:bg-emerald-500/25"
                  >
                    <Phone className="h-3 w-3" /> {c.phone}
                  </a>
                )}
                {c.mapsUrl && (
                  <a
                    href={c.mapsUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-lg bg-sky-500/15 text-sky-300 px-2.5 py-1.5 inline-flex items-center gap-1 hover:bg-sky-500/25 font-semibold"
                  >
                    <MapPin className="h-3 w-3" /> Cómo llegar (Google Maps) <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                <Link
                  href="/visitas"
                  className="ml-auto rounded-lg bg-slate-800 text-slate-200 px-2.5 py-1.5 hover:bg-slate-700"
                >
                  Nueva Visita →
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
