import Dexie, { type Table } from 'dexie';

export type UserRole = 'ADMIN' | 'INGENIERO' | 'TECNICO' | 'VENDEDOR';
export type SystemType = 'HYBRID' | 'OFF_GRID' | 'PUMPING' | 'ON_GRID';
export type HybridPriority = 'DAY_SOLAR_NIGHT_GRID_BACKUP' | 'SOLAR_BATTERY_THEN_GRID';
export type QuoteMode = 'LLAVE_EN_MANO' | 'SOLO_EQUIPOS';

export interface LoadItem {
  id: string;
  name: string;
  qty: number;
  watts: number;
  hoursDay: number;
  hoursNight: number;
  surgeFactor: number; // e.g., 1 for resistive, 3-5 for motors/fridges
  critical: boolean;
}

export interface VisitPhoto {
  id: string;
  visitId: string;
  kind: 'TECHO' | 'TABLERO' | 'MEDIDOR' | 'RECIBO' | 'POZO' | 'EQUIPOS' | 'GENERAL';
  dataUrl: string;
  caption: string;
  takenAt: string;
  synced: boolean;
}

export interface OfflineVisit {
  id: string;
  clientName: string;
  clientPhone: string;
  clientDoc: string;
  department: string;
  province: string;
  district: string;
  latitude: number | null;
  longitude: number | null;
  altitudeM: number;
  hsp: number;
  systemType: SystemType;
  hybridPriority: HybridPriority;
  // Utility bill (recibo)
  distributor: string;
  monthlyKwh: number[]; // last 6-12 months
  avgMonthlyBillPen: number;
  tariffPenKwh: number;
  gridVoltage: '220V_MONO' | '220V_TRI' | '380V_TRI';
  // Loads
  loads: LoadItem[];
  // Off-grid / battery settings
  batteryChem: 'LIFEPO4' | 'GEL' | 'AGM';
  systemVoltage: 12 | 24 | 48;
  autonomyDays: number;
  dod: number;
  // Pumping settings
  pumpingMode: 'HYDRAULIC' | 'EXISTING_PUMP';
  dailyVolumeM3: number;
  dynamicLevelM: number;
  dischargeHeightM: number;
  pipeLengthM: number;
  pipeDiameterMm: number;
  existingPumpHp: number;
  existingPumpVoltage: '220V_MONO' | '220V_TRI' | '380V_TRI';
  // Site & distances
  roofType: 'CALAMINA' | 'LOSA' | 'TEJA' | 'SUELO';
  availableAreaM2: number;
  distancePanelsToInverterM: number;
  distanceInverterToPanelBoardM: number;
  distanceKmFromBase: number;
  notes: string;
  status: 'BORRADOR' | 'COMPLETA' | 'COTIZADA';
  synced: boolean;
  updatedAt: string;
}

export interface CatalogItem {
  id: string;
  supplier: string;
  category:
    | 'PV_MODULE'
    | 'INVERTER'
    | 'BATTERY'
    | 'CHARGE_CONTROLLER'
    | 'PUMP'
    | 'PUMP_VFD'
    | 'STRUCTURE'
    | 'CABLE'
    | 'PROTECTION'
    | 'ACCESSORY';
  name: string;
  brand: string;
  model: string;
  unit: string;
  currency: 'USD' | 'PEN';
  unitCost: number;
  includesIgv: boolean;
  marginPct: number;
  stock: number | null;
  specs: Record<string, number | string | boolean>;
  source: 'WEB' | 'EXCEL' | 'PDF' | 'MANUAL';
  updatedAt: string;
}

export interface SavedQuote {
  id: string;
  code: string;
  visitId?: string;
  clientName: string;
  clientLocation: string;
  systemType: SystemType;
  mode: QuoteMode;
  penPerUsd: number;
  discountPct: number;
  promoLabel: string;
  installCostPen: number;
  transportCostPen: number;
  subtotalPen: number;
  igvPen: number;
  totalPen: number;
  internalCostPen: number;
  grossMarginPen: number;
  summary: {
    pvKwp: number;
    panelCount: number;
    panelWatts: number;
    inverterKw: number;
    inverterLabel: string;
    batteryKwh: number;
    batteryLabel: string;
    dailyKwhMin: number;
    dailyKwhMax: number;
    currentBillPen: number;
    estimatedNewBillPen: number;
    monthlySavingsPen: number;
    paybackYears: number;
    monthlyHistoryKwh: number[];
    stringsSeries: number;
    stringsParallel: number;
    dcCableMm2: number;
    acCableMm2: number;
    batteryCableMm2: number;
    dcBreakerA: number;
    acBreakerA: number;
    pumpLabel?: string;
    vfdLabel?: string;
    tdhM?: number;
    dailyVolumeM3?: number;
  };
  items: Array<{
    id: string;
    name: string;
    category: string;
    qty: number;
    unit: string;
    costPen: number;
    marginPct: number;
    unitPricePen: number;
    totalPen: number;
  }>;
  status: 'BORRADOR' | 'EMITIDA' | 'ACEPTADA';
  synced: boolean;
  createdAt: string;
}

class EcoSolarOfflineDB extends Dexie {
  visits!: Table<OfflineVisit, string>;
  photos!: Table<VisitPhoto, string>;
  catalog!: Table<CatalogItem, string>;
  quotes!: Table<SavedQuote, string>;

  constructor() {
    super('EcoSolarOfflineDB');
    this.version(1).stores({
      visits: 'id, clientName, systemType, status, synced, updatedAt',
      photos: 'id, visitId, synced',
      catalog: 'id, supplier, category, name, updatedAt',
      quotes: 'id, code, visitId, clientName, mode, status, createdAt',
    });
  }
}

export const offlineDb = new EcoSolarOfflineDB();

export const DEFAULT_CATALOG_SEED: CatalogItem[] = [
  {
    id: 'cat-panel-620',
    supplier: 'Eco Solar Perú',
    category: 'PV_MODULE',
    name: 'Panel OSDA Solar 620W Bifacial N-Type TOPCon Half Cell',
    brand: 'OSDA Solar',
    model: 'OSDA-620W-NTYPE',
    unit: 'und',
    currency: 'PEN',
    unitCost: 430,
    includesIgv: true,
    marginPct: 22,
    stock: 48,
    specs: { pmaxW: 620, vocV: 49.5, vmpV: 41.8, iscA: 15.8, impA: 14.83, areaM2: 2.7 },
    source: 'PDF',
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'cat-inv-gospower-6k',
    supplier: 'Eco Solar Perú',
    category: 'INVERTER',
    name: 'Inversor Gospower 48V 6000VA/6000W MPPT 120A 450VDC IP54 (GPEO6KL1)',
    brand: 'Gospower',
    model: 'GPEO6KL1',
    unit: 'und',
    currency: 'PEN',
    unitCost: 1750,
    includesIgv: true,
    marginPct: 24,
    stock: 15,
    specs: { ratedKw: 6, maxPvKw: 6.5, zeroExport: true, tier: 'STANDARD', batteryVoltageV: 48, maxVocV: 450, mpptCount: 1 },
    source: 'PDF',
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'cat-inv-hyb-6k',
    supplier: 'Eco Solar Perú',
    category: 'INVERTER',
    name: 'Inversor Híbrido Premium 6kW 48V 220V Inyección Cero + CT (Deye/Growatt)',
    brand: 'Deye / Growatt',
    model: 'SUN-6K-SG03LP1',
    unit: 'und',
    currency: 'USD',
    unitCost: 1180,
    includesIgv: false,
    marginPct: 22,
    stock: 8,
    specs: { ratedKw: 6, maxPvKw: 7.8, zeroExport: true, tier: 'PREMIUM', batteryVoltageV: 48, maxVocV: 500, mpptCount: 2 },
    source: 'WEB',
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'cat-bat-lfp-5',
    supplier: 'Eco Solar Perú',
    category: 'BATTERY',
    name: 'Batería Litio LiFePO4 Clase A 48V 100Ah 5.12kWh Gospower (GPLB-48100M)',
    brand: 'Gospower',
    model: 'GPLB-48100M',
    unit: 'und',
    currency: 'PEN',
    unitCost: 3390,
    includesIgv: true,
    marginPct: 22,
    stock: 18,
    specs: { voltageV: 51.2, ah: 100, kwh: 5.12, chemistry: 'LIFEPO4', dod: 0.85 },
    source: 'PDF',
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'cat-bat-gel-200',
    supplier: 'Eco Solar Perú',
    category: 'BATTERY',
    name: 'Batería Ciclo Profundo GEL 12V 200Ah',
    brand: 'Ritar / Tensite',
    model: 'DG12-200',
    unit: 'und',
    currency: 'PEN',
    unitCost: 920,
    includesIgv: true,
    marginPct: 24,
    stock: 30,
    specs: { voltageV: 12, ah: 200, kwh: 2.4, chemistry: 'GEL', dod: 0.5 },
    source: 'WEB',
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'cat-vfd-3hp',
    supplier: 'Eco Solar Perú',
    category: 'PUMP_VFD',
    name: 'Variador de Bombeo Solar MPPT 2.2kW (3 HP) 220V',
    brand: 'Veichi / Invt',
    model: 'SI23-D3-2R2G',
    unit: 'und',
    currency: 'USD',
    unitCost: 340,
    includesIgv: false,
    marginPct: 28,
    stock: 8,
    specs: { ratedKw: 2.2, ratedHp: 3, voltageV: 220, maxVocV: 450 },
    source: 'WEB',
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'cat-pump-2hp',
    supplier: 'Eco Solar Perú',
    category: 'PUMP',
    name: 'Electrobomba Sumergible Solar 4" 1.5kW (2 HP) Acero Inox',
    brand: 'Pedrollo / Handuro',
    model: '4SR-2HP',
    unit: 'und',
    currency: 'USD',
    unitCost: 480,
    includesIgv: false,
    marginPct: 26,
    stock: 6,
    specs: { ratedKw: 1.5, ratedHp: 2, maxHeadM: 95, maxFlowM3h: 6.5 },
    source: 'WEB',
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'cat-struct-alu',
    supplier: 'Eco Solar Perú',
    category: 'STRUCTURE',
    name: 'Estructura PISAQ Regulable 10° a 15° Aluminio T6005 T5 (equiv. por panel)',
    brand: 'PISAQ',
    model: 'EPR1015A3-1P',
    unit: 'und',
    currency: 'PEN',
    unitCost: 153.33,
    includesIgv: true,
    marginPct: 25,
    stock: 100,
    specs: { perPanel: true },
    source: 'PDF',
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'cat-cable-dc4',
    supplier: 'Eco Solar Perú',
    category: 'CABLE',
    name: 'Cable Solar 12AWG 4mm² N2xOH (Rojo / Negro) x metro',
    brand: 'Eco Solar Perú',
    model: 'N2XOH-4MM',
    unit: 'm',
    currency: 'PEN',
    unitCost: 7.0,
    includesIgv: true,
    marginPct: 25,
    stock: 500,
    specs: { sectionMm2: 4, type: 'DC' },
    source: 'PDF',
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'cat-prot-kit',
    supplier: 'Eco Solar Perú',
    category: 'PROTECTION',
    name: 'Tablero DC-AC Armado (Caja 12P + ITM AC 32A/25A + ITM DC 16A 800V + MC4 + Bornera)',
    brand: 'Chint / FEEO',
    model: 'KIT-TAB-DCAC',
    unit: 'kit',
    currency: 'PEN',
    unitCost: 227,
    includesIgv: true,
    marginPct: 28,
    stock: 15,
    specs: { includesSpd: false },
    source: 'PDF',
    updatedAt: new Date().toISOString(),
  },
];

export async function ensureSeedCatalog(): Promise<void> {
  const count = await offlineDb.catalog.count();
  if (count === 0) {
    await offlineDb.catalog.bulkPut(DEFAULT_CATALOG_SEED);
  }
}
