export type PeruZone = 'COSTA_NORTE' | 'COSTA_CENTRO_SUR' | 'SIERRA' | 'SELVA';

export interface ZoneProfile {
  zone: PeruZone;
  label: string;
  soilingLossPct: number;
  cleaningEveryDays: number;
  alerts: Array<{ level: 'ok' | 'warn'; message: string }>;
}

const COSTA_NORTE_DEPTS = ['Lambayeque', 'Piura', 'Tumbes', 'La Libertad'];
const SELVA_DEPTS = ['San Martín', 'Amazonas', 'Loreto', 'Ucayali', 'Madre de Dios'];

export function getPeruZoneProfile(department: string, altitudeM: number): ZoneProfile {
  if (altitudeM >= 2000) {
    const highAlt = altitudeM >= 3000;
    return {
      zone: 'SIERRA',
      label: highAlt ? `Sierra Alta (${altitudeM} m s.n.m.)` : `Sierra (${altitudeM} m s.n.m.)`,
      soilingLossPct: 3,
      cleaningEveryDays: 90,
      alerts: [
        {
          level: 'warn',
          message: `Frío extremo en Sierra (${altitudeM} m s.n.m.): verificar Voc en frío del string (+10% a +14% sobre STC) y usar SPD DC Tipo 2 obligatorio por tormentas eléctricas.`,
        },
        {
          level: highAlt ? 'warn' : 'ok',
          message: highAlt
            ? 'Altitud > 3,000 m: aplicar reducción de potencia (derating) en inversor según curva del fabricante y verificar ventilación.'
            : 'Buena radiación solar en altura; mantener inclinación ≥ 15° para autolimpieza en temporada de lluvias.',
        },
      ],
    };
  }

  if (SELVA_DEPTS.includes(department)) {
    return {
      zone: 'SELVA',
      label: `Selva (${department})`,
      soilingLossPct: 2,
      cleaningEveryDays: 90,
      alerts: [
        {
          level: 'warn',
          message: 'Clima húmedo/lluvioso (Selva): exigir gabinetes IP65, conectores MC4 sellados, SPD DC+AC por descargas atmosféricas e inclinación ≥ 15° para drenaje.',
        },
      ],
    };
  }

  if (COSTA_NORTE_DEPTS.includes(department)) {
    return {
      zone: 'COSTA_NORTE',
      label: `Costa Norte (${department})`,
      soilingLossPct: 5,
      cleaningEveryDays: 45,
      alerts: [
        {
          level: 'warn',
          message: 'Ambiente salino y polvo (Costa Norte): usar pernería acero inox AISI 316, aluminio anodizado ≥ 20 µm, módulos con certificación IEC 61701 (niebla salina) e inversor IP65.',
        },
        {
          level: 'ok',
          message: 'Mantenimiento sugerido: limpieza de paneles cada 45 días por polvo costero (5% pérdida estimada) y proteger equipos contra lluvias de Fenómeno El Niño.',
        },
      ],
    };
  }

  return {
    zone: 'COSTA_CENTRO_SUR',
    label: `Costa (${department})`,
    soilingLossPct: 5,
    cleaningEveryDays: 60,
    alerts: [
      {
        level: 'ok',
        message: 'Zona costera: considerar corrosión salina (AISI 316 / aluminio anodizado) y limpieza bimestral por polvo/neblina.',
      },
    ],
  };
}
