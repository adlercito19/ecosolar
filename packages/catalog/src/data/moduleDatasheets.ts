/**
 * Fichas técnicas de paneles verificadas (datos técnicos públicos; NO contiene precios).
 * Valores STC tomados de la ficha oficial del fabricante. Cuando hay varias ediciones o
 * variantes, se toma el valor conservador para el dimensionamiento:
 *   Voc más alto, coeficiente Voc más negativo, fusible máximo más bajo, 1000 V si puede ser 1000/1500 V.
 * La temperatura nominal puede ser NOCT o NMOT (ver noctBasis); el motor la usa como NOCT.
 */
import type { DatasheetLink, ModuleDatasheet } from '../datasheets';

const CHECKED = '2026-12-03';

export const MODULE_DATASHEETS: ModuleDatasheet[] = [
  // ── Trina Solar ──
  {
    id: 'trina-tsm-620neg19rc20-2025a',
    brand: 'Trina Solar',
    model: 'TSM-620NEG19RC.20',
    specs: {
      pmaxW: 620, vocV: 48.5, iscA: 16.26, vmpV: 40.24, impA: 15.41,
      tempCoeffPmaxPct: -0.29, tempCoeffVocPct: -0.24, tempCoeffIscPct: 0.04,
      noctC: 43, noctBasis: 'NOCT', areaM2: 2.701, maxSystemVoltageV: 1500, maxSeriesFuseA: 30,
      bifacial: true, bifacialityPct: 80, cells: 132, weightKg: 33,
    },
    source: 'MANUFACTURER', identification: 'EXACT',
    datasheetUrl: 'https://www-cdn.trinasolar.com/wwwstorage/sites/17/DT-M-0071-NA-EN-F-Datasheet_Vertex_NEG19RC.20_2025_C_S3.pdf',
    checkedOn: CHECKED,
    notes: 'Vertex N, edición 2025 (la 2024 tiene otros valores en 620 W). Fusible 30 A (ficha NA; la EN dice 35 A).',
  },
  {
    id: 'trina-tsm-610neg19rc20-2024b',
    brand: 'Trina Solar',
    model: 'TSM-610NEG19RC.20',
    specs: {
      pmaxW: 610, vocV: 49.0, iscA: 15.86, vmpV: 40.8, impA: 14.96,
      tempCoeffPmaxPct: -0.29, tempCoeffVocPct: -0.24, tempCoeffIscPct: 0.04,
      noctC: 43, noctBasis: 'NOCT', areaM2: 2.701, maxSystemVoltageV: 1500, maxSeriesFuseA: 30,
      bifacial: true, bifacialityPct: 80, cells: 132, weightKg: 33,
    },
    source: 'MANUFACTURER', identification: 'EXACT',
    datasheetUrl: 'https://usercontent.one/wp/www.gingroup.it/wp-content/uploads/2025/07/tsm-neg19rc2020595-625w.pdf',
    checkedOn: CHECKED,
    notes: 'Edición TSM_EN_2024_B (coincide exacto con el proveedor). Fusible 30 A conservador (ficha: 35 A; NA: 30 A).',
  },
  {
    id: 'trina-tsm-605neg19rc20-2024b',
    brand: 'Trina Solar',
    model: 'TSM-605NEG19RC.20',
    specs: {
      pmaxW: 605, vocV: 48.7, iscA: 15.83, vmpV: 40.5, impA: 14.94,
      tempCoeffPmaxPct: -0.3, tempCoeffVocPct: -0.24, tempCoeffIscPct: 0.04,
      noctC: 43, noctBasis: 'NOCT', areaM2: 2.701, maxSystemVoltageV: 1500, maxSeriesFuseA: 30,
      bifacial: true, bifacialityPct: 80, cells: 132, weightKg: 33,
    },
    source: 'MANUFACTURER', identification: 'PROBABLE',
    datasheetUrl: 'https://usercontent.one/wp/www.gingroup.it/wp-content/uploads/2025/07/tsm-neg19rc2020595-625w.pdf',
    checkedOn: CHECKED,
    notes: 'Valores STC coinciden exacto, pero el proveedor no dice bifacial y da 28,9 kg: confirmar en placa si es NEG19RC.20.',
  },
  {
    id: 'trina-tsm-570deg19rc20-2022a',
    brand: 'Trina Solar',
    model: 'TSM-570DEG19RC.20',
    specs: {
      pmaxW: 570, vocV: 45.7, iscA: 15.93, vmpV: 38.4, impA: 14.84,
      tempCoeffPmaxPct: -0.34, tempCoeffVocPct: -0.25, tempCoeffIscPct: 0.04,
      noctC: 43, noctBasis: 'NOCT', areaM2: 2.703, maxSystemVoltageV: 1500, maxSeriesFuseA: 35,
      bifacial: true, bifacialityPct: 70, cells: 132, weightKg: 33.7,
    },
    source: 'MANUFACTURER', identification: 'EXACT',
    datasheetUrl: 'https://pages.trinasolar.com/rs/567-KJK-096/images/Datasheet_Vertex_DEG19RC.20_EN_2022_A_web_DEG19RC.20_2022A_EN_20221012.pdf',
    checkedOn: CHECKED,
    notes: 'Vertex PERC bifacial doble vidrio (tipo P).',
  },
  {
    id: 'trina-tsm-455de17mii',
    brand: 'Trina Solar',
    model: 'TSM-455DE17M(II)',
    specs: {
      pmaxW: 455, vocV: 49.8, iscA: 11.61, vmpV: 41.2, impA: 11.06,
      tempCoeffPmaxPct: -0.34, tempCoeffVocPct: -0.25, tempCoeffIscPct: 0.04,
      noctC: 43, noctBasis: 'NOCT', areaM2: 2.186, maxSystemVoltageV: 1500, maxSeriesFuseA: 20,
      bifacial: false, cells: 144, weightKg: 24,
    },
    source: 'MANUFACTURER', identification: 'PROBABLE',
    datasheetUrl: 'https://www-cdn.trinasolar.com/wwwstorage/sites/5/TallmaxM_DE17MII_EN_2020_AUS_D_web.pdf',
    checkedOn: CHECKED,
    notes: 'Tallmax M. Identificado por dimensiones, peso y eficiencia (ficha regional AUS).',
  },
  {
    id: 'trina-tsm-505de18mii',
    brand: 'Trina Solar',
    model: 'TSM-505DE18M(II)',
    specs: {
      pmaxW: 505, vocV: 51.9, iscA: 12.35, vmpV: 43.0, impA: 11.75,
      tempCoeffPmaxPct: -0.34, tempCoeffVocPct: -0.25, tempCoeffIscPct: 0.04,
      noctC: 43, noctBasis: 'NOCT', areaM2: 2.41, maxSystemVoltageV: 1500, maxSeriesFuseA: 20,
      bifacial: false, cells: 150, weightKg: 26.5,
    },
    source: 'MANUFACTURER', identification: 'PROBABLE',
    datasheetUrl: 'https://pages.trinasolar.com/rs/567-KJK-096/images/DE18m%20Datasheet%20update.pdf',
    checkedOn: CHECKED,
    notes: 'Identificado solo por descripción: confirmar en placa que no es el bifacial DEG18MC.20(II).',
  },
  // ── JA Solar ──
  {
    id: 'ja-jam66d45-605lb',
    brand: 'JA Solar',
    model: 'JAM66D45-605/LB',
    specs: {
      pmaxW: 605, vocV: 47.9, iscA: 16.0, vmpV: 39.6, impA: 15.28,
      tempCoeffPmaxPct: -0.3, tempCoeffVocPct: -0.26, tempCoeffIscPct: 0.046,
      noctC: 45, noctBasis: 'NOCT', areaM2: 2.701, maxSystemVoltageV: 1500, maxSeriesFuseA: 35,
      bifacial: true, bifacialityPct: 80, cells: 132, weightKg: 33.1,
    },
    source: 'MANUFACTURER', identification: 'EXACT',
    datasheetUrl: 'https://ik.imagekit.io/sunstore/productsdb/Modules/JASolar/Deep%20Blue%204.0%20Pro%20JAM66D45%20595-620%20LB.pdf',
    checkedOn: CHECKED,
    notes: 'DeepBlue 4.0. Coeficientes de la edición más conservadora (4.0 X: −0,30 / −0,26 %/°C).',
  },
  {
    id: 'ja-jam72s30-565lr',
    brand: 'JA Solar',
    model: 'JAM72S30-565/LR',
    specs: {
      pmaxW: 565, vocV: 49.77, iscA: 14.31, vmpV: 41.68, impA: 13.56,
      tempCoeffPmaxPct: -0.35, tempCoeffVocPct: -0.275, tempCoeffIscPct: 0.045,
      noctC: 45, noctBasis: 'NOCT', areaM2: 2.646, maxSystemVoltageV: 1000, maxSeriesFuseA: 25,
      bifacial: false, cells: 144, weightKg: 28,
    },
    source: 'MANUFACTURER', identification: 'PROBABLE',
    datasheetUrl: 'https://portal.segen.co.uk/reseller/docs/JAM72S30%20560-585%20LR%20%2030-33_frame%20Global-ES-20240305A.pdf',
    checkedOn: CHECKED,
    notes: 'El proveedor publica Voc 50,50 V (la ficha dice 49,77): confirmar en placa. 1000 V conservador (variante 1000/1500 V).',
  },
  // ── Jinko Solar ──
  {
    id: 'jinko-jkm585n-72hl4',
    brand: 'Jinko Solar',
    model: 'JKM585N-72HL4',
    specs: {
      pmaxW: 585, vocV: 51.16, iscA: 14.55, vmpV: 42.52, impA: 13.76,
      tempCoeffPmaxPct: -0.3, tempCoeffVocPct: -0.25, tempCoeffIscPct: 0.046,
      noctC: 45, noctBasis: 'NOCT', areaM2: 2.583, maxSystemVoltageV: 1000, maxSeriesFuseA: 25,
      bifacial: false, cells: 144, weightKg: 28,
    },
    source: 'MANUFACTURER', identification: 'EXACT',
    datasheetUrl: 'https://solarproof.com.au/datasheets/panel_datasheet_JKM565-585N-72HL4-(V)-F4-EN.pdf',
    checkedOn: CHECKED,
    notes: 'Tiger Neo monofacial. 1000 V conservador: solo la variante -V es de 1500 V; confirmar en placa.',
  },
  {
    id: 'jinko-jkm585n-72hl4-bdv',
    brand: 'Jinko Solar',
    model: 'JKM585N-72HL4-BDV',
    specs: {
      pmaxW: 585, vocV: 52.7, iscA: 14.43, vmpV: 44.02, impA: 13.29,
      tempCoeffPmaxPct: -0.29, tempCoeffVocPct: -0.25, tempCoeffIscPct: 0.045,
      noctC: 45, noctBasis: 'NOCT', areaM2: 2.583, maxSystemVoltageV: 1500, maxSeriesFuseA: 30,
      bifacial: true, bifacialityPct: 80, cells: 144, weightKg: 31,
    },
    source: 'MANUFACTURER', identification: 'PROBABLE',
    datasheetUrl: 'https://jinkosolar.com/uploads/JKM575-600N-72HL4-BDV-F9-EN.pdf',
    checkedOn: CHECKED,
    notes: 'Dos ediciones con el mismo código. Envolvente conservadora: Voc 52,70 (F9), Isc 14,43 (F4C1), NOCT 45 (F4C1). Confirmar edición en placa.',
  },
  // ── Astronergy (Chint) ──
  {
    id: 'astronergy-chsm66rn-dg-fbh-610',
    brand: 'Astronergy',
    model: 'CHSM66RN(DG)/F-BH-610',
    specs: {
      pmaxW: 610, vocV: 48.74, iscA: 15.94, vmpV: 41.31, impA: 14.77,
      tempCoeffPmaxPct: -0.29, tempCoeffVocPct: -0.25, tempCoeffIscPct: 0.043,
      noctC: 41, noctBasis: 'NMOT', areaM2: 2.701, maxSystemVoltageV: 1500, maxSeriesFuseA: 35,
      bifacial: true, cells: 132, weightKg: 32.8,
    },
    source: 'MANUFACTURER', identification: 'EXACT',
    datasheetUrl: 'https://panelsolarperu.com/wp-content/uploads/2025/04/610-620EPASTRO-N7_CHSM66RNDGF-BH_2382x1134x30.pdf',
    checkedOn: CHECKED,
    notes: 'ASTRO N7. Valores del proveedor coinciden exacto con la ficha 202406.',
  },
  {
    id: 'astronergy-chsm54rns-dg-blh-fbh-440',
    brand: 'Astronergy',
    model: 'CHSM54RNs(DG)(BLH)/F-BH-440',
    specs: {
      pmaxW: 440, vocV: 39.0, iscA: 14.1, vmpV: 33.05, impA: 13.31,
      tempCoeffPmaxPct: -0.29, tempCoeffVocPct: -0.25, tempCoeffIscPct: 0.043,
      noctC: 41, noctBasis: 'NMOT', areaM2: 1.998, maxSystemVoltageV: 1500, maxSeriesFuseA: 30,
      bifacial: true, cells: 108, weightKg: 21.5,
    },
    source: 'MANUFACTURER', identification: 'EXACT',
    datasheetUrl: 'https://e-partner-webshop.de/bildserver/produkt/87788D/8629534/astronergy-solarm-solarmodul-445wp-chsm54rns-dg-bl-astro-n7s-71069a34445.pdf',
    checkedOn: CHECKED,
    notes: 'ASTRO N7s full black. Código indicado por el proveedor.',
  },
  // ── Peimar ──
  {
    id: 'peimar-or10h460m',
    brand: 'Peimar',
    model: 'OR10H460M',
    specs: {
      pmaxW: 460, vocV: 41.78, iscA: 13.63, vmpV: 34.89, impA: 13.19,
      tempCoeffPmaxPct: -0.37, tempCoeffVocPct: -0.28, tempCoeffIscPct: 0.042,
      noctC: 45, noctBasis: 'NMOT', areaM2: 2.158, maxSystemVoltageV: 1500, maxSeriesFuseA: 25,
      bifacial: false, cells: 120, weightKg: 24,
    },
    source: 'MANUFACTURER', identification: 'EXACT',
    datasheetUrl: 'https://ecosolarperu.com/wp-content/uploads/2025/02/Peimar_ES_OR10H460M-SE460M.pdf',
    checkedOn: CHECKED,
    notes: 'Ficha oficial adjunta por el proveedor.',
  },
  // ── RenePV (Ningbo Reneled) ──
  {
    id: 'renepv-rd550m10h',
    brand: 'RenePV',
    model: 'RD550M10H',
    specs: {
      pmaxW: 550, vocV: 49.9, iscA: 13.86, vmpV: 41.7, impA: 13.19,
      tempCoeffPmaxPct: -0.37, tempCoeffVocPct: -0.3, tempCoeffIscPct: 0.04,
      noctC: 44, noctBasis: 'NOCT', areaM2: 2.581, maxSystemVoltageV: 1500, maxSeriesFuseA: 25,
      bifacial: false, cells: 144, weightKg: 28.6,
    },
    source: 'MANUFACTURER', identification: 'PROBABLE',
    datasheetUrl: 'https://sun-energy.com.ua/image/pdf/RD550M10H.pdf',
    checkedOn: CHECKED,
    notes: 'Serie RDxxxM10H según afiche del proveedor y dimensiones; la edición de la ficha puede diferir. Confirmar en placa.',
  },
];

/** Vínculos revisados: producto de EcoSolar (por nombre) → ficha. */
export const ECOSOLAR_DATASHEET_LINKS: DatasheetLink[] = [
  ['Panel Trina Solar 620W Bifacial TOPCon N-type | VertexN-NEG19RC.20', 'trina-tsm-620neg19rc20-2025a'],
  ['Panel Solar Bifacial 610W 24V Trina Solar Monocristalino Vertex', 'trina-tsm-610neg19rc20-2024b'],
  ['Panel Solar Monocristalino 605W 24V TRINA SOLAR', 'trina-tsm-605neg19rc20-2024b'],
  ['Panel Solar Bifacial 570W 24V Trina Solar Vertex Monocristalino', 'trina-tsm-570deg19rc20-2022a'],
  ['Panel Trina Solar Tallmax 455W 24V Monocristalino', 'trina-tsm-455de17mii'],
  ['Panel Trina Solar Vertex 505W 24V Monocristalino PERC', 'trina-tsm-505de18mii'],
  ['Panel Solar Bifacial 605W Monocristalino JA Solar', 'ja-jam66d45-605lb'],
  ['Panel Solar 565W Monocristalino Perc JA SOLAR', 'ja-jam72s30-565lr'],
  ['Panel Solar 585Wp Monocristalino JINKO N-Type', 'jinko-jkm585n-72hl4'],
  ['Panel Solar Bifacial 585W 24V Jinko Monocristalino Perc TYPE N', 'jinko-jkm585n-72hl4-bdv'],
  ['Panel Solar Bifacial 610W ASTRONERGY N7', 'astronergy-chsm66rn-dg-fbh-610'],
  ['Panel Solar 24V 440W Bifacial Astronergy', 'astronergy-chsm54rns-dg-blh-fbh-440'],
  ['Panel Solar 24V 460W Monocristalino Peimar', 'peimar-or10h460m'],
  ['Panel Renepv Solar 550W 24V Monocristalino Perc', 'renepv-rd550m10h'],
].map(([productName, datasheetId]) => ({ supplierId: 'ecosolar', productName: productName!, datasheetId: datasheetId! }));
