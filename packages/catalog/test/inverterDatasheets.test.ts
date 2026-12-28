/** Biblioteca de fichas de inversores y controladores de carga. */
import { readFileSync } from 'node:fs';
import { CatalogSchema } from '@sistema-solar/solar-engine';
import { describe, expect, it } from 'vitest';
import {
  applyControllerDatasheets,
  applyInverterDatasheets,
  CONTROLLER_DATASHEETS,
  ECOSOLAR_CONTROLLER_LINKS,
  ECOSOLAR_INVERTER_LINKS,
  GRID_INVERTER_DATASHEETS,
  HYBRID_INVERTER_DATASHEETS,
  OFF_GRID_INVERTER_DATASHEETS,
  INVERTER_DATASHEETS,
  findDatasheetByCode,
  missingSpecs,
  validateControllerDatasheet,
  validateInverterDatasheet,
  type CatalogState,
  type ControllerDatasheet,
  type InverterDatasheet,
  type Product,
} from '../src';

const inv: InverterDatasheet = {
  id: 'demo-inv-5k',
  brand: 'Demo',
  model: 'DMX-5048-H',
  specs: {
    type: 'HYBRID', acRatedPowerW: 5000, phases: 1, maxDcVoltageV: 500,
    mppts: [{ vMinV: 120, vMaxV: 450, maxInputCurrentA: 18, maxShortCircuitCurrentA: 22, maxStrings: 1 }],
    efficiency: 0.95, batteryVoltageV: 48,
  },
  source: 'MANUFACTURER',
  identification: 'EXACT',
  checkedOn: '2026-12-04',
};

const cc: ControllerDatasheet = {
  id: 'demo-cc-60',
  brand: 'Demo',
  model: 'DCC-6015X',
  specs: { type: 'MPPT', batteryVoltagesV: [12, 24, 48], maxOutputCurrentA: 60, maxPvVoltageV: 150, efficiency: 0.97 },
  source: 'MANUFACTURER',
  identification: 'EXACT',
  checkedOn: '2026-12-04',
};

function state(
  category: 'INVERTER' | 'CHARGE_CONTROLLER',
  items: Array<{ name: string; specs?: Record<string, unknown> }>,
  supplierId = 's',
): CatalogState {
  return {
    suppliers: [{ id: supplierId, name: 'S', defaultCurrency: 'PEN' }],
    products: items.map((it, i) => ({ id: 'p' + i, name: it.name, unit: 'und', category, specs: it.specs ?? {} }) as Product),
    supplierProducts: items.map((_, i) => ({ supplierId, productId: 'p' + i })),
    prices: [],
  };
}

const researchNames = new Set(
  ['A', 'B', 'C'].flatMap((k) =>
    (JSON.parse(readFileSync(new URL(`../data/investigacion-inversores/result-${k}.json`, import.meta.url), 'utf-8')) as Array<{ name: string }>).map(
      (e) => e.name,
    ),
  ),
);

describe('Validación de fichas de inversores', () => {
  it('una ficha coherente pasa', () => {
    expect(validateInverterDatasheet(inv)).toEqual([]);
  });

  it('detecta incoherencias físicas', () => {
    const bad: InverterDatasheet = {
      ...inv,
      specs: {
        ...inv.specs,
        acRatedPowerW: 0,
        efficiency: 0.999,
        batteryVoltageV: 50,
        mppts: [{ vMinV: 460, vMaxV: 550, maxInputCurrentA: -1, maxShortCircuitCurrentA: 0, maxStrings: 0 }],
      },
    };
    const issues = validateInverterDatasheet(bad).join('\n');
    expect(issues).toMatch(/Potencia AC/);
    expect(issues).toMatch(/Eficiencia/);
    expect(issues).toMatch(/batería 50 V/);
    expect(issues).toMatch(/supera el voltaje DC/);
    expect(issues).toMatch(/corriente de entrada debe ser positiva/);
    expect(issues).toMatch(/Isc máxima debe ser positiva/);
    expect(issues).toMatch(/strings/);
    const inverted = { ...inv, specs: { ...inv.specs, mppts: [{ ...inv.specs.mppts[0]!, vMinV: 450, vMaxV: 120 }] } };
    expect(validateInverterDatasheet(inverted).join()).toMatch(/V mín debe ser menor/);
  });

  it('sin entradas FV: solo OFF_GRID, con voltaje de batería', () => {
    const noPv: InverterDatasheet = { ...inv, specs: { ...inv.specs, type: 'OFF_GRID', maxDcVoltageV: 0, mppts: [] } };
    expect(validateInverterDatasheet(noPv)).toEqual([]);
    expect(validateInverterDatasheet({ ...noPv, specs: { ...noPv.specs, type: 'ON_GRID' } }).join()).toMatch(/OFF_GRID/);
  });
});

describe('Validación de fichas de controladores', () => {
  it('una ficha coherente pasa', () => {
    expect(validateControllerDatasheet(cc)).toEqual([]);
  });

  it('detecta incoherencias físicas', () => {
    const bad: ControllerDatasheet = {
      ...cc,
      specs: { ...cc.specs, batteryVoltagesV: [12, 30], maxOutputCurrentA: 0, maxPvVoltageV: 24, efficiency: 0.5 },
    };
    const issues = validateControllerDatasheet(bad).join('\n');
    expect(issues).toMatch(/no estándar: 30/);
    expect(issues).toMatch(/Corriente de salida/);
    expect(issues).toMatch(/no supera el voltaje de batería/);
    expect(issues).toMatch(/Eficiencia/);
    expect(validateControllerDatasheet({ ...cc, specs: { ...cc.specs, batteryVoltagesV: [] } }).join()).toMatch(/no indicados/);
  });
});

describe('Aplicar fichas de inversores', () => {
  it('aplica por código exacto y deja la ficha completa para el motor', () => {
    const r = applyInverterDatasheets(state('INVERTER', [{ name: 'Inversor Demo 5kW DMX-5048-H' }, { name: 'Inversor Demo 5kW' }]), [inv]);
    expect(r.applied).toEqual([{ productId: 'p0', datasheetId: inv.id, by: 'MODEL_CODE', toConfirm: false }]);
    expect(missingSpecs(r.state.products[0]!)).toEqual([]);
    expect(r.state.products[0]!.model).toBe('DMX-5048-H');
    expect(missingSpecs(r.state.products[1]!).length).toBeGreaterThan(0);
  });

  it('rechaza una ficha de otra potencia (±5 %) y acepta dentro de la tolerancia', () => {
    const r = applyInverterDatasheets(
      state('INVERTER', [
        { name: 'Inversor DMX-5048-H', specs: { acRatedPowerW: 6000 } },
        { name: 'Inversor B DMX-5048-H', specs: { acRatedPowerW: 5200 } },
      ]),
      [inv],
    );
    expect(r.applied.map((a) => a.productId)).toEqual(['p1']);
    expect(r.problems).toEqual([{ productId: 'p0', datasheetId: inv.id, issues: [expect.stringMatching(/5000 W .* 6000 W/)] }]);
    expect(r.state.products[0]!.specs).toEqual({ acRatedPowerW: 6000 });
  });

  it('PROBABLE por vínculo: queda "por confirmar"; no modifica el estado original', () => {
    const probable = { ...inv, identification: 'PROBABLE' as const, notes: 'confirmar en placa' };
    const s = state('INVERTER', [{ name: 'Inversor híbrido Demo 5 kW' }]);
    const r = applyInverterDatasheets(s, [probable], [{ supplierId: 's', productName: 'INVERSOR HÍBRIDO DEMO 5 KW', datasheetId: inv.id }]);
    expect(r.applied).toEqual([{ productId: 'p0', datasheetId: inv.id, by: 'LINK', toConfirm: true }]);
    expect(r.state.products[0]!.datasheetToConfirm).toBe('confirmar en placa');
    expect(s.products[0]!.specs).toEqual({});
  });

  it('no aplica fichas inválidas ni vínculos rotos, y lo informa', () => {
    const bad = { ...inv, id: 'bad', model: 'DMX-9999-Z', specs: { ...inv.specs, efficiency: 2 } };
    const r = applyInverterDatasheets(
      state('INVERTER', [{ name: 'Inversor DMX-9999-Z' }, { name: 'Inversor Z' }]),
      [inv, bad],
      [{ supplierId: 's', productName: 'Inversor Z', datasheetId: 'nope' }],
    );
    expect(r.applied).toEqual([]);
    expect(r.problems.map((p) => p.datasheetId).sort()).toEqual(['bad', 'nope']);
  });
});

describe('Aplicar fichas de controladores', () => {
  it('rechaza otra corriente (±1 A) y marca PROBABLE', () => {
    const probable = { ...cc, identification: 'PROBABLE' as const, notes: 'solo tabla del proveedor' };
    const r = applyControllerDatasheets(
      state('CHARGE_CONTROLLER', [
        { name: 'Controlador DCC-6015X', specs: { maxOutputCurrentA: 80 } },
        { name: 'Controlador B DCC-6015X', specs: { maxOutputCurrentA: 60 } },
      ]),
      [probable],
    );
    expect(r.applied).toEqual([{ productId: 'p1', datasheetId: cc.id, by: 'MODEL_CODE', toConfirm: true }]);
    expect(r.problems[0]!.issues[0]).toMatch(/60 A .* 80 A/);
    expect(r.state.products[1]!.datasheetToConfirm).toBe('solo tabla del proveedor');
    expect(missingSpecs(r.state.products[1]!)).toEqual([]);
  });

  it('no toca productos de otra categoría', () => {
    const s = state('INVERTER', [{ name: 'Controlador DCC-6015X' }]);
    const r = applyControllerDatasheets(s, [cc]);
    expect(r.applied).toEqual([]);
    expect(r.state.products[0]).toBe(s.products[0]);
  });
});

describe('Biblioteca verificada de inversores y controladores', () => {
  const all = [...INVERTER_DATASHEETS, ...CONTROLLER_DATASHEETS];

  it('todas las fichas son físicamente coherentes, con fecha y fuente', () => {
    for (const d of INVERTER_DATASHEETS) expect(validateInverterDatasheet(d), d.id).toEqual([]);
    for (const d of CONTROLLER_DATASHEETS) expect(validateControllerDatasheet(d), d.id).toEqual([]);
    for (const d of all) {
      expect(d.checkedOn, d.id).toBe(OFF_GRID_INVERTER_DATASHEETS.includes(d as InverterDatasheet) || CONTROLLER_DATASHEETS.includes(d as ControllerDatasheet) ? '2026-12-04' : '2026-12-07');
      expect(['MANUFACTURER', 'SUPPLIER'], d.id).toContain(d.source);
      if (d.identification === 'PROBABLE') expect(d.notes, d.id).toBeTruthy();
    }
  });

  it('Isc no publicada (Isc = corriente de entrada): siempre PROBABLE con la nota de confirmación', () => {
    const fallback = OFF_GRID_INVERTER_DATASHEETS.filter((d) => d.specs.mppts.some((m) => m.maxShortCircuitCurrentA === m.maxInputCurrentA));
    expect(fallback.length).toBe(8); // solo inversores de EcoSolar; ninguna ficha de red usa la regla
    for (const d of fallback) {
      expect(d.identification, d.id).toBe('PROBABLE');
      expect(d.notes, d.id).toMatch(/Isc máximo no publicado: se usa la corriente de entrada como límite \(conservador\); confirmar en placa/);
    }
  });

  it('ids únicos', () => {
    const ids = all.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('vínculos: apuntan a fichas existentes, nombres exactos de la investigación, sin duplicados', () => {
    const invIds = new Set(INVERTER_DATASHEETS.map((d) => d.id));
    const ccIds = new Set(CONTROLLER_DATASHEETS.map((d) => d.id));
    for (const l of ECOSOLAR_INVERTER_LINKS) expect(invIds.has(l.datasheetId), l.datasheetId).toBe(true);
    for (const l of ECOSOLAR_CONTROLLER_LINKS) expect(ccIds.has(l.datasheetId), l.datasheetId).toBe(true);
    const links = [...ECOSOLAR_INVERTER_LINKS, ...ECOSOLAR_CONTROLLER_LINKS];
    for (const l of links) {
      expect(l.supplierId).toBe('ecosolar');
      expect(researchNames.has(l.productName), l.productName).toBe(true);
    }
    expect(new Set(links.map((l) => l.productName)).size).toBe(links.length);
    // Toda ficha de EcoSolar tiene al menos un producto vinculado (EcoSolar no vende inversores de red).
    const linked = new Set(links.map((l) => l.datasheetId));
    for (const d of [...OFF_GRID_INVERTER_DATASHEETS, ...CONTROLLER_DATASHEETS]) expect(linked.has(d.id), d.id).toBe(true);
  });

  it('cada ficha pasa el esquema del motor como Inverter / ChargeController', () => {
    const r = CatalogSchema.safeParse({
      modules: [],
      batteries: [],
      inverters: INVERTER_DATASHEETS.map((d) => ({ ...d.specs, id: d.id, brand: d.brand, model: d.model })),
      chargeControllers: CONTROLLER_DATASHEETS.map((d) => ({ ...d.specs, id: d.id, brand: d.brand, model: d.model })),
    });
    expect(r.success ? [] : r.error.issues).toEqual([]);
  });

  it('aplicadas al catálogo de EcoSolar, todas las fichas completan el producto', () => {
    const invState = state('INVERTER', ECOSOLAR_INVERTER_LINKS.map((l) => ({ name: l.productName })), 'ecosolar');
    const ri = applyInverterDatasheets(invState, INVERTER_DATASHEETS, ECOSOLAR_INVERTER_LINKS);
    expect(ri.problems).toEqual([]);
    expect(ri.applied).toHaveLength(ECOSOLAR_INVERTER_LINKS.length);
    expect(ri.applied.every((a) => a.by === 'LINK')).toBe(true);
    for (const p of ri.state.products) expect(missingSpecs(p), p.name).toEqual([]);

    const ccState = state('CHARGE_CONTROLLER', ECOSOLAR_CONTROLLER_LINKS.map((l) => ({ name: l.productName })), 'ecosolar');
    const rc = applyControllerDatasheets(ccState, CONTROLLER_DATASHEETS, ECOSOLAR_CONTROLLER_LINKS);
    expect(rc.problems).toEqual([]);
    expect(rc.applied).toHaveLength(ECOSOLAR_CONTROLLER_LINKS.length);
    for (const p of rc.state.products) expect(missingSpecs(p), p.name).toEqual([]);
  });
});

describe('Inversores conectados a red (ON_GRID)', () => {
  const grid = INVERTER_DATASHEETS.filter((d) => d.specs.type === 'ON_GRID');

  it('la biblioteca incluye las fichas de red y todas son ON_GRID con entradas FV', () => {
    expect(grid.length).toBe(GRID_INVERTER_DATASHEETS.length);
    expect(grid.length).toBeGreaterThan(50);
    for (const d of grid) expect(d.specs.mppts.length, d.id).toBeGreaterThan(0);
  });

  it('cada ficha ON_GRID es coherente y pasa el esquema del motor', () => {
    for (const d of grid) expect(validateInverterDatasheet(d), d.id).toEqual([]);
    const r = CatalogSchema.safeParse({
      modules: [], batteries: [], chargeControllers: [],
      inverters: grid.map((d) => ({ ...d.specs, id: d.id, brand: d.brand, model: d.model })),
    });
    expect(r.success ? [] : r.error.issues).toEqual([]);
  });

  it('voltaje AC indicado: 1F entre 220 y 240 V, 3F entre 380 y 400 V entre líneas', () => {
    for (const d of grid) {
      const v = d.specs.acVoltageV;
      expect(v, d.id).toBeDefined();
      if (d.specs.phases === 1) expect(v! >= 220 && v! <= 240, `${d.id}: ${v}`).toBe(true);
      else expect(v! >= 380 && v! <= 400, `${d.id}: ${v}`).toBe(true);
    }
  });

  it('cubre 1F de 2 a 10 kW y trifásico 380 V, con inyección cero documentada', () => {
    const mono = grid.filter((d) => d.specs.phases === 1).map((d) => d.specs.acRatedPowerW);
    expect(Math.min(...mono)).toBeLessThanOrEqual(2000);
    expect(Math.max(...mono)).toBeGreaterThanOrEqual(8000);
    expect(grid.some((d) => d.specs.phases === 3 && d.specs.acRatedPowerW === 10000)).toBe(true);
    for (const d of grid.filter((x) => x.specs.zeroExport)) expect(d.notes, d.id).toMatch(/medidor|Meter|CT/i);
  });

  it('códigos de modelo no se confunden entre series vecinas', () => {
    const pick = (name: string) => findDatasheetByCode(name, INVERTER_DATASHEETS)?.id;
    expect(pick('Inversor Deye SUN-5K-G04 monofásico')).toBe('deye-sun-5k-g04');
    expect(pick('Inversor Deye SUN-5K-G05P1-EU-AM2')).toBe('deye-sun-5k-g05p1-eu-am2');
    expect(pick('Inversor Solis S6-GR1P5K-S 5kW')).toBe('solis-s6-gr1p5k-s');
    expect(pick('Inversor Solis S6-GR1P5K 5kW')).toBe('solis-s6-gr1p5k');
    expect(pick('Inversor Growatt MIC 3000TL-X2')).toBeUndefined();
  });
});

describe('Inversores híbridos conectados a red (HYBRID, batería 48 V)', () => {
  const hyb = HYBRID_INVERTER_DATASHEETS;

  it('están en la biblioteca, son HYBRID y validan', () => {
    expect(hyb.length).toBeGreaterThan(50);
    for (const d of hyb) {
      expect(INVERTER_DATASHEETS, d.id).toContain(d);
      expect(d.specs.type, d.id).toBe('HYBRID');
      expect(validateInverterDatasheet(d), d.id).toEqual([]);
    }
  });

  it('inyección cero declarada, batería 48 V y corriente de carga', () => {
    for (const d of hyb) {
      expect(d.specs.zeroExport, d.id).toBe(true);
      expect(d.specs.batteryVoltageV, d.id).toBe(48);
      expect(d.specs.maxChargeCurrentA, d.id).toBeGreaterThan(0);
      expect(d.specs.mppts.length, d.id).toBeGreaterThan(0);
      expect(d.notes, d.id).toMatch(/CT|medidor/);
      expect(d.notes, d.id).toMatch(/sin batería/);
    }
  });

  it('voltajes en rango: 1F 220–240 V, 3F 380–400 V; Isc supuesta siempre PROBABLE', () => {
    for (const d of hyb) {
      const v = d.specs.acVoltageV!;
      if (d.specs.phases === 1) expect(v >= 220 && v <= 240, `${d.id}: ${v}`).toBe(true);
      else expect(v >= 380 && v <= 400, `${d.id}: ${v}`).toBe(true);
      if (d.notes?.includes('Isc máximo no publicado')) expect(d.identification, d.id).toBe('PROBABLE');
    }
  });

  it('pasan el esquema del motor', () => {
    const r = CatalogSchema.safeParse({
      modules: [], batteries: [], chargeControllers: [],
      inverters: hyb.map((d) => ({ ...d.specs, id: d.id, brand: d.brand, model: d.model })),
    });
    expect(r.success ? [] : r.error.issues).toEqual([]);
  });

  it('un híbrido sin voltaje de batería no valida', () => {
    const d = hyb[0]!;
    const { batteryVoltageV: _omit, ...rest } = d.specs;
    expect(validateInverterDatasheet({ ...d, specs: rest }).join()).toMatch(/voltaje de batería/);
  });

  it('códigos vecinos no se confunden', () => {
    const pick = (name: string) => findDatasheetByCode(name, INVERTER_DATASHEETS)?.id;
    expect(pick('Inversor híbrido Deye SUN-5K-SG04LP1-EU 48V')).toBe('deye-sun-5k-sg04lp1-eu');
    expect(pick('Inversor Must PH11-5KL1-EU-G2')).toBe('must-ph11-5kl1-eu-g2');
    expect(pick('Inversor Must PH11-5KL1-EU')).toBe('must-ph11-5kl1-eu');
  });
});
