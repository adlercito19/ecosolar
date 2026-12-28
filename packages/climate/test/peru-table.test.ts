/** Tabla offline real de Perú (data/peru-grid.json). */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { OfflineTable } from '../src';

const table = new OfflineTable(JSON.parse(readFileSync(join(__dirname, '..', 'data', 'peru-grid.json'), 'utf8')));

// Capitales de departamento [nombre, lat, lon, altitud]
const CAPITALS: Array<[string, number, number, number]> = [
  ['Tumbes', -3.57, -80.45, 7], ['Piura', -5.19, -80.63, 30], ['Chiclayo', -6.77, -79.84, 30], ['Trujillo', -8.11, -79.03, 34],
  ['Cajamarca', -7.16, -78.51, 2750], ['Chachapoyas', -6.23, -77.87, 2335], ['Moyobamba', -6.03, -76.97, 860],
  ['Iquitos', -3.75, -73.25, 105], ['Huaraz', -9.53, -77.53, 3052], ['Huánuco', -9.93, -76.24, 1894], ['Pucallpa', -8.38, -74.55, 154],
  ['Cerro de Pasco', -10.68, -76.26, 4338], ['Lima', -12.05, -77.04, 150], ['Huancayo', -12.07, -75.21, 3260],
  ['Huancavelica', -12.79, -74.97, 3676], ['Ica', -14.07, -75.73, 406], ['Ayacucho', -13.16, -74.22, 2761],
  ['Cusco', -13.53, -71.97, 3400], ['Puerto Maldonado', -12.59, -69.19, 183], ['Abancay', -13.64, -72.88, 2377],
  ['Arequipa', -16.4, -71.54, 2335], ['Moquegua', -17.19, -70.94, 1410], ['Tacna', -18.01, -70.25, 562], ['Puno', -15.84, -70.02, 3820],
];

describe('Tabla offline de Perú', () => {
  it('cubre todas las capitales de departamento con valores físicamente razonables', () => {
    for (const [name, lat, lon, alt] of CAPITALS) {
      const r = table.lookup({ latitudeDeg: lat, longitudeDeg: lon, altitudeM: alt }).resource;
      for (const g of r.ghiKwhM2Day) {
        expect(g, name).toBeGreaterThan(2);
        expect(g, name).toBeLessThan(9);
      }
      expect(r.tMinRecordC, name).toBeLessThan(Math.min(...r.tAvgC));
    }
  });

  it('la sierra alta tiene mínimas de diseño bajo cero; la selva baja no', () => {
    const puno = table.lookup({ latitudeDeg: -15.84, longitudeDeg: -70.02, altitudeM: 3820 }).resource;
    const pasco = table.lookup({ latitudeDeg: -10.68, longitudeDeg: -76.26, altitudeM: 4338 }).resource;
    const iquitos = table.lookup({ latitudeDeg: -3.75, longitudeDeg: -73.25, altitudeM: 105 }).resource;
    expect(puno.tMinRecordC).toBeLessThan(-12);
    expect(pasco.tMinRecordC).toBeLessThan(-12);
    expect(iquitos.tMinRecordC).toBeGreaterThan(5);
  });

  it('Lima: invierno con neblina costera (peor mes < 3,2 kWh/m²·día)', () => {
    const lima = table.lookup({ latitudeDeg: -12.05, longitudeDeg: -77.04, altitudeM: 150 }).resource;
    expect(Math.min(...lima.ghiKwhM2Day)).toBeLessThan(3.2);
  });
});
