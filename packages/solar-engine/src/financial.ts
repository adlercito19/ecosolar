/**
 * Producción, ahorro y retorno de la inversión. Ver §14.
 */
import { DAYS_IN_MONTH } from './solar';

export function monthlyProductionKwh(kwp: number, hspMonthly: readonly number[], prMonthly: readonly number[]): number[] {
  return hspMonthly.map((h, i) => kwp * h * prMonthly[i]! * DAYS_IN_MONTH[i]!);
}

export interface FinancialInput {
  investment: number;
  /** Precio de la energía [moneda/kWh]. */
  tariffPerKwh: number;
  /** Consumo mensual (1 a 12 meses; si faltan se completan con el promedio). */
  monthlyConsumptionKwh: number[];
  /** Producción mensual del año 1 [kWh]. */
  productionMonthlyKwh: number[];
  /**
   * Fracción del consumo que ocurre con sol. Con inyección cero, la energía aprovechable
   * en el mes es min(producción, consumo × daytimeFraction).
   */
  daytimeFraction: number;
  zeroExport: boolean;
  years?: number;
  degradationPerYear?: number;
  tariffEscalationPerYear?: number;
  discountRate?: number;
  omCostPerYear?: number;
  replacements?: Array<{ year: number; cost: number }>;
}

export interface FinancialResult {
  selfConsumedKwhYear1: number;
  savingsYear1: number;
  simplePaybackYears?: number;
  npv: number;
  irr?: number;
  cashflows: number[];
}

function fill12(values: number[]): number[] {
  const avg = values.reduce((a, b) => a + b, 0) / values.length;
  return Array.from({ length: 12 }, (_, i) => values[i] ?? avg);
}

export function npvOf(rate: number, cashflows: readonly number[]): number {
  return cashflows.reduce((acc, cf, t) => acc + cf / (1 + rate) ** t, 0);
}

export function irrOf(cashflows: readonly number[]): number | undefined {
  let lo = -0.99;
  let hi = 1;
  let fLo = npvOf(lo, cashflows);
  const fHi = npvOf(hi, cashflows);
  if (fLo * fHi > 0) return undefined;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    const fMid = npvOf(mid, cashflows);
    if (Math.abs(fMid) < 1e-7) return mid;
    if (fLo * fMid < 0) hi = mid;
    else {
      lo = mid;
      fLo = fMid;
    }
  }
  return (lo + hi) / 2;
}

export function financialAnalysis(input: FinancialInput): FinancialResult {
  const years = input.years ?? 25;
  const deg = input.degradationPerYear ?? 0.005;
  const esc = input.tariffEscalationPerYear ?? 0.03;
  const rate = input.discountRate ?? 0.08;
  const om = input.omCostPerYear ?? 0;
  const consumption = fill12(input.monthlyConsumptionKwh);

  const usableYear = (factor: number): number =>
    input.productionMonthlyKwh.reduce((acc, p, m) => {
      const cap = input.zeroExport ? consumption[m]! * input.daytimeFraction : consumption[m]!;
      return acc + Math.min(p * factor, cap);
    }, 0);

  const cashflows: number[] = [-input.investment];
  let selfConsumedYear1 = 0;
  let savingsYear1 = 0;
  let cumulative = -input.investment;
  let payback: number | undefined;

  for (let y = 1; y <= years; y++) {
    const kwh = usableYear((1 - deg) ** (y - 1));
    const savings = kwh * input.tariffPerKwh * (1 + esc) ** (y - 1);
    const replacement = (input.replacements ?? []).filter((r) => r.year === y).reduce((a, r) => a + r.cost, 0);
    const cf = savings - om - replacement;
    if (y === 1) {
      selfConsumedYear1 = kwh;
      savingsYear1 = savings;
    }
    if (payback === undefined && cumulative + cf >= 0 && cf > 0) {
      payback = y - 1 + -cumulative / cf;
    }
    cumulative += cf;
    cashflows.push(cf);
  }

  return {
    selfConsumedKwhYear1: selfConsumedYear1,
    savingsYear1,
    simplePaybackYears: payback,
    npv: npvOf(rate, cashflows),
    irr: irrOf(cashflows),
    cashflows,
  };
}
