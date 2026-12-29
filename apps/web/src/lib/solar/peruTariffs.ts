export type PeruTariffCode = 'BT5B' | 'BT4' | 'MT3' | 'MT2';

export interface PeruTariffSpec {
  code: PeruTariffCode;
  label: string;
  description: string;
  energyOffPeakPenKwh: number;
  energyPeakPenKwh: number;
  peakDemandPenKwMonth: number;
  fixedChargesPenMonth: number;
  peakHours: string;
}

export const PERU_TARIFFS: Record<PeruTariffCode, PeruTariffSpec> = {
  BT5B: {
    code: 'BT5B',
    label: 'BT5B — Residencial / Pequeño Comercio',
    description: 'Tarifa plana de energía (ENSA, ENOSA, Hidrandina, Luz del Sur, Pluz).',
    energyOffPeakPenKwh: 0.81,
    energyPeakPenKwh: 0.81,
    peakDemandPenKwMonth: 0,
    fixedChargesPenMonth: 28,
    peakHours: 'Tarifa única 24h',
  },
  BT4: {
    code: 'BT4',
    label: 'BT4 — Comercial Baja Tensión (con Demanda)',
    description: 'Facturación de energía + potencia máxima en Hora Punta (18:00–23:00).',
    energyOffPeakPenKwh: 0.44,
    energyPeakPenKwh: 0.66,
    peakDemandPenKwMonth: 62,
    fixedChargesPenMonth: 45,
    peakHours: '18:00 – 23:00 (HP)',
  },
  MT3: {
    code: 'MT3',
    label: 'MT3 — Media Tensión Comercial / Agroindustria',
    description: 'Media tensión con cargo de potencia en Hora Punta (ideal para Peak-Shaving BESS).',
    energyOffPeakPenKwh: 0.36,
    energyPeakPenKwh: 0.54,
    peakDemandPenKwMonth: 68,
    fixedChargesPenMonth: 85,
    peakHours: '18:00 – 23:00 (HP)',
  },
  MT2: {
    code: 'MT2',
    label: 'MT2 — Media Tensión Industrial (HP / HFP)',
    description: 'Doble medición de energía y potencia en Hora Punta y Fuera de Punta.',
    energyOffPeakPenKwh: 0.29,
    energyPeakPenKwh: 0.46,
    peakDemandPenKwMonth: 76,
    fixedChargesPenMonth: 120,
    peakHours: '18:00 – 23:00 (HP)',
  },
};

export interface PeakShavingEstimate {
  tariff: PeruTariffSpec;
  shavableKw: number;
  monthlyDemandSavingsPen: number;
  monthlyEnergyShiftSavingsPen: number;
  totalMonthlyPeakShavingPen: number;
}

/**
 * Calcula el ahorro adicional por Peak-Shaving (recorte de demanda 18:00–23:00) usando el banco de baterías
 * en tarifas BT4, MT3 y MT2 del Perú.
 */
export function calculatePeakShaving(
  tariffCode: PeruTariffCode,
  batteryKwh: number,
  inverterKw: number,
): PeakShavingEstimate {
  const tariff = PERU_TARIFFS[tariffCode] ?? PERU_TARIFFS.BT5B;
  if (tariff.peakDemandPenKwMonth <= 0 || batteryKwh <= 0) {
    return {
      tariff,
      shavableKw: 0,
      monthlyDemandSavingsPen: 0,
      monthlyEnergyShiftSavingsPen: 0,
      totalMonthlyPeakShavingPen: 0,
    };
  }
  // Hora punta dura 5h (18:00-23:00); potencia sostenible con DoD 85%
  const usableKwh = batteryKwh * 0.85;
  const shavableKw = Math.round(Math.min(inverterKw * 0.85, usableKwh / 4.5) * 100) / 100;
  const monthlyDemandSavingsPen = Math.round(shavableKw * tariff.peakDemandPenKwMonth * 1.18 * 100) / 100;
  const spreadPenKwh = Math.max(0, tariff.energyPeakPenKwh - tariff.energyOffPeakPenKwh);
  const monthlyEnergyShiftSavingsPen = Math.round(usableKwh * 30 * spreadPenKwh * 1.18 * 100) / 100;
  return {
    tariff,
    shavableKw,
    monthlyDemandSavingsPen,
    monthlyEnergyShiftSavingsPen,
    totalMonthlyPeakShavingPen: Math.round((monthlyDemandSavingsPen + monthlyEnergyShiftSavingsPen) * 100) / 100,
  };
}

export interface ParsedReceiptData {
  distributor?: string;
  tariffCode?: PeruTariffCode;
  monthlyKwh?: number;
  totalBillPen?: number;
  supplyNumber?: string;
  clientName?: string;
}

/**
 * Extrae automáticamente consumo (kWh), total (S/), tarifa y distribuidora desde texto copiado/OCR
 * de un recibo eléctrico peruano (ENSA, ENOSA, Hidrandina, Luz del Sur, Pluz, SEAL).
 */
export function parsePeruvianReceiptText(raw: string): ParsedReceiptData {
  const text = raw.replace(/\s+/g, ' ');
  const out: ParsedReceiptData = {};

  if (/ENSA|ELECTRONORTE/i.test(text)) out.distributor = 'ENSA';
  else if (/ENOSA|ELECTRONOROESTE/i.test(text)) out.distributor = 'ENOSA';
  else if (/HIDRANDINA/i.test(text)) out.distributor = 'Hidrandina';
  else if (/LUZ DEL SUR/i.test(text)) out.distributor = 'Luz del Sur';
  else if (/PLUZ|ENEL/i.test(text)) out.distributor = 'Pluz Energía';
  else if (/SEAL/i.test(text)) out.distributor = 'SEAL';

  if (/\bMT2\b/i.test(text)) out.tariffCode = 'MT2';
  else if (/\bMT3\b/i.test(text)) out.tariffCode = 'MT3';
  else if (/\bBT4\b/i.test(text)) out.tariffCode = 'BT4';
  else if (/\bBT5B\b/i.test(text)) out.tariffCode = 'BT5B';

  const kwhMatch = text.match(/(?:consumo|energia\s+activa)[^0-9]{0,25}(\d{2,5}(?:[.,]\d{1,2})?)\s*kWh/i)
    ?? text.match(/(\d{2,5}(?:[.,]\d{1,2})?)\s*kWh/i);
  if (kwhMatch) out.monthlyKwh = Math.round(Number(kwhMatch[1].replace(',', '.')));

  const totalMatch =
    text.match(/TOTAL\s+A\s+PAGAR[^0-9]{0,20}(\d{2,6}(?:[.,]\d{2}))/i) ??
    text.match(/TOTAL\s+RECIBO[^0-9]{0,25}(\d{2,6}(?:[.,]\d{2}))/i) ??
    text.match(/S\/\s*\*?\s*(\d{2,6}(?:[.,]\d{2}))/i);
  if (totalMatch) out.totalBillPen = Math.round(Number(totalMatch[1].replace(',', '.')) * 100) / 100;

  const supMatch = text.match(/(?:suministro|c[oó]digo\s+es)[^0-9]{0,15}(\d{6,10})/i);
  if (supMatch) out.supplyNumber = supMatch[1];

  return out;
}
