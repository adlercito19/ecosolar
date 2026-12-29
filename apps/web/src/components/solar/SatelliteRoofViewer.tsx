'use client';

import { useState } from 'react';
import { Map, Maximize2, Grid, ExternalLink } from 'lucide-react';

interface Props {
  latitude: number | null;
  longitude: number | null;
  locationLabel: string;
  onAreaCalculated: (areaM2: number, maxPanels: number) => void;
}

/**
 * Visor Satelital de Techo + Medidor interactivo de área útil y capacidad de paneles (620W: 2.38m × 1.13m).
 */
export function SatelliteRoofViewer({ latitude, longitude, locationLabel, onAreaCalculated }: Props) {
  const [lengthM, setLengthM] = useState(8);
  const [widthM, setWidthM] = useState(5.5);
  const [orientation, setOrientation] = useState<'PORTRAIT' | 'LANDSCAPE'>('PORTRAIT');

  const lat = latitude ?? -6.8367;
  const lon = longitude ?? -79.9342;

  // Panel 620W typical dimensions: 2.38m × 1.13m + 0.03m clamp spacing
  const pW = orientation === 'PORTRAIT' ? 1.16 : 2.41;
  const pH = orientation === 'PORTRAIT' ? 2.41 : 1.16;
  const usableL = Math.max(0, lengthM - 0.6); // 30cm perimeter margin
  const usableW = Math.max(0, widthM - 0.6);
  const cols = Math.floor(usableL / pW);
  const rows = Math.floor(usableW / pH);
  const maxPanels = Math.max(0, cols * rows);
  const areaM2 = Math.round(lengthM * widthM * 10) / 10;

  const googleSatEmbed = `https://maps.google.com/maps?q=${lat},${lon}&t=k&z=19&ie=UTF8&iwloc=&output=embed`;
  const googleMapsLink = `https://www.google.com/maps/@${lat},${lon},19z/data=!3m1!1e3`;

  return (
    <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Map className="h-4 w-4 text-sky-400" />
          <h3 className="font-display text-sm font-bold text-white">
            Mapa Satelital y Medidor de Techo ({locationLabel})
          </h3>
        </div>
        <a
          href={googleMapsLink}
          target="_blank"
          rel="noreferrer"
          className="text-[11px] font-semibold text-sky-400 hover:text-sky-300 inline-flex items-center gap-1"
        >
          Abrir Satélite en Google Maps <ExternalLink className="h-3 w-3" />
        </a>
      </div>

      <div className="grid lg:grid-cols-12 gap-4 items-start">
        {/* Satellite Map Preview */}
        <div className="lg:col-span-7 rounded-xl overflow-hidden border border-slate-700 bg-slate-950 h-[240px] relative">
          <iframe
            title="Vista satelital del techo"
            src={googleSatEmbed}
            className="w-full h-full border-0"
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
          />
          <div className="absolute bottom-2 left-2 rounded-lg bg-slate-950/85 px-2.5 py-1 text-[10px] text-slate-300 border border-slate-700">
            GPS: {lat.toFixed(5)}, {lon.toFixed(5)} · Orientación ideal Perú: Norte ↑
          </div>
        </div>

        {/* Roof Dimensions + Live Panel Grid Layout */}
        <div className="lg:col-span-5 space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] text-slate-400 block mb-1">Largo techo (m)</label>
              <input
                type="number"
                step="0.5"
                min="2"
                className="input-solar text-xs"
                value={lengthM}
                onChange={(e) => setLengthM(Number(e.target.value))}
              />
            </div>
            <div>
              <label className="text-[10px] text-slate-400 block mb-1">Ancho techo (m)</label>
              <input
                type="number"
                step="0.5"
                min="2"
                className="input-solar text-xs"
                value={widthM}
                onChange={(e) => setWidthM(Number(e.target.value))}
              />
            </div>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setOrientation('PORTRAIT')}
              className={`flex-1 rounded-lg py-1.5 text-[11px] font-bold ${orientation === 'PORTRAIT' ? 'bg-[#2563FF] text-white' : 'bg-slate-800 text-slate-400'}`}
            >
              Vertical (Portrait)
            </button>
            <button
              type="button"
              onClick={() => setOrientation('LANDSCAPE')}
              className={`flex-1 rounded-lg py-1.5 text-[11px] font-bold ${orientation === 'LANDSCAPE' ? 'bg-[#2563FF] text-white' : 'bg-slate-800 text-slate-400'}`}
            >
              Horizontal (Landscape)
            </button>
          </div>

          {/* Visual Mini Roof Panel Grid */}
          <div className="rounded-xl bg-[#0B1222] border border-slate-700 p-3 space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-400 flex items-center gap-1">
                <Maximize2 className="h-3 w-3 text-amber-400" /> Área: <strong className="text-white">{areaM2} m²</strong>
              </span>
              <span className="text-emerald-300 font-bold flex items-center gap-1">
                <Grid className="h-3 w-3" /> Caben hasta {maxPanels} paneles 620W
              </span>
            </div>
            <div
              className="grid gap-1 bg-slate-800/60 p-2 rounded-lg border border-dashed border-slate-600 min-h-[72px] place-content-center"
              style={{ gridTemplateColumns: `repeat(${Math.min(Math.max(cols, 1), 10)}, minmax(0, 1fr))` }}
            >
              {Array.from({ length: Math.min(maxPanels, 30) }).map((_, i) => (
                <div
                  key={i}
                  className={`rounded-sm bg-blue-900 border border-sky-400/60 ${orientation === 'PORTRAIT' ? 'h-6 w-full' : 'h-4 w-full'}`}
                />
              ))}
              {maxPanels === 0 && (
                <span className="text-[10px] text-amber-300 text-center">Espacio insuficiente para paneles de 620W</span>
              )}
            </div>
            <button
              type="button"
              onClick={() => onAreaCalculated(areaM2, maxPanels)}
              className="btn-solar-lime w-full text-xs py-1.5"
            >
              Aplicar {areaM2} m² a la Visita ({cols}×{rows} paneles)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
