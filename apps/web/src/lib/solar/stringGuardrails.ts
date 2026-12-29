export type GuardrailLevel = 'ok' | 'warn' | 'fail';

export interface GuardrailCheck {
  id: string;
  label: string;
  valueText: string;
  limitText: string;
  level: GuardrailLevel;
  detail: string;
}

export interface StringGuardrailResult {
  stringsSeries: number;
  stringsParallel: number;
  vocColdV: number;
  vmpHotV: number;
  iscTotalA: number;
  dcAcRatio: number;
  overall: GuardrailLevel;
  checks: GuardrailCheck[];
}

export function evaluateStringGuardrails(params: {
  panelCount: number;
  panelWatts: number;
  panelVocV: number;
  panelVmpV: number;
  panelIscA: number;
  tempCoeffVocPct?: number; // e.g. -0.25 %/°C
  inverterKw: number;
  inverterMaxVocV: number;
  inverterMpptMinV: number;
  inverterMpptMaxV: number;
  inverterMpptMaxA: number;
  mpptCount: number;
  siteTMinC: number;
}): StringGuardrailResult {
  const {
    panelCount,
    panelWatts,
    panelVocV,
    panelVmpV,
    panelIscA,
    tempCoeffVocPct = -0.25,
    inverterKw,
    inverterMaxVocV,
    inverterMpptMinV,
    inverterMpptMaxV,
    inverterMpptMaxA,
    mpptCount,
    siteTMinC,
  } = params;

  const beta = tempCoeffVocPct / 100; // negative
  const vocPerPanelCold = panelVocV * (1 + beta * (siteTMinC - 25));
  const vmpPerPanelHot = panelVmpV * (1 + -0.0034 * (65 - 25)); // cell temp ~65°C

  const maxPerString = Math.max(1, Math.floor((inverterMaxVocV * 0.95) / vocPerPanelCold));
  const stringsParallel = panelCount > maxPerString ? Math.ceil(panelCount / maxPerString) : 1;
  const stringsSeries = Math.max(1, Math.ceil(panelCount / stringsParallel));

  const vocColdV = Math.round(stringsSeries * vocPerPanelCold * 10) / 10;
  const vmpHotV = Math.round(stringsSeries * vmpPerPanelHot * 10) / 10;
  const stringsPerMppt = Math.ceil(stringsParallel / Math.max(1, mpptCount));
  const iscTotalA = Math.round(stringsPerMppt * panelIscA * 1.25 * 10) / 10;
  const pvKw = (panelCount * panelWatts) / 1000;
  const dcAcRatio = inverterKw > 0 ? Math.round((pvKw / inverterKw) * 100) / 100 : 0;

  const checks: GuardrailCheck[] = [];

  // 1. Cold Voc safety
  const vocLevel: GuardrailLevel =
    vocColdV > inverterMaxVocV ? 'fail' : vocColdV > inverterMaxVocV * 0.92 ? 'warn' : 'ok';
  checks.push({
    id: 'VOC_COLD',
    label: `Voc en frío (${siteTMinC}°C)`,
    valueText: `${vocColdV} V`,
    limitText: `Máx. ${inverterMaxVocV} V`,
    level: vocLevel,
    detail:
      vocLevel === 'fail'
        ? 'PELIGRO: supera el voltaje máximo DC del inversor en mañanas frías. Dividir en más strings.'
        : vocLevel === 'warn'
          ? 'Margen ajustado (< 8% de reserva en frío).'
          : `Configuración ${stringsParallel}S × ${stringsSeries}P segura para temperatura mínima del sitio.`,
  });

  // 2. Hot Vmp inside MPPT window
  const vmpLevel: GuardrailLevel =
    vmpHotV < inverterMpptMinV ? 'fail' : vmpHotV > inverterMpptMaxV ? 'warn' : 'ok';
  checks.push({
    id: 'VMP_HOT',
    label: 'Ventana MPPT en calor (65°C)',
    valueText: `${vmpHotV} V`,
    limitText: `${inverterMpptMinV}–${inverterMpptMaxV} V`,
    level: vmpLevel,
    detail:
      vmpLevel === 'fail'
        ? 'Voltaje muy bajo en horas calientes: el MPPT podría no arrancar. Aumentar paneles en serie.'
        : vmpLevel === 'warn'
          ? 'Vmp ligeramente por encima del rango óptimo MPPT.'
          : 'Operación óptima dentro del rango MPPT todo el año.',
  });

  // 3. Isc × 1.25 per MPPT
  const iscLevel: GuardrailLevel =
    iscTotalA > inverterMpptMaxA * 1.1 ? 'fail' : iscTotalA > inverterMpptMaxA ? 'warn' : 'ok';
  checks.push({
    id: 'ISC_MPPT',
    label: 'Corriente Isc × 1.25 / MPPT',
    valueText: `${iscTotalA} A`,
    limitText: `Máx. ${inverterMpptMaxA} A`,
    level: iscLevel,
    detail:
      iscLevel === 'fail'
        ? 'Sobrecarga de corriente en entrada MPPT. Usar inversor con 2 MPPT o mayor corriente.'
        : iscLevel === 'warn'
          ? 'Posible recorte leve en picos de sobreirradiancia.'
          : 'Corriente segura con factor 1.25 IEC 62548.',
  });

  // 4. DC/AC Ratio
  const ratioLevel: GuardrailLevel =
    dcAcRatio > 1.35 || dcAcRatio < 0.45 ? 'warn' : 'ok';
  checks.push({
    id: 'DC_AC',
    label: 'Relación DC / AC',
    valueText: `${dcAcRatio}×`,
    limitText: 'Óptimo 0.65–1.30×',
    level: ratioLevel,
    detail:
      dcAcRatio > 1.35
        ? 'Arreglo FV sobredimensionado respecto al inversor (posible recorte al mediodía).'
        : dcAcRatio < 0.45
          ? 'Inversor holgado respecto a paneles (permite futura ampliación de paneles).'
          : 'Relación DC/AC equilibrada para máxima eficiencia.',
  });

  const overall: GuardrailLevel = checks.some((c) => c.level === 'fail')
    ? 'fail'
    : checks.some((c) => c.level === 'warn')
      ? 'warn'
      : 'ok';

  return { stringsSeries, stringsParallel, vocColdV, vmpHotV, iscTotalA, dcAcRatio, overall, checks };
}
