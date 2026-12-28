'use client';

import { useEffect, useState } from 'react';
import { Globe, FileSpreadsheet, FileText, Plus, Search, CheckCircle2, Trash2, RefreshCw, Truck, Phone } from 'lucide-react';
import {
  CATEGORY_LABELS,
  DEFAULT_CATALOG_SEED,
  offlineDb,
  type CatalogItem,
  type ProductCategory,
  type SupplierRecord,
} from '@/lib/offline/db';
import { costInPenNet } from '@/lib/solar/calculator';
import { inferSpecsFromName } from '@/lib/solar/datasheetHelper';
import { useAppRole } from '@/components/AppShell';

export default function CatalogoPage() {
  const { canSeeCosts } = useAppRole();
  const [tab, setTab] = useState<'PRODUCTS' | 'SUPPLIERS'>('PRODUCTS');
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([]);
  const [query, setQuery] = useState('');
  const [catFilter, setCatFilter] = useState<string>('ALL');
  const [supFilter, setSupFilter] = useState<string>('ALL');
  const [penPerUsd, setPenPerUsd] = useState(3.75);
  const [storeUrl, setStoreUrl] = useState('https://www.ecosolarperu.com');
  const [importingWeb, setImportingWeb] = useState(false);
  const [previewRows, setPreviewRows] = useState<CatalogItem[]>([]);
  const [statusMsg, setStatusMsg] = useState('');

  // Manual product
  const [newName, setNewName] = useState('');
  const [newSupplier, setNewSupplier] = useState('Eco Solar Perú');
  const [newCategory, setNewCategory] = useState<ProductCategory>('PV_MODULE');
  const [newCurrency, setNewCurrency] = useState<'USD' | 'PEN'>('PEN');
  const [newCost, setNewCost] = useState<number>(100);
  const [newIgv, setNewIgv] = useState(true);
  const [newMargin, setNewMargin] = useState<number>(24);

  // New supplier form
  const [supName, setSupName] = useState('');
  const [supRuc, setSupRuc] = useState('');
  const [supContact, setSupContact] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supEmail, setSupEmail] = useState('');
  const [supUrl, setSupUrl] = useState('');
  const [supCurrency, setSupCurrency] = useState<'PEN' | 'USD'>('PEN');
  const [supIgv, setSupIgv] = useState(true);
  const [supShipping, setSupShipping] = useState('');

  async function reload() {
    const [allItems, allSups] = await Promise.all([
      offlineDb.catalog.orderBy('name').toArray(),
      offlineDb.suppliers.orderBy('name').toArray(),
    ]);
    setItems(allItems);
    setSuppliers(allSups);
    if (allSups.length > 0 && !allSups.some((s) => s.name === newSupplier)) {
      setNewSupplier(allSups[0].name);
    }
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
        body: JSON.stringify({ url: storeUrl, supplierName: newSupplier || 'Eco Solar Perú' }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMsg(`Error extractor web: ${data.error ?? 'No se pudo conectar'}`);
      } else {
        setPreviewRows(data.rows ?? []);
        setStatusMsg(`Se encontraron ${data.count} productos en ${storeUrl}. Haz clic en Confirmar Importación.`);
      }
    } catch {
      setStatusMsg('Sin conexión a internet para extraer desde la web.');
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
      const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 4);
      const parsed: CatalogItem[] = [];
      for (let i = 0; i < Math.min(lines.length, 60); i++) {
        const line = lines[i];
        const parts = line.split(/[;,\t]+/).map((s) => s.trim());
        const priceMatch = line.match(/(\d+(?:[.,]\d{1,2})?)/g);
        const price = priceMatch ? Number(priceMatch[priceMatch.length - 1].replace(',', '.')) : 0;
        if (parts[0] && price > 1 && !/precio|price|costo/i.test(parts[0])) {
          const isUsd = /usd|\$/i.test(line);
          const inferred = inferSpecsFromName('ACCESSORY', parts[0]);
          parsed.push({
            id: `${kind.toLowerCase()}-${Date.now()}-${i}`,
            supplier: newSupplier || file.name.replace(/\.[^.]+$/, ''),
            category: 'ACCESSORY',
            name: parts[0].slice(0, 120),
            brand: newSupplier,
            model: `IMP-${i + 1}`,
            unit: 'und',
            currency: isUsd ? 'USD' : 'PEN',
            unitCost: price,
            includesIgv: !isUsd,
            marginPct: 25,
            stock: null,
            specs: inferred.specs,
            source: kind,
            updatedAt: new Date().toISOString(),
          });
        }
      }
      setPreviewRows(parsed);
      setStatusMsg(
        parsed.length > 0
          ? `Vista previa lista (${parsed.length} filas de ${file.name}). Confirma para guardar.`
          : `No se detectaron filas de precios legibles en ${file.name}.`,
      );
    };
    reader.readAsText(file);
  }

  async function confirmImport() {
    if (previewRows.length === 0) return;
    await offlineDb.catalog.bulkPut(previewRows);
    setPreviewRows([]);
    setStatusMsg(`¡${previewRows.length} productos importados!`);
    await reload();
  }

  async function addManualProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    const inferred = inferSpecsFromName(newCategory, newName.trim());
    const sup = suppliers.find((s) => s.name === newSupplier);
    await offlineDb.catalog.put({
      id: `man-${Date.now()}`,
      supplierId: sup?.id,
      supplier: newSupplier,
      category: newCategory,
      name: newName.trim(),
      brand: newSupplier,
      model: 'STD',
      unit: newCategory === 'CABLE' ? 'm' : 'und',
      currency: newCurrency,
      unitCost: newCost,
      includesIgv: newIgv,
      marginPct: newMargin,
      stock: 10,
      specs: inferred.specs,
      source: 'MANUAL',
      updatedAt: new Date().toISOString(),
    });
    setNewName('');
    setStatusMsg('Producto agregado al catálogo.');
    await reload();
  }

  async function addSupplier(e: React.FormEvent) {
    e.preventDefault();
    if (!supName.trim()) return;
    await offlineDb.suppliers.put({
      id: `sup-${Date.now()}`,
      name: supName.trim(),
      ruc: supRuc.trim(),
      contactName: supContact.trim(),
      phone: supPhone.trim(),
      email: supEmail.trim(),
      storeUrl: supUrl.trim(),
      defaultCurrency: supCurrency,
      includesIgvDefault: supIgv,
      shippingNotes: supShipping.trim(),
      createdAt: new Date().toISOString(),
    });
    setSupName('');
    setSupRuc('');
    setSupContact('');
    setSupPhone('');
    setSupEmail('');
    setSupUrl('');
    setSupShipping('');
    setStatusMsg('Proveedor registrado correctamente.');
    await reload();
  }

  const filtered = items.filter((it) => {
    const matchText =
      it.name.toLowerCase().includes(query.toLowerCase()) ||
      it.supplier.toLowerCase().includes(query.toLowerCase());
    const matchCat = catFilter === 'ALL' || it.category === catFilter;
    const matchSup = supFilter === 'ALL' || it.supplier === supFilter;
    return matchText && matchCat && matchSup;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-white">Catálogo y Proveedores</h1>
          <p className="text-xs text-slate-400">
            Registra tus proveedores, importa listas (Web / Excel / PDF) y prepara órdenes de pedido directas.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex gap-1 bg-slate-900 p-1 rounded-xl border border-slate-800">
            <button
              type="button"
              onClick={() => setTab('PRODUCTS')}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold ${tab === 'PRODUCTS' ? 'bg-[#A3FF12] text-slate-950' : 'text-slate-300'}`}
            >
              Productos ({items.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('SUPPLIERS')}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 ${tab === 'SUPPLIERS' ? 'bg-[#A3FF12] text-slate-950' : 'text-slate-300'}`}
            >
              <Truck className="h-3.5 w-3.5" /> Proveedores ({suppliers.length})
            </button>
          </div>
          {canSeeCosts && (
            <button
              type="button"
              onClick={async () => {
                await offlineDb.catalog.bulkPut(DEFAULT_CATALOG_SEED);
                setStatusMsg('Precios calibrados con Eco Solar Perú (Gospower 6kW, Batería 5.12 kWh, OSDA 620W).');
                await reload();
              }}
              className="rounded-xl bg-slate-800 hover:bg-slate-700 px-3 py-2 text-xs font-semibold text-sky-300 inline-flex items-center gap-1.5"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Calibrar EcoSolar
            </button>
          )}
        </div>
      </div>

      {statusMsg && (
        <div className="rounded-xl bg-sky-500/15 border border-sky-500/35 px-4 py-2.5 text-xs text-sky-200 flex items-center justify-between gap-3">
          <span>{statusMsg}</span>
          {previewRows.length > 0 && (
            <button type="button" onClick={confirmImport} className="btn-solar-lime text-xs py-1.5 px-3 shrink-0">
              <CheckCircle2 className="h-3.5 w-3.5" /> Confirmar ({previewRows.length})
            </button>
          )}
        </div>
      )}

      {tab === 'SUPPLIERS' ? (
        <div className="space-y-5">
          {canSeeCosts && (
            <form onSubmit={addSupplier} className="solar-card p-5 space-y-4">
              <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
                <Truck className="h-4 w-4 text-[#A3FF12]" /> Registrar Nuevo Proveedor
              </h2>
              <div className="grid md:grid-cols-4 gap-3">
                <input required className="input-solar text-xs" placeholder="Nombre del proveedor *" value={supName} onChange={(e) => setSupName(e.target.value)} />
                <input className="input-solar text-xs" placeholder="RUC (11 dígitos)" value={supRuc} onChange={(e) => setSupRuc(e.target.value)} />
                <input className="input-solar text-xs" placeholder="Contacto / Asesor" value={supContact} onChange={(e) => setSupContact(e.target.value)} />
                <input className="input-solar text-xs" placeholder="WhatsApp / Teléfono" value={supPhone} onChange={(e) => setSupPhone(e.target.value)} />
              </div>
              <div className="grid md:grid-cols-4 gap-3">
                <input className="input-solar text-xs" placeholder="Correo pedidos" value={supEmail} onChange={(e) => setSupEmail(e.target.value)} />
                <input className="input-solar text-xs" placeholder="Tienda Web (https://...)" value={supUrl} onChange={(e) => setSupUrl(e.target.value)} />
                <div className="flex gap-2">
                  <select className="input-solar text-xs" value={supCurrency} onChange={(e) => setSupCurrency(e.target.value as 'PEN' | 'USD')}>
                    <option value="PEN">PEN (S/)</option>
                    <option value="USD">USD ($)</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setSupIgv((v) => !v)}
                    className={`rounded-xl px-3 text-xs font-bold border whitespace-nowrap ${supIgv ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300' : 'bg-slate-900 border-slate-700 text-slate-400'}`}
                  >
                    {supIgv ? 'Inc. IGV' : '+ IGV'}
                  </button>
                </div>
                <input className="input-solar text-xs" placeholder="Agencia / Notas de despacho" value={supShipping} onChange={(e) => setSupShipping(e.target.value)} />
              </div>
              <div className="flex justify-end">
                <button type="submit" className="btn-solar-lime text-xs">
                  <Plus className="h-4 w-4" /> Guardar Proveedor
                </button>
              </div>
            </form>
          )}

          <div className="grid md:grid-cols-2 gap-4">
            {suppliers.map((s) => (
              <div key={s.id} className="solar-card p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-display text-base font-bold text-white">{s.name}</p>
                    <p className="text-xs text-slate-400">
                      RUC: {s.ruc || '—'} · Contacto: {s.contactName || '—'} · {s.defaultCurrency} ({s.includesIgvDefault ? 'inc. IGV' : '+IGV'})
                    </p>
                  </div>
                  {canSeeCosts && (
                    <button
                      type="button"
                      onClick={async () => {
                        await offlineDb.suppliers.delete(s.id);
                        await reload();
                      }}
                      className="p-1.5 text-slate-500 hover:text-red-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
                {s.shippingNotes && <p className="text-xs text-slate-300 bg-slate-900/70 rounded-lg p-2">{s.shippingNotes}</p>}
                <div className="flex flex-wrap gap-2 pt-1 text-xs">
                  {s.phone && (
                    <a
                      href={`https://wa.me/51${s.phone.replace(/\D/g, '')}`}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-lg bg-emerald-500/15 text-emerald-300 px-2.5 py-1 inline-flex items-center gap-1"
                    >
                      <Phone className="h-3 w-3" /> WhatsApp {s.phone}
                    </a>
                  )}
                  {s.storeUrl && (
                    <a href={s.storeUrl} target="_blank" rel="noreferrer" className="rounded-lg bg-sky-500/15 text-sky-300 px-2.5 py-1 inline-flex items-center gap-1">
                      <Globe className="h-3 w-3" /> Tienda Web
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <>
          {/* Importers */}
          {canSeeCosts && (
            <section className="grid md:grid-cols-3 gap-4">
              <div className="solar-card p-4 space-y-3">
                <div className="flex items-center gap-2 text-sky-400">
                  <Globe className="h-4 w-4" />
                  <h2 className="font-display text-sm font-bold text-white">Extractor Web Proveedor</h2>
                </div>
                <input className="input-solar text-xs" value={storeUrl} onChange={(e) => setStoreUrl(e.target.value)} placeholder="https://www.ecosolarperu.com" />
                <button type="button" disabled={importingWeb} onClick={extractFromWeb} className="btn-solar-blue w-full text-xs">
                  {importingWeb ? 'Extrayendo...' : 'Extraer de tienda web'}
                </button>
              </div>
              <div className="solar-card p-4 space-y-3">
                <div className="flex items-center gap-2 text-emerald-400">
                  <FileSpreadsheet className="h-4 w-4" />
                  <h2 className="font-display text-sm font-bold text-white">Subir Excel / CSV</h2>
                </div>
                <p className="text-[11px] text-slate-400">Asigna proveedor activo y sube tu lista CSV/Excel.</p>
                <label className="btn-solar-lime w-full text-xs cursor-pointer">
                  Seleccionar Archivo CSV / Excel
                  <input type="file" accept=".csv,.txt,.xlsx" className="hidden" onChange={(e) => handleCsvOrPdfUpload(e, 'EXCEL')} />
                </label>
              </div>
              <div className="solar-card p-4 space-y-3">
                <div className="flex items-center gap-2 text-amber-400">
                  <FileText className="h-4 w-4" />
                  <h2 className="font-display text-sm font-bold text-white">Subir Lista en PDF</h2>
                </div>
                <p className="text-[11px] text-slate-400">Vista previa editable antes de guardar al catálogo.</p>
                <label className="rounded-xl bg-slate-800 hover:bg-slate-700 w-full py-2.5 text-center text-xs font-semibold text-white block cursor-pointer">
                  Seleccionar Catálogo PDF
                  <input type="file" accept=".pdf,.txt" className="hidden" onChange={(e) => handleCsvOrPdfUpload(e, 'PDF')} />
                </label>
              </div>
            </section>
          )}

          {/* Manual add */}
          {canSeeCosts && (
            <form onSubmit={addManualProduct} className="solar-card p-4 grid grid-cols-2 md:grid-cols-8 gap-2.5 items-end">
              <div className="col-span-2">
                <label className="text-[10px] text-slate-400 block mb-1">Producto / Material</label>
                <input className="input-solar text-xs" placeholder="Ej. Panel 620W / Cable 6mm" value={newName} onChange={(e) => setNewName(e.target.value)} />
              </div>
              <div>
                <label className="text-[10px] text-slate-400 block mb-1">Proveedor</label>
                <select className="input-solar text-xs" value={newSupplier} onChange={(e) => setNewSupplier(e.target.value)}>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.name}>{s.name}</option>
                  ))}
                  {suppliers.length === 0 && <option value="Eco Solar Perú">Eco Solar Perú</option>}
                </select>
              </div>
              <div>
                <label className="text-[10px] text-slate-400 block mb-1">Categoría</label>
                <select className="input-solar text-xs" value={newCategory} onChange={(e) => setNewCategory(e.target.value as ProductCategory)}>
                  {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[10px] text-slate-400 block mb-1">Moneda / IGV</label>
                <div className="flex gap-1">
                  <select className="input-solar text-xs px-1.5" value={newCurrency} onChange={(e) => setNewCurrency(e.target.value as 'USD' | 'PEN')}>
                    <option value="PEN">PEN</option>
                    <option value="USD">USD</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setNewIgv((v) => !v)}
                    className={`rounded-xl px-1.5 text-[10px] font-bold border ${newIgv ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300' : 'bg-slate-900 border-slate-700 text-slate-400'}`}
                  >
                    {newIgv ? 'c/IGV' : '+IGV'}
                  </button>
                </div>
              </div>
              <div>
                <label className="text-[10px] text-slate-400 block mb-1">Costo Unit.</label>
                <input type="number" step="0.01" className="input-solar text-xs" value={newCost} onChange={(e) => setNewCost(Number(e.target.value))} />
              </div>
              <div>
                <label className="text-[10px] text-slate-400 block mb-1">Utilidad %</label>
                <input type="number" className="input-solar text-xs" value={newMargin} onChange={(e) => setNewMargin(Number(e.target.value))} />
              </div>
              <button type="submit" className="btn-solar-lime text-xs h-[38px]">
                <Plus className="h-4 w-4" /> Agregar
              </button>
            </form>
          )}

          {/* Filters + Table */}
          <section className="solar-card p-5 space-y-4">
            <div className="grid md:grid-cols-4 gap-2.5">
              <div className="md:col-span-2 flex items-center gap-2 rounded-xl bg-[#0F172A] border border-slate-800 px-3 py-2">
                <Search className="h-4 w-4 text-slate-400" />
                <input className="w-full bg-transparent text-xs text-white outline-none" placeholder="Buscar equipo..." value={query} onChange={(e) => setQuery(e.target.value)} />
              </div>
              <select className="input-solar text-xs" value={catFilter} onChange={(e) => setCatFilter(e.target.value)}>
                <option value="ALL">Todas las categorías</option>
                {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
              <select className="input-solar text-xs" value={supFilter} onChange={(e) => setSupFilter(e.target.value)}>
                <option value="ALL">Todos los proveedores</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.name}>{s.name}</option>
                ))}
              </select>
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
                    <th className="py-2 px-2 text-right text-[#A3FF12]">Venta S/ (inc. IGV)</th>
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
                          <span className={`inline-block mt-0.5 rounded px-1.5 py-0.5 text-[9px] font-semibold ${specCheck.status === 'EXACT' ? 'bg-emerald-500/15 text-emerald-300' : 'bg-amber-500/15 text-amber-300'}`}>
                            {specCheck.status === 'EXACT' ? 'Ficha lista' : 'Ficha auto-estimada (usable)'}
                          </span>
                        </td>
                        <td className="py-2.5 px-2">
                          <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[10px] text-sky-300">{CATEGORY_LABELS[it.category]}</span>
                        </td>
                        <td className="py-2.5 px-2 text-slate-400">{it.supplier}</td>
                        {canSeeCosts && (
                          <td className="py-2.5 px-2 text-right text-slate-300">
                            {it.currency} {it.unitCost.toFixed(2)} {it.includesIgv ? '(c/IGV)' : '(+IGV)'}
                          </td>
                        )}
                        {canSeeCosts && <td className="py-2.5 px-2 text-right text-amber-300">S/ {netPen.toFixed(2)}</td>}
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
        </>
      )}
    </div>
  );
}
