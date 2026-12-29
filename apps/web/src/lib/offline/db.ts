import Dexie, { type Table } from 'dexie';

export type UserRole = 'ADMIN' | 'INGENIERO' | 'TECNICO' | 'VENDEDOR';
export type SystemType = 'HYBRID' | 'OFF_GRID' | 'PUMPING' | 'ON_GRID';
export type HybridPriority = 'DAY_SOLAR_NIGHT_GRID_BACKUP' | 'SOLAR_BATTERY_THEN_GRID';
export type QuoteMode = 'LLAVE_EN_MANO' | 'SOLO_EQUIPOS';

export type ProductCategory =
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

export const CATEGORY_LABELS: Record<ProductCategory, string> = {
  PV_MODULE: 'Paneles Solares',
  INVERTER: 'Inversores',
  BATTERY: 'Baterías',
  CHARGE_CONTROLLER: 'Controladores',
  PUMP: 'Bombas Solares',
  PUMP_VFD: 'Variadores Bombeo',
  STRUCTURE: 'Estructuras',
  CABLE: 'Cableado',
  PROTECTION: 'Protecciones',
  ACCESSORY: 'Accesorios',
};

export type CategoryMargins = Record<ProductCategory, number>;

export const DEFAULT_CATEGORY_MARGINS: CategoryMargins = {
  PV_MODULE: 22,
  INVERTER: 24,
  BATTERY: 22,
  CHARGE_CONTROLLER: 25,
  PUMP: 26,
  PUMP_VFD: 28,
  STRUCTURE: 25,
  CABLE: 25,
  PROTECTION: 28,
  ACCESSORY: 30,
};

export interface ClientRecord {
  id: string;
  name: string;
  docType: 'DNI' | 'RUC' | 'CE';
  docNumber: string;
  phone: string;
  email: string;
  address: string;
  department: string;
  province: string;
  district: string;
  latitude: number | null;
  longitude: number | null;
  mapsUrl: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface SupplierRecord {
  id: string;
  name: string;
  ruc: string;
  contactName: string;
  phone: string;
  email: string;
  storeUrl: string;
  defaultCurrency: 'PEN' | 'USD';
  includesIgvDefault: boolean;
  shippingNotes: string;
  createdAt: string;
}

export interface CompanyProfile {
  id: 'default';
  companyName: string;
  ruc: string;
  attentionName: string;
  phone: string;
  email: string;
  address: string;
  website: string;
  bankAccounts: string;
  defaultPaymentTerms: string;
  defaultPolicies: string;
  categoryMargins: CategoryMargins;
}

export const DEFAULT_COMPANY_PROFILE: CompanyProfile = {
  id: 'default',
  companyName: 'GRUPO INTERSOL / ECOSOLAR PERÚ',
  ruc: '20612203572',
  attentionName: 'Adler Tesén Soto',
  phone: '920 680 165',
  email: 'ventas@ecosolarperu.com',
  address: 'Chiclayo / Lambayeque — Perú',
  website: 'www.ecosolarperu.com',
  bankAccounts:
    'BCP SOLES: 191-4209191-0-80 (CCI: 002-191-004209191080-54)\nBBVA SOLES: 0011-0257-0200669876 (CCI: 011-257-000200669876-31)\nINTERBANK SOLES: 2003006042358 (CCI: 003-200-003006042358-36)',
  defaultPaymentTerms: '50% adelanto para inicio / 50% contraentrega y puesta en marcha',
  defaultPolicies:
    '1. Validez de la oferta: 15 días calendario.\n2. Garantía: Paneles 12 años producto / 25 años producción; Inversor y Baterías según fabricante.\n3. Envíos a provincia por agencia de preferencia (pago en destino salvo acuerdo).',
  categoryMargins: DEFAULT_CATEGORY_MARGINS,
};

export interface LoadItem {
  id: string;
  name: string;
  qty: number;
  watts: number;
  hoursDay: number;
  hoursNight: number;
  surgeFactor: number;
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
  clientId?: string;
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
  distributor: string;
  monthlyKwh: number[];
  avgMonthlyBillPen: number;
  tariffPenKwh: number;
  gridVoltage: '220V_MONO' | '220V_TRI' | '380V_TRI';
  loads: LoadItem[];
  batteryChem: 'LIFEPO4' | 'GEL' | 'AGM';
  systemVoltage: 12 | 24 | 48;
  autonomyDays: number;
  dod: number;
  pumpingMode: 'HYDRAULIC' | 'EXISTING_PUMP';
  dailyVolumeM3: number;
  dynamicLevelM: number;
  dischargeHeightM: number;
  pipeLengthM: number;
  pipeDiameterMm: number;
  existingPumpHp: number;
  existingPumpVoltage: '220V_MONO' | '220V_TRI' | '380V_TRI';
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
  supplierId?: string;
  supplier: string;
  category: ProductCategory;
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

export interface QuoteLineItem {
  id: string;
  catalogId?: string;
  supplier?: string;
  name: string;
  category: string;
  qty: number;
  unit: string;
  costPen: number;
  marginPct: number;
  unitPricePen: number;
  totalPen: number;
}

export interface SavedQuote {
  id: string;
  code: string;
  visitId?: string;
  clientId?: string;
  clientName: string;
  clientDoc?: string;
  clientPhone?: string;
  clientAddress?: string;
  clientLocation: string;
  systemType: SystemType;
  mode: QuoteMode;
  paymentTerms?: string;
  policies?: string;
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
  items: QuoteLineItem[];
  status: 'BORRADOR' | 'EMITIDA' | 'ACEPTADA';
  synced: boolean;
  createdAt: string;
}

export interface InstallationRecord {
  id: string;
  quoteCode: string;
  clientName: string;
  clientPhone: string;
  location: string;
  zone: 'COSTA_NORTE' | 'COSTA_CENTRO_SUR' | 'SIERRA' | 'SELVA';
  systemSummary: string;
  installDate: string;
  receivedFromSupplier: boolean;
  inverterSerial: string;
  batterySerials: string;
  panelBatchSerial: string;
  warrantyPanelsUntil: string;
  warrantyInverterUntil: string;
  warrantyBatteryUntil: string;
  cleaningIntervalDays: number;
  nextMaintenanceDate: string;
  notes: string;
  status: 'PEDIDO_PROVEEDOR' | 'EN_OBRA' | 'INSTALADO_ACTIVO';
  updatedAt: string;
}

class EcoSolarOfflineDB extends Dexie {
  visits!: Table<OfflineVisit, string>;
  photos!: Table<VisitPhoto, string>;
  catalog!: Table<CatalogItem, string>;
  quotes!: Table<SavedQuote, string>;
  clients!: Table<ClientRecord, string>;
  suppliers!: Table<SupplierRecord, string>;
  companyProfile!: Table<CompanyProfile, string>;
  installations!: Table<InstallationRecord, string>;

  constructor() {
    super('EcoSolarOfflineDB');
    this.version(1).stores({
      visits: 'id, clientName, systemType, status, synced, updatedAt',
      photos: 'id, visitId, synced',
      catalog: 'id, supplier, category, name, updatedAt',
      quotes: 'id, code, visitId, clientName, mode, status, createdAt',
    });
    this.version(2).stores({
      visits: 'id, clientName, systemType, status, synced, updatedAt',
      photos: 'id, visitId, synced',
      catalog: 'id, supplier, category, name, updatedAt',
      quotes: 'id, code, visitId, clientName, mode, status, createdAt',
      clients: 'id, name, docNumber, district, updatedAt',
      suppliers: 'id, name, ruc, createdAt',
      companyProfile: 'id',
    });
    this.version(3).stores({
      visits: 'id, clientName, systemType, status, synced, updatedAt',
      photos: 'id, visitId, synced',
      catalog: 'id, supplier, category, name, updatedAt',
      quotes: 'id, code, visitId, clientName, mode, status, createdAt',
      clients: 'id, name, docNumber, district, updatedAt',
      suppliers: 'id, name, ruc, createdAt',
      companyProfile: 'id',
      installations: 'id, quoteCode, clientName, status, nextMaintenanceDate',
    });
  }
}

export const offlineDb = new EcoSolarOfflineDB();

export const DEFAULT_SUPPLIERS_SEED: SupplierRecord[] = [
  {
    id: 'sup-ecosolar-peru',
    name: 'Eco Solar Perú',
    ruc: '20612203572',
    contactName: 'Matias Rodriguez',
    phone: '920680165',
    email: 'ecosolar@ecosolarperu.com',
    storeUrl: 'https://www.ecosolarperu.com',
    defaultCurrency: 'PEN',
    includesIgvDefault: true,
    shippingNotes: 'Envío por agencia en La Victoria (pago en destino) o recojo en Cercado/SJL Lima.',
    createdAt: new Date().toISOString(),
  },
];

export const DEFAULT_CATALOG_SEED: CatalogItem[] = [
  {
    id: 'cat-panel-620',
    supplierId: 'sup-ecosolar-peru',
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
    supplierId: 'sup-ecosolar-peru',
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
    supplierId: 'sup-ecosolar-peru',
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
    supplierId: 'sup-ecosolar-peru',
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
    supplierId: 'sup-ecosolar-peru',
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
    supplierId: 'sup-ecosolar-peru',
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
    supplierId: 'sup-ecosolar-peru',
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
    supplierId: 'sup-ecosolar-peru',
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
    supplierId: 'sup-ecosolar-peru',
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
    supplierId: 'sup-ecosolar-peru',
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
  const [catCount, supCount, profCount] = await Promise.all([
    offlineDb.catalog.count(),
    offlineDb.suppliers.count(),
    offlineDb.companyProfile.count(),
  ]);
  if (catCount === 0) await offlineDb.catalog.bulkPut(DEFAULT_CATALOG_SEED);
  if (supCount === 0) await offlineDb.suppliers.bulkPut(DEFAULT_SUPPLIERS_SEED);
  if (profCount === 0) await offlineDb.companyProfile.put(DEFAULT_COMPANY_PROFILE);
}
