/** Utilidades de texto para comparar descripciones de distintos proveedores. */

/** Minúsculas, sin tildes, espacios simples. */
export function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[²]/g, '2')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Clave para emparejar productos: solo letras y dígitos. */
export function matchKey(s: string): string {
  return normalize(s).replace(/[^a-z0-9]/g, '');
}

/**
 * Convierte un texto de precio a número. Acepta "S/ 1,234.50", "US$ 1.234,50",
 * "1 234.5", "120". Devuelve undefined si no hay un número válido.
 */
export function parseAmount(input: unknown): number | undefined {
  if (typeof input === 'number') return Number.isFinite(input) ? input : undefined;
  if (typeof input !== 'string') return undefined;
  let s = input.replace(/[^\d.,-]/g, '');
  if (!/\d/.test(s)) return undefined;
  const lastDot = s.lastIndexOf('.');
  const lastComma = s.lastIndexOf(',');
  if (lastDot >= 0 && lastComma >= 0) {
    // El último separador es el decimal.
    if (lastComma > lastDot) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (lastComma >= 0) {
    const decimals = s.length - lastComma - 1;
    const commas = (s.match(/,/g) ?? []).length;
    // "12,50" → decimal; "1,234" o "1,234,567" → miles.
    s = commas === 1 && decimals !== 3 ? s.replace(',', '.') : s.replace(/,/g, '');
  } else if (lastDot >= 0) {
    const dots = (s.match(/\./g) ?? []).length;
    if (dots > 1) s = s.replace(/\./g, ''); // "1.234.567"
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
}

export function detectCurrency(text: string): 'USD' | 'PEN' | undefined {
  const t = normalize(text);
  if (/\bs\/|\bpen\b|\bsoles?\b|nuevos soles/.test(t)) return 'PEN';
  if (/us\$|\busd\b|\$|dolar/.test(t)) return 'USD';
  return undefined;
}
