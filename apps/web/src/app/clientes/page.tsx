'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Users, MapPin, Phone, ArrowRight } from 'lucide-react';
import { offlineDb, type OfflineVisit } from '@/lib/offline/db';

export default function ClientesPage() {
  const [visits, setVisits] = useState<OfflineVisit[]>([]);

  useEffect(() => {
    offlineDb.visits.orderBy('updatedAt').reverse().toArray().then(setVisits);
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-extrabold text-white">Clientes</h1>
        <p className="text-xs text-slate-400">Directorio generado desde tus visitas técnicas de campo y cotizaciones.</p>
      </div>

      {visits.length === 0 ? (
        <div className="solar-card p-8 text-center space-y-2">
          <Users className="h-8 w-8 text-slate-600 mx-auto" />
          <p className="text-sm text-slate-300 font-semibold">Sin clientes registrados aún</p>
          <p className="text-xs text-slate-500">Al guardar tu primera visita técnica, el cliente aparecerá aquí automáticamente.</p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {visits.map((v) => (
            <div key={v.id} className="solar-card p-4 flex items-center justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <p className="font-display text-base font-bold text-white truncate">{v.clientName}</p>
                <p className="text-xs text-slate-400 flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-sky-400" />
                  {v.district}, {v.department} ({v.systemType})
                </p>
                {v.clientPhone && (
                  <p className="text-xs text-slate-400 flex items-center gap-1.5">
                    <Phone className="h-3.5 w-3.5 text-emerald-400" />
                    {v.clientPhone}
                  </p>
                )}
              </div>
              <Link href={`/dimensionador?visit=${encodeURIComponent(v.id)}`} className="btn-solar-blue text-xs shrink-0">
                Ver Diseño <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
