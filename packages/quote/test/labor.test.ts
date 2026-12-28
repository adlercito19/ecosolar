import { describe, expect, it } from 'vitest';
import { laborServices, tripFor, tripServicesFor, workDays, type LaborRates, type TripRates } from '../src';

const labor: LaborRates = { fixedPerInstallation: 300, perPanel: 60, perInverter: 150, perBattery: 50, panelsPerDay: 10 };
const trip: TripRates = { costPerKm: 1.2, crew: 2, perDiem: 40, lodgingPerNight: 60, overnightFromKm: 150 };

describe('workDays', () => {
  it('redondea hacia arriba y mínimo 1', () => {
    expect(workDays(1, labor)).toBe(1);
    expect(workDays(10, labor)).toBe(1);
    expect(workDays(11, labor)).toBe(2);
    expect(workDays(0, labor)).toBe(1);
  });
  it('panelsPerDay <= 0 da 1 día', () => {
    expect(workDays(50, { ...labor, panelsPerDay: 0 })).toBe(1);
  });
});

describe('laborServices', () => {
  it('genera líneas de MANO DE OBRA según cantidades', () => {
    const s = laborServices({ panels: 8, inverters: 1, batteries: 2 }, labor);
    expect(s.map((x) => x.description)).toEqual([
      'Instalación de paneles',
      'Instalación y configuración de inversor',
      'Instalación de baterías',
      'Puesta en marcha, pruebas y capacitación',
    ]);
    expect(s.every((x) => x.section === 'LABOR')).toBe(true);
    expect(s[0]).toMatchObject({ quantity: 8, unit: 'panel', unitCost: 60 });
    expect(s[3]).toMatchObject({ quantity: 1, unit: 'global', unitCost: 300 });
  });
  it('omite líneas de cantidad o costo cero', () => {
    const s = laborServices({ panels: 4, inverters: 1, batteries: 0 }, { ...labor, perInverter: 0, fixedPerInstallation: 0 });
    expect(s.map((x) => x.description)).toEqual(['Instalación de paneles']);
  });
  it('propaga el margen', () => {
    expect(laborServices({ panels: 1, inverters: 0, batteries: 0 }, { ...labor, margin: 0.2 })[0]!.margin).toBe(0.2);
  });
});

describe('tripFor', () => {
  it('cerca: un viaje por día y sin hospedaje', () => {
    const t = tripFor(100, 3, 10, trip);
    expect(t).toMatchObject({ roundTrips: 3, nights: 0, people: 2, days: 3 });
    const s = tripServicesFor(100, 3, 10, trip);
    expect(s.some((x) => x.description.startsWith('Hospedaje'))).toBe(false);
    expect(s.some((x) => x.description.startsWith('Viáticos'))).toBe(true);
  });
  it('lejos: un viaje y hospedaje por noche', () => {
    const t = tripFor(200, 3, undefined, trip);
    expect(t).toMatchObject({ roundTrips: 1, nights: 3, lodgingPerNight: 60 });
    const s = tripServicesFor(200, 3, undefined, trip);
    expect(s.find((x) => x.description.startsWith('Hospedaje'))!.quantity).toBe(6);
  });
  it('justo en el umbral no pernocta', () => {
    expect(tripFor(150, 2, undefined, trip).nights).toBe(0);
  });
  it('sin distancia no hay líneas', () => {
    expect(tripServicesFor(undefined, 2, undefined, trip)).toEqual([]);
  });
});
