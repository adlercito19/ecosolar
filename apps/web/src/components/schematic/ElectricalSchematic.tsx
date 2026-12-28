'use client';

import { Printer, CheckCircle2, ShieldAlert } from 'lucide-react';
import type { SizingProposal } from '@/lib/solar/calculator';
import type { SystemType } from '@/lib/offline/db';

interface Props {
  projectTitle: string;
  systemType: SystemType;
  proposal: SizingProposal;
}

export function ElectricalSchematic({ projectTitle, systemType, proposal }: Props) {
  const isPumping = systemType === 'PUMPING';
  const hasBattery = proposal.batteryKwh > 0 && !isPumping;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-lg font-bold text-white">
            Plano Eléctrico Unifilar y Guía de Instalación
          </h3>
          <p className="text-xs text-slate-400">
            Generado automáticamente desde el motor CNE-Utilización / IEC 62548 · {projectTitle}
          </p>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="btn-solar-blue text-xs"
        >
          <Printer className="h-4 w-4" /> Imprimir / Guardar PDF
        </button>
      </div>

      {/* Technical Unifilar SVG */}
      <div className="rounded-2xl bg-[#0B1222] border border-slate-700/80 p-4 overflow-x-auto">
        <svg viewBox="0 0 920 360" className="w-full min-w-[720px] h-auto">
          <defs>
            <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#38BDF8" />
            </marker>
          </defs>

          {/* Grid background */}
          <rect width="920" height="360" rx="12" fill="#0B1222" />
          <text x="20" y="28" fill="#94A3B8" fontSize="11" fontWeight="bold">
            DIAGRAMA UNIFILAR TÉCNICO — {systemType} ({proposal.pvKwp} kWp)
          </text>

          {/* 1. PV Array */}
          <rect x="20" y="65" width="155" height="115" rx="10" fill="#1E293B" stroke="#FACC15" strokeWidth="2" />
          <text x="97" y="88" textAnchor="middle" fill="#FACC15" fontSize="11" fontWeight="bold">
            CAMPO FOTOVOLTAICO
          </text>
          <text x="97" y="108" textAnchor="middle" fill="#F8FAFC" fontSize="11">
            {proposal.panelCount}× Panel {proposal.panelWatts}W
          </text>
          <text x="97" y="126" textAnchor="middle" fill="#38BDF8" fontSize="10" fontWeight="bold">
            {proposal.stringsParallel} String(s) × {proposal.stringsSeries} en serie
          </text>
          <text x="97" y="146" textAnchor="middle" fill="#94A3B8" fontSize="9.5">
            Potencia total: {proposal.pvKwp} kWp
          </text>
          <text x="97" y="164" textAnchor="middle" fill="#94A3B8" fontSize="9">
            Estructura Aluminio + Tierra
          </text>

          {/* Cable DC */}
          <line x1="175" y1="122" x2="245" y2="122" stroke="#F59E0B" strokeWidth="3" markerEnd="url(#arrow)" />
          <text x="210" y="112" textAnchor="middle" fill="#FCD34D" fontSize="9" fontWeight="bold">
            PV1-F {proposal.dcCableMm2}mm²
          </text>
          <text x="210" y="138" textAnchor="middle" fill="#94A3B8" fontSize="8.5">
            Rojo (+) / Negro (-)
          </text>

          {/* 2. DC Protection Box */}
          <rect x="248" y="65" width="150" height="115" rx="10" fill="#1E293B" stroke="#F59E0B" strokeWidth="2" />
          <text x="323" y="88" textAnchor="middle" fill="#F59E0B" fontSize="11" fontWeight="bold">
            TABLERO DC
          </text>
          <text x="323" y="109" textAnchor="middle" fill="#F8FAFC" fontSize="10">
            Fusible PV gPV {proposal.dcBreakerA}A
          </text>
          <text x="323" y="127" textAnchor="middle" fill="#F8FAFC" fontSize="10">
            Seccionador DC 1000V
          </text>
          <text x="323" y="145" textAnchor="middle" fill="#38BDF8" fontSize="10">
            SPD DC Tipo 2
          </text>
          <text x="323" y="164" textAnchor="middle" fill="#94A3B8" fontSize="8.5">
            Descarga a Pozo Tierra
          </text>

          {/* Line to Inverter */}
          <line x1="398" y1="122" x2="455" y2="122" stroke="#F59E0B" strokeWidth="3" markerEnd="url(#arrow)" />

          {/* 3. Inverter / VFD */}
          <rect x="458" y="55" width="175" height="135" rx="10" fill="#172554" stroke="#38BDF8" strokeWidth="2.5" />
          <text x="545" y="80" textAnchor="middle" fill="#38BDF8" fontSize="11" fontWeight="bold">
            {isPumping ? 'VARIADOR SOLAR MPPT' : 'INVERSOR PRINCIPAL'}
          </text>
          <text x="545" y="102" textAnchor="middle" fill="#FFFFFF" fontSize="12" fontWeight="bold">
            {proposal.inverterKw} kW
          </text>
          <text x="545" y="122" textAnchor="middle" fill="#CBD5E1" fontSize="9">
            {proposal.inverterLabel.slice(0, 28)}
          </text>
          <text x="545" y="142" textAnchor="middle" fill="#A3FF12" fontSize="9.5" fontWeight="bold">
            {isPumping ? 'Arranque suave + Sensor Pozo' : systemType === 'HYBRID' ? 'Inyección Cero (CT)' : 'Onda Senoidal Pura'}
          </text>
          <text x="545" y="164" textAnchor="middle" fill="#94A3B8" fontSize="9">
            Chasis a tierra (6 mm² verde)
          </text>

          {/* 4. Battery Bank (Below Inverter if applicable) */}
          {hasBattery && (
            <g>
              <line x1="545" y1="190" x2="545" y2="235" stroke="#10B981" strokeWidth="3" />
              <text x="595" y="216" fill="#34D399" fontSize="9" fontWeight="bold">
                Cable {proposal.batteryCableMm2}mm² + Fusible NH/T
              </text>
              <rect x="448" y="238" width="195" height="90" rx="10" fill="#064E3B" stroke="#10B981" strokeWidth="2" />
              <text x="545" y="260" textAnchor="middle" fill="#6EE7B7" fontSize="11" fontWeight="bold">
                BANCO DE BATERÍAS
              </text>
              <text x="545" y="280" textAnchor="middle" fill="#FFFFFF" fontSize="11" fontWeight="bold">
                {proposal.batteryKwh} kWh ({proposal.batteryCount} und.)
              </text>
              <text x="545" y="298" textAnchor="middle" fill="#A7F3D0" fontSize="9">
                Comunicación BMS CAN/RS485
              </text>
              <text x="545" y="314" textAnchor="middle" fill="#A7F3D0" fontSize="8.5">
                Seccionador DC de Batería
              </text>
            </g>
          )}

          {/* Cable AC to Output */}
          <line x1="633" y1="122" x2="705" y2="122" stroke="#38BDF8" strokeWidth="3" markerEnd="url(#arrow)" />
          <text x="669" y="112" textAnchor="middle" fill="#7DD3FC" fontSize="9" fontWeight="bold">
            Cable {proposal.acCableMm2}mm²
          </text>

          {/* 5. AC Board / Pump */}
          <rect x="708" y="65" width="190" height="115" rx="10" fill="#1E293B" stroke="#38BDF8" strokeWidth="2" />
          <text x="803" y="88" textAnchor="middle" fill="#38BDF8" fontSize="11" fontWeight="bold">
            {isPumping ? 'ELECTROBOMBA SOLAR' : 'TABLERO AC / CARGAS'}
          </text>
          {isPumping ? (
            <>
              <text x="803" y="110" textAnchor="middle" fill="#F8FAFC" fontSize="10">
                {proposal.pumpLabel?.slice(0, 26) ?? 'Bomba Sumergible'}
              </text>
              <text x="803" y="129" textAnchor="middle" fill="#A3FF12" fontSize="10">
                Sensor Nivel Seco + Boya Tanque
              </text>
              <text x="803" y="148" textAnchor="middle" fill="#94A3B8" fontSize="9">
                Cable sumergible 3×{proposal.acCableMm2}mm² + T
              </text>
            </>
          ) : (
            <>
              <text x="803" y="109" textAnchor="middle" fill="#F8FAFC" fontSize="10">
                ITMG AC {proposal.acBreakerA}A + Dif. 30mA
              </text>
              <text x="803" y="127" textAnchor="middle" fill="#F8FAFC" fontSize="10">
                SPD AC Tipo 2 (275V)
              </text>
              <text x="803" y="145" textAnchor="middle" fill="#A3FF12" fontSize="10">
                {systemType === 'HYBRID' ? 'Sensor CT en Acometida Red' : 'Tablero Cargas Críticas'}
              </text>
              <text x="803" y="164" textAnchor="middle" fill="#94A3B8" fontSize="8.5">
                CNE-Utilización Perú
              </text>
            </>
          )}

          {/* Grounding Bar */}
          <line x1="97" y1="180" x2="97" y2="335" stroke="#22C55E" strokeWidth="1.5" strokeDasharray="4 4" />
          <line x1="323" y1="180" x2="323" y2="335" stroke="#22C55E" strokeWidth="1.5" strokeDasharray="4 4" />
          <line x1="97" y1="335" x2="390" y2="335" stroke="#22C55E" strokeWidth="2" />
          <rect x="190" y="318" width="175" height="30" rx="6" fill="#052E16" stroke="#22C55E" strokeWidth="1.5" />
          <text x="277" y="337" textAnchor="middle" fill="#86EFAC" fontSize="10" fontWeight="bold">
            POZO A TIERRA (R ≤ 5 Ω)
          </text>
        </svg>
      </div>

      {/* Technician Step-by-Step Guide */}
      <div className="grid md:grid-cols-2 gap-4">
        <div className="solar-card p-4 space-y-2.5">
          <h4 className="font-display text-sm font-bold text-white flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-[#A3FF12]" />
            Manual Rápido de Instalación en Campo
          </h4>
          <ol className="list-decimal list-inside space-y-1.5 text-xs text-slate-300 leading-relaxed">
            <li>Orientar los {proposal.panelCount} paneles hacia el <strong>Norte geográfico</strong> (inclinación mínima 12°–15° para autolimpieza).</li>
            <li>Conectar <strong>{proposal.stringsParallel} string(s) de {proposal.stringsSeries} paneles en serie</strong> usando cable solar PV1-F {proposal.dcCableMm2} mm² y conectores MC4 certificados.</li>
            <li>Instalar Tablero DC con fusibles {proposal.dcBreakerA}A, seccionador y SPD DC Tipo 2 conectado al pozo a tierra.</li>
            {hasBattery && (
              <li>Conectar banco de baterías ({proposal.batteryKwh} kWh) con cable flexible {proposal.batteryCableMm2} mm², fusible principal y cable BMS CAN/RS485 al inversor.</li>
            )}
            <li>
              {isPumping
                ? 'Instalar sensor de nivel seco en pozo y boya en reservorio; configurar frecuencia mínima/máxima en variador solar.'
                : `Instalar Tablero AC con ITMG ${proposal.acBreakerA}A, diferencial 30mA, SPD AC${systemType === 'HYBRID' ? ' y pinza CT de inyección cero en la fase principal' : ''}.`}
            </li>
            <li>Verificar polaridad DC y tensión Voc en vacío antes de cerrar el seccionador.</li>
          </ol>
        </div>

        <div className="solar-card p-4 space-y-2.5">
          <h4 className="font-display text-sm font-bold text-white flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-amber-400" />
            Verificaciones del Motor Técnico
          </h4>
          <div className="space-y-2">
            {proposal.checks.map((c, idx) => (
              <div
                key={idx}
                className={`rounded-xl px-3 py-2 text-xs border ${
                  c.level === 'ok'
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                    : c.level === 'warn'
                      ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                      : 'bg-red-500/10 border-red-500/30 text-red-200'
                }`}
              >
                {c.message}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
