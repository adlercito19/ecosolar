/**
 * Datos de prueba. Equipos GENÉRICOS con valores típicos de ficha técnica
 * (no corresponden a marcas reales). Climas aproximados para pruebas, no para diseño.
 */
import type { SolarResource } from '../src';

export * from '../src/referenceCatalog';
export { REFERENCE_CATALOG as CATALOG } from '../src/referenceCatalog';

export const LIMA: SolarResource = {
  ghiKwhM2Day: [6.3, 6.4, 6.2, 5.5, 4.3, 3.3, 3.0, 3.3, 4.0, 4.9, 5.6, 6.0],
  tAvgC: [23, 24, 23, 21, 19, 17, 16, 16, 16, 17, 19, 21],
  tMaxC: [26, 27, 26.5, 25, 22, 20, 19, 18.5, 19, 20, 22, 24],
  tMinRecordC: 12,
  source: 'TEST',
};

export const CUSCO: SolarResource = {
  ghiKwhM2Day: [5.8, 5.6, 5.5, 5.6, 5.4, 5.3, 5.5, 5.9, 6.2, 6.4, 6.4, 6.0],
  tAvgC: [12, 12, 12, 11, 10, 9, 9, 10, 11, 12, 13, 13],
  tMaxC: [19, 19, 19, 20, 20, 20, 20, 20, 20, 21, 21, 20],
  tMinRecordC: -6,
  source: 'TEST',
};
