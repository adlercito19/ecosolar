'use client';

import { useState } from 'react';
import { Copy, CheckCircle2, Send, Download, ClipboardList } from 'lucide-react';
import type { CompanyProfile, OfflineVisit, SupplierRecord } from '@/lib/offline/db';
import type { SizingProposal } from '@/lib/solar/calculator';
import { downloadSupplierRfqPdf } from '@/lib/pdf/quotePdf';

interface Props {
  visit: OfflineVisit;
  proposal: SizingProposal;
  company: CompanyProfile;
  suppliers: SupplierRecord[];
}

/**
 * Requerimiento Técnico Puro (Sin Base de Datos de Precios):
 * Genera la especificación técnica exacta para enviar por WhatsApp o PDF a cualquier proveedor
 * y solicitarle cotización con su stock y precios del día (sin revelar datos del cliente final).
 */
export function SupplierRfqCard({ visit, proposal, company, suppliers }: Props) {
  const [selectedSupId, setSelectedSupId] = useState(suppliers[0]?.id ?? '');
  const [copied, setCopied] = useState(false);

  const validMonths = visit.monthlyKwh.filter((m) => m > 0);
  const avgMonthlyKwh =
    validMonths.length > 0 ? Math.round(validMonths.reduce((a, b) => a + b, 0) / validMonths.length) : 0;

  const isPumping = visit.systemType === 'PUMPING';

  const specs: Array<{ label: string; value: string }> = [
    {
      label: 'Tipo de Sistema',
      value:
        visit.systemType === 'HYBRID'
          ? 'Híbrido (sin retorno a red pública / SBU o Inyección Cero)'
          : visit.systemType === 'OFF_GRID'
            ? 'Aislado (Off-Grid con baterías)'
            : isPumping
              ? 'Bombeo Solar Directo con Variador MPPT'
              : 'Conectado a Red (Inyección Cero)',
    },
    { label: 'Ubicación / Condición Climática', value: `${visit.district}, ${visit.department} (${visit.altitudeM} m s.n.m. · HSP ${visit.hsp})` },
    ...(avgMonthlyKwh > 0
      ? [{ label: 'Demanda Energética a Cubrir', value: `${avgMonthlyKwh} kWh/mes (~${(avgMonthlyKwh / 30).toFixed(1)} kWh/día)` }]
      : []),
    {
      label: 'Potencia Fotovoltaica (Paneles)',
      value: `${proposal.pvKwp} kWp (aprox. ${proposal.panelCount} paneles de ${proposal.panelWatts}W bifacial N-Type)`,
    },
    {
      label: isPumping ? 'Variador de Bombeo Solar' : 'Inversor Principal',
      value: isPumping
        ? `${proposal.inverterKw} kW (${visit.existingPumpVoltage.replace('_', ' ')}) — Bus DC compatible`
        : `${proposal.inverterKw} kW · ${visit.gridVoltage.replace('_', ' ')} · Banco ${visit.systemVoltage}V`,
    },
    ...(proposal.batteryKwh > 0
      ? [
          {
            label: 'Banco de Baterías Requerido',
            value: `${proposal.batteryKwh} kWh (${visit.batteryChem}, ${visit.systemVoltage}V · ${proposal.batteryCount} módulo/s)`,
          },
        ]
      : []),
    ...(isPumping && proposal.tdhM
      ? [
          {
            label: 'Datos Hidráulicos Bombeo',
            value: `Caudal ${visit.dailyVolumeM3} m³/día · TDH ${proposal.tdhM} m · Bomba ${proposal.pumpLabel ?? 'sumergible solar'}`,
          },
        ]
      : []),
    {
      label: 'Estructura de Montaje',
      value: `Para ${proposal.panelCount} paneles sobre techo ${visit.roofType} (aluminio anodizado + pernería inox)`,
    },
    {
      label: 'Cableado Solar DC',
      value: `${Math.max(20, Math.round((visit.distancePanelsToInverterM || 15) * 2 + 2))} m total (${proposal.dcCableMm2} mm² Rojo/Negro) + conectores MC4`,
    },
    {
      label: 'Tablero y Protecciones',
      value: `Caja DC-AC + ITM DC ${proposal.dcBreakerA}A + ITM AC ${proposal.acBreakerA}A + SPD DC/AC Tipo 2 + bornera tierra`,
    },
  ];

  const rfqCode = `RFQ-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}`;

  const whatsappText = [
    `Hola, somos *${company.companyName}* (RUC ${company.ruc}).`,
    `Por favor cotizarnos los equipos disponibles en stock (con precios vigentes inc. IGV y tiempo de despacho) para cubrir el siguiente requerimiento técnico (${rfqCode}):`,
    '',
    ...specs.map((s) => `• *${s.label}:* ${s.value}`),
    '',
    `Por favor indicar marcas disponibles en almacén, fichas técnicas y costo de envío a ${visit.department}. ¡Gracias!`,
  ].join('\n');

  const selectedSupplier = suppliers.find((s) => s.id === selectedSupId);

  return (
    <div className="space-y-4">
      <div className="solar-card p-5 space-y-4 border-sky-500/40">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
              <ClipboardList className="h-5 w-5 text-[#A3FF12]" />
              Requerimiento Técnico para Proveedor (Sin Base de Datos de Precios)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Envía exactamente la demanda y capacidades calculadas a tus proveedores para que te cotizen con su stock y precios del día (sin mostrar el nombre de tu cliente).
            </p>
          </div>
          <span className="rounded-full bg-sky-500/15 border border-sky-500/35 px-3 py-1 font-mono text-xs font-bold text-sky-300">
            {rfqCode}
          </span>
        </div>

        {/* Technical Specs Grid */}
        <div className="grid md:grid-cols-2 gap-2.5">
          {specs.map((s) => (
            <div key={s.label} className="rounded-xl bg-slate-900/80 border border-slate-800 px-3.5 py-2.5">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">{s.label}</p>
              <p className="text-xs font-semibold text-white mt-0.5">{s.value}</p>
            </div>
          ))}
        </div>

        {/* Supplier selector + Actions */}
        <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-800">
          <select
            className="input-solar text-xs max-w-xs"
            value={selectedSupId}
            onChange={(e) => setSelectedSupId(e.target.value)}
          >
            <option value="">Enviar a cualquier proveedor...</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} {s.phone ? `(${s.phone})` : ''}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => {
              const phone = (selectedSupplier?.phone ?? '').replace(/\D/g, '');
              const url = phone
                ? `https://wa.me/51${phone}?text=${encodeURIComponent(whatsappText)}`
                : `https://wa.me/?text=${encodeURIComponent(whatsappText)}`;
              window.open(url, '_blank');
            }}
            className="btn-solar-lime text-xs"
          >
            <Send className="h-3.5 w-3.5" /> Enviar por WhatsApp al Proveedor
          </button>

          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(whatsappText);
              setCopied(true);
              setTimeout(() => setCopied(false), 2500);
            }}
            className="rounded-xl bg-slate-800 hover:bg-slate-700 px-3.5 py-2 text-xs font-semibold text-white inline-flex items-center gap-1.5"
          >
            {copied ? <CheckCircle2 className="h-3.5 w-3.5 text-[#A3FF12]" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copiado' : 'Copiar Texto'}
          </button>

          <button
            type="button"
            onClick={() =>
              downloadSupplierRfqPdf({
                rfqCode,
                company,
                location: `${visit.district}, ${visit.department}`,
                systemType: visit.systemType,
                specs,
                notes: [
                  'Cotizar equipos disponibles en stock inmediato con precios en Soles (inc. IGV) o Dólares indicando IGV.',
                  'Adjuntar fichas técnicas (Voc, Vmp, Isc, rango MPPT) y garantías oficiales de fabricante.',
                  `Indicar plazo de entrega y modalidad de envío a ${visit.department}.`,
                ],
              })
            }
            className="btn-solar-blue text-xs"
          >
            <Download className="h-3.5 w-3.5" /> Descargar PDF Requerimiento
          </button>
        </div>
      </div>
    </div>
  );
}
