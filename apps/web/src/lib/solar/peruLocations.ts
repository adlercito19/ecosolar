export interface PeruLocation {
  department: string;
  province: string;
  district: string;
  lat: number;
  lon: number;
  altitudeM: number;
  hspAnnual: number;
  hspWorst: number;
  tMinC: number;
  distributor: string;
  tariffPenKwh: number;
}

export const PERU_LOCATIONS: PeruLocation[] = [
  // Norte del Perú (prioridad)
  { department: 'Lambayeque', province: 'Chiclayo', district: 'Pimentel', lat: -6.8367, lon: -79.9342, altitudeM: 6, hspAnnual: 5.45, hspWorst: 4.55, tMinC: 13.5, distributor: 'ENSA', tariffPenKwh: 0.87 },
  { department: 'Lambayeque', province: 'Chiclayo', district: 'Chiclayo', lat: -6.7714, lon: -79.8409, altitudeM: 29, hspAnnual: 5.50, hspWorst: 4.60, tMinC: 13.0, distributor: 'ENSA', tariffPenKwh: 0.87 },
  { department: 'Lambayeque', province: 'Lambayeque', district: 'Olmos', lat: -5.9847, lon: -79.7453, altitudeM: 175, hspAnnual: 5.85, hspWorst: 4.95, tMinC: 12.0, distributor: 'ENSA', tariffPenKwh: 0.87 },
  { department: 'Piura', province: 'Piura', district: 'Piura', lat: -5.1945, lon: -80.6328, altitudeM: 29, hspAnnual: 5.80, hspWorst: 4.95, tMinC: 14.0, distributor: 'ENOSA', tariffPenKwh: 0.89 },
  { department: 'Piura', province: 'Sullana', district: 'Sullana', lat: -4.9039, lon: -80.6853, altitudeM: 60, hspAnnual: 5.85, hspWorst: 5.00, tMinC: 14.5, distributor: 'ENOSA', tariffPenKwh: 0.89 },
  { department: 'Piura', province: 'Talara', district: 'Máncora', lat: -4.1078, lon: -81.0475, altitudeM: 10, hspAnnual: 5.95, hspWorst: 5.10, tMinC: 15.0, distributor: 'ENOSA', tariffPenKwh: 0.89 },
  { department: 'Piura', province: 'Morropón', district: 'Chulucanas', lat: -5.0925, lon: -80.1625, altitudeM: 92, hspAnnual: 5.75, hspWorst: 4.85, tMinC: 13.5, distributor: 'ENOSA', tariffPenKwh: 0.89 },
  { department: 'Tumbes', province: 'Tumbes', district: 'Tumbes', lat: -3.5669, lon: -80.4515, altitudeM: 7, hspAnnual: 5.40, hspWorst: 4.65, tMinC: 17.0, distributor: 'ENOSA', tariffPenKwh: 0.89 },
  { department: 'La Libertad', province: 'Trujillo', district: 'Trujillo', lat: -8.1116, lon: -79.0287, altitudeM: 34, hspAnnual: 5.35, hspWorst: 4.40, tMinC: 12.5, distributor: 'Hidrandina', tariffPenKwh: 0.85 },
  { department: 'La Libertad', province: 'Chepén', district: 'Chepén', lat: -7.2269, lon: -79.4292, altitudeM: 130, hspAnnual: 5.60, hspWorst: 4.70, tMinC: 13.0, distributor: 'Hidrandina', tariffPenKwh: 0.85 },
  { department: 'Cajamarca', province: 'Cajamarca', district: 'Cajamarca', lat: -7.1638, lon: -78.5003, altitudeM: 2750, hspAnnual: 5.30, hspWorst: 4.35, tMinC: -1.5, distributor: 'Hidrandina', tariffPenKwh: 0.86 },
  { department: 'Cajamarca', province: 'Jaén', district: 'Jaén', lat: -5.7073, lon: -78.8078, altitudeM: 729, hspAnnual: 5.20, hspWorst: 4.40, tMinC: 13.0, distributor: 'ENSA', tariffPenKwh: 0.88 },
  { department: 'Amazonas', province: 'Bagua', district: 'Bagua', lat: -5.6392, lon: -78.5311, altitudeM: 420, hspAnnual: 5.15, hspWorst: 4.30, tMinC: 14.0, distributor: 'ELOR', tariffPenKwh: 0.90 },
  { department: 'San Martín', province: 'San Martín', district: 'Tarapoto', lat: -6.4825, lon: -76.3728, altitudeM: 350, hspAnnual: 4.85, hspWorst: 4.10, tMinC: 16.0, distributor: 'Electro Oriente', tariffPenKwh: 0.91 },
  // Centro y Sur
  { department: 'Áncash', province: 'Santa', district: 'Chimbote', lat: -9.0853, lon: -78.5783, altitudeM: 5, hspAnnual: 5.30, hspWorst: 4.35, tMinC: 12.0, distributor: 'Hidrandina', tariffPenKwh: 0.84 },
  { department: 'Lima', province: 'Lima', district: 'Lima Metropolitana', lat: -12.0464, lon: -77.0428, altitudeM: 154, hspAnnual: 4.75, hspWorst: 3.45, tMinC: 11.0, distributor: 'Luz del Sur / Pluz', tariffPenKwh: 0.78 },
  { department: 'Ica', province: 'Ica', district: 'Ica', lat: -14.0678, lon: -75.7286, altitudeM: 406, hspAnnual: 5.95, hspWorst: 4.85, tMinC: 7.0, distributor: 'Electro Dunas', tariffPenKwh: 0.82 },
  { department: 'Arequipa', province: 'Arequipa', district: 'Arequipa', lat: -16.4090, lon: -71.5375, altitudeM: 2335, hspAnnual: 6.35, hspWorst: 5.45, tMinC: 0.5, distributor: 'SEAL', tariffPenKwh: 0.80 },
  { department: 'Cusco', province: 'Cusco', district: 'Cusco', lat: -13.5319, lon: -71.9675, altitudeM: 3399, hspAnnual: 5.60, hspWorst: 4.80, tMinC: -5.0, distributor: 'Electro Sur Este', tariffPenKwh: 0.85 },
  { department: 'Puno', province: 'San Román', district: 'Juliaca', lat: -15.4997, lon: -70.1333, altitudeM: 3824, hspAnnual: 5.85, hspWorst: 5.05, tMinC: -11.0, distributor: 'Electro Puno', tariffPenKwh: 0.84 },
];

/** Encuentra la ubicación precargada más cercana a unas coordenadas GPS (100% offline). */
export function findNearestLocation(lat: number, lon: number): PeruLocation {
  let best = PERU_LOCATIONS[0];
  let bestDist = Number.POSITIVE_INFINITY;
  for (const loc of PERU_LOCATIONS) {
    const d = Math.hypot(loc.lat - lat, loc.lon - lon);
    if (d < bestDist) {
      bestDist = d;
      best = loc;
    }
  }
  return best;
}

export const LOAD_PRESETS = [
  { name: 'Refrigeradora doméstica (24h)', watts: 150, hoursDay: 6, hoursNight: 6, surgeFactor: 4, critical: true },
  { name: 'Congeladora / Freezer', watts: 220, hoursDay: 6, hoursNight: 6, surgeFactor: 4.5, critical: true },
  { name: 'Focos LED (pack x10)', watts: 100, hoursDay: 1, hoursNight: 5, surgeFactor: 1, critical: true },
  { name: 'Televisor Smart 50"', watts: 110, hoursDay: 2, hoursNight: 4, surgeFactor: 1, critical: true },
  { name: 'Router WiFi + Cámaras CCTV', watts: 35, hoursDay: 12, hoursNight: 12, surgeFactor: 1, critical: true },
  { name: 'Laptop / Computadora oficina', watts: 90, hoursDay: 6, hoursNight: 2, surgeFactor: 1, critical: true },
  { name: 'Ventilador de pie', watts: 65, hoursDay: 5, hoursNight: 6, surgeFactor: 1.5, critical: true },
  { name: 'Aire Acondicionado Inverter 12,000 BTU', watts: 1100, hoursDay: 5, hoursNight: 4, surgeFactor: 2, critical: false },
  { name: 'Bomba de agua doméstica 0.5 HP', watts: 400, hoursDay: 1.5, hoursNight: 0.5, surgeFactor: 5, critical: true },
  { name: 'Licuadora / Microondas', watts: 900, hoursDay: 0.5, hoursNight: 0.2, surgeFactor: 1.5, critical: false },
];
