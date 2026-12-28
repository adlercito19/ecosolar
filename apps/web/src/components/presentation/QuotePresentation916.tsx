'use client';

import { useEffect, useRef, useState } from 'react';
import { Camera, CameraOff, Circle, Square, ChevronLeft, ChevronRight, Sparkles, Sun, BatteryCharging, Zap } from 'lucide-react';
import type { SizingProposal } from '@/lib/solar/calculator';
import type { SystemType } from '@/lib/offline/db';

interface Props {
  companyName?: string;
  clientLocation: string;
  distributor: string;
  systemType: SystemType;
  monthlyHistoryKwh: number[];
  proposals: SizingProposal[];
}

const MONTHS = ['Jul', 'Ago', 'Set', 'Oct', 'Nov', 'Dic'];

export function QuotePresentation916({
  companyName = 'Eco Solar Perú',
  clientLocation,
  distributor,
  systemType,
  monthlyHistoryKwh,
  proposals,
}: Props) {
  const [slide, setSlide] = useState<0 | 1 | 2>(1);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [autoCompare, setAutoCompare] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [recording, setRecording] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const active = proposals[selectedIdx] ?? proposals[0];
  const history = monthlyHistoryKwh.length >= 6 ? monthlyHistoryKwh.slice(-6) : [390, 404, 371, 424, 469, 483];
  const maxKwh = Math.max(...history, 1);

  useEffect(() => {
    if (!autoCompare || proposals.length < 2) return;
    const t = setInterval(() => setSelectedIdx((i) => (i === 0 ? 1 : 0)), 3200);
    return () => clearInterval(t);
  }, [autoCompare, proposals.length]);

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((tr) => tr.stop());
    };
  }, []);

  async function toggleCamera() {
    if (cameraOn) {
      streamRef.current?.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
      setCameraOn(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: true });
      streamRef.current = stream;
      setCameraOn(true);
      setTimeout(() => {
        if (videoRef.current) videoRef.current.srcObject = stream;
      }, 60);
    } catch {
      alert('No se pudo acceder a la cámara/micrófono. Verifica los permisos del navegador.');
    }
  }

  async function toggleRecording() {
    if (recording && recorderRef.current) {
      recorderRef.current.stop();
      setRecording(false);
      return;
    }
    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      const rec = new MediaRecorder(displayStream, { mimeType: 'video/webm' });
      chunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.onstop = () => {
        displayStream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: 'video/webm' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `explicacion-cotizacion-${Date.now()}.webm`;
        a.click();
        URL.revokeObjectURL(url);
      };
      rec.start();
      recorderRef.current = rec;
      setRecording(true);
    } catch {
      // User canceled screen capture
    }
  }

  if (!active) return null;

  return (
    <div className="flex flex-col items-center gap-4">
      {/* Studio Controls */}
      <div className="flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={() => setSlide((s) => (s > 0 ? ((s - 1) as 0 | 1 | 2) : 2))}
          className="rounded-xl bg-slate-800 px-3 py-2 text-xs font-medium text-white hover:bg-slate-700 inline-flex items-center gap-1"
        >
          <ChevronLeft className="h-4 w-4" /> Anterior
        </button>
        {(['1. Recibo', '2. Animación', '3. Inversión'] as const).map((label, idx) => (
          <button
            key={label}
            type="button"
            onClick={() => setSlide(idx as 0 | 1 | 2)}
            className={`rounded-xl px-3 py-2 text-xs font-semibold transition ${
              slide === idx ? 'bg-[#2563FF] text-white' : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
            }`}
          >
            {label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setSlide((s) => (s < 2 ? ((s + 1) as 0 | 1 | 2) : 0))}
          className="rounded-xl bg-slate-800 px-3 py-2 text-xs font-medium text-white hover:bg-slate-700 inline-flex items-center gap-1"
        >
          Siguiente <ChevronRight className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={toggleCamera}
          className={`rounded-xl px-3 py-2 text-xs font-semibold inline-flex items-center gap-1.5 ${
            cameraOn ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40' : 'bg-slate-800 text-slate-200'
          }`}
        >
          {cameraOn ? <CameraOff className="h-3.5 w-3.5" /> : <Camera className="h-3.5 w-3.5" />}
          {cameraOn ? 'Apagar Cámara' : 'Activar Cámara'}
        </button>
        <button
          type="button"
          onClick={toggleRecording}
          className={`rounded-xl px-3 py-2 text-xs font-bold inline-flex items-center gap-1.5 ${
            recording ? 'bg-red-600 text-white animate-pulse' : 'bg-[#A3FF12] text-slate-950'
          }`}
        >
          {recording ? <Square className="h-3.5 w-3.5" /> : <Circle className="h-3.5 w-3.5 fill-current" />}
          {recording ? 'Detener y Descargar' : 'Grabar Video 9:16'}
        </button>
      </div>

      {/* Vertical 9:16 Frame matching referencia video */}
      <div className="w-full max-w-[390px] aspect-[9/16] rounded-[2rem] overflow-hidden border-2 border-slate-700/80 bg-[#071226] shadow-2xl flex flex-col">
        {/* Top Interactive Presentation Area */}
        <div className="flex-1 p-5 flex flex-col justify-between overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="font-display text-xs font-bold text-white">
              {companyName.split(' ').slice(0, -1).join(' ')}{' '}
              <span className="text-amber-400">{companyName.split(' ').slice(-1)}</span>
            </span>
            <span className="rounded-full bg-[#15284B] px-2.5 py-1 text-[10px] font-medium text-sky-200 border border-sky-400/20">
              {clientLocation}
            </span>
          </div>

          {slide === 0 && (
            <div className="my-auto space-y-4">
              <div>
                <h3 className="font-display text-2xl font-extrabold text-white leading-tight">
                  Este es tu recibo hoy
                </h3>
                <p className="font-display text-4xl font-black text-sky-400 mt-1">
                  S/ {Math.round(active.currentBillPen)}
                </p>
                <p className="text-xs text-slate-400">
                  promedio al mes · {distributor}, {clientLocation}
                </p>
              </div>

              <div className="grid grid-cols-6 gap-2 items-end h-32 pt-4">
                {history.map((kwh, idx) => {
                  const pct = Math.max(25, Math.round((kwh / maxKwh) * 100));
                  const isLast = idx === history.length - 1;
                  return (
                    <div key={idx} className="flex flex-col items-center gap-1 h-full justify-end">
                      <span className="text-[10px] font-bold text-white">{kwh}</span>
                      <div
                        style={{ height: `${pct}%` }}
                        className={`w-full rounded-t-md transition-all duration-500 ${
                          isLast ? 'bg-amber-400' : 'bg-[#2563EB]'
                        }`}
                      />
                      <span className="text-[10px] text-slate-400">{MONTHS[idx]}</span>
                    </div>
                  );
                })}
              </div>
              <p className="text-xs text-slate-300 font-medium">
                Último mes: <span className="text-white font-bold">{history[history.length - 1]} kWh</span>
              </p>
            </div>
          )}

          {slide === 1 && (
            <div className="space-y-3 my-auto">
              <div>
                <h3 className="font-display text-xl font-extrabold text-white">Propuesta 1 vs. Propuesta 2</h3>
                <p className="text-[11px] text-slate-400">Mira la diferencia real en tu ahorro y autonomía</p>
              </div>

              {/* Proposal Switcher */}
              <div className="grid grid-cols-3 gap-1.5">
                {proposals.slice(0, 2).map((p, idx) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setAutoCompare(false);
                      setSelectedIdx(idx);
                    }}
                    className={`rounded-xl py-2 text-xs font-bold transition ${
                      selectedIdx === idx
                        ? 'bg-sky-400 text-slate-950 shadow-md shadow-sky-400/25'
                        : 'bg-[#122344] text-slate-200 hover:bg-[#1a305c]'
                    }`}
                  >
                    Propuesta {idx + 1}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setAutoCompare((v) => !v)}
                  className={`rounded-xl py-2 text-[11px] font-bold border transition ${
                    autoCompare
                      ? 'border-amber-400 bg-amber-400/20 text-amber-300'
                      : 'border-slate-700 bg-[#0D1A33] text-slate-300'
                  }`}
                >
                  Auto-Comparar
                </button>
              </div>

              {/* Animated House / Energy Flow Diagram */}
              <div className="rounded-2xl overflow-hidden bg-gradient-to-b from-sky-500/80 to-sky-300/70 p-2.5 relative border border-sky-300/30">
                <div className="flex justify-center mb-1">
                  <span className="rounded-full bg-[#0A1931] px-3 py-0.5 text-[10px] font-bold text-sky-300">
                    {active.badge}
                  </span>
                </div>
                <svg viewBox="0 0 320 155" className="w-full h-auto">
                  {/* Sun */}
                  <circle cx="34" cy="24" r="14" fill="#FACC15" />
                  <g stroke="#FACC15" strokeWidth="2.5" strokeLinecap="round">
                    <line x1="34" y1="3" x2="34" y2="7" />
                    <line x1="55" y1="24" x2="51" y2="24" />
                    <line x1="13" y1="24" x2="17" y2="24" />
                    <line x1="48" y1="10" x2="45" y2="13" />
                    <line x1="48" y1="38" x2="45" y2="35" />
                  </g>
                  {/* Roof + Solar Panels */}
                  <polygon points="36,72 60,36 264,36 286,72" fill="#CBD5E1" />
                  <rect x="68" y="40" width="184" height="28" rx="3" fill="#1E3A8A" stroke="#93C5FD" strokeWidth="1.5" />
                  <line x1="68" y1="54" x2="252" y2="54" stroke="#60A5FA" strokeWidth="1" />
                  {[98, 128, 158, 188, 218].map((x) => (
                    <line key={x} x1={x} y1="40" x2={x} y2="68" stroke="#60A5FA" strokeWidth="1" />
                  ))}
                  {/* House Body */}
                  <rect x="44" y="72" width="232" height="76" fill="#FEF9C3" />
                  <rect x="44" y="142" width="232" height="8" fill="#EAB308" opacity="0.45" />
                  {/* Grid Pole (Left) */}
                  <line x1="18" y1="58" x2="18" y2="148" stroke="#78350F" strokeWidth="3.5" />
                  <line x1="10" y1="68" x2="26" y2="68" stroke="#78350F" strokeWidth="2.5" />
                  {/* Loads (Fridge + TV) */}
                  <rect x="56" y="92" width="22" height="50" rx="2" fill="#FFFFFF" stroke="#94A3B8" strokeWidth="1.5" />
                  <rect x="108" y="102" width="38" height="24" rx="2" fill="#1D4ED8" stroke="#1E293B" strokeWidth="2" />
                  {/* Inverter */}
                  <rect x="166" y="84" width="44" height="54" rx="4" fill="#F8FAFC" stroke="#475569" strokeWidth="1.5" />
                  <rect x="174" y="90" width="28" height="12" rx="2" fill="#0F172A" />
                  <text x="188" y="99" textAnchor="middle" fill="#A3FF12" fontSize="8" fontWeight="bold">
                    {active.inverterKw} kW
                  </text>
                  <text x="188" y="114" textAnchor="middle" fill="#334155" fontSize="7" fontWeight="bold">
                    {systemType === 'PUMPING' ? 'Variador' : systemType === 'OFF_GRID' ? 'Off-Grid' : 'Híbrido'}
                  </text>
                  <text x="188" y="128" textAnchor="middle" fill="#0F172A" fontSize="6.5">
                    {systemType === 'PUMPING' ? 'MPPT' : 'UPS 10 ms'}
                  </text>
                  {/* Battery or Pump */}
                  {active.batteryKwh > 0 ? (
                    <g>
                      <rect x="226" y="102" width="42" height="36" rx="4" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1.5" />
                      <rect x="232" y="110" width="6" height="20" rx="1.5" fill="#10B981" />
                      <text x="252" y="119" textAnchor="middle" fill="#0F172A" fontSize="8" fontWeight="bold">
                        {active.batteryKwh}
                      </text>
                      <text x="252" y="129" textAnchor="middle" fill="#475569" fontSize="6.5">
                        kWh
                      </text>
                    </g>
                  ) : (
                    <g>
                      <rect x="226" y="102" width="42" height="36" rx="4" fill="#DBEAFE" stroke="#1D4ED8" strokeWidth="1.5" />
                      <text x="247" y="119" textAnchor="middle" fill="#1E3A8A" fontSize="7" fontWeight="bold">
                        {systemType === 'PUMPING' ? 'Bomba' : 'Red 220V'}
                      </text>
                      <text x="247" y="129" textAnchor="middle" fill="#1E40AF" fontSize="6.5">
                        {systemType === 'PUMPING' ? `${active.dailyVolumeM3 ?? 25} m³` : 'Zero-Exp'}
                      </text>
                    </g>
                  )}
                  {/* Animated Energy Flows */}
                  <line x1="188" y1="68" x2="188" y2="84" stroke="#F59E0B" strokeWidth="3" className="animate-energy-flow" />
                  <line x1="166" y1="108" x2="146" y2="108" stroke="#10B981" strokeWidth="2.5" className="animate-energy-flow" />
                  <line x1="210" y1="118" x2="226" y2="118" stroke="#22C55E" strokeWidth="2.5" className="animate-energy-flow" />
                </svg>
                <p className="text-center text-[10px] font-bold text-slate-900 bg-amber-100/90 rounded-lg py-1 mt-1">
                  {systemType === 'PUMPING'
                    ? 'Sol directo a tu bomba sin combustible ni baterías.'
                    : systemType === 'OFF_GRID'
                      ? '100% autónomo: sol de día, baterías de noche.'
                      : 'Primero el sol. La red entra solo si falta.'}
                </p>
              </div>

              {/* KPI Strip */}
              <div className="grid grid-cols-3 gap-2 pt-1 text-center">
                <div className="rounded-xl bg-[#0D1A33] p-2 border border-slate-800">
                  <p className="font-display text-sm font-black text-sky-400">{active.pvKwp} kWp</p>
                  <p className="text-[9px] text-slate-400">
                    {active.panelCount} paneles {active.panelWatts}W
                  </p>
                </div>
                <div className="rounded-xl bg-[#0D1A33] p-2 border border-slate-800">
                  <p className="font-display text-sm font-black text-emerald-400">
                    {active.batteryKwh > 0 ? `${active.batteryKwh} kWh` : `${active.inverterKw} kW`}
                  </p>
                  <p className="text-[9px] text-slate-400">
                    {active.batteryKwh > 0 ? 'banco baterías' : 'potencia salida'}
                  </p>
                </div>
                <div className="rounded-xl bg-[#0D1A33] p-2 border border-slate-800">
                  <p className="font-display text-sm font-black text-amber-400">
                    {active.dailyKwhMin}–{active.dailyKwhMax}
                  </p>
                  <p className="text-[9px] text-slate-400">kWh/día generados</p>
                </div>
              </div>

              <div className="flex items-center justify-between rounded-xl bg-[#0D1A33] px-3 py-2 border border-slate-800">
                <div>
                  <p className="text-[10px] text-slate-400">Tu nuevo recibo estimado</p>
                  <p className="font-display text-lg font-black text-sky-400">
                    ~S/ {Math.round(active.estimatedNewBillPen)}/mes
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[10px] text-slate-400">Ahorras aprox.</p>
                  <p className="font-display text-lg font-black text-[#A3FF12]">
                    S/ {Math.round(active.monthlySavingsPen)}/mes
                  </p>
                </div>
              </div>
            </div>
          )}

          {slide === 2 && (
            <div className="my-auto space-y-4">
              <div className="flex items-center gap-2 text-amber-400">
                <Sparkles className="h-5 w-5" />
                <span className="text-xs font-bold uppercase tracking-wider">Resumen de Inversión</span>
              </div>
              <div>
                <h3 className="font-display text-xl font-extrabold text-white">{active.title}</h3>
                <p className="font-display text-4xl font-black text-[#A3FF12] mt-1">
                  S/ {active.totalPen.toLocaleString('es-PE', { minimumFractionDigits: 2 })}
                </p>
                <p className="text-xs text-slate-400">Incluye IGV (18%) · Retorno estimado: {active.paybackYears} años</p>
              </div>
              <div className="space-y-1.5 text-xs">
                <div className="flex items-center gap-2 rounded-xl bg-[#0D1A33] px-3 py-2 text-slate-200">
                  <Sun className="h-4 w-4 text-amber-400 shrink-0" />
                  <span>{active.panelCount}× Paneles Solares {active.panelWatts}W ({active.pvKwp} kWp)</span>
                </div>
                <div className="flex items-center gap-2 rounded-xl bg-[#0D1A33] px-3 py-2 text-slate-200">
                  <Zap className="h-4 w-4 text-sky-400 shrink-0" />
                  <span className="truncate">{active.inverterLabel}</span>
                </div>
                {active.batteryKwh > 0 && (
                  <div className="flex items-center gap-2 rounded-xl bg-[#0D1A33] px-3 py-2 text-slate-200">
                    <BatteryCharging className="h-4 w-4 text-emerald-400 shrink-0" />
                    <span className="truncate">{active.batteryLabel}</span>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Yellow Divider + Highlight Banner */}
        <div className="border-t-2 border-amber-400 bg-[#1D4ED8] px-4 py-2 text-center">
          <p className="font-display text-xs font-bold text-white">
            {slide === 0
              ? `Tu recibo actual: S/ ${Math.round(active.currentBillPen)} en promedio`
              : slide === 1
                ? `${active.title}: ${active.panelCount} paneles${active.batteryKwh > 0 ? ` + ${active.batteryKwh} kWh` : ''}`
                : `Inversión total: S/ ${active.totalPen.toLocaleString('es-PE')} (inc. IGV)`}
          </p>
        </div>

        {/* Bottom Camera Bubble Area */}
        <div className="h-[175px] bg-[#071226] flex items-center justify-center p-3">
          <div className="w-[190px] h-[142px] rounded-2xl border-2 border-amber-400 overflow-hidden bg-slate-900 flex items-center justify-center relative">
            {cameraOn ? (
              <video ref={videoRef} autoPlay muted playsInline className="w-full h-full object-cover scale-x-[-1]" />
            ) : (
              <div className="text-center px-3">
                <Camera className="h-6 w-6 text-slate-500 mx-auto mb-1" />
                <p className="text-[10px] text-slate-400">Activa tu cámara para grabar tu explicación 9:16</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
