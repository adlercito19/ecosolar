import type { CatalogItem } from '@/lib/offline/db';

export type SpecStatus = 'EXACT' | 'ESTIMATED';

export interface InferredSpecsResult {
  specs: Record<string, number | string | boolean>;
  status: SpecStatus;
  note: string;
}

/**
 * Infiere especificaciones eléctricas seguras a partir del nombre del producto cuando
 * proviene de un proveedor (web/Excel/PDF) sin ficha técnica completa, evitando que el
 * motor de dimensionamiento bloquee cotizaciones.
 */
export function inferSpecsFromName(
  category: CatalogItem['category'],
  name: string,
  existing: Record<string, number | string | boolean> = {},
): InferredSpecsResult {
  const n = name.toUpperCase();

  if (category === 'PV_MODULE') {
    const wMatch = n.match(/(\d{3,4})\s*W/);
    const pmaxW = Number(existing.pmaxW ?? (wMatch ? Number(wMatch[1]) : 550));
    const hasExact = Boolean(existing.vocV && existing.vmpV && existing.iscA);
    const isHighPower = pmaxW >= 580;
    const specs: Record<string, number | string | boolean> = {
      pmaxW,
      vocV: Number(existing.vocV ?? (isHighPower ? 49.5 : 49.0)),
      vmpV: Number(existing.vmpV ?? (isHighPower ? 41.8 : 41.0)),
      iscA: Number(existing.iscA ?? (isHighPower ? 15.8 : 14.0)),
      impA: Number(existing.impA ?? (isHighPower ? 14.8 : 13.4)),
      noctC: Number(existing.noctC ?? 45),
      areaM2: Number(existing.areaM2 ?? (isHighPower ? 2.7 : 2.58)),
      tempCoeffVocPct: Number(existing.tempCoeffVocPct ?? -0.25),
      specStatus: hasExact ? 'EXACT' : 'ESTIMATED',
    };
    return {
      specs,
      status: hasExact ? 'EXACT' : 'ESTIMATED',
      note: hasExact
        ? 'Ficha técnica completa'
        : `Ficha estimada para módulo ${pmaxW}W — verificar Voc/Isc en ficha oficial antes de instalar`,
    };
  }

  if (category === 'INVERTER') {
    const kwMatch = n.match(/(\d+(?:[.,]\d+)?)\s*KW/);
    const wMatch = n.match(/(\d{4,5})\s*(?:W|VA)/);
    const ratedKw = Number(
      existing.ratedKw ??
        (kwMatch ? Number(kwMatch[1].replace(',', '.')) : wMatch ? Math.round((Number(wMatch[1]) / 1000) * 10) / 10 : 5),
    );
    const vBatMatch = n.match(/(12|24|48)\s*V/);
    const vDcMatch = n.match(/(\d{3})\s*VDC/);
    const hasExact = Boolean(existing.ratedKw && existing.maxVocV && existing.mpptCount);
    const isPremium = /DEYE|HUAWEI|FRONIUS|VICTRON|SUN-\d+K/i.test(n);
    const specs: Record<string, number | string | boolean> = {
      ratedKw,
      maxPvKw: Number(existing.maxPvKw ?? Math.round(ratedKw * 1.25 * 10) / 10),
      batteryVoltageV: Number(existing.batteryVoltageV ?? (vBatMatch ? Number(vBatMatch[1]) : ratedKw >= 4 ? 48 : 24)),
      maxVocV: Number(existing.maxVocV ?? (vDcMatch ? Number(vDcMatch[1]) : 450)),
      mpptCount: Number(existing.mpptCount ?? (ratedKw >= 6 && isPremium ? 2 : 1)),
      mpptVmin: Number(existing.mpptVmin ?? 120),
      mpptVmax: Number(existing.mpptVmax ?? 430),
      mpptMaxA: Number(existing.mpptMaxA ?? 18),
      zeroExport: Boolean(existing.zeroExport ?? true),
      tier: String(existing.tier ?? (isPremium ? 'PREMIUM' : 'STANDARD')),
      specStatus: hasExact ? 'EXACT' : 'ESTIMATED',
    };
    return {
      specs,
      status: hasExact ? 'EXACT' : 'ESTIMATED',
      note: hasExact
        ? 'Ficha técnica completa'
        : `MPPT estimado (${specs.maxVocV}VDC / ${specs.mpptCount} MPPT) — confirmar rango MPPT antes de cablear strings`,
    };
  }

  if (category === 'BATTERY') {
    const isLfp = /LITIO|LIFEPO4|LFP|51\.2/i.test(n);
    const vMatch = n.match(/(12|24|48|51\.2)\s*V/);
    const ahMatch = n.match(/(\d{2,3})\s*AH/);
    const kwhMatch = n.match(/(\d+(?:[.,]\d+)?)\s*KWH/);
    const voltageV = Number(existing.voltageV ?? (vMatch ? Number(vMatch[1]) : isLfp ? 51.2 : 12));
    const ah = Number(existing.ah ?? (ahMatch ? Number(ahMatch[1]) : isLfp ? 100 : 200));
    const kwh = Number(
      existing.kwh ?? (kwhMatch ? Number(kwhMatch[1].replace(',', '.')) : Math.round(((voltageV * ah) / 1000) * 100) / 100),
    );
    const hasExact = Boolean(existing.voltageV && existing.ah && existing.kwh);
    const specs: Record<string, number | string | boolean> = {
      voltageV,
      ah,
      kwh,
      chemistry: String(existing.chemistry ?? (isLfp ? 'LIFEPO4' : n.includes('AGM') ? 'AGM' : 'GEL')),
      dod: Number(existing.dod ?? (isLfp ? 0.85 : 0.5)),
      specStatus: hasExact ? 'EXACT' : 'ESTIMATED',
    };
    return {
      specs,
      status: hasExact ? 'EXACT' : 'ESTIMATED',
      note: hasExact ? 'Ficha técnica completa' : `Capacidad inferida (${kwh} kWh · ${specs.chemistry})`,
    };
  }

  return { specs: { ...existing, specStatus: 'EXACT' }, status: 'EXACT', note: 'Sin parámetros críticos requeridos' };
}
