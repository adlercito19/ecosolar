import { NextRequest, NextResponse } from 'next/server';
import { inferSpecsFromName } from '@/lib/solar/datasheetHelper';

type Category =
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

function classifyName(name: string): Category {
  const n = name.toLowerCase();
  if (n.includes('panel') || n.includes('módulo') || n.includes('modulo')) return 'PV_MODULE';
  if (n.includes('variador') || n.includes('vfd') || n.includes('bombeo')) return 'PUMP_VFD';
  if (n.includes('bomba') || n.includes('electrobomba')) return 'PUMP';
  if (n.includes('batería') || n.includes('bateria') || n.includes('litio') || n.includes('lifepo4') || n.includes('gel') || n.includes('agm')) return 'BATTERY';
  if (n.includes('inversor') || n.includes('híbrido') || n.includes('hibrido')) return 'INVERTER';
  if (n.includes('controlador') || n.includes('mppt') || n.includes('pwm')) return 'CHARGE_CONTROLLER';
  if (n.includes('estructura') || n.includes('riel') || n.includes('clamp') || n.includes('soporte')) return 'STRUCTURE';
  if (n.includes('cable') || n.includes('mc4') || n.includes('conductor')) return 'CABLE';
  if (n.includes('fusible') || n.includes('spd') || n.includes('breaker') || n.includes('tablero') || n.includes('seccionador') || n.includes('dps')) return 'PROTECTION';
  return 'ACCESSORY';
}

function isAllowedPublicUrl(raw: string): URL | null {
  try {
    const u = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    const host = u.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.endsWith('.local')
    ) {
      return null;
    }
    return u;
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { url?: string; supplierName?: string };
    const parsed = isAllowedPublicUrl(body.url ?? '');
    if (!parsed) {
      return NextResponse.json({ error: 'URL no válida o no permitida.' }, { status: 400 });
    }

    const origin = parsed.origin;
    const supplier = body.supplierName?.trim() || parsed.hostname.replace(/^www\./, '');

    // WooCommerce Store API (standard on ecosolarperu.com and most Peruvian solar shops)
    const apiUrl = `${origin}/wp-json/wc/store/v1/products?per_page=50`;
    const res = await fetch(apiUrl, {
      headers: { 'User-Agent': 'EcoSolarStudio/1.0 (+https://ecosolarperu.com)' },
      signal: AbortSignal.timeout(12000),
    });

    if (!res.ok) {
      return NextResponse.json(
        { error: `La tienda respondió HTTP ${res.status}. Verifica si expone WooCommerce Store API o usa importación Excel/PDF.` },
        { status: 502 },
      );
    }

    const rawProducts = (await res.json()) as Array<{
      id: number;
      name: string;
      sku?: string;
      is_in_stock?: boolean;
      prices?: { price?: string; currency_code?: string; currency_minor_unit?: number };
    }>;

    const rows = rawProducts
      .map((p) => {
        const minor = p.prices?.currency_minor_unit ?? 2;
        const priceNum = Number(p.prices?.price ?? 0) / 10 ** minor;
        const currency = p.prices?.currency_code === 'USD' ? 'USD' : 'PEN';
        const cleanName = p.name.replace(/<[^>]+>/g, '').trim();
        const cat = classifyName(cleanName);
        const inferred = inferSpecsFromName(cat, cleanName);
        return {
          id: `web-${parsed.hostname}-${p.id}`,
          supplier,
          category: cat,
          name: cleanName,
          brand: supplier,
          model: p.sku || `SKU-${p.id}`,
          unit: 'und',
          currency,
          unitCost: Math.round(priceNum * 100) / 100,
          includesIgv: true,
          marginPct: 24,
          stock: p.is_in_stock ? 10 : 0,
          specs: inferred.specs,
          source: 'WEB' as const,
          updatedAt: new Date().toISOString(),
        };
      })
      .filter((r) => r.unitCost > 0);

    return NextResponse.json({ supplier, count: rows.length, rows });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Error al extraer productos de la tienda web.' },
      { status: 500 },
    );
  }
}
