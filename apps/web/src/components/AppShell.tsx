'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createContext, useContext, useEffect, useState } from 'react';
import {
  Sun,
  LayoutDashboard,
  MapPin,
  Calculator,
  Package,
  FileText,
  Users,
  Wifi,
  WifiOff,
  ShieldCheck,
  ChevronDown,
  Sparkles,
} from 'lucide-react';
import type { UserRole } from '@/lib/offline/db';
import { ensureSeedCatalog } from '@/lib/offline/db';
import { isSupabaseConfigured } from '@/lib/supabase/client';

interface RoleContextValue {
  role: UserRole;
  setRole: (role: UserRole) => void;
  canSeeCosts: boolean;
  isOnline: boolean;
}

const RoleContext = createContext<RoleContextValue>({
  role: 'ADMIN',
  setRole: () => {},
  canSeeCosts: true,
  isOnline: true,
});

export function useAppRole() {
  return useContext(RoleContext);
}

const PRIMARY_NAV = [
  { href: '/', label: 'Panel', icon: LayoutDashboard },
  { href: '/visitas', label: 'Visitas (Offline)', icon: MapPin },
  { href: '/dimensionador', label: 'Dimensionador', icon: Calculator },
  { href: '/catalogo', label: 'Catálogo', icon: Package },
  { href: '/cotizaciones', label: 'Cotizaciones', icon: FileText },
  { href: '/clientes', label: 'Clientes', icon: Users },
  { href: '/garantias', label: 'Obras y Garantías', icon: ShieldCheck },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [role, setRole] = useState<UserRole>('ADMIN');
  const [isOnline, setIsOnline] = useState(true);
  const [showOps, setShowOps] = useState(false);

  useEffect(() => {
    setIsOnline(navigator.onLine);
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    ensureSeedCatalog().catch(() => {});

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const canSeeCosts = role === 'ADMIN' || role === 'INGENIERO';
  const supabaseReady = isSupabaseConfigured();

  // Client-facing public Sales Mode proposal: clean full-screen without internal sidebar
  if (pathname?.startsWith('/propuesta')) {
    return (
      <RoleContext.Provider value={{ role, setRole, canSeeCosts: false, isOnline }}>
        {children}
      </RoleContext.Provider>
    );
  }

  return (
    <RoleContext.Provider value={{ role, setRole, canSeeCosts, isOnline }}>
      <div className="min-h-dvh flex flex-col md:flex-row">
        {/* Desktop Sidebar (VAYU-inspired) */}
        <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-[#0B1120]/95 border-r border-slate-800/80 backdrop-blur-xl z-30">
          <div className="flex items-center gap-3 px-5 py-5 border-b border-slate-800/70">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 text-slate-950 shadow-lg shadow-amber-500/20">
              <Sun className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="font-display text-sm font-bold tracking-tight text-white">EcoSolar Studio</p>
              <p className="text-[11px] text-sky-400 font-medium">Ingeniería & Cotización</p>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
            <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-widest text-slate-500">
              Ingeniería & Ventas
            </p>
            {PRIMARY_NAV.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all ${
                    active
                      ? 'bg-[#2563FF]/15 text-white border border-[#2563FF]/40 shadow-sm'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800/60 border border-transparent'
                  }`}
                >
                  <Icon className={`h-4 w-4 ${active ? 'text-[#A3FF12]' : 'text-slate-400'}`} />
                  <span>{item.label}</span>
                </Link>
              );
            })}

            {/* Secondary collapsible Operations & Marketing space */}
            <div className="pt-5">
              <button
                type="button"
                onClick={() => setShowOps((v) => !v)}
                className="flex w-full items-center justify-between px-3 py-2 text-[10px] font-semibold uppercase tracking-widest text-slate-500 hover:text-slate-300"
              >
                <span>Gestión & Marketing (Fase 2)</span>
                <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showOps ? 'rotate-180' : ''}`} />
              </button>
              {showOps && (
                <div className="mt-1 space-y-1 rounded-xl bg-slate-900/70 p-2.5 text-xs text-slate-400 border border-slate-800/70">
                  <p className="flex items-center gap-1.5 text-slate-300 font-medium">
                    <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                    Espacio separado
                  </p>
                  <p className="text-[11px] leading-relaxed text-slate-500">
                    Campañas, seguimiento, obras y postventa se activarán aquí sin recargar tu flujo diario de campo.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Connection & Role Footer */}
          <div className="border-t border-slate-800/70 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between rounded-xl bg-slate-900/90 px-3 py-2 border border-slate-800">
              <div className="flex items-center gap-2 text-xs">
                {isOnline ? (
                  <>
                    <Wifi className="h-3.5 w-3.5 text-emerald-400" />
                    <span className="text-emerald-300 font-medium">
                      {supabaseReady ? 'Cloud Sync' : 'Online · Local'}
                    </span>
                  </>
                ) : (
                  <>
                    <WifiOff className="h-3.5 w-3.5 text-amber-400" />
                    <span className="text-amber-300 font-medium">Modo Rural Offline</span>
                  </>
                )}
              </div>
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
            </div>

            <div className="rounded-xl bg-slate-900/90 p-2.5 border border-slate-800">
              <label className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-sky-400" />
                Vista de Rol
              </label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="w-full rounded-lg bg-[#0F172A] border border-slate-700 px-2.5 py-1.5 text-xs text-white outline-none"
              >
                <option value="ADMIN">Admin / Gerente (ve costos)</option>
                <option value="INGENIERO">Ingeniero (ve costos)</option>
                <option value="TECNICO">Técnico Campo (SIN costos)</option>
              </select>
            </div>
          </div>
        </aside>

        {/* Mobile Top Bar */}
        <header className="md:hidden sticky top-0 z-30 flex items-center justify-between bg-[#0B1120]/95 px-4 py-3 border-b border-slate-800/80 backdrop-blur-lg">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-amber-400 to-orange-500 text-slate-950">
              <Sun className="h-4 w-4" />
            </div>
            <span className="font-display text-sm font-bold text-white">EcoSolar Studio</span>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium ${
                isOnline ? 'bg-emerald-500/15 text-emerald-300' : 'bg-amber-500/15 text-amber-300'
              }`}
            >
              {isOnline ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
              {isOnline ? 'Online' : 'Offline'}
            </span>
            <select
              aria-label="Cambiar rol"
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className="rounded-lg bg-slate-900 border border-slate-700 px-2 py-1 text-[11px] text-white"
            >
              <option value="ADMIN">Admin</option>
              <option value="TECNICO">Técnico</option>
            </select>
          </div>
        </header>

        {/* Main Content */}
        <main className="flex-1 md:pl-64 pb-20 md:pb-8">
          <div className="mx-auto max-w-7xl px-4 py-5 md:px-8 md:py-7">{children}</div>
        </main>

        {/* Mobile Bottom Tab Bar */}
        <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 flex items-center justify-around bg-[#0B1120]/95 border-t border-slate-800/90 px-1 py-2 backdrop-blur-xl">
          {PRIMARY_NAV.slice(0, 5).map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex flex-col items-center gap-0.5 rounded-lg px-2 py-1 text-[10px] font-medium ${
                  active ? 'text-[#A3FF12]' : 'text-slate-400'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label.split(' ')[0]}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </RoleContext.Provider>
  );
}
