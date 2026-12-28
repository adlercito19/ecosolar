/**
 * Biblioteca de equipos típicos para acelerar el inventario de cargas en campo.
 * Potencias de REFERENCIA (valores habituales del mercado peruano): en la visita se confirma
 * con la placa del equipo. El factor de arranque aplica a equipos con motor o compresor.
 */
import type { VisitLoad } from './schema';

export interface LibraryItem {
  key: string;
  name: string;
  category: 'ILUMINACION' | 'COCINA' | 'ENTRETENIMIENTO' | 'OFICINA' | 'CLIMA' | 'AGUA' | 'PRODUCTIVO' | 'OTROS';
  powerW: number;
  surgeFactor: number;
  hoursPerDay: number;
  schedule: VisitLoad['schedule'];
  kind: VisitLoad['kind'];
  note?: string;
}

export const LOAD_LIBRARY: readonly LibraryItem[] = [
  { key: 'led-9', name: 'Foco LED 9 W', category: 'ILUMINACION', powerW: 9, surgeFactor: 1, hoursPerDay: 5, schedule: 'NIGHT', kind: 'AC' },
  { key: 'led-tube-18', name: 'Tubo LED 18 W', category: 'ILUMINACION', powerW: 18, surgeFactor: 1, hoursPerDay: 5, schedule: 'NIGHT', kind: 'AC' },
  { key: 'reflector-50', name: 'Reflector LED 50 W', category: 'ILUMINACION', powerW: 50, surgeFactor: 1, hoursPerDay: 10, schedule: 'NIGHT', kind: 'AC' },
  { key: 'fridge', name: 'Refrigeradora', category: 'COCINA', powerW: 150, surgeFactor: 4, hoursPerDay: 10, schedule: 'BOTH', kind: 'AC', note: 'Horas = funcionamiento del compresor (≈ 40 % del día).' },
  { key: 'freezer', name: 'Congeladora', category: 'COCINA', powerW: 200, surgeFactor: 4, hoursPerDay: 12, schedule: 'BOTH', kind: 'AC' },
  { key: 'blender', name: 'Licuadora', category: 'COCINA', powerW: 400, surgeFactor: 2, hoursPerDay: 0.2, schedule: 'DAY', kind: 'AC' },
  { key: 'microwave', name: 'Microondas', category: 'COCINA', powerW: 1100, surgeFactor: 1.5, hoursPerDay: 0.3, schedule: 'DAY', kind: 'AC' },
  { key: 'kettle', name: 'Hervidor eléctrico', category: 'COCINA', powerW: 1500, surgeFactor: 1, hoursPerDay: 0.2, schedule: 'DAY', kind: 'AC' },
  { key: 'rice-cooker', name: 'Olla arrocera', category: 'COCINA', powerW: 700, surgeFactor: 1, hoursPerDay: 0.5, schedule: 'DAY', kind: 'AC' },
  { key: 'tv-32', name: 'Televisor LED 32"', category: 'ENTRETENIMIENTO', powerW: 60, surgeFactor: 1, hoursPerDay: 4, schedule: 'NIGHT', kind: 'AC' },
  { key: 'tv-55', name: 'Televisor LED 55"', category: 'ENTRETENIMIENTO', powerW: 120, surgeFactor: 1, hoursPerDay: 4, schedule: 'NIGHT', kind: 'AC' },
  { key: 'decoder', name: 'Decodificador de cable', category: 'ENTRETENIMIENTO', powerW: 15, surgeFactor: 1, hoursPerDay: 6, schedule: 'BOTH', kind: 'AC' },
  { key: 'sound', name: 'Equipo de sonido', category: 'ENTRETENIMIENTO', powerW: 100, surgeFactor: 1, hoursPerDay: 2, schedule: 'BOTH', kind: 'AC' },
  { key: 'laptop', name: 'Laptop', category: 'OFICINA', powerW: 65, surgeFactor: 1, hoursPerDay: 6, schedule: 'DAY', kind: 'AC' },
  { key: 'desktop', name: 'Computadora de escritorio', category: 'OFICINA', powerW: 200, surgeFactor: 1, hoursPerDay: 8, schedule: 'DAY', kind: 'AC' },
  { key: 'router', name: 'Router / módem', category: 'OFICINA', powerW: 10, surgeFactor: 1, hoursPerDay: 24, schedule: 'BOTH', kind: 'AC' },
  { key: 'phone-charger', name: 'Cargador de celular', category: 'OFICINA', powerW: 10, surgeFactor: 1, hoursPerDay: 3, schedule: 'NIGHT', kind: 'AC' },
  { key: 'printer', name: 'Impresora', category: 'OFICINA', powerW: 50, surgeFactor: 1, hoursPerDay: 0.5, schedule: 'DAY', kind: 'AC' },
  { key: 'fan', name: 'Ventilador', category: 'CLIMA', powerW: 60, surgeFactor: 2, hoursPerDay: 8, schedule: 'BOTH', kind: 'AC' },
  { key: 'ac-12000', name: 'Aire acondicionado 12 000 BTU (inverter)', category: 'CLIMA', powerW: 1100, surgeFactor: 1.5, hoursPerDay: 6, schedule: 'BOTH', kind: 'AC', note: 'Equipos no inverter: factor de arranque 3.' },
  { key: 'ac-18000', name: 'Aire acondicionado 18 000 BTU (inverter)', category: 'CLIMA', powerW: 1600, surgeFactor: 1.5, hoursPerDay: 6, schedule: 'BOTH', kind: 'AC' },
  { key: 'water-heater', name: 'Terma eléctrica', category: 'AGUA', powerW: 1500, surgeFactor: 1, hoursPerDay: 1.5, schedule: 'BOTH', kind: 'AC', note: 'Evaluar terma solar en lugar de alimentarla con paneles.' },
  { key: 'pump-05hp', name: 'Bomba de agua 0,5 HP', category: 'AGUA', powerW: 370, surgeFactor: 5, hoursPerDay: 1, schedule: 'DAY', kind: 'AC' },
  { key: 'pump-1hp', name: 'Bomba de agua 1 HP', category: 'AGUA', powerW: 750, surgeFactor: 5, hoursPerDay: 1, schedule: 'DAY', kind: 'AC' },
  { key: 'washer', name: 'Lavadora', category: 'OTROS', powerW: 500, surgeFactor: 3, hoursPerDay: 0.7, schedule: 'DAY', kind: 'AC' },
  { key: 'iron', name: 'Plancha', category: 'OTROS', powerW: 1000, surgeFactor: 1, hoursPerDay: 0.3, schedule: 'DAY', kind: 'AC' },
  { key: 'electric-fence', name: 'Cerco eléctrico', category: 'OTROS', powerW: 10, surgeFactor: 1, hoursPerDay: 12, schedule: 'NIGHT', kind: 'AC' },
  { key: 'cctv', name: 'Cámaras de vigilancia (kit 4)', category: 'OTROS', powerW: 40, surgeFactor: 1, hoursPerDay: 24, schedule: 'BOTH', kind: 'AC' },
  { key: 'mill', name: 'Molino de granos 1 HP', category: 'PRODUCTIVO', powerW: 750, surgeFactor: 5, hoursPerDay: 2, schedule: 'DAY', kind: 'AC' },
  { key: 'sewing', name: 'Máquina de coser industrial', category: 'PRODUCTIVO', powerW: 400, surgeFactor: 3, hoursPerDay: 6, schedule: 'DAY', kind: 'AC' },
  { key: 'display-fridge', name: 'Conservadora / vitrina de bodega', category: 'PRODUCTIVO', powerW: 300, surgeFactor: 4, hoursPerDay: 14, schedule: 'BOTH', kind: 'AC' },
  { key: 'milk-cooler', name: 'Tanque de frío de leche (500 L)', category: 'PRODUCTIVO', powerW: 1500, surgeFactor: 4, hoursPerDay: 8, schedule: 'BOTH', kind: 'AC' },
];

/** Carga para la visita a partir de un equipo de la biblioteca (ajustable luego). */
export function loadFromLibrary(
  key: string,
  overrides: Partial<Pick<VisitLoad, 'quantity' | 'powerW' | 'hoursPerDay' | 'daysPerWeek' | 'schedule' | 'critical'>> = {},
): VisitLoad {
  const item = LOAD_LIBRARY.find((i) => i.key === key);
  if (!item) throw new Error(`Equipo "${key}" no está en la biblioteca`);
  return {
    name: item.name,
    libraryKey: item.key,
    quantity: overrides.quantity ?? 1,
    powerW: overrides.powerW ?? item.powerW,
    hoursPerDay: overrides.hoursPerDay ?? item.hoursPerDay,
    daysPerWeek: overrides.daysPerWeek ?? 7,
    kind: item.kind,
    schedule: overrides.schedule ?? item.schedule,
    surgeFactor: item.surgeFactor,
    critical: overrides.critical ?? false,
  };
}

/** Búsqueda por texto (sin tildes), para el buscador del formulario. */
export function searchLibrary(text: string): LibraryItem[] {
  const n = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const q = n(text.trim());
  return q ? LOAD_LIBRARY.filter((i) => n(i.name).includes(q) || n(i.category).includes(q)) : [...LOAD_LIBRARY];
}
