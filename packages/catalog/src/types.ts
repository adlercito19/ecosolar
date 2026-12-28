/**
 * Modelo del catálogo: proveedores, productos con ficha técnica y precios con historial.
 * Las fichas técnicas reutilizan los tipos del motor de cálculo, así un producto con ficha
 * completa se convierte directamente en un equipo dimensionable.
 */
import type { Battery, ChargeController, Inverter, PvModule } from '@sistema-solar/solar-engine';

export type Currency = 'USD' | 'PEN';

export type Category =
  | 'PV_MODULE'
  | 'INVERTER'
  | 'BATTERY'
  | 'CHARGE_CONTROLLER'
  | 'PUMP'
  | 'LIGHTING'
  | 'KIT'
  | 'WATER_HEATER'
  | 'STRUCTURE'
  | 'CABLE'
  | 'PROTECTION'
  | 'HARDWARE' // ferretería
  | 'ACCESSORY'
  | 'SERVICE'
  | 'OTHER';

export const CATEGORY_LABELS: Record<Category, string> = {
  PV_MODULE: 'Panel solar',
  INVERTER: 'Inversor',
  BATTERY: 'Batería',
  CHARGE_CONTROLLER: 'Controlador de carga',
  PUMP: 'Bomba solar',
  LIGHTING: 'Luminaria solar',
  KIT: 'Kit solar',
  WATER_HEATER: 'Terma solar',
  STRUCTURE: 'Estructura',
  CABLE: 'Cable',
  PROTECTION: 'Protección eléctrica',
  HARDWARE: 'Ferretería',
  ACCESSORY: 'Accesorio',
  SERVICE: 'Servicio',
  OTHER: 'Otro',
};

type Strip<T> = Omit<T, 'id' | 'brand' | 'model' | 'unitCost'>;
export type ModuleSpecs = Strip<PvModule>;
export type InverterSpecs = Strip<Inverter>;
export type BatterySpecs = Strip<Battery>;
export type ControllerSpecs = Strip<ChargeController>;
export type GenericSpecs = Record<string, string | number | boolean>;

interface ProductBase {
  id: string;
  /** Descripción comercial completa (como la escribe el proveedor). */
  name: string;
  brand?: string;
  model?: string;
  /** Unidad de venta: und, m, rollo, kit… */
  unit: string;
  datasheetUrl?: string;
  /** Ficha técnica identificada por descripción: motivo para confirmarla con la placa. */
  datasheetToConfirm?: string;
  /** Notas internas. */
  notes?: string;
}

export type Product = ProductBase &
  (
    | { category: 'PV_MODULE'; specs: Partial<ModuleSpecs> }
    | { category: 'INVERTER'; specs: Partial<InverterSpecs> }
    | { category: 'BATTERY'; specs: Partial<BatterySpecs> }
    | { category: 'CHARGE_CONTROLLER'; specs: Partial<ControllerSpecs> }
    | {
        category: Exclude<Category, 'PV_MODULE' | 'INVERTER' | 'BATTERY' | 'CHARGE_CONTROLLER'>;
        specs: GenericSpecs;
      }
  );

export interface Supplier {
  id: string;
  name: string;
  ruc?: string;
  defaultCurrency: Currency;
  /** Mapeo de columnas recordado para sus listas de precios. */
  columnMapping?: ColumnMapping;
}

/** Código con el que un proveedor identifica un producto. */
export interface SupplierProduct {
  supplierId: string;
  productId: string;
  supplierSku?: string;
  /** Disponibilidad en el proveedor según la última importación; ausente = se desconoce. */
  available?: boolean;
  /** Fecha (AAAA-MM-DD) de esa verificación. */
  availableCheckedAt?: string;
}

export type PriceSource = 'EXCEL' | 'CSV' | 'PDF' | 'WEB' | 'MANUAL' | 'COMPRA';

/** Precio de costo. Nunca se modifica: un precio nuevo es un registro nuevo (historial). */
export interface PriceEntry {
  supplierId: string;
  productId: string;
  currency: Currency;
  unitCost: number;
  /** Fecha desde la que rige (AAAA-MM-DD). */
  validFrom: string;
  source: PriceSource;
  importBatchId?: string;
  stock?: number;
}

export interface CatalogState {
  suppliers: Supplier[];
  products: Product[];
  supplierProducts: SupplierProduct[];
  prices: PriceEntry[];
}

// ───────────── Importación ─────────────

export type MappableField =
  | 'sku'
  | 'description'
  | 'brand'
  | 'model'
  | 'price'
  | 'currency'
  | 'stock'
  | 'unit'
  | 'category'
  | 'subcategory'
  /** Descripción técnica u observaciones (se usa para extraer datos técnicos). */
  | 'details'
  /** Disponibilidad en texto: "Disponible", "SIN STOCK"… */
  | 'availability';

/** Índice de columna (0-based) de cada campo. */
export type ColumnMapping = Partial<Record<MappableField, number>>;

/** Una fila leída de la lista del proveedor, ya interpretada. */
export interface ImportedRow {
  /** Número de fila en el archivo original (1-based), para mostrar al usuario. */
  line: number;
  sku?: string;
  description: string;
  brand?: string;
  model?: string;
  unitCost?: number;
  currency?: Currency;
  stock?: number;
  unit?: string;
  categoryHint?: string;
  details?: string;
  /** false si el proveedor indica que no hay stock. */
  available?: boolean;
  raw: string[];
}
