/**
 * Visita de campo (docs/01-dimensionamiento.md §2). Es el documento que se guarda en el
 * celular (también sin internet) y luego en la base de datos.
 *
 * El esquema es permisivo en lo que falta (una visita puede estar a medio llenar), pero
 * estricto en lo que viene: tipos y rangos físicos. Qué falta para poder calcular lo dice
 * `checkVisitCompleteness`.
 */
import { z } from 'zod';

export const VISIT_SCHEMA_VERSION = 1;

const num = (min: number, max: number) => z.number().min(min).max(max);
/** Textos con límite (los datos se sincronizan a un servidor: nada de cadenas enormes). */
const text = (max = 200) => z.string().max(max);
const isoDate = z.iso.datetime({ offset: true });
/** Identificadores seguros para usar como clave o ruta de almacenamiento. */
const safeId = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/, 'Identificador inválido');

export const MountingSchema = z.enum(['CALAMINA', 'LOSA', 'TEJA', 'SUELO', 'POSTE']);
export type Mounting = z.infer<typeof MountingSchema>;

export const MOUNTING_LABELS: Record<Mounting, string> = {
  CALAMINA: 'Techo de calamina',
  LOSA: 'Losa de concreto',
  TEJA: 'Techo de teja',
  SUELO: 'Suelo',
  POSTE: 'Poste',
};

export const VisitLoadSchema = z.object({
  name: text(120).min(1),
  /** Clave de la biblioteca de equipos típicos, si se eligió de ahí. */
  libraryKey: text(64).optional(),
  quantity: num(1, 10000),
  powerW: num(0.1, 1_000_000),
  hoursPerDay: num(0, 24),
  daysPerWeek: num(0, 7),
  kind: z.enum(['AC', 'DC']),
  schedule: z.enum(['DAY', 'NIGHT', 'BOTH']),
  surgeFactor: num(1, 10),
  critical: z.boolean(),
});
export type VisitLoad = z.infer<typeof VisitLoadSchema>;

export const PhotoKindSchema = z.enum(['ROOF', 'BOARD', 'METER', 'EQUIPMENT_SPOT', 'SHADING', 'OTHER']);
export type PhotoKind = z.infer<typeof PhotoKindSchema>;

export const VisitSchema = z.object({
  schemaVersion: z.literal(VISIT_SCHEMA_VERSION),
  id: safeId,
  createdAt: isoDate,
  updatedAt: isoDate,
  /** Se tomó sin internet (los datos de clima salen de la tabla precargada). */
  capturedOffline: z.boolean().default(false),
  /**
   * Cómo se levantó la visita: CAMPO (visita técnica; también si falta) o REMOTA (datos dados por el
   * cliente, sin ir al sitio: la cotización es preliminar, con supuestos declarados).
   */
  origin: z.enum(['CAMPO', 'REMOTA']).optional(),
  systemType: z.enum(['ON_GRID', 'OFF_GRID', 'HYBRID']),
  /** Alcance de la venta: sin valor = suministro e instalación; SUPPLY_ONLY = solo equipos (sin mano de obra ni traslado). */
  saleScope: z.enum(['SUPPLY_INSTALL', 'SUPPLY_ONLY']).optional(),

  client: z.object({
    name: text(200).default(''),
    docType: z.enum(['DNI', 'RUC', 'CE']).optional(),
    docNumber: z.string().regex(/^[0-9A-Za-z-]{6,15}$/, 'Documento inválido').optional(),
    phone: text(30).optional(),
    email: z.email('Correo inválido').max(120).optional(),
  }),

  location: z.object({
    /** Ciudad elegida de la tabla (`cities.ts`): da coordenadas y altitud en las visitas remotas. */
    cityKey: text(40).optional(),
    latitudeDeg: num(-90, 90).optional(),
    longitudeDeg: num(-180, 180).optional(),
    altitudeM: num(-100, 6500).optional(),
    department: text(80).optional(),
    province: text(80).optional(),
    district: text(80).optional(),
    address: text(300).optional(),
    accessNotes: text(1000).optional(),
    /** Traslado desde la base (alimenta la cotización). */
    travel: z
      .object({
        distanceKm: num(0, 3000),
        hours: num(0, 72).optional(),
        tollsPerRoundTrip: num(0, 10000).optional(),
      })
      .optional(),
  }),

  /** Suministro y recibos (ON_GRID / HYBRID). */
  supply: z
    .object({
      type: z.enum(['MONO_220', 'TRI_220', 'TRI_380']).optional(),
      utility: text(60).optional(),
      supplyNumber: text(60).optional(),
      tariff: text(60).optional(),
      /** Consumo de los últimos meses (1 a 12) [kWh/mes]. */
      monthlyKwh: z.array(num(0, 10_000_000)).max(12).default([]),
      billAmountPen: num(0, 10_000_000).optional(),
      /** Fracción del consumo que ocurre de noche (0..1). */
      nightFraction: num(0, 1).optional(),
      /** Potencia simultánea máxima estimada [W] (híbrido con recibos). */
      peakPowerW: num(0, 10_000_000).optional(),
      outagesPerMonth: num(0, 1000).optional(),
      mainBreakerA: num(0, 10000).optional(),
    })
    .optional(),

  /** Inventario de cargas (OFF_GRID / HYBRID / sin recibo). */
  loads: z
    .object({
      items: z.array(VisitLoadSchema).max(300).default([]),
      simultaneityFactor: num(0.1, 1).optional(),
    })
    .optional(),

  goals: z
    .object({
      /** ON_GRID / HYBRID: porcentaje del consumo a cubrir. */
      coveragePct: num(1, 100).optional(),
      autonomyDays: num(0.5, 10).optional(),
      backupHours: num(0.5, 72).optional(),
      /** Crecimiento futuro previsto (%). */
      growthPct: num(0, 200).optional(),
    })
    .default({}),

  installation: z.object({
    mounting: MountingSchema.optional(),
    availableAreaM2: num(0, 1_000_000).optional(),
    /** Azimut de brújula (0 = norte). */
    azimuthDeg: num(0, 360).optional(),
    roofTiltDeg: num(0, 90).optional(),
    /** Pérdida por sombras estimada en la visita (%). */
    shadingLossPct: num(0, 80).optional(),
    distances: z
      .object({
        pvToInverterM: num(0.5, 2000).optional(),
        inverterToBoardM: num(0.5, 2000).optional(),
        batteryToInverterM: num(0.2, 200).optional(),
      })
      .default({}),
    groundingOhm: num(0, 10000).optional(),
    notes: text(2000).optional(),
  }),

  environment: z
    .object({
      /** Zona confirmada por el ingeniero (si no, se sugiere por ubicación). */
      zone: z.enum(['COSTA_NORTE', 'COSTA_CENTRO_SUR', 'SIERRA', 'SELVA']).optional(),
      distanceToSeaKm: num(0, 2000).optional(),
      /** Mínima registrada en una estación SENAMHI cercana [°C]. */
      stationRecordMinC: num(-50, 40).optional(),
      /** Irradiación de una fuente validada (Global Solar Atlas…): 12 valores. */
      manualGhi: z
        .object({
          source: z.enum(['GLOBAL_SOLAR_ATLAS', 'SOLARGIS_REPORT', 'LOCAL_STATION', 'OTHER']),
          values: z.array(z.number().positive()).length(12),
        })
        .optional(),
    })
    .default({}),

  photos: z
    .array(
      z.object({
        id: safeId,
        kind: PhotoKindSchema,
        takenAt: isoDate,
        latitudeDeg: z.number().optional(),
        longitudeDeg: z.number().optional(),
      }),
    )
    .max(100)
    .default([]),
  notes: text(4000).optional(),
});

export type Visit = z.infer<typeof VisitSchema>;
export type VisitInput = z.input<typeof VisitSchema>;

/** Visita nueva vacía (borrador). */
export function newVisit(id: string, systemType: Visit['systemType'], now = new Date()): Visit {
  const iso = now.toISOString();
  return VisitSchema.parse({
    schemaVersion: VISIT_SCHEMA_VERSION,
    id,
    createdAt: iso,
    updatedAt: iso,
    systemType,
    client: {},
    location: {},
    installation: {},
  });
}

/** Lee una visita guardada (p. ej. desde el almacenamiento del celular) con validación. */
export function parseVisit(raw: unknown): { ok: true; visit: Visit } | { ok: false; errors: string[] } {
  const r = VisitSchema.safeParse(raw);
  if (r.success) return { ok: true, visit: r.data };
  return { ok: false, errors: r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`) };
}
