'use client';

import { useEffect, useState } from 'react';
import { Globe, FileSpreadsheet, FileText, Plus, Search, CheckCircle2, Trash2, RefreshCw } from 'lucide-react';
import { DEFAULT_CATALOG_SEED, offlineDb, type CatalogItem } from '@/lib/offline/db';
import { inferSpecsFromName } from '@/lib/solar/datasheetHelper';
import { costInPenNet } from '@/lib/solar/calculator';
import { useAppRole } from '@/components/AppShell';

export default function CatalogoPage() {
  const { canSeeCosts } = useAppRole();
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [query, setQuery] = useState('');
  const [penPerUsd, setPenPerUsd] = useState(3.75);
  const [storeUrl, setStoreUrl] = useState('https://www.ecosolarperu.com');
  const [importingWeb, setImportingWeb] = useState(false);
  const [previewRows, setPreviewRows] = useState<CatalogItem[]>([]);
  const [statusMsg, setStatusMsg] = useState('');

  // Manual add
  const [newName, setNewName] = useState('');
  const [newSupplier, setNewSupplier] = useState('EcoSolar Perú');
  const [newCategory, setNewCategory] = useState<CatalogItem['category']>('PV_MODULE');
  const [newCurrency, setNewCurrency] = useState<'USD' | 'PEN'>('USD');
  const [newCost, setNewCost] = useState<number>(100);
  const [newIgv, setNewIgv] = useState(false);
  const [newMargin, setNewMargin] = useState<number>(28);

  async function reload() {
    const all = await offlineDb.catalog.orderBy('name').toArray();
    setItems(all);
  }

  useEffect(() => {
    reload();
  }, []);

  async function extractFromWeb() {
    setImportingWeb(true);
    setStatusMsg('');
    try {
      const res = await fetch('/api/import-web', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: storeUrl, supplierName: 'EcoSolar Perú Web' }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMsg(`Error extractor web: ${data.error ?? 'No se pudo conectar'}`);
      } else {
        setPreviewRows(data.rows ?? []);
        setStatusMsg(`Se encontraron ${data.count} productos en ${storeUrl}. Revisa y haz clic en Confirmar Importación.`);
      }
    } catch {
      setStatusMsg('Sin conexión a internet para extraer desde la web (en modo offline puedes usar CSV o carga manual).');
    } finally {
      setImportingWeb(false);
    }
  }

  function handleCsvOrPdfUpload(e: React.ChangeEvent<HTMLInputElement>, kind: 'EXCEL' | 'PDF') {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? '');
      const lines = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.length > 4);
      const parsed: CatalogItem[] = [];
      for (let i = 0; i < Math.min(lines.length, 60); i++) {
        const line = lines[i];
        // Simple CSV/line heuristic: Name, Price, Currency
        const parts = line.split(/[;,\t]+/).map((s) => s.trim());
        const priceMatch = line.match(/(\d+(?:[.,]\d{1,2})?)/g);
        const price = priceMatch ? Number(priceMatch[priceMatch.length - 1].replace(',', '.')) : 0;
        if (parts[0] && price > 1 && !/precio|price|costo/i.test(parts[0])) {
          const isUsd = /usd|\$/i.test(line);
          parsed.push({
            id: `${kind.toLowerCase()}-${Date.now()}-${i}`,
            supplier: file.name.replace(/\.[^.]+$/, ''),
            category: 'ACCESSORY',
            name: parts[0].slice(0, 120),
            brand: 'Proveedor',
            model: `IMP-${i + 1}`,
            unit: 'und',
            currency: isUsd ? 'USD' : 'PEN',
            unitCost: price,
            includesIgv: !isUsd,
            marginPct: 26,
            stock: null,
            specs: {},
            source: kind,
            updatedAt: new Date().toISOString(),
          });
        }
      }
      setPreviewRows(parsed);
      setStatusMsg(
        parsed.length > 0
          ? `Vista previa lista (${parsed.length} filas detectadas desde ${file.name}). Confirma para guardar.`
          : `No se detectaron filas de precios legibles en ${file.name}. Para PDFs escaneados, exporta como CSV o activa la API de IA en .env.local.`,
      );
    };
    reader.readAsText(file);
  }

  async function confirmImport() {
    if (previewRows.length === 0) return;
    await offlineDb.catalog.bulkPut(previewRows);
    setPreviewRows([]);
    setStatusMsg(`¡${previewRows.length} productos importados al catálogo!`);
    await reload();
  }

  async function addManualProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    const item: CatalogItem = {
      id: `man-${Date.now()}`,
      supplier: newSupplier,
      category: newCategory,
      name: newName.trim(),
      brand: newSupplier,
      model: 'STD',
      unit: 'und',
      currency: newCurrency,
      unitCost: newCost,
      includesIgv: newIgv,
      marginPct: newMargin,
      stock: 10,
      specs: {},
      source: 'MANUAL',
      updatedAt: new Date().toISOString(),
    };
    await offlineDb.catalog.put(item);
    setNewName('');
    setStatusMsg('Producto agregado al catálogo.');
    await reload();
  }

  const filtered = items.filter(
    (it) =>
      it.name.toLowerCase().includes(query.toLowerCase()) ||
      it.supplier.toLowerCase().includes(query.toLowerCase()) ||
      it.category.toLowerCase().includes(query.toLowerCase()),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-white">Catálogo de Proveedores y Precios</h1>
          <p className="text-xs text-slate-400">
            Importa desde tiendas web (ecosolarperu.com), Excel/CSV o PDF. Conversión automática USD→PEN y control de IGV.
          </p>
        </div>
        {canSeeCosts && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                await offlineDb.catalog.bulkPut(DEFAULT_CATALOG_SEED);
                setStatusMsg('Precios calibrados con Eco Solar Perú (Gospower 6kW, Batería 5.12 kWh, OSDA 620W).');
                await reload();
              }}
              className="rounded-xl bg-slate-800 hover:bg-slate-700 px-3 py-2 text-xs font-semibold text-sky-300 inline-flex items-center gap-1.5"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Calibrar Precios EcoSolar
            </button>
            <div className="flex items-center gap-2 rounded-xl bg-slate-900 border border-slate-800 px-3 py-2 text-xs">
              <span className="text-slate-400">Tipo de cambio:</span>
              <input
                type="number"
                step="0.01"
                className="w-16 bg-transparent font-bold text-amber-300 outline-none text-right"
                value={penPerUsd}
                onChange={(e) => setPenPerUsd(Number(e.target.value))}
              />
              <span className="text-slate-400">S/ USD</span>
            </div>
          </div>
        )}
      </div>

      {statusMsg && (
        <div className="rounded-xl bg-sky-500/15 border border-sky-500/35 px-4 py-2.5 text-xs text-sky-200 flex items-center justify-between gap-3">
          <span>{statusMsg}</span>
          {previewRows.length > 0 && (
            <button type="button" onClick={confirmImport} className="btn-solar-lime text-xs py-1.5 px-3 shrink-0">
              <CheckCircle2 className="h-3.5 w-3.5" /> Confirmar Importación ({previewRows.length})
            </button>
          )}
        </div>
      )}

      {/* Importers Strip (Hidden for TECNICO) */}
      {canSeeCosts && (
        <section className="grid md:grid-cols-3 gap-4">
          {/* Web Extractor */}
          <div className="solar-card p-4 space-y-3">
            <div className="flex items-center gap-2 text-sky-400">
              <Globe className="h-4 w-4" />
              <h2 className="font-display text-sm font-bold text-white">Extractor Web Proveedor</h2>
            </div>
            <input
              className="input-solar text-xs"
              value={storeUrl}
              onChange={(e) => setStoreUrl(e.target.value)}
              placeholder="https://www.ecosolarperu.com"
            />
            <button
              type="button"
              disabled={importingWeb}
              onClick={extractFromWeb}
              className="btn-solar-blue w-full text-xs"
            >
              {importingWeb ? 'Extrayendo productos...' : 'Extraer de ecosolarperu.com'}
            </button>
          </div>

          {/* Excel / CSV Importer */}
          <div className="solar-card p-4 space-y-3">
            <div className="flex items-center gap-2 text-emerald-400">
              <FileSpreadsheet className="h-4 w-4" />
              <h2 className="font-display text-sm font-bold text-white">Subir Excel / CSV</h2>
            </div>
            <p className="text-[11px] text-slate-400">Sube tu lista de precios en formato CSV o texto tabulado para vista previa.</p>
            <label className="btn-solar-lime w-full text-xs cursor-pointer">
              Seleccionar Archivo CSV / Excel
              <input type="file" accept=".csv,.txt,.xlsx" className="hidden" onChange={(e) => handleCsvOrPdfUpload(e, 'EXCEL')} />
            </label>
          </div>

          {/* PDF Importer */}
          <div className="solar-card p-4 space-y-3">
            <div className="flex items-center gap-2 text-amber-400">
              <FileText className="h-4 w-4" />
              <h2 className="font-display text-sm font-bold text-white">Subir Lista en PDF</h2>
            </div>
            <p className="text-[11px] text-slate-400">Extrae productos y precios de catálogos PDF con revisión humana antes de guardar.</p>
            <label className="rounded-xl bg-slate-800 hover:bg-slate-700 w-full py-2.5 text-center text-xs font-semibold text-white block cursor-pointer">
              Seleccionar Catálogo PDF
              <input type="file" accept=".pdf,.txt" className="hidden" onChange={(e) => handleCsvOrPdfUpload(e, 'PDF')} />
            </label>
          </div>
        </section>
      )}

      {/* Quick Manual Add */}
      {canSeeCosts && (
        <form onSubmit={addManualProduct} className="solar-card p-4 grid grid-cols-2 md:grid-cols-7 gap-2.5 items-end">
          <div className="col-span-2">
            <label className="text-[10px] text-slate-400 block mb-1">Producto / Material</label>
            <input className="input-solar text-xs" placeholder="Ej. Cable solar 6mm / Panel 620W" value={newName} onChange={(e) => setNewName(e.target.value)} />
          </div>
          <div>
            <label className="text-[10px] text-slate-400 block mb-1">Categoría</label>
            <select className="input-solar text-xs" value={newCategory} onChange={(e) => setNewCategory(e.target.value as CatalogItem['category'])}>
              <option value="PV_MODULE">Panel Solar</option>
              <option value="INVERTER">Inversor</option>
              <option value="BATTERY">Batería</option>
              <option value="PUMP">Bomba Solar</option>
              <option value="PUMP_VFD">Variador Bombeo</option>
              <option value="STRUCTURE">Estructura</option>
              <option value="CABLE">Cableado</option>
              <option value="PROTECTION">Protecciones</option>
              <option value="ACCESSORY">Accesorio</option>
            </select>
          </div>
          <div>
            <label className="text-[10px] text-slate-400 block mb-1">Moneda / IGV</label>
            <div className="flex gap-1">
              <select className="input-solar text-xs px-1.5" value={newCurrency} onChange={(e) => setNewCurrency(e.target.value as 'USD' | 'PEN')}>
                <option value="USD">USD</option>
                <option value="PEN">PEN</option>
              </select>
              <button
                type="button"
                onClick={() => setNewIgv((v) => !v)}
                className={`rounded-xl px-2 text-[10px] font-bold border ${newIgv ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300' : 'bg-slate-900 border-slate-700 text-slate-400'}`}
              >
                {newIgv ? '+IGV' : 'Sin IGV'}
              </button>
            </div>
          </div>
          <div>
            <label className="text-[10px] text-slate-400 block mb-1">Costo Unit.</label>
            <input type="number" step="0.01" className="input-solar text-xs" value={newCost} onChange={(e) => setNewCost(Number(e.target.value))} />
          </div>
          <div>
            <label className="text-[10px] text-slate-400 block mb-1">Utilidad (%)</label>
            <input type="number" className="input-solar text-xs" value={newMargin} onChange={(e) => setNewMargin(Number(e.target.value))} />
          </div>
          <button type="submit" className="btn-solar-lime text-xs h-[38px]">
            <Plus className="h-4 w-4" /> Agregar
          </button>
        </form>
      )}

      {/* Search & Catalog Table */}
      <section className="solar-card p-5 space-y-4">
        <div className="flex items-center gap-2 rounded-xl bg-[#0F172A] border border-slate-800 px-3 py-2">
          <Search className="h-4 w-4 text-slate-400" />
          <input
            className="w-full bg-transparent text-xs text-white outline-none"
            placeholder="Buscar panel, inversor, batería, estructura, cable, proveedor..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="text-slate-400 border-b border-slate-800">
              <tr>
                <th className="py-2 pr-3">Equipo / Material</th>
                <th className="py-2 px-2">Categoría</th>
                <th className="py-2 px-2">Proveedor</th>
                {canSeeCosts && <th className="py-2 px-2 text-right">Costo Orig.</th>}
                {canSeeCosts && <th className="py-2 px-2 text-right text-amber-300">Costo Neto S/</th>}
                {canSeeCosts && <th className="py-2 px-2 text-right">Utilidad</th>}
                <th className="py-2 px-2 text-right text-[#A3FF12]">Precio Venta S/ (inc. IGV)</th>
                {canSeeCosts && <th className="py-2 pl-2 text-right">Acción</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {filtered.map((it) => {
                const netPen = costInPenNet(it, penPerUsd);
                const saleWithIgv = netPen * (1 + it.marginPct / 100) * 1.18;
                const specCheck = inferSpecsFromName(it.category, it.name, it.specs);
                return (
                  <tr key={it.id} className="text-slate-200 hover:bg-slate-800/30">
                    <td className="py-2.5 pr-3">
                      <p className="font-medium">{it.name}</p>
                      <span
                        title={specCheck.note}
                        className={`inline-block mt-0.5 rounded px-1.5 py-0.5 text-[9px] font-semibold ${
                          specCheck.status === 'EXACT'
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-amber-500/15 text-amber-300'
                        }`}
                      >
                        {specCheck.status === 'EXACT' ? 'Ficha lista' : 'Ficha auto-estimada (usable)'}
                      </span>
                    </td>
                    <td className="py-2.5 px-2">
                      <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[10px] text-sky-300">{it.category}</span>
                    </td>
                    <td className="py-2.5 px-2 text-slate-400">{it.supplier}</td>
                    {canSeeCosts && (
                      <td className="py-2.5 px-2 text-right text-slate-300">
                        {it.currency} {it.unitCost.toFixed(2)} {it.includesIgv ? '(c/IGV)' : '(+IGV)'}
                      </td>
                    )}
                    {canSeeCosts && <td className="py-2.5 px-2 text-right text-amber-300">S/ {netPen.toFixed(2)}</td>}
                    {canSeeCosts && <td className="py-2.5 px-2 text-right">{it.marginPct}%</td>}
                    <td className="py-2.5 px-2 text-right font-bold text-[#A3FF12]">S/ {saleWithIgv.toFixed(2)}</td>
                    {canSeeCosts && (
                      <td className="py-2.5 pl-2 text-right">
                        <button
                          type="button"
                          onClick={async () => {
                            await offlineDb.catalog.delete(it.id);
                            await reload();
                          }}
                          className="text-slate-500 hover:text-red-400 p-1"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
