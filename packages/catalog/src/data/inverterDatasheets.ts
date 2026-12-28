/**
 * Fichas técnicas verificadas de inversores y controladores de carga (datos técnicos públicos;
 * NO contiene precios). Fuente: investigación de los productos de EcoSolar
 * (data/investigacion-inversores/result-{A,B,C}.json).
 *
 * Solo entran fichas COMPLETAS para el motor (precisión antes que cantidad). Criterios conservadores:
 *   - Isc máxima por MPPT: la de la ficha; si no se publica, la corriente de entrada (más estricto) y la ficha queda PROBABLE.
 *   - Strings por MPPT faltante: 1.
 *   - Voltaje FV máximo del controlador: cuando la ficha da un valor a temperatura mínima y otro a 25 °C,
 *     se usa el MENOR (25 °C); si las fuentes discrepan, el menor y la ficha queda PROBABLE.
 *   - Controladores Must PC18: 100 V (límite con batería de 12 V; 145 V solo para 24/36/48 V).
 *   - Inversor-cargador sin entrada FV: mppts [] y maxDcVoltageV 0.
 */
import type { ControllerDatasheet, DatasheetLink, InverterDatasheet } from '../datasheets';
import { GRID_INVERTER_DATASHEETS } from './gridInverterDatasheets';
import { HYBRID_INVERTER_DATASHEETS } from './hybridInverterDatasheets';

const CHECKED = '2026-12-04';

/** Inversores aislados / cargadores de EcoSolar. */
export const OFF_GRID_INVERTER_DATASHEETS: InverterDatasheet[] = [
  // ── Gospower (fichas del fabricante publicadas por el proveedor) ──
  {
    id: 'gospower-gpeo-08kl1-4v1',
    brand: 'Gospower',
    model: 'GPEO-08KL1-4V1',
    specs: {
      type: 'OFF_GRID', acRatedPowerW: 8000, acPeakPowerW: 16000, phases: 1, acVoltageV: 230,
      maxDcVoltageV: 500,
      mppts: [
        { vMinV: 85, vMaxV: 450, maxInputCurrentA: 27, maxShortCircuitCurrentA: 32, maxStrings: 2 },
        { vMinV: 85, vMaxV: 450, maxInputCurrentA: 27, maxShortCircuitCurrentA: 32, maxStrings: 2 },
      ],
      maxPvPowerW: 16000, efficiency: 0.98, batteryVoltageV: 48, maxChargeCurrentA: 160,
    },
    source: 'MANUFACTURER', identification: 'EXACT',
    datasheetUrl: 'https://ecosolarperu.com/wp-content/uploads/2026/11/ficha-tecnica-inversor-gospower-gpeo-08kl1-4v1-12kl1.pdf',
    checkedOn: CHECKED,
    notes: 'Monofásico (paralelo hasta 9 en 1F o 12 en 3F). Eficiencia pico de ficha. Carga 160 A combinada FV+red. Pico 16 kVA 5 s.',
  },
  {
    id: 'gospower-gpeo-12kl1',
    brand: 'Gospower',
    model: 'GPEO-12KL1',
    specs: {
      type: 'OFF_GRID', acRatedPowerW: 12000, acPeakPowerW: 24000, phases: 1, acVoltageV: 230,
      maxDcVoltageV: 500,
      mppts: [
        { vMinV: 85, vMaxV: 450, maxInputCurrentA: 27, maxShortCircuitCurrentA: 32, maxStrings: 2 },
        { vMinV: 85, vMaxV: 450, maxInputCurrentA: 27, maxShortCircuitCurrentA: 32, maxStrings: 2 },
      ],
      maxPvPowerW: 16000, efficiency: 0.98, batteryVoltageV: 48, maxChargeCurrentA: 210,
    },
    source: 'MANUFACTURER', identification: 'EXACT',
    datasheetUrl: 'https://ecosolarperu.com/wp-content/uploads/2026/11/ficha-tecnica-inversor-gospower-gpeo-08kl1-4v1-12kl1.pdf',
    checkedOn: CHECKED,
    notes: 'Ficha compartida con GPEO-08KL1-4V1 (datos FV comunes). Monofásico (paralelo 6 en 1F / 12 en 3F). Eficiencia pico de ficha.',
  },
  {
    id: 'gospower-gpeo-03k6l1-4v1',
    brand: 'Gospower',
    model: 'GPEO-03K6L1-4V1',
    specs: {
      type: 'OFF_GRID', acRatedPowerW: 3600, acPeakPowerW: 6000, phases: 1, acVoltageV: 230,
      maxDcVoltageV: 500,
      mppts: [{ vMinV: 70, vMaxV: 425, maxInputCurrentA: 18, maxShortCircuitCurrentA: 20, maxStrings: 1 }],
      maxPvPowerW: 4500, efficiency: 0.95, batteryVoltageV: 24, maxChargeCurrentA: 125,
    },
    source: 'MANUFACTURER', identification: 'EXACT',
    datasheetUrl: 'https://ecosolarperu.com/wp-content/uploads/2026/11/gospower-new-energy-product-catalog-20260525-10-scaled.jpg',
    checkedOn: CHECKED,
    notes: 'Página del catálogo Gospower (imagen). Monofásico, paralelo hasta 12. Arranque MPPT 75 V. Pico 6 kVA 2 s.',
  },
  {
    id: 'gospower-gpeo-1k6l1-4v1',
    brand: 'Gospower',
    model: 'GPEO-1K6L1-4V1',
    specs: {
      type: 'OFF_GRID', acRatedPowerW: 1600, acPeakPowerW: 3200, phases: 1, acVoltageV: 230,
      maxDcVoltageV: 500,
      mppts: [{ vMinV: 35, vMaxV: 450, maxInputCurrentA: 20, maxShortCircuitCurrentA: 22, maxStrings: 1 }],
      maxPvPowerW: 3200, efficiency: 0.92, batteryVoltageV: 12, maxChargeCurrentA: 80,
    },
    source: 'MANUFACTURER', identification: 'EXACT',
    datasheetUrl: 'https://ecosolarperu.com/wp-content/uploads/2026/11/1921260421-01-scaled.jpg',
    checkedOn: CHECKED,
    notes: '1600 W / 2000 VA, sin paralelo. Arranque MPPT 30 V. Pico 3,2 kVA 2 s.',
  },
  {
    id: 'gospower-gpeo-04kl1-pro-1',
    brand: 'Gospower',
    model: 'GPEO-04KL1 PRO-1',
    specs: {
      type: 'OFF_GRID', acRatedPowerW: 4000, acPeakPowerW: 8000, phases: 1, acVoltageV: 230,
      maxDcVoltageV: 500,
      mppts: [{ vMinV: 85, vMaxV: 450, maxInputCurrentA: 15, maxShortCircuitCurrentA: 18, maxStrings: 1 }],
      maxPvPowerW: 6000, efficiency: 0.95, batteryVoltageV: 24, maxChargeCurrentA: 120,
    },
    source: 'MANUFACTURER', identification: 'EXACT',
    datasheetUrl: 'https://ecosolarperu.com/wp-content/uploads/2026/11/ficha-tecnica-inversor-gospower-gpeo-04kl1-06kl1-pro-1.pdf',
    checkedOn: CHECKED,
    notes: 'Doble salida AC, sin paralelo. Pico 8 kVA 5 s.',
  },
  {
    id: 'gospower-gpeo-06kl1-pro-1',
    brand: 'Gospower',
    model: 'GPEO-06KL1 PRO-1',
    specs: {
      type: 'OFF_GRID', acRatedPowerW: 6000, acPeakPowerW: 12000, phases: 1, acVoltageV: 230,
      maxDcVoltageV: 500,
      mppts: [{ vMinV: 85, vMaxV: 450, maxInputCurrentA: 27, maxShortCircuitCurrentA: 32, maxStrings: 2 }],
      maxPvPowerW: 8000, efficiency: 0.98, batteryVoltageV: 48, maxChargeCurrentA: 120,
    },
    source: 'MANUFACTURER', identification: 'EXACT',
    datasheetUrl: 'https://ecosolarperu.com/wp-content/uploads/2026/11/ficha-tecnica-inversor-gospower-gpeo-04kl1-06kl1-pro-1.pdf',
    checkedOn: CHECKED,
    notes: 'Monofásico, paralelo 12 (1F o 3F). Eficiencia pico de ficha. Pico 12 kVA 5 s.',
  },
  // ── Isc máxima por MPPT no publicada: Isc = corriente de entrada (conservador), PROBABLE ──
  {
    id: 'must-pv18-1612-eco',
    brand: 'Must',
    model: 'PV18-1612 ECO',
    specs: {
      type: 'OFF_GRID', acRatedPowerW: 1600, acPeakPowerW: 3200, phases: 1, acVoltageV: 230,
      maxDcVoltageV: 400,
      mppts: [
        { vMinV: 30, vMaxV: 320, maxInputCurrentA: 16, maxShortCircuitCurrentA: 16, maxStrings: 1 },
      ],
      maxPvPowerW: 2000, efficiency: 0.9, batteryVoltageV: 12, maxChargeCurrentA: 80,
    },
    source: 'MANUFACTURER', identification: 'PROBABLE',
    datasheetUrl: 'https://www.mustsolar.com/product/pv1800-eco-series-1-6-6-2kw/',
    checkedOn: CHECKED,
    notes: 'Isc máximo no publicado: se usa la corriente de entrada como límite (conservador); confirmar en placa. Strings: 1 (no publicado). Rango MPPT típico. Eficiencia ">90 %".',
  },
  {
    id: 'must-pv18-3024-eco',
    brand: 'Must',
    model: 'PV18-3024 ECO',
    specs: {
      type: 'OFF_GRID', acRatedPowerW: 3000, acPeakPowerW: 6000, phases: 1, acVoltageV: 230,
      maxDcVoltageV: 400,
      mppts: [
        { vMinV: 30, vMaxV: 320, maxInputCurrentA: 18, maxShortCircuitCurrentA: 18, maxStrings: 1 },
      ],
      maxPvPowerW: 4000, efficiency: 0.9, batteryVoltageV: 24, maxChargeCurrentA: 100,
    },
    source: 'MANUFACTURER', identification: 'PROBABLE',
    datasheetUrl: 'https://www.mustsolar.com/product/pv1800-eco-series-1-6-6-2kw/',
    checkedOn: CHECKED,
    notes: 'Isc máximo no publicado: se usa la corriente de entrada como límite (conservador); confirmar en placa. Strings: 1 (no publicado). Rango MPPT típico. Eficiencia ">90 %".',
  },
  {
    id: 'must-pv18-5248-pro-80a',
    brand: 'Must',
    model: 'PV18-5248 PRO',
    specs: {
      type: 'OFF_GRID', acRatedPowerW: 5200, acPeakPowerW: 10400, phases: 1, acVoltageV: 230,
      maxDcVoltageV: 450,
      mppts: [
        { vMinV: 150, vMaxV: 430, maxInputCurrentA: 18, maxShortCircuitCurrentA: 18, maxStrings: 1 },
      ],
      maxPvPowerW: 5000, efficiency: 0.9, batteryVoltageV: 48, maxChargeCurrentA: 80,
    },
    source: 'MANUFACTURER', identification: 'PROBABLE',
    datasheetUrl: 'https://www.rcscomponents.kiev.ua/datasheets/PV1800_PRO_series_MUST_Energy.pdf',
    checkedOn: CHECKED,
    notes: 'Isc máximo no publicado: se usa la corriente de entrada como límite (conservador); confirmar en placa. Variante de 80 A (5000 W FV). Fuentes discrepan en el MPPT (430 V vs 450 V): se usa 430 V; confirmar en placa. 18 A de una ficha anterior PV1800 PRO. Strings: 1 (no publicado).',
  },
  {
    id: 'felicity-ivem5048',
    brand: 'Felicity Solar',
    model: 'IVEM5048',
    specs: {
      type: 'OFF_GRID', acRatedPowerW: 5000, acPeakPowerW: 10000, phases: 1, acVoltageV: 230,
      maxDcVoltageV: 500,
      mppts: [
        { vMinV: 120, vMaxV: 500, maxInputCurrentA: 20, maxShortCircuitCurrentA: 20, maxStrings: 1 },
      ],
      maxPvPowerW: 6000, efficiency: 0.93, batteryVoltageV: 48, maxChargeCurrentA: 100,
    },
    source: 'MANUFACTURER', identification: 'PROBABLE',
    datasheetUrl: 'https://toplakuca.me/wp-content/uploads/2024/05/felicity-off-grid-hybrid-inverter-ivem-series.pdf',
    checkedOn: CHECKED,
    notes: 'Isc máximo no publicado: se usa la corriente de entrada como límite (conservador); confirmar en placa. El extremo del MPPT (500 V) es el Voc máximo: dejar margen. Arranque 125 V. Strings: 1 (no publicado). No confundir con IVEM5048-LV.',
  },
  {
    id: 'bluecarbon-bct-fxc-12kw',
    brand: 'Blue Carbon',
    model: 'BCT-FXC-12KW',
    specs: {
      type: 'OFF_GRID', acRatedPowerW: 12000, acPeakPowerW: 24000, phases: 1, acVoltageV: 230,
      maxDcVoltageV: 500,
      mppts: [
        { vMinV: 60, vMaxV: 450, maxInputCurrentA: 22.5, maxShortCircuitCurrentA: 22.5, maxStrings: 1 },
        { vMinV: 60, vMaxV: 450, maxInputCurrentA: 22.5, maxShortCircuitCurrentA: 22.5, maxStrings: 1 },
      ],
      maxPvPowerW: 15000, efficiency: 0.94, batteryVoltageV: 48, maxChargeCurrentA: 160,
    },
    source: 'MANUFACTURER', identification: 'PROBABLE',
    datasheetUrl: 'https://ecosolarperu.com/wp-content/uploads/2026/11/ficha-tecnica-inversor-blue-carbon-bct-fxc-12kw.pdf',
    checkedOn: CHECKED,
    notes: 'Isc máximo no publicado: se usa la corriente de entrada como límite (conservador); confirmar en placa. 22,5 A por MPPT usando ambos (27 A con uno solo): se usa 22,5 A. Strings: 1 (no publicado). La ficha anuncia inyección a red pero no inyección cero: en Perú se usa como inversor-cargador (aislado u opción C con respaldo de red); configurar con la inyección (feed-in) desactivada.',
  },
  {
    id: 'bluecarbon-bct-fxc-6-5kw-p',
    brand: 'Blue Carbon',
    model: 'BCT-FXC-6.5KW-P',
    specs: {
      type: 'OFF_GRID', acRatedPowerW: 6500, acPeakPowerW: 12000, phases: 1, acVoltageV: 230,
      maxDcVoltageV: 500,
      mppts: [
        { vMinV: 60, vMaxV: 450, maxInputCurrentA: 27, maxShortCircuitCurrentA: 27, maxStrings: 1 },
      ],
      maxPvPowerW: 9000, efficiency: 0.94, batteryVoltageV: 48, maxChargeCurrentA: 120,
    },
    source: 'MANUFACTURER', identification: 'PROBABLE',
    datasheetUrl: 'https://ecosolarperu.com/wp-content/uploads/2026/11/ficha-tecnica-inversor-blue-carbon-bct-fxc-6-5kw-p.pdf',
    checkedOn: CHECKED,
    notes: 'Isc máximo no publicado: se usa la corriente de entrada como límite (conservador); confirmar en placa. Strings: 1 (no publicado). Paralelo hasta 9.',
  },
  {
    id: 'growatt-spf-3500-es',
    brand: 'Growatt',
    model: 'SPF 3500 ES',
    specs: {
      type: 'OFF_GRID', acRatedPowerW: 3500, acPeakPowerW: 7000, phases: 1, acVoltageV: 230,
      maxDcVoltageV: 450,
      mppts: [
        { vMinV: 120, vMaxV: 430, maxInputCurrentA: 18, maxShortCircuitCurrentA: 18, maxStrings: 1 },
      ],
      maxPvPowerW: 4500, efficiency: 0.93, batteryVoltageV: 48, maxChargeCurrentA: 80,
    },
    source: 'MANUFACTURER', identification: 'PROBABLE',
    datasheetUrl: 'https://www.offgridtec.com/media/product_attachements/Growatt_SPF3500-5000_Handbuch.pdf',
    checkedOn: CHECKED,
    notes: 'Isc máximo no publicado: se usa la corriente de entrada como límite (conservador); confirmar en placa. Manual Growatt (edición alemana, distribuidor). Arranque 150 V. Strings: 1 (no publicado).',
  },
  {
    id: 'growatt-spf-5000-es',
    brand: 'Growatt',
    model: 'SPF 5000 ES',
    specs: {
      type: 'OFF_GRID', acRatedPowerW: 5000, acPeakPowerW: 10000, phases: 1, acVoltageV: 230,
      maxDcVoltageV: 450,
      mppts: [
        { vMinV: 120, vMaxV: 430, maxInputCurrentA: 18, maxShortCircuitCurrentA: 18, maxStrings: 1 },
      ],
      maxPvPowerW: 6000, efficiency: 0.93, batteryVoltageV: 48, maxChargeCurrentA: 100,
    },
    source: 'MANUFACTURER', identification: 'PROBABLE',
    datasheetUrl: 'https://www.offgridtec.com/media/product_attachements/Growatt_SPF3500-5000_Handbuch.pdf',
    checkedOn: CHECKED,
    notes: 'Isc máximo no publicado: se usa la corriente de entrada como límite (conservador); confirmar en placa. Manual Growatt (edición alemana, distribuidor). Strings: 1 (no publicado).',
  },
  // ── Victron Energy (inversores de batería, sin entrada FV ni cargador) ──
  {
    id: 'victron-phoenix-12-500-vedirect-iec',
    brand: 'Victron Energy',
    model: 'Phoenix Inverter 12/500 230V VE.Direct IEC',
    specs: {
      type: 'OFF_GRID', acRatedPowerW: 400, acPeakPowerW: 900, phases: 1, acVoltageV: 230,
      maxDcVoltageV: 0, mppts: [], efficiency: 0.9, batteryVoltageV: 12,
    },
    source: 'MANUFACTURER', identification: 'EXACT',
    datasheetUrl: 'https://www.victronenergy.com/upload/documents/Datasheet-Phoenix-Inverter-VE.Direct-250VA-1200VA-EN.pdf',
    checkedOn: CHECKED,
    notes: '500 VA = 400 W continuos a 25 °C (350 W a 40 °C). Sin entrada FV ni cargador. Entrada DC 9,2–17 V.',
  },
  {
    id: 'victron-phoenix-12-375-vedirect',
    brand: 'Victron Energy',
    model: 'Phoenix Inverter 12/375 230V VE.Direct',
    specs: {
      type: 'OFF_GRID', acRatedPowerW: 300, acPeakPowerW: 700, phases: 1, acVoltageV: 230,
      maxDcVoltageV: 0, mppts: [], efficiency: 0.89, batteryVoltageV: 12,
    },
    source: 'MANUFACTURER', identification: 'EXACT',
    datasheetUrl: 'https://www.victronenergy.com/upload/documents/Datasheet-Phoenix-Inverter-VE.Direct-250VA-1200VA-EN.pdf',
    checkedOn: CHECKED,
    notes: '375 VA = 300 W continuos a 25 °C (260 W a 40 °C). Sin entrada FV ni cargador. Tipo de enchufe no indicado.',
  },
  // ── Soltronix (tabla del proveedor; marca de importación sin ficha del fabricante) ──
  {
    id: 'soltronix-pe-blue300-12v',
    brand: 'Soltronix',
    model: 'PE-BLUE300-12V',
    specs: {
      type: 'OFF_GRID', acRatedPowerW: 300, acPeakPowerW: 600, phases: 1, acVoltageV: 230,
      maxDcVoltageV: 0, mppts: [], efficiency: 0.85, batteryVoltageV: 12,
    },
    source: 'SUPPLIER', identification: 'PROBABLE',
    datasheetUrl: 'https://ecosolarperu.com/producto/inversor-onda-pura-300w-12v-soltronix/',
    checkedOn: CHECKED,
    notes: 'Texto del proveedor contradictorio (título onda pura, tabla onda modificada/cuadrada): confirmar en placa la forma de onda.',
  },
  {
    id: 'soltronix-ks600p-12',
    brand: 'Soltronix',
    model: 'KS600P-12',
    specs: {
      type: 'OFF_GRID', acRatedPowerW: 600, acPeakPowerW: 1200, phases: 1, acVoltageV: 230,
      maxDcVoltageV: 0, mppts: [], efficiency: 0.89, batteryVoltageV: 12,
    },
    source: 'SUPPLIER', identification: 'EXACT',
    datasheetUrl: 'https://ecosolarperu.com/producto/inversor-onda-pura-600w-12-24v-soltronix/',
    checkedOn: CHECKED,
    notes: 'Onda pura. Eficiencia típica 89 %. Entrada 10,5–15 V. Salida 220/230/240 V (de fábrica).',
  },
  {
    id: 'soltronix-ks1000-12p',
    brand: 'Soltronix',
    model: 'KS1000-12P',
    specs: {
      type: 'OFF_GRID', acRatedPowerW: 1000, acPeakPowerW: 2000, phases: 1, acVoltageV: 220,
      maxDcVoltageV: 0, mppts: [], efficiency: 0.89, batteryVoltageV: 12,
    },
    source: 'SUPPLIER', identification: 'EXACT',
    datasheetUrl: 'https://ecosolarperu.com/producto/inversor-onda-pura-1000w-12v-24v-soltronix/',
    checkedOn: CHECKED,
    notes: 'Onda pura, 220 V 60 Hz. Eficiencia de la tabla (89 %), no la publicitaria (95 %).',
  },
  {
    id: 'soltronix-ks1000-12m',
    brand: 'Soltronix',
    model: 'KS1000-12M',
    specs: {
      type: 'OFF_GRID', acRatedPowerW: 1000, acPeakPowerW: 2000, phases: 1, acVoltageV: 230,
      maxDcVoltageV: 0, mppts: [], efficiency: 0.85, batteryVoltageV: 12,
    },
    source: 'SUPPLIER', identification: 'EXACT',
    datasheetUrl: 'https://ecosolarperu.com/producto/inversor-onda-modificada-1000w-12v-soltronix/',
    checkedOn: CHECKED,
    notes: 'Onda MODIFICADA (no apta para motores/cargas inductivas sensibles). Eficiencia pico 85 %. Arranque 2000 W < 2 s.',
  },
];

/** Biblioteca completa de inversores: aislados de EcoSolar + conectados a red + híbridos 48 V. */
export const INVERTER_DATASHEETS: InverterDatasheet[] = [
  ...OFF_GRID_INVERTER_DATASHEETS,
  ...GRID_INVERTER_DATASHEETS,
  ...HYBRID_INVERTER_DATASHEETS,
];

export const CONTROLLER_DATASHEETS: ControllerDatasheet[] = [
  // ── Must PC1800F ──
  {
    id: 'must-pc18-10015f',
    brand: 'Must',
    model: 'PC18-10015F',
    specs: { type: 'MPPT', batteryVoltagesV: [12, 24, 36, 48], maxOutputCurrentA: 100, maxPvVoltageV: 100, efficiency: 0.98 },
    source: 'MANUFACTURER', identification: 'EXACT',
    datasheetUrl: 'https://cdn.shopify.com/s/files/1/0666/9582/3591/files/PC18-10015F.pdf',
    checkedOn: CHECKED,
    notes: 'V FV máx 100 V = límite con batería de 12 V (145 V solo con 24/36/48 V); se usa 100 V (conservador). 36 V por ajuste.',
  },
  {
    id: 'must-pc18-8015f',
    brand: 'Must',
    model: 'PC18-8015F',
    specs: { type: 'MPPT', batteryVoltagesV: [12, 24, 36, 48], maxOutputCurrentA: 80, maxPvVoltageV: 100, efficiency: 0.98 },
    source: 'MANUFACTURER', identification: 'EXACT',
    datasheetUrl: 'https://cdn.shopify.com/s/files/1/0666/9582/3591/files/PC18-10015F.pdf',
    checkedOn: CHECKED,
    notes: 'V FV máx 100 V = límite con batería de 12 V (145 V solo con 24/36/48 V); se usa 100 V (conservador). El texto del proveedor dice 100 A por error.',
  },
  {
    id: 'must-pc18-6015f',
    brand: 'Must',
    model: 'PC18-6015F',
    specs: { type: 'MPPT', batteryVoltagesV: [12, 24, 36, 48], maxOutputCurrentA: 60, maxPvVoltageV: 100, efficiency: 0.98 },
    source: 'MANUFACTURER', identification: 'EXACT',
    datasheetUrl: 'https://cdn.shopify.com/s/files/1/0666/9582/3591/files/PC18-10015F.pdf',
    checkedOn: CHECKED,
    notes: 'V FV máx 100 V = límite con batería de 12 V (145 V solo con 24/36/48 V); se usa 100 V (conservador). El texto del proveedor dice 100 A por error.',
  },
  // ── Felicity Solar (tabla del proveedor) ──
  {
    id: 'felicity-sccm12048',
    brand: 'Felicity Solar',
    model: 'SCCM12048',
    specs: { type: 'MPPT', batteryVoltagesV: [12, 24, 48], maxOutputCurrentA: 120, maxPvVoltageV: 195, efficiency: 0.98 },
    source: 'SUPPLIER', identification: 'PROBABLE',
    checkedOn: CHECKED,
    notes: 'Solo tabla del proveedor (sin documento del fabricante): confirmar en placa. MPPT hasta 170 V. Eficiencia máxima 98 %.',
  },
  {
    id: 'felicity-sccm6048',
    brand: 'Felicity Solar',
    model: 'SCCM6048',
    specs: { type: 'MPPT', batteryVoltagesV: [12, 24, 48], maxOutputCurrentA: 60, maxPvVoltageV: 145, efficiency: 0.98 },
    source: 'SUPPLIER', identification: 'PROBABLE',
    checkedOn: CHECKED,
    notes: 'Solo tabla del proveedor (sin documento del fabricante): confirmar en placa. MPPT hasta 130 V. Eficiencia máxima 98 %.',
  },
  // ── EPEVER ──
  {
    id: 'epever-tracer10420an',
    brand: 'EPEVER',
    model: 'Tracer10420AN',
    specs: { type: 'MPPT', batteryVoltagesV: [12, 24, 36, 48], maxOutputCurrentA: 100, maxPvVoltageV: 180, maxPvShortCircuitCurrentA: 100, efficiency: 0.985 },
    source: 'MANUFACTURER', identification: 'EXACT',
    datasheetUrl: 'https://www.epever.com/wp-content/uploads/2021/05/Tracer-AN50-100A-Manual-EN-V3.4.pdf',
    checkedOn: CHECKED,
    notes: 'Voc máx 180 V a 25 °C (200 V a temperatura mínima): se usa 180 V. Manual: Isc del arreglo ≤ corriente de entrada (100 A).',
  },
  {
    id: 'epever-tracer8420an',
    brand: 'EPEVER',
    model: 'Tracer8420AN',
    specs: { type: 'MPPT', batteryVoltagesV: [12, 24, 36, 48], maxOutputCurrentA: 80, maxPvVoltageV: 180, maxPvShortCircuitCurrentA: 80, efficiency: 0.985 },
    source: 'MANUFACTURER', identification: 'EXACT',
    datasheetUrl: 'https://www.epever.com/wp-content/uploads/2021/05/Tracer-AN50-100A-Manual-EN-V3.4.pdf',
    checkedOn: CHECKED,
    notes: 'Voc máx 180 V a 25 °C (200 V a temperatura mínima; el proveedor dice "2000V" por error): se usa 180 V. Isc ≤ 80 A (manual).',
  },
  {
    id: 'epever-tracer6415an',
    brand: 'EPEVER',
    model: 'Tracer6415AN',
    specs: { type: 'MPPT', batteryVoltagesV: [12, 24, 36, 48], maxOutputCurrentA: 60, maxPvVoltageV: 138, maxPvShortCircuitCurrentA: 60, efficiency: 0.986 },
    source: 'MANUFACTURER', identification: 'EXACT',
    datasheetUrl: 'https://www.epever.com/wp-content/uploads/2021/05/Tracer-AN50-100A-Manual-EN-V3.4.pdf',
    checkedOn: CHECKED,
    notes: 'Voc máx 138 V a 25 °C (150 V a temperatura mínima): se usa 138 V. Isc ≤ 60 A (manual).',
  },
  {
    id: 'epever-xtra4210n-g3',
    brand: 'EPEVER',
    model: 'XTRA4210N G3',
    specs: { type: 'MPPT', batteryVoltagesV: [12, 24], maxOutputCurrentA: 40, maxPvVoltageV: 92, maxPvShortCircuitCurrentA: 40, efficiency: 0.986 },
    source: 'MANUFACTURER', identification: 'PROBABLE',
    datasheetUrl: 'https://epever.com/wp-content/uploads/2024/01/XTRA-N-G3-BLE-Manual-EN-V1.0.pdf',
    checkedOn: CHECKED,
    notes: 'Generación G3 supuesta por la tabla del proveedor (G3 y G3 BLE iguales; la XTRA-N anterior puede diferir): confirmar en placa. Voc 92 V a 25 °C (100 V a temp. mínima).',
  },
  {
    id: 'epever-xtra3210n-g3',
    brand: 'EPEVER',
    model: 'XTRA3210N G3',
    specs: { type: 'MPPT', batteryVoltagesV: [12, 24], maxOutputCurrentA: 30, maxPvVoltageV: 92, maxPvShortCircuitCurrentA: 30, efficiency: 0.986 },
    source: 'MANUFACTURER', identification: 'PROBABLE',
    datasheetUrl: 'https://epever.com/wp-content/uploads/2024/01/XTRA-N-G3-BLE-Manual-EN-V1.0.pdf',
    checkedOn: CHECKED,
    notes: 'Generación G3 supuesta por la tabla del proveedor (G3 y G3 BLE iguales; la XTRA-N anterior puede diferir): confirmar en placa. Voc 92 V a 25 °C (100 V a temp. mínima).',
  },
  // ── LDSOLAR (Tracer Dream) ──
  {
    id: 'ldsolar-td2210tu',
    brand: 'LDSOLAR',
    model: 'TD2210TU',
    specs: { type: 'MPPT', batteryVoltagesV: [12, 24], maxOutputCurrentA: 20, maxPvVoltageV: 95, efficiency: 0.985 },
    source: 'MANUFACTURER', identification: 'EXACT',
    datasheetUrl: 'https://cdn.qukasoft.com/f/495146/bzR6WWFta24rcTQ4TmkwZ0g0TnI/p/hegel-30a-12-24-volt-mppt-sarj-cihazi-6650327a0732a.pdf',
    checkedOn: CHECKED,
    notes: 'Voc 95 V a 25 °C (100 V a temp. mínima): se usa 95 V. MPP (Vbat+1 V)~75 V. Isc máx no indicada.',
  },
  {
    id: 'ldsolar-td2310tu',
    brand: 'LDSOLAR',
    model: 'TD2310TU',
    specs: { type: 'MPPT', batteryVoltagesV: [12, 24], maxOutputCurrentA: 30, maxPvVoltageV: 95, efficiency: 0.985 },
    source: 'MANUFACTURER', identification: 'EXACT',
    datasheetUrl: 'https://cdn.qukasoft.com/f/495146/bzR6WWFta24rcTQ4TmkwZ0g0TnI/p/hegel-30a-12-24-volt-mppt-sarj-cihazi-6650327a0732a.pdf',
    checkedOn: CHECKED,
    notes: 'Voc 95 V a 25 °C (100 V a temp. mínima): se usa 95 V. MPP (Vbat+1 V)~75 V. Isc máx no indicada.',
  },
  {
    id: 'ldsolar-td2107',
    brand: 'LDSOLAR',
    model: 'TD2107',
    specs: { type: 'MPPT', batteryVoltagesV: [12, 24], maxOutputCurrentA: 15, maxPvVoltageV: 70, maxPvShortCircuitCurrentA: 15, efficiency: 0.98 },
    source: 'MANUFACTURER', identification: 'EXACT',
    datasheetUrl: 'https://cdn.qukasoft.com/f/495146/bzR6WWFta24rcTQ4TmkwZ0g0TnI/p/hegel-30a-12-24-volt-mppt-sarj-cihazi-664fb141aea02.pdf',
    checkedOn: CHECKED,
    notes: 'Voc 70 V a 25 °C (75 V a temp. mínima): se usa 70 V. Manual: Isc del panel menor que la corriente nominal (15 A).',
  },
  {
    id: 'ldsolar-td2207',
    brand: 'LDSOLAR',
    model: 'TD2207',
    specs: { type: 'MPPT', batteryVoltagesV: [12, 24], maxOutputCurrentA: 20, maxPvVoltageV: 70, maxPvShortCircuitCurrentA: 20, efficiency: 0.98 },
    source: 'MANUFACTURER', identification: 'EXACT',
    datasheetUrl: 'https://cdn.qukasoft.com/f/495146/bzR6WWFta24rcTQ4TmkwZ0g0TnI/p/hegel-30a-12-24-volt-mppt-sarj-cihazi-664fb141aea02.pdf',
    checkedOn: CHECKED,
    notes: 'Voc 70 V a 25 °C (75 V a temp. mínima): se usa 70 V. Manual: Isc del panel menor que la corriente nominal (20 A).',
  },
  {
    id: 'ldsolar-td2307',
    brand: 'LDSOLAR',
    model: 'TD2307',
    specs: { type: 'MPPT', batteryVoltagesV: [12, 24], maxOutputCurrentA: 30, maxPvVoltageV: 70, maxPvShortCircuitCurrentA: 30, efficiency: 0.98 },
    source: 'MANUFACTURER', identification: 'EXACT',
    datasheetUrl: 'https://cdn.qukasoft.com/f/495146/bzR6WWFta24rcTQ4TmkwZ0g0TnI/p/hegel-30a-12-24-volt-mppt-sarj-cihazi-664fb141aea02.pdf',
    checkedOn: CHECKED,
    notes: 'Manual: 75 V máx; LDSOLAR da 70 V a 25 °C en sus modelos de 75 V: se usa 70 V. Isc del panel menor que la corriente nominal (30 A).',
  },
  {
    id: 'ldsolar-td4820pro',
    brand: 'LDSOLAR',
    model: 'TD4820Pro',
    specs: { type: 'MPPT', batteryVoltagesV: [12, 24, 48], maxOutputCurrentA: 80, maxPvVoltageV: 180, efficiency: 0.98 },
    source: 'SUPPLIER', identification: 'PROBABLE',
    datasheetUrl: 'https://ecosolarperu.com/producto/controlador-ld-solar-mppt-de-200v-80a-bluetooh/',
    checkedOn: CHECKED,
    notes: 'Tabla LDSOLAR transcrita por el proveedor (PDF del fabricante no accesible): confirmar en placa. Voc 180 V a 25 °C (200 V a temp. mínima): se usa 180 V.',
  },
  {
    id: 'ldsolar-td4615tu',
    brand: 'LDSOLAR',
    model: 'TD4615TU',
    specs: { type: 'MPPT', batteryVoltagesV: [12, 24, 48], maxOutputCurrentA: 60, maxPvVoltageV: 138, efficiency: 0.98 },
    source: 'SUPPLIER', identification: 'PROBABLE',
    datasheetUrl: 'https://ecosolarperu.com/producto/controlador-ld-solar-mppt-de-150v-60a-bluetooh/',
    checkedOn: CHECKED,
    notes: 'Tabla LDSOLAR transcrita por el proveedor (PDF del fabricante no accesible): confirmar en placa. Voc 138 V a 25 °C (150 V a temp. mínima): se usa 138 V.',
  },
];

const link = ([productName, datasheetId]: readonly [string, string]): DatasheetLink => ({ supplierId: 'ecosolar', productName, datasheetId });

/** Vínculos revisados: inversor de EcoSolar (nombre exacto del producto) → ficha. */
export const ECOSOLAR_INVERTER_LINKS: DatasheetLink[] = ([
  ['Inversor Cargador Gospower 8000W 48V Doble MPPT PV500V Paralelo IP54 | GPEO-08KL1-4V1', 'gospower-gpeo-08kl1-4v1'],
  ['Inversor Gospower 48V 12000W / 210A MPPT PV500V – IP54', 'gospower-gpeo-12kl1'],
  ['Inversor Cargador Gospower 3600W 24V MPPT PV500V Paralelo IP54 | GPEO-03K6L1-4V1', 'gospower-gpeo-03k6l1-4v1'],
  ['Inversor Cargador Gospower 1600W 12V MPPT PV500V IP54 | GPEO-1K6L1-4V1', 'gospower-gpeo-1k6l1-4v1'],
  ['Inversor Cargador Gospower 4000W 24V MPPT PV500V Doble Salida IP54 | GPEO-04KL1 PRO-1', 'gospower-gpeo-04kl1-pro-1'],
  ['Inversor Cargador Gospower 6000W 48V MPPT PV500V Doble Salida Paralelo IP54 | GPEO-06KL1 PRO-1', 'gospower-gpeo-06kl1-pro-1'],
  ['Inversor Cargador 1600W 12V MPPT 80A Must Solar ECO', 'must-pv18-1612-eco'],
  ['Inversor Cargador 3000W 24V MPPT 100A Must Solar ECO', 'must-pv18-3024-eco'],
  ['Inversor Cargador 5200W 48V MPPT 80A Must Solar (PV18-5248 PRO)', 'must-pv18-5248-pro-80a'],
  ['Inversor Cargador 5000W 48V Felicity Solar MPPT 500V', 'felicity-ivem5048'],
  ['Inversor Híbrido Blue Carbon 12000W 48V Doble MPPT 160A | BCT-FXC-12KW', 'bluecarbon-bct-fxc-12kw'],
  ['Inversor Cargador Blue Carbon 6500W 48V MPPT 120A Paralelo | BCT-FXC-6.5KW-P', 'bluecarbon-bct-fxc-6-5kw-p'],
  ['Inversor Cargador Growatt SPF 3500 ES 48V MPPT 80A', 'growatt-spf-3500-es'],
  ['Inversor Cargador Growatt SPF 5000 ES 48V MPPT 100A', 'growatt-spf-5000-es'],
  ['Inversor Victron E. Phoenix 12/500VA 230V VE.Direct IEC', 'victron-phoenix-12-500-vedirect-iec'],
  ['Inversor Victron Phoenix 12V 375VA 230V VE.Direct', 'victron-phoenix-12-375-vedirect'],
  ['Inversor Onda Pura 300W 12V SOLTRONIX', 'soltronix-pe-blue300-12v'],
  ['Inversor de corriente Soltronix 12V 600W Onda Pura', 'soltronix-ks600p-12'],
  ['Inversor de corriente Onda Pura 1000W 12V Soltronix', 'soltronix-ks1000-12p'],
  ['Inversor de corriente Onda Modificada 1000W 12V Soltronix', 'soltronix-ks1000-12m'],
] as const).map(link);

/** Vínculos revisados: controlador de EcoSolar (nombre exacto del producto) → ficha. */
export const ECOSOLAR_CONTROLLER_LINKS: DatasheetLink[] = ([
  ['CONTROLADOR MPPT 100A 12/24/48V MUST SOLAR | PC18-10015F', 'must-pc18-10015f'],
  ['CONTROLADOR MPPT 80A 12/24/48V MUST SOLAR', 'must-pc18-8015f'],
  ['CONTROLADOR MPPT 60A 12/24/48V MUST SOLAR', 'must-pc18-6015f'],
  ['Controlador Carga MPPT 120A Felicity Solar | SCCM12048', 'felicity-sccm12048'],
  ['Controlador Carga MPPT 60A 12/24/48V Felicity Solar | SCCM6048', 'felicity-sccm6048'],
  ['CONTROLADOR MPPT 12/24/48V 100A EPEVER | TRACER -10420AN', 'epever-tracer10420an'],
  ['CONTROLADOR MPPT 12/24/48V 80A EPEVER | TRACER -8420AN', 'epever-tracer8420an'],
  ['CONTROLADOR MPPT 12/24/48V 60A EPEVER | TRACER -6415AN', 'epever-tracer6415an'],
  ['CONTROLADOR MPPT 12/24V 40A EPEVER | XTRA- 4210N', 'epever-xtra4210n-g3'],
  ['CONTROLADOR MPPT 12/24V 30A EPEVER | XTRA -3210N', 'epever-xtra3210n-g3'],
  ['Controlador LD Solar MPPT 100V 20A | TD2210TU', 'ldsolar-td2210tu'],
  ['Controlador de Carga LD Solar MPPT 100V 30A | TD2310TU', 'ldsolar-td2310tu'],
  ['Controlador de Carga MPPT LD Solar 75V 15A | TD2107', 'ldsolar-td2107'],
  ['Controlador de Carga MPPT 20A LD Solar 75V | TD2207', 'ldsolar-td2207'],
  ['Controlador de carga MPPT 30A 75V LD Solar | TD2307', 'ldsolar-td2307'],
  ['Controlador de carga LD Solar MPPT 80A 200V | TD4820PRO', 'ldsolar-td4820pro'],
  ['Controlador MPPT LD Solar 150V 60A | TD4615TU', 'ldsolar-td4615tu'],
] as const).map(link);
