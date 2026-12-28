/**
 * Validación de datos externos (formulario de campo, base de datos, importadores)
 * antes de entrar al motor. Los mensajes están en español para mostrarse al usuario.
 */
import { z } from 'zod';
import { designSystem, type DesignInput, type DesignResult } from './design';
import { resolveParams, type DeepPartial, type EngineParams } from './params';
import type { Catalog } from './types';

const pos = (label: string) => z.number({ error: `${label}: debe ser un número` }).positive(`${label}: debe ser mayor que 0`);
const nonNeg = (label: string) => z.number().nonnegative(`${label}: no puede ser negativo`);
const fraction = (label: string) => z.number().min(0, `${label}: mínimo 0`).max(1, `${label}: máximo 1`);
const monthly = (label: string) => z.array(z.number()).length(12, `${label}: se requieren 12 valores mensuales`);

export const SiteSchema = z.object({
  latitudeDeg: z.number().min(-90).max(90),
  longitudeDeg: z.number().min(-180).max(180),
  altitudeM: z.number().min(-100).max(6500),
  azimuthDeg: z.number().min(0).max(360),
  tiltDeg: z.number().min(0).max(90),
  availableAreaM2: pos('Área disponible').optional(),
  shadingLoss: fraction('Pérdida por sombras').optional(),
  dustyEnvironment: z.boolean().optional(),
});

export const SolarResourceSchema = z.object({
  ghiKwhM2Day: monthly('Irradiación horizontal').refine((a) => a.every((v) => v > 0 && v < 12), 'Irradiación fuera de rango (0–12 kWh/m²·día)'),
  tAvgC: monthly('Temperatura media'),
  tMaxC: monthly('Temperatura máxima'),
  tMinRecordC: z.number().min(-40).max(40),
  source: z.string().min(1),
  poaKwhM2Day: monthly('Irradiación en el plano').optional(),
});

export const LoadSchema = z.object({
  name: z.string().min(1),
  quantity: z.number().int().positive(),
  powerW: pos('Potencia'),
  hoursPerDay: z.number().min(0).max(24),
  daysPerWeek: z.number().min(0).max(7),
  kind: z.enum(['AC', 'DC']),
  schedule: z.enum(['DAY', 'NIGHT', 'BOTH']),
  nightShare: fraction('Fracción nocturna').optional(),
  surgeFactor: z.number().min(1).max(10),
  critical: z.boolean(),
});

export const DemandInputSchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('BILLS'),
    monthlyKwh: z.array(nonNeg('Consumo')).min(1, 'Ingresar al menos un mes de consumo').max(12),
    nightFraction: fraction('Fracción nocturna'),
    useWorstMonth: z.boolean().optional(),
    peakPowerW: pos('Potencia pico').optional(),
    surgePowerW: pos('Potencia de arranque').optional(),
  }),
  z.object({
    mode: z.literal('LOADS'),
    loads: z.array(LoadSchema).min(1, 'Registrar al menos una carga'),
    simultaneityFactor: fraction('Factor de simultaneidad'),
  }),
]);

export const DesignInputSchema = z
  .object({
    systemType: z.enum(['ON_GRID', 'OFF_GRID', 'HYBRID']),
    site: SiteSchema,
    resource: SolarResourceSchema,
    demand: DemandInputSchema,
    supply: z.enum(['MONO_220', 'TRI_220', 'TRI_380']).optional(),
    coverage: fraction('Cobertura').optional(),
    gridExport: z.enum(['NONE', 'ALLOWED']).optional(),
    storageGoal: z.enum(['BACKUP', 'NIGHT']).optional(),
    gridBackup: z.boolean().optional(),
    autonomyDays: z.number().min(0.5).max(10).optional(),
    backupHours: z.number().positive().max(72).optional(),
    batteryRoomMinTempC: z.number().min(-40).max(50).optional(),
    distances: z.object({
      pvToInverterM: pos('Distancia paneles–inversor'),
      inverterToBoardM: pos('Distancia inversor–tablero'),
      batteryToInverterM: pos('Distancia batería–inversor').optional(),
    }),
  })
  .superRefine((v, ctx) => {
    if (v.systemType !== 'OFF_GRID' && !v.supply) {
      ctx.addIssue({ code: 'custom', path: ['supply'], message: 'Indicar el tipo de suministro eléctrico' });
    }
    // Híbrido para la noche: la batería se dimensiona con el consumo nocturno, no con horas de respaldo.
    if (v.systemType === 'HYBRID' && v.backupHours === undefined && v.storageGoal !== 'NIGHT') {
      ctx.addIssue({ code: 'custom', path: ['backupHours'], message: 'Indicar las horas de respaldo' });
    }
    // Con respaldo de red la batería es para una noche: no se piden días de autonomía.
    if (v.systemType === 'OFF_GRID' && v.autonomyDays === undefined && !v.gridBackup) {
      ctx.addIssue({ code: 'custom', path: ['autonomyDays'], message: 'Indicar los días de autonomía' });
    }
  });

const MpptSchema = z.object({
  vMinV: pos('V mín MPPT'),
  vMaxV: pos('V máx MPPT'),
  maxInputCurrentA: pos('I máx MPPT'),
  maxShortCircuitCurrentA: pos('Isc máx MPPT'),
  maxStrings: z.number().int().positive(),
});

export const CatalogSchema = z.object({
  modules: z.array(
    z.object({
      id: z.string(),
      brand: z.string(),
      model: z.string(),
      pmaxW: pos('Pmax'),
      vocV: pos('Voc'),
      iscA: pos('Isc'),
      vmpV: pos('Vmp'),
      impA: pos('Imp'),
      // Siempre negativos y en rango físico: un 0 (dato faltante) anularía la subida de Voc en frío.
      tempCoeffPmaxPct: z.number().min(-0.7, 'Coef. Pmax: menor a −0,7 %/°C no es creíble').max(-0.1, 'Coef. Pmax: debe ser negativo (≤ −0,1 %/°C)'),
      tempCoeffVocPct: z.number().min(-0.6, 'Coef. Voc: menor a −0,6 %/°C no es creíble').max(-0.1, 'Coef. Voc: debe ser negativo (≤ −0,1 %/°C)'),
      tempCoeffVmpPct: z.number().min(-0.7).max(-0.1).optional(),
      noctC: z.number().min(30).max(60),
      areaM2: pos('Área del módulo'),
      maxSystemVoltageV: pos('V máx del sistema'),
      maxSeriesFuseA: pos('Fusible máx en serie'),
      unitCost: nonNeg('Costo').optional(),
      /** Ficha identificada por descripción: confirmar con la placa (se avisa en el diseño). */
      datasheetToConfirm: z.string().optional(),
    }).superRefine((m, ctx) => {
      if (m.vocV <= m.vmpV) ctx.addIssue({ code: 'custom', path: ['vocV'], message: 'Voc debe ser mayor que Vmp' });
      if (m.iscA <= m.impA) ctx.addIssue({ code: 'custom', path: ['iscA'], message: 'Isc debe ser mayor que Imp' });
      if (Math.abs((m.vmpV * m.impA) / m.pmaxW - 1) > 0.03) {
        ctx.addIssue({ code: 'custom', path: ['pmaxW'], message: 'Vmp × Imp no coincide con Pmax (±3 %): revisa la ficha' });
      }
    }),
  ),
  inverters: z.array(
    z.object({
      id: z.string(),
      brand: z.string(),
      model: z.string(),
      type: z.enum(['ON_GRID', 'OFF_GRID', 'HYBRID']),
      acRatedPowerW: pos('Potencia AC'),
      acPeakPowerW: pos('Potencia pico').optional(),
      phases: z.union([z.literal(1), z.literal(3)]),
      acVoltageV: pos('Voltaje AC').optional(),
      // 0 = inversor-cargador sin entrada FV.
      maxDcVoltageV: nonNeg('V DC máx'),
      mppts: z.array(MpptSchema),
      maxPvPowerW: pos('Potencia FV máx').optional(),
      efficiency: fraction('Eficiencia'),
      batteryVoltageV: pos('V batería').optional(),
      maxChargeCurrentA: pos('Corriente de carga').optional(),
      zeroExport: z.boolean().optional(),
      altitudeDerating: z
        .object({
          fullPowerUpToM: nonNeg('Altitud'),
          points: z.array(z.object({ altitudeM: nonNeg('Altitud'), factor: fraction('Factor') })),
        })
        .optional(),
      rcdType: z.enum(['A', 'B']).optional(),
      unitCost: nonNeg('Costo').optional(),
    }),
  ),
  batteries: z.array(
    z.object({
      id: z.string(),
      brand: z.string(),
      model: z.string(),
      chemistry: z.enum(['LFP', 'AGM', 'GEL', 'FLOODED']),
      nominalVoltageV: pos('V nominal'),
      capacityAh: pos('Capacidad'),
      maxDischargeCurrentA: pos('I descarga').optional(),
      peakDischargeCurrentA: pos('I pico de descarga').optional(),
      maxChargeCurrentA: pos('I carga').optional(),
      maxParallel: z.number().int().positive().optional(),
      dod: fraction('DoD').optional(),
      roundTripEfficiency: fraction('Eficiencia').optional(),
      unitCost: nonNeg('Costo').optional(),
    }),
  ),
  chargeControllers: z.array(
    z.object({
      id: z.string(),
      brand: z.string(),
      model: z.string(),
      type: z.enum(['MPPT', 'PWM']),
      batteryVoltagesV: z.array(pos('V batería')).min(1),
      maxOutputCurrentA: pos('I salida'),
      maxPvVoltageV: pos('V FV máx'),
      maxPvShortCircuitCurrentA: pos('Isc FV máx').optional(),
      efficiency: fraction('Eficiencia'),
      unitCost: nonNeg('Costo').optional(),
    }),
  ),
});

export type SafeDesignResult =
  | { ok: true; result: DesignResult }
  | { ok: false; errors: Array<{ path: string; message: string }> };

/** Valida entrada y catálogo, resuelve parámetros y ejecuta el dimensionamiento. */
export function designSystemSafe(
  rawInput: unknown,
  rawCatalog: unknown,
  paramOverrides: DeepPartial<EngineParams> = {},
): SafeDesignResult {
  const input = DesignInputSchema.safeParse(rawInput);
  const catalog = CatalogSchema.safeParse(rawCatalog);
  const errors = [
    ...(input.success ? [] : input.error.issues.map((i) => ({ path: `entrada.${i.path.join('.')}`, message: i.message }))),
    ...(catalog.success ? [] : catalog.error.issues.map((i) => ({ path: `catalogo.${i.path.join('.')}`, message: i.message }))),
  ];
  if (!input.success || !catalog.success) return { ok: false, errors };
  return {
    ok: true,
    result: designSystem(input.data as DesignInput, catalog.data as Catalog, resolveParams(paramOverrides)),
  };
}
