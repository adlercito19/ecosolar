'use client';

import { ShieldCheck, AlertTriangle, XCircle } from 'lucide-react';
import type { StringGuardrailResult } from '@/lib/solar/stringGuardrails';

export function StringGuardrailsCard({ result }: { result: StringGuardrailResult }) {
  const badgeStyle =
    result.overall === 'ok'
      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
      : result.overall === 'warn'
        ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
        : 'bg-red-500/15 text-red-300 border-red-500/40';

  return (
    <div className="solar-card p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-sm font-bold text-white">
            Verificador Eléctrico en Vivo (Strings, Voc en Frío y MPPT)
          </h3>
          <p className="text-[11px] text-slate-400">
            Arreglo calculado: <strong>{result.stringsParallel} string(s) × {result.stringsSeries} paneles en serie</strong> · Se recalcula al cambiar equipo o cantidad.
          </p>
        </div>
        <span className={`rounded-full border px-3 py-1 text-[11px] font-bold ${badgeStyle}`}>
          {result.overall === 'ok'
            ? '✔ Diseño Eléctrico Seguro'
            : result.overall === 'warn'
              ? '⚠ Revisar Advertencias'
              : '✖ Peligro Eléctrico — Ajustar'}
        </span>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        {result.checks.map((c) => {
          const Icon = c.level === 'ok' ? ShieldCheck : c.level === 'warn' ? AlertTriangle : XCircle;
          const color =
            c.level === 'ok'
              ? 'border-emerald-500/30 bg-emerald-500/5 text-emerald-300'
              : c.level === 'warn'
                ? 'border-amber-500/35 bg-amber-500/10 text-amber-300'
                : 'border-red-500/45 bg-red-500/10 text-red-300';
          return (
            <div key={c.id} className={`rounded-xl border p-3 space-y-1 ${color}`}>
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] font-bold uppercase tracking-wider">{c.label}</span>
                <Icon className="h-4 w-4 shrink-0" />
              </div>
              <p className="font-display text-lg font-black text-white">
                {c.valueText} <span className="text-[10px] font-normal text-slate-400">/ {c.limitText}</span>
              </p>
              <p className="text-[10px] text-slate-300 leading-snug">{c.detail}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
