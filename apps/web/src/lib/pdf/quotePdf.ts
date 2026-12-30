import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type { CompanyProfile, QuoteLineItem, SupplierRecord } from '@/lib/offline/db';

function safeText(str: string): string {
  return str
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function wrapLines(text: string, maxChars: number): string[] {
  const out: string[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const words = safeText(rawLine).split(' ');
    let cur = '';
    for (const w of words) {
      if ((cur + ' ' + w).trim().length <= maxChars) {
        cur = (cur + ' ' + w).trim();
      } else {
        if (cur) out.push(cur);
        cur = w;
      }
    }
    if (cur) out.push(cur);
  }
  return out;
}

export interface QuotePdfPayload {
  code: string;
  issueDate: string;
  validUntil?: string;
  company: CompanyProfile;
  client: {
    name: string;
    doc?: string;
    phone?: string;
    address?: string;
    location?: string;
  };
  paymentTerms: string;
  policies: string;
  items: Array<{
    qty: number;
    unit: string;
    name: string;
    unitPriceWithIgv: number;
    discountPen?: number;
    totalWithIgv: number;
  }>;
  subtotalPen: number;
  igvPen: number;
  totalPen: number;
}

/**
 * Genera y descarga un PDF comercial estilo EcoSolar Perú (100% offline en navegador).
 */
export async function downloadQuotePdf(payload: QuotePdfPayload): Promise<void> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]); // A4
  const { width, height } = page.getSize();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const blue = rgb(0.05, 0.42, 0.72);
  const dark = rgb(0.1, 0.14, 0.22);
  const gray = rgb(0.42, 0.46, 0.52);
  const lightBg = rgb(0.95, 0.97, 0.99);

  // Header left: Brand
  page.drawText(safeText(payload.company.companyName), { x: 36, y: height - 52, size: 15, font: bold, color: dark });
  page.drawText(safeText(payload.company.address), { x: 36, y: height - 68, size: 8.5, font, color: gray });
  page.drawText(safeText(`${payload.company.website}  |  Tel: ${payload.company.phone}`), {
    x: 36,
    y: height - 81,
    size: 8.5,
    font,
    color: gray,
  });

  // Header right: RUC / COTIZACIÓN box
  page.drawRectangle({
    x: width - 205,
    y: height - 92,
    width: 169,
    height: 62,
    borderColor: blue,
    borderWidth: 1.5,
    color: lightBg,
  });
  page.drawText(`RUC: ${safeText(payload.company.ruc)}`, { x: width - 190, y: height - 48, size: 10, font: bold, color: dark });
  page.drawText('COTIZACION', { x: width - 165, y: height - 64, size: 12, font: bold, color: blue });
  page.drawText(safeText(payload.code), { x: width - 170, y: height - 81, size: 10.5, font: bold, color: dark });

  // Blue bars: EMISOR | PARA
  const barY = height - 118;
  page.drawRectangle({ x: 36, y: barY, width: 256, height: 18, color: blue });
  page.drawText('EMISOR', { x: 140, y: barY + 5, size: 9, font: bold, color: rgb(1, 1, 1) });
  page.drawRectangle({ x: 302, y: barY, width: 257, height: 18, color: blue });
  page.drawText('PARA (CLIENTE)', { x: 392, y: barY + 5, size: 9, font: bold, color: rgb(1, 1, 1) });

  // Emisor & Cliente info
  const infoY = barY - 14;
  const leftLines = [
    `Empresa: ${payload.company.companyName}`,
    `RUC: ${payload.company.ruc}`,
    `Atencion: ${payload.company.attentionName}`,
    `Cel / Tlf: ${payload.company.phone}`,
    `E-mail: ${payload.company.email}`,
  ];
  const rightLines = [
    `Cliente: ${payload.client.name}`,
    `DNI / RUC: ${payload.client.doc || '-'}`,
    `Telefono: ${payload.client.phone || '-'}`,
    `Direccion: ${payload.client.address || payload.client.location || '-'}`,
    `Fecha: ${payload.issueDate}  |  Moneda: SOLES (PEN)`,
  ];
  leftLines.forEach((l, i) => page.drawText(safeText(l).slice(0, 52), { x: 38, y: infoY - i * 12, size: 8, font: i === 0 ? bold : font, color: dark }));
  rightLines.forEach((l, i) => page.drawText(safeText(l).slice(0, 52), { x: 304, y: infoY - i * 12, size: 8, font: i === 0 ? bold : font, color: dark }));

  // Items Table Header
  let y = infoY - 78;
  page.drawRectangle({ x: 36, y, width: width - 72, height: 18, color: blue });
  const cols = [
    { label: 'N.', x: 42 },
    { label: 'CANT.', x: 64 },
    { label: 'U.M', x: 100 },
    { label: 'DESCRIPCION', x: 132 },
    { label: 'P. UNIT', x: 422 },
    { label: 'TOTAL', x: 496 },
  ];
  cols.forEach((c) => page.drawText(c.label, { x: c.x, y: y + 5, size: 8, font: bold, color: rgb(1, 1, 1) }));
  y -= 15;

  payload.items.slice(0, 22).forEach((it, idx) => {
    if (idx % 2 === 1) {
      page.drawRectangle({ x: 36, y: y - 3, width: width - 72, height: 15, color: lightBg });
    }
    page.drawText(String(idx + 1), { x: 42, y, size: 8, font, color: dark });
    page.drawText(it.qty.toFixed(2), { x: 62, y, size: 8, font, color: dark });
    page.drawText(safeText(it.unit).toUpperCase().slice(0, 4), { x: 100, y, size: 8, font, color: dark });
    page.drawText(safeText(it.name).slice(0, 56), { x: 132, y, size: 8, font, color: dark });
    page.drawText(it.unitPriceWithIgv.toFixed(2), { x: 422, y, size: 8, font, color: dark });
    page.drawText(it.totalWithIgv.toFixed(2), { x: 496, y, size: 8, font: bold, color: dark });
    y -= 15;
  });

  // Totals box (right) + Payment Terms & Bank Accounts (left)
  const totalsY = Math.max(y - 16, 170);
  page.drawRectangle({ x: 390, y: totalsY - 42, width: 169, height: 54, borderColor: blue, borderWidth: 1, color: lightBg });
  page.drawText('SUB TOTAL', { x: 400, y: totalsY - 4, size: 8.5, font: bold, color: dark });
  page.drawText(`S/ ${payload.subtotalPen.toFixed(2)}`, { x: 484, y: totalsY - 4, size: 8.5, font, color: dark });
  page.drawText('IGV 18%', { x: 400, y: totalsY - 20, size: 8.5, font: bold, color: dark });
  page.drawText(`S/ ${payload.igvPen.toFixed(2)}`, { x: 484, y: totalsY - 20, size: 8.5, font, color: dark });
  page.drawText('TOTAL', { x: 400, y: totalsY - 36, size: 10, font: bold, color: blue });
  page.drawText(`S/ ${payload.totalPen.toFixed(2)}`, { x: 478, y: totalsY - 36, size: 10, font: bold, color: blue });

  // Payment terms & bank accounts
  let noteY = totalsY;
  page.drawText('FORMA DE PAGO:', { x: 36, y: noteY, size: 8.5, font: bold, color: blue });
  noteY -= 12;
  for (const line of wrapLines(payload.paymentTerms, 65).slice(0, 3)) {
    page.drawText(line, { x: 36, y: noteY, size: 8, font, color: dark });
    noteY -= 11;
  }
  noteY -= 6;
  page.drawText('CUENTAS BANCARIAS:', { x: 36, y: noteY, size: 8.5, font: bold, color: blue });
  noteY -= 12;
  for (const line of wrapLines(payload.company.bankAccounts, 68).slice(0, 5)) {
    page.drawText(line, { x: 36, y: noteY, size: 7.8, font, color: dark });
    noteY -= 10.5;
  }
  noteY -= 6;
  page.drawText('POLITICAS Y CONDICIONES:', { x: 36, y: noteY, size: 8.5, font: bold, color: blue });
  noteY -= 12;
  for (const line of wrapLines(payload.policies, 96).slice(0, 6)) {
    if (noteY < 32) break;
    page.drawText(line, { x: 36, y: noteY, size: 7.6, font, color: gray });
    noteY -= 10;
  }

  const bytes = await doc.save();
  const blob = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeText(payload.code)}-${safeText(payload.client.name).slice(0, 24).replace(/\s+/g, '_')}.pdf`;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Genera PDF de Orden de Pedido / Despacho al Proveedor (solo costos proveedor, SIN margen ni datos confidenciales).
 */
export async function downloadSupplierOrderPdf(params: {
  orderCode: string;
  company: CompanyProfile;
  supplierName: string;
  supplier?: SupplierRecord;
  items: QuoteLineItem[];
  deliveryNote: string;
}): Promise<void> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]);
  const { width, height } = page.getSize();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const accent = rgb(0.06, 0.45, 0.35);
  const dark = rgb(0.1, 0.14, 0.22);

  page.drawText('ORDEN DE PEDIDO / DESPACHO A PROVEEDOR', { x: 36, y: height - 48, size: 13, font: bold, color: accent });
  page.drawText(`Pedido: ${safeText(params.orderCode)}  |  Fecha: ${new Date().toISOString().slice(0, 10)}`, {
    x: 36,
    y: height - 64,
    size: 9,
    font,
    color: dark,
  });
  page.drawText(`Solicitante: ${safeText(params.company.companyName)} (RUC ${safeText(params.company.ruc)})`, {
    x: 36,
    y: height - 80,
    size: 8.5,
    font: bold,
    color: dark,
  });
  page.drawText(
    `Proveedor: ${safeText(params.supplierName)}${params.supplier?.ruc ? ` (RUC ${params.supplier.ruc})` : ''}${params.supplier?.phone ? `  |  Tel: ${params.supplier.phone}` : ''}`,
    { x: 36, y: height - 96, size: 8.5, font, color: dark },
  );

  let y = height - 130;
  page.drawRectangle({ x: 36, y, width: width - 72, height: 18, color: accent });
  page.drawText('N.', { x: 42, y: y + 5, size: 8, font: bold, color: rgb(1, 1, 1) });
  page.drawText('CANT.', { x: 64, y: y + 5, size: 8, font: bold, color: rgb(1, 1, 1) });
  page.drawText('U.M', { x: 102, y: y + 5, size: 8, font: bold, color: rgb(1, 1, 1) });
  page.drawText('PRODUCTO SOLICITADO', { x: 134, y: y + 5, size: 8, font: bold, color: rgb(1, 1, 1) });
  page.drawText('COSTO REF (c/IGV)', { x: 455, y: y + 5, size: 8, font: bold, color: rgb(1, 1, 1) });
  y -= 16;

  let totalRef = 0;
  params.items.forEach((it, idx) => {
    const lineRef = Math.round(it.costPen * 1.18 * it.qty * 100) / 100;
    totalRef += lineRef;
    page.drawText(String(idx + 1), { x: 42, y, size: 8.5, font, color: dark });
    page.drawText(String(it.qty), { x: 64, y, size: 8.5, font: bold, color: dark });
    page.drawText(safeText(it.unit).toUpperCase(), { x: 102, y, size: 8.5, font, color: dark });
    page.drawText(safeText(it.name).slice(0, 56), { x: 134, y, size: 8.5, font, color: dark });
    page.drawText(`S/ ${lineRef.toFixed(2)}`, { x: 465, y, size: 8.5, font, color: dark });
    y -= 15;
  });

  y -= 14;
  page.drawText(`Total referencial (inc. IGV): S/ ${totalRef.toFixed(2)}`, { x: 350, y, size: 10, font: bold, color: accent });
  y -= 24;
  page.drawText('INSTRUCCIONES DE DESPACHO:', { x: 36, y, size: 8.5, font: bold, color: accent });
  y -= 13;
  for (const line of wrapLines(params.deliveryNote, 90)) {
    page.drawText(line, { x: 36, y, size: 8, font, color: dark });
    y -= 11;
  }

  const bytes = await doc.save();
  const blob = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `PEDIDO-${safeText(params.supplierName).replace(/\s+/g, '_')}-${params.orderCode}.pdf`;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Genera PDF de Requerimiento Técnico (RFQ) para enviar al proveedor SIN precios ni datos del cliente final.
 */
export async function downloadSupplierRfqPdf(params: {
  rfqCode: string;
  company: CompanyProfile;
  location: string;
  systemType: string;
  specs: Array<{ label: string; value: string }>;
  notes: string[];
}): Promise<void> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]);
  const { width, height } = page.getSize();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const blue = rgb(0.05, 0.42, 0.72);
  const dark = rgb(0.1, 0.14, 0.22);
  const lightBg = rgb(0.95, 0.97, 0.99);

  page.drawText('SOLICITUD DE COTIZACION TECNICA A PROVEEDOR (RFQ)', { x: 36, y: height - 48, size: 12.5, font: bold, color: blue });
  page.drawText(`Codigo: ${safeText(params.rfqCode)}  |  Fecha: ${new Date().toLocaleDateString('es-PE')}`, {
    x: 36,
    y: height - 64,
    size: 9,
    font,
    color: dark,
  });
  page.drawText(`Solicitante: ${safeText(params.company.companyName)} (RUC ${safeText(params.company.ruc)})`, {
    x: 36,
    y: height - 80,
    size: 8.5,
    font: bold,
    color: dark,
  });
  page.drawText(`Contacto: ${safeText(params.company.attentionName)}  |  Tel: ${safeText(params.company.phone)}  |  ${safeText(params.company.email)}`, {
    x: 36,
    y: height - 94,
    size: 8.5,
    font,
    color: dark,
  });
  page.drawText(`Proyecto: Sistema ${safeText(params.systemType)}  |  Zona: ${safeText(params.location)}`, {
    x: 36,
    y: height - 112,
    size: 9,
    font: bold,
    color: blue,
  });

  let y = height - 140;
  page.drawRectangle({ x: 36, y, width: width - 72, height: 18, color: blue });
  page.drawText('PARAMETRO / EQUIPO REQUERIDO', { x: 44, y: y + 5, size: 8.5, font: bold, color: rgb(1, 1, 1) });
  page.drawText('ESPECIFICACION TECNICA A COTIZAR', { x: 250, y: y + 5, size: 8.5, font: bold, color: rgb(1, 1, 1) });
  y -= 18;

  params.specs.forEach((s, idx) => {
    if (idx % 2 === 1) {
      page.drawRectangle({ x: 36, y: y - 4, width: width - 72, height: 17, color: lightBg });
    }
    page.drawText(safeText(s.label).slice(0, 34), { x: 44, y, size: 8.5, font: bold, color: dark });
    page.drawText(safeText(s.value).slice(0, 56), { x: 250, y, size: 8.5, font, color: dark });
    y -= 17;
  });

  y -= 16;
  page.drawText('CONSIDERACIONES TECNICAS Y DE DESPACHO:', { x: 36, y, size: 9, font: bold, color: blue });
  y -= 14;
  for (const n of params.notes) {
    for (const line of wrapLines(`- ${n}`, 92)) {
      if (y < 40) break;
      page.drawText(line, { x: 36, y, size: 8, font, color: dark });
      y -= 11;
    }
  }

  const bytes = await doc.save();
  const blob = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `RFQ-TECNICO-${safeText(params.rfqCode)}.pdf`;
  a.click();
  URL.revokeObjectURL(url);
}
