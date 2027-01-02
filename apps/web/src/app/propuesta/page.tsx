'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Sun, CheckCircle2, BatteryCharging, Zap, TrendingUp, PenTool, RotateCcw, Send, Moon } from 'lucide-react';

interface SharedProposalOption {
  title: string;
  badge: string;
  pvKwp: number;
  panelCount: number;
  panelWatts: number;
  inverterLabel: string;
  batteryKwh: number;
  batteryLabel: string;
  nightAutonomyHours?: number;
  nightSwitchoverLabel?: string;
  nightReachesSunrise?: boolean;
  dailyKwhMin: number;
  dailyKwhMax: number;
  monthlySavingsPen: number;
  currentBillPen: number;
  newBillPen: number;
  totalPen: number;
  paybackYears: number;
}

interface SharedPayload {
  company: string;
  companyPhone: string;
  clientName: string;
  location: string;
  penPerUsd: number;
  tariffLabel: string;
  options: SharedProposalOption[];
}

const FALLBACK_PAYLOAD: SharedPayload = {
  company: 'Eco Solar Perú',
  companyPhone: '920680165',
  clientName: 'Cliente Residencial Pimentel',
  location: 'Pimentel, Lambayeque',
  penPerUsd: 3.75,
  tariffLabel: 'BT5B Residencial',
  options: [
    {
      title: 'Propuesta 1 — Recomendada',
      badge: 'Híbrida Recomendada',
      pvKwp: 3.72,
      panelCount: 6,
      panelWatts: 620,
      inverterLabel: 'Inversor Gospower 6kW MPPT 120A',
      batteryKwh: 5.12,
      batteryLabel: '1× Litio LiFePO4 48V 100Ah (5.12 kWh)',
      nightAutonomyHours: 9.6,
      nightSwitchoverLabel: '~3:35 a.m.',
      nightReachesSunrise: false,
      dailyKwhMin: 13.3,
      dailyKwhMax: 17.8,
      monthlySavingsPen: 345,
      currentBillPen: 373,
      newBillPen: 28,
      totalPen: 13900,
      paybackYears: 3.4,
    },
    {
      title: 'Propuesta 2 — Máximo Respaldo',
      badge: 'Premium',
      pvKwp: 4.96,
      panelCount: 8,
      panelWatts: 620,
      inverterLabel: 'Inversor Híbrido Deye 6kW Inyección Cero',
      batteryKwh: 10.24,
      batteryLabel: '2× Litio LiFePO4 48V 100Ah (10.24 kWh)',
      nightAutonomyHours: 19.3,
      nightSwitchoverLabel: 'Cubre toda la noche (hasta 6:30 a.m.+)',
      nightReachesSunrise: true,
      dailyKwhMin: 17.8,
      dailyKwhMax: 23.5,
      monthlySavingsPen: 345,
      currentBillPen: 373,
      newBillPen: 28,
      totalPen: 22900,
      paybackYears: 5.5,
    },
  ],
};

function decodePayload(raw: string | null): SharedPayload {
  if (!raw) return FALLBACK_PAYLOAD;
  try {
    const json = decodeURIComponent(escape(atob(raw.replace(/-/g, '+').replace(/_/g, '/'))));
    return JSON.parse(json) as SharedPayload;
  } catch {
    return FALLBACK_PAYLOAD;
  }
}

function PropuestaContent() {
  const params = useSearchParams();
  const payload = decodePayload(params.get('d'));
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [currency, setCurrency] = useState<'PEN' | 'USD'>('PEN');
  const [signerName, setSignerName] = useState(payload.clientName);
  const [signerDoc, setSignerDoc] = useState('');
  const [signed, setSigned] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);

  const opt = payload.options[selectedIdx] ?? payload.options[0];
  const fx = currency === 'USD' ? 1 / (payload.penPerUsd || 3.75) : 1;
  const sym = currency === 'USD' ? 'US$' : 'S/';
  const fmtMoney = (pen: number) =>
    `${sym} ${(pen * fx).toLocaleString('es-PE', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;

  const offsetPct =
    opt.currentBillPen > 0 ? Math.min(95, Math.round((opt.monthlySavingsPen / opt.currentBillPen) * 100)) : 85;

  // 25-year cumulative net cashflow with +4% annual electricity tariff inflation & -0.5% panel degradation
  const cashflow = Array.from({ length: 26 }, (_, yr) => {
    if (yr === 0) return -opt.totalPen;
    let cum = -opt.totalPen;
    for (let y = 1; y <= yr; y++) {
      const annualSave = opt.monthlySavingsPen * 12 * Math.pow(1.04, y - 1) * Math.pow(0.995, y - 1);
      cum += annualSave;
    }
    return Math.round(cum);
  });
  const minCf = Math.min(...cashflow);
  const maxCf = Math.max(...cashflow, 1);
  const breakEvenYear = cashflow.findIndex((v) => v >= 0);

  function startDraw(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    drawingRef.current = true;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    ctx.beginPath();
    ctx.moveTo(e.clientX - rect.left, e.clientY - rect.top);
  }

  function moveDraw(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    const rect = canvasRef.current.getBoundingClientRect();
    ctx.strokeStyle = '#A3FF12';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineTo(e.clientX - rect.left, e.clientY - rect.top);
    ctx.stroke();
  }

  function clearSignature() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
    setSigned(false);
  }

  useEffect(() => {
    if (canvasRef.current) {
      canvasRef.current.width = canvasRef.current.offsetWidth || 320;
      canvasRef.current.height = 120;
    }
  }, []);

  function confirmApproval() {
    setSigned(true);
    const phone = (payload.companyPhone || '').replace(/\D/g, '');
    const msg = encodeURIComponent(
      `Hola ${payload.company}, acabo de ACEPTAR y FIRMAR la ${opt.title} (${opt.pvKwp} kWp) por ${fmtMoney(opt.totalPen)} a nombre de ${signerName}${signerDoc ? ` (Doc: ${signerDoc})` : ''}. ¡Coordinemos el inicio!`,
    );
    if (phone) {
      window.open(`https://wa.me/51${phone}?text=${msg}`, '_blank');
    }
  }

  return (
    <div className="min-h-dvh py-6 px-4 max-w-4xl mx-auto space-y-6">
      {/* Branded Top Bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 text-slate-950 flex items-center justify-center shadow-lg">
            <Sun className="h-5 w-5" />
          </div>
          <div>
            <p className="font-display text-base font-extrabold text-white">{payload.company}</p>
            <p className="text-xs text-sky-400">Propuesta Solar Interactiva · {payload.location}</p>
          </div>
        </div>
        <div className="flex items-center gap-1 bg-slate-900 p-1 rounded-xl border border-slate-800">
          <button
            type="button"
            onClick={() => setCurrency('PEN')}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold ${currency === 'PEN' ? 'bg-[#A3FF12] text-slate-950' : 'text-slate-300'}`}
          >
            Soles (S/)
          </button>
          <button
            type="button"
            onClick={() => setCurrency('USD')}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold ${currency === 'USD' ? 'bg-[#A3FF12] text-slate-950' : 'text-slate-300'}`}
          >
            Dólares (US$)
          </button>
        </div>
      </header>

      {/* Hero Offset Banner */}
      <section className="solar-card p-6 md:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-2">
          <span className="inline-block rounded-full bg-[#A3FF12]/15 border border-[#A3FF12]/40 px-3 py-1 text-xs font-bold text-[#A3FF12]">
            Ahorro estimado del {offsetPct}% en tu recibo · {payload.tariffLabel}
          </span>
          <h1 className="font-display text-2xl md:text-3xl font-extrabold text-white">
            Propuesta preparada para {payload.clientName}
          </h1>
          <p className="text-sm text-slate-300">
            Compara tus opciones, revisa tu retorno de inversión a 25 años y aprueba en línea.
          </p>
        </div>
        <div className="rounded-2xl bg-slate-900/90 border border-slate-700 px-5 py-4 text-center shrink-0">
          <p className="text-[11px] uppercase tracking-wider text-slate-400">Ahorras aprox.</p>
          <p className="font-display text-3xl font-black text-[#A3FF12]">{fmtMoney(opt.monthlySavingsPen)}/mes</p>
          <p className="text-xs text-sky-400 mt-0.5">Retorno en ~{opt.paybackYears} años</p>
        </div>
      </section>

      {/* Interactive Option Selector */}
      <section className="grid md:grid-cols-2 gap-4">
        {payload.options.map((o, idx) => (
          <button
            key={o.title}
            type="button"
            onClick={() => setSelectedIdx(idx)}
            className={`text-left solar-card p-5 border-2 transition ${selectedIdx === idx ? 'border-[#A3FF12] bg-[#15223D]' : 'border-slate-800 opacity-80 hover:opacity-100'}`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="rounded-full bg-sky-500/15 px-2.5 py-0.5 text-[11px] font-bold text-sky-300">{o.badge}</span>
              <span className="font-display text-xl font-black text-[#A3FF12]">{fmtMoney(o.totalPen)}</span>
            </div>
            <h2 className="font-display text-base font-bold text-white mt-2">{o.title}</h2>
            <div className="mt-3 space-y-1.5 text-xs text-slate-300">
              <p className="flex items-center gap-2"><Sun className="h-3.5 w-3.5 text-amber-400" /> {o.panelCount}× Paneles {o.panelWatts}W ({o.pvKwp} kWp)</p>
              <p className="flex items-center gap-2"><Zap className="h-3.5 w-3.5 text-sky-400" /> {o.inverterLabel}</p>
              {o.batteryKwh > 0 && (
                <p className="flex items-center gap-2"><BatteryCharging className="h-3.5 w-3.5 text-emerald-400" /> {o.batteryLabel}</p>
              )}
              {o.nightAutonomyHours && o.nightAutonomyHours > 0 && (
                <p className="flex items-center gap-2 text-indigo-300">
                  <Moon className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    Autonomía nocturna: <strong>~{o.nightAutonomyHours} h</strong>{' '}
                    ({o.nightReachesSunrise ? 'cubre hasta el amanecer' : `red entra ${o.nightSwitchoverLabel}`})
                  </span>
                </p>
              )}
            </div>
          </button>
        ))}
      </section>

      {/* 25-Year Cumulative Cash Flow Chart */}
      <section className="solar-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-[#A3FF12]" /> Flujo de Caja Acumulado a 25 Años
            </h3>
            <p className="text-xs text-slate-400">
              Incluye inflación tarifaria estimada (+4%/año) y degradación anual de paneles (-0.5%/año).
            </p>
          </div>
          <div className="text-right">
            <p className="text-[11px] text-slate-400">Ganancia neta acumulada (Año 25)</p>
            <p className="font-display text-xl font-black text-[#A3FF12]">{fmtMoney(cashflow[25])}</p>
          </div>
        </div>

        <div className="rounded-xl bg-[#0B1222] border border-slate-800 p-4 overflow-x-auto">
          <svg viewBox="0 0 640 190" className="w-full min-w-[460px] h-auto">
            {/* Zero breakeven line */}
            {(() => {
              const range = maxCf - minCf || 1;
              const zeroY = 160 - ((0 - minCf) / range) * 135;
              return (
                <>
                  <line x1="36" y1={zeroY} x2="620" y2={zeroY} stroke="#64748B" strokeDasharray="4 4" strokeWidth="1" />
                  <text x="6" y={zeroY + 3} fill="#94A3B8" fontSize="9">0</text>
                  {cashflow.map((val, yr) => {
                    const x = 42 + yr * 22.5;
                    const y = 160 - ((val - minCf) / range) * 135;
                    const barH = Math.abs(zeroY - y);
                    const barY = val >= 0 ? y : zeroY;
                    return (
                      <g key={yr}>
                        <rect
                          x={x}
                          y={barY}
                          width="14"
                          height={Math.max(2, barH)}
                          rx="2"
                          fill={val >= 0 ? '#A3FF12' : '#EF4444'}
                          opacity={val >= 0 ? 0.85 : 0.75}
                        />
                        {yr % 5 === 0 && (
                          <text x={x + 7} y="180" textAnchor="middle" fill="#94A3B8" fontSize="9">
                            Año {yr}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </>
              );
            })()}
          </svg>
          <p className="text-[11px] text-center text-sky-300 mt-1">
            Punto de equilibrio estimado: <strong>Año {breakEvenYear > 0 ? breakEvenYear : opt.paybackYears}</strong> — a partir de ahí, toda la energía generada es utilidad libre para ti.
          </p>
        </div>
      </section>

      {/* Inline E-Signature Approval */}
      <section className="solar-card p-5 space-y-4 border-[#A3FF12]/40">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
            <PenTool className="h-4 w-4 text-[#A3FF12]" /> Aceptar y Firmar Propuesta en Línea
          </h3>
          <button type="button" onClick={clearSignature} className="text-xs text-slate-400 hover:text-white inline-flex items-center gap-1">
            <RotateCcw className="h-3.5 w-3.5" /> Limpiar firma
          </button>
        </div>

        <div className="grid md:grid-cols-2 gap-3">
          <input className="input-solar text-xs" placeholder="Nombre completo de quien aprueba" value={signerName} onChange={(e) => setSignerName(e.target.value)} />
          <input className="input-solar text-xs" placeholder="DNI o RUC" value={signerDoc} onChange={(e) => setSignerDoc(e.target.value)} />
        </div>

        <div className="rounded-xl bg-[#0B1222] border border-dashed border-slate-600 p-2">
          <canvas
            ref={canvasRef}
            onPointerDown={startDraw}
            onPointerMove={moveDraw}
            onPointerUp={() => { drawingRef.current = false; }}
            onPointerLeave={() => { drawingRef.current = false; }}
            className="w-full h-[120px] touch-none cursor-crosshair"
          />
          <p className="text-[10px] text-center text-slate-500">Firma aquí con tu dedo o mouse</p>
        </div>

        {signed ? (
          <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/40 p-3.5 text-xs text-emerald-200 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            ¡Propuesta aprobada! Se abrió WhatsApp para confirmar directamente con {payload.company}.
          </div>
        ) : (
          <button type="button" onClick={confirmApproval} className="btn-solar-lime w-full text-sm py-3">
            <Send className="h-4 w-4" /> Aceptar {opt.title} ({fmtMoney(opt.totalPen)}) y Confirmar por WhatsApp
          </button>
        )}
      </section>
    </div>
  );
}

export default function PropuestaPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm text-slate-400">Cargando propuesta interactiva...</div>}>
      <PropuestaContent />
    </Suspense>
  );
}
