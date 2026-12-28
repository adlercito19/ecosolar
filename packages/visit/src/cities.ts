/**
 * Ciudades (capitales de provincia o distrito principal) con coordenadas y altitud aproximadas,
 * para cotizar sin visita técnica: el cliente dice su ciudad y de ahí salen la ubicación y la
 * altitud que pide el motor. Valores de referencia del centro urbano (no del predio del cliente);
 * por eso la cotización remota es siempre preliminar y sujeta a verificación en sitio.
 */
export interface PeruCity {
  /** Identificador estable (se guarda en la visita). */
  key: string;
  name: string;
  department: string;
  latitudeDeg: number;
  longitudeDeg: number;
  /** Metros sobre el nivel del mar (aproximada, centro urbano). */
  altitudeM: number;
}

const c = (key: string, name: string, department: string, latitudeDeg: number, longitudeDeg: number, altitudeM: number): PeruCity => ({
  key, name, department, latitudeDeg, longitudeDeg, altitudeM,
});

export const PERU_CITIES: readonly PeruCity[] = [
  // Norte (zona de las campañas)
  c('chiclayo', 'Chiclayo', 'Lambayeque', -6.7714, -79.8409, 29),
  c('lambayeque', 'Lambayeque', 'Lambayeque', -6.7012, -79.9061, 18),
  c('ferrenafe', 'Ferreñafe', 'Lambayeque', -6.6386, -79.7889, 43),
  c('piura', 'Piura', 'Piura', -5.1945, -80.6328, 29),
  c('sullana', 'Sullana', 'Piura', -4.9039, -80.6853, 60),
  c('paita', 'Paita', 'Piura', -5.0892, -81.1144, 5),
  c('talara', 'Talara', 'Piura', -4.5772, -81.2719, 10),
  c('sechura', 'Sechura', 'Piura', -5.5569, -80.8222, 10),
  c('tumbes', 'Tumbes', 'Tumbes', -3.5669, -80.4515, 7),
  c('trujillo', 'Trujillo', 'La Libertad', -8.1116, -79.0288, 34),
  c('chepen', 'Chepén', 'La Libertad', -7.2236, -79.4306, 130),
  c('pacasmayo', 'Pacasmayo', 'La Libertad', -7.4003, -79.5714, 5),
  c('cajamarca', 'Cajamarca', 'Cajamarca', -7.1638, -78.5003, 2750),
  c('jaen', 'Jaén', 'Cajamarca', -5.7083, -78.8083, 729),
  c('san-ignacio', 'San Ignacio', 'Cajamarca', -5.1458, -79.0003, 1324),
  c('bagua', 'Bagua', 'Amazonas', -5.6376, -78.5318, 430),
  c('chachapoyas', 'Chachapoyas', 'Amazonas', -6.2317, -77.869, 2334),
  c('moyobamba', 'Moyobamba', 'San Martín', -6.0342, -76.9714, 860),
  c('tarapoto', 'Tarapoto', 'San Martín', -6.4889, -76.3597, 356),
  // Otras capitales principales
  c('chimbote', 'Chimbote', 'Áncash', -9.0745, -78.5936, 5),
  c('huaraz', 'Huaraz', 'Áncash', -9.5278, -77.5278, 3052),
  c('lima', 'Lima', 'Lima', -12.0464, -77.0428, 154),
  c('huacho', 'Huacho', 'Lima', -11.1067, -77.605, 30),
  c('ica', 'Ica', 'Ica', -14.0678, -75.7286, 406),
  c('huancayo', 'Huancayo', 'Junín', -12.0651, -75.2049, 3259),
  c('pucallpa', 'Pucallpa', 'Ucayali', -8.3791, -74.5539, 154),
  c('iquitos', 'Iquitos', 'Loreto', -3.7437, -73.2516, 106),
  c('cusco', 'Cusco', 'Cusco', -13.5319, -71.9675, 3399),
  c('arequipa', 'Arequipa', 'Arequipa', -16.409, -71.5375, 2335),
  c('tacna', 'Tacna', 'Tacna', -18.0146, -70.2536, 562),
];

export function findCity(key: string | undefined): PeruCity | undefined {
  return key === undefined ? undefined : PERU_CITIES.find((x) => x.key === key);
}

/** "Chiclayo, Lambayeque". */
export const cityLabel = (city: PeruCity): string => `${city.name}, ${city.department}`;
