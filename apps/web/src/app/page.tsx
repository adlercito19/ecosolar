'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  MapPin,
  Calculator,
  Package,
  FileText,
  Zap,
  WifiOff,
  ArrowRight,
  Sun,
  PlayCircle,
  CircuitBoard,
} from 'lucide-react';
import { offlineDb } from '@/lib/offline/db';
import { useAppRole } from '@/components/AppShell';

export default function DashboardPage() {
  const { canSeeCosts, isOnline } = useAppRole();
  const [stats, setStats] = useState({ clients: 0, products: 0, quotes: 0, pendingSync: 0 });

  useEffect(() => {
    Promise.all([
      offlineDb.clients.count(),
      offlineDb.visits.count(),
      offlineDb.catalog.count(),
      offlineDb.quotes.count(),
      offlineDb.visits.filter((v) => !v.synced).count(),
    ]).then(([clientsCount, visitsCount, products, quotes, pendingSync]) => {
      setStats({ clients: Math.max(clientsCount, visitsCount), products, quotes, pendingSync });
    });
  }, []);

  return (
    <div className="space-y-7">
      {/* Hero Banner */}
      <section className="solar-card p-6 md:p-8 relative overflow-hidden">
        <div className="absolute -right-12 -top-12 h-48 w-48 rounded-full bg-amber-400/10 blur-3xl pointer-events-none" />
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full bg-amber-400/15 border border-amber-400/30 px-3 py-1 text-xs font-semibold text-amber-300">
              <Sun className="h-3.5 w-3.5" />
              Plataforma Fotovoltaica Perú · Offline-First
            </div>
            <h1 className="font-display text-2xl md:text-3xl font-extrabold tracking-tight text-white">
              Dimensiona en campo, cotiza al instante y presenta en video 9:16
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Sistemas Híbridos (inyección cero), Aislados (LiFePO4/GEL/AGM) y Bombeo Solar. Funciona con y sin internet en zonas rurales.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link href="/clientes?nuevo=1" className="btn-solar-lime text-sm">
              <MapPin className="h-4 w-4" /> Nuevo Cliente
            </Link>
            <Link href="/dimensionador" className="btn-solar-blue text-sm">
              <Calculator className="h-4 w-4" /> Dimensionar Ahora
            </Link>
          </div>
        </div>
      </section>

      {/* KPI Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="solar-card p-4">
          <p className="text-xs text-slate-400">Clientes y Proyectos</p>
          <p className="font-display text-2xl font-extrabold text-white mt-1">{stats.clients}</p>
          <p className="text-[11px] text-sky-400 mt-1">Suministro e Instalación</p>
        </div>
        <div className="solar-card p-4">
          <p className="text-xs text-slate-400">Equipos en Catálogo</p>
          <p className="font-display text-2xl font-extrabold text-white mt-1">{stats.products}</p>
          <p className="text-[11px] text-emerald-400 mt-1">
            {canSeeCosts ? 'Precios USD/PEN + IGV' : 'Fichas técnicas activas'}
          </p>
        </div>
        <div className="solar-card p-4">
          <p className="text-xs text-slate-400">Cotizaciones Emitidas</p>
          <p className="font-display text-2xl font-extrabold text-white mt-1">{stats.quotes}</p>
          <p className="text-[11px] text-amber-400 mt-1">Llave en mano & Solo equipos</p>
        </div>
        <div className="solar-card p-4">
          <p className="text-xs text-slate-400">Estado Offline / Sync</p>
          <p className="font-display text-2xl font-extrabold text-white mt-1">
            {isOnline ? 'Listo' : 'Offline'}
          </p>
          <p className="text-[11px] text-slate-400 mt-1 flex items-center gap-1">
            <WifiOff className="h-3 w-3 text-amber-400" /> {stats.pendingSync} pendientes de subir
          </p>
        </div>
      </section>

      {/* Quick Action Modules */}
      <section className="grid md:grid-cols-3 gap-4">
        <Link href="/clientes?nuevo=1" className="solar-card p-5 group flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="h-10 w-10 rounded-xl bg-sky-500/15 text-sky-400 flex items-center justify-center">
              <MapPin className="h-5 w-5" />
            </div>
            <h2 className="font-display text-base font-bold text-white">1. Nuevo Cliente / Visita Técnica</h2>
            <p className="text-xs text-slate-400 leading-relaxed">
              Elige si el cliente quiere Solo Suministro o Suministro e Instalación: registra DNI/RUC, Google Maps GPS, recibo, cargas, techo satelital y fotos offline.
            </p>
          </div>
          <span className="text-xs font-semibold text-sky-400 inline-flex items-center gap-1 group-hover:translate-x-1 transition-transform">
            Registrar nuevo cliente <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </Link>

        <Link href="/dimensionador" className="solar-card p-5 group flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="h-10 w-10 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center">
              <Zap className="h-5 w-5" />
            </div>
            <h2 className="font-display text-base font-bold text-white">2. Motor + Video 9:16 + Plano</h2>
            <p className="text-xs text-slate-400 leading-relaxed">
              Calcula Propuesta 1 y 2, ajusta utilidad y descuentos, cotiza solo equipos o con instalación, genera el plano eléctrico unifilar y la animación 9:16.
            </p>
          </div>
          <span className="text-xs font-semibold text-amber-400 inline-flex items-center gap-1 group-hover:translate-x-1 transition-transform">
            Ir al dimensionador <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </Link>

        <Link href="/catalogo" className="solar-card p-5 group flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="h-10 w-10 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center">
              <Package className="h-5 w-5" />
            </div>
            <h2 className="font-display text-base font-bold text-white">3. Proveedores (Web / Excel / PDF)</h2>
            <p className="text-xs text-slate-400 leading-relaxed">
              Importa listas desde Excel/CSV, PDF o directo de tiendas como ecosolarperu.com. Conversión automática USD→PEN y control de IGV.
            </p>
          </div>
          <span className="text-xs font-semibold text-emerald-400 inline-flex items-center gap-1 group-hover:translate-x-1 transition-transform">
            Gestionar catálogo <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </Link>
      </section>

      {/* Feature Highlights */}
      <section className="grid md:grid-cols-2 gap-4">
        <div className="solar-card p-5 flex items-start gap-4">
          <div className="h-10 w-10 rounded-xl bg-[#2563FF]/20 text-sky-400 flex items-center justify-center shrink-0">
            <PlayCircle className="h-5 w-5" />
          </div>
          <div>
            <h3 className="font-display text-sm font-bold text-white">Presentación Animada 9:16 para WhatsApp</h3>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">
              Cada cotización incluye su presentación interactiva vertical con flujo de energía animado y recuadro de cámara para explicarle al cliente en 2 minutos.
            </p>
          </div>
        </div>
        <div className="solar-card p-5 flex items-start gap-4">
          <div className="h-10 w-10 rounded-xl bg-[#A3FF12]/15 text-[#A3FF12] flex items-center justify-center shrink-0">
            <CircuitBoard className="h-5 w-5" />
          </div>
          <div>
            <h3 className="font-display text-sm font-bold text-white">Plano Eléctrico Unifilar Automático</h3>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">
              Genera la guía de instalación con strings, calibres DC/AC/batería, protecciones SPD/fusibles/breakers y pozo a tierra listo para tu técnico.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
