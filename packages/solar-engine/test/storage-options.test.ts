/**
 * Opciones para clientes conectados a red sin inyección (motor 0.5.0):
 * híbrido con batería para la noche (storageGoal 'NIGHT') e inversor-cargador con la red
 * como respaldo (OFF_GRID + gridBackup).
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_PARAMS, designSystem, designSystemSafe, type DesignInput } from '../src';
import { CATALOG, LIMA, OFFGRID_AIO_3K } from './fixtures';

const P = DEFAULT_PARAMS;
const LIMA_SITE = { latitudeDeg: -12.05, longitudeDeg: -77.04, altitudeM: 150, azimuthDeg: 0, tiltDeg: 12 };
const DIST = { pvToInverterM: 15, inverterToBoardM: 8, batteryToInverterM: 2 };
const BILLS = { mode: 'BILLS' as const, monthlyKwh: Array(12).fill(300), nightFraction: 0.4 };

describe('Híbrido con batería para la noche (storageGoal NIGHT)', () => {
  const input: DesignInput = {
    systemType: 'HYBRID',
    storageGoal: 'NIGHT',
    site: LIMA_SITE,
    resource: LIMA,
    demand: BILLS,
    supply: 'MONO_220',
    distances: DIST,
  };
  const r = designSystem(input, CATALOG, P);

  it('sin potencia pico no falla: avisa que el respaldo no está verificado', () => {
    expect(r.alternatives.length).toBeGreaterThan(0);
    for (const a of r.alternatives) {
      expect(a.status).not.toBe('fail');
      expect(a.checks.some((c) => c.code === 'HYB_BACKUP_UNVERIFIED' && c.status === 'warn')).toBe(true);
      expect(a.checks.some((c) => c.code === 'HYB_BACKUP_LOAD')).toBe(false);
    }
  });

  it('la batería cubre el consumo nocturno / η del inversor', () => {
    for (const a of r.alternatives) {
      expect(a.inverter.type).toBe('HYBRID');
      expect(a.batteryBank!.usableKwh).toBeGreaterThanOrEqual(r.demand.designNightKwh / a.inverter.efficiency - 1e-9);
    }
  });

  it('informa lo aprovechable y limita el recorte', () => {
    for (const a of r.alternatives) {
      expect(a.selfConsumedAnnualKwh).toBeDefined();
      expect(a.selfConsumedAnnualKwh!).toBeLessThanOrEqual(a.productionAnnualKwh + 1e-6);
      expect(a.curtailedFraction!).toBeLessThanOrEqual(P.maxCurtailedFraction + 0.05);
    }
  });

  it('aprovecha más energía que la opción solo de día', () => {
    const day = designSystem({ ...input, systemType: 'ON_GRID', storageGoal: undefined }, CATALOG, P);
    expect(r.alternatives[0]!.selfConsumedAnnualKwh!).toBeGreaterThan(day.alternatives[0]!.selfConsumedAnnualKwh!);
  });

  it('en modo BACKUP sigue exigiendo cargas críticas o potencia pico', () => {
    const b = designSystem({ ...input, storageGoal: 'BACKUP', backupHours: 4 }, CATALOG, P);
    expect(b.alternatives).toHaveLength(0);
    expect(b.rejected.some((x) => /cargas críticas o potencia pico/.test(x.reason))).toBe(true);
  });

  it('con horas de respaldo y potencia pico, manda el mayor de noche y respaldo', () => {
    const big = designSystem(
      { ...input, backupHours: 10, demand: { ...BILLS, peakPowerW: 1500 } },
      CATALOG,
      P,
    );
    const a = big.alternatives[0]!;
    expect(a.batteryBank!.usableKwh).toBeGreaterThanOrEqual((1.5 * 10) / a.inverter.efficiency - 1e-9);
    expect(a.checks.some((c) => c.code === 'HYB_BACKUP_UNVERIFIED')).toBe(false);
  });

  it('el esquema no exige horas de respaldo en modo NIGHT', () => {
    expect(designSystemSafe(input, CATALOG).ok).toBe(true);
    expect(designSystemSafe({ ...input, storageGoal: undefined }, CATALOG).ok).toBe(false);
  });
});

describe('Inversor-cargador con la red como respaldo (OFF_GRID + gridBackup)', () => {
  const demand = { ...BILLS, peakPowerW: 1500 };
  const strict: DesignInput = { systemType: 'OFF_GRID', site: LIMA_SITE, resource: LIMA, demand, autonomyDays: 1, distances: DIST };
  const backup: DesignInput = { ...strict, autonomyDays: undefined, gridBackup: true };
  const s = designSystem({ ...strict, demand: { ...demand, monthlyKwh: Array(12).fill(150) } }, CATALOG, P);
  const r = designSystem(backup, CATALOG, P);
  const same = (inv: string, bat: string) => (a: (typeof r.alternatives)[number]) =>
    a.inverter.id === inv && a.batteryBank!.battery.id === bat && a.module.id === 'mod-550';

  it('propone alternativas solo con inversores-cargadores aislados', () => {
    expect(r.alternatives.length).toBeGreaterThan(0);
    for (const a of r.alternatives) {
      expect(a.inverter.type).toBe('OFF_GRID');
      expect(a.status).not.toBe('fail');
    }
  });

  it('dimensiona con el promedio anual: menos paneles que el aislado (peor mes)', () => {
    // Consumo menor para que el aislado estricto también tenga solución con el todo-en-uno de 3 kW.
    const small = { ...demand, monthlyKwh: Array(12).fill(150) };
    const cat = { ...CATALOG, inverters: [OFFGRID_AIO_3K] };
    const params = { ...P, maxAlternatives: 50 };
    const sAlt = designSystem({ ...strict, demand: small }, cat, params).alternatives;
    const rAlt = designSystem({ ...backup, demand: small }, cat, params).alternatives;
    const pairS = sAlt.find(same(OFFGRID_AIO_3K.id, 'bat-lfp-24-200'));
    const pairR = rAlt.find(same(OFFGRID_AIO_3K.id, 'bat-lfp-24-200'));
    expect(pairS).toBeDefined();
    expect(pairR).toBeDefined();
    expect(pairR!.totalModules).toBeLessThan(pairS!.totalModules);
    // Y una batería menor: una noche en vez de un día de autonomía.
    expect(pairR!.batteryBank!.usableKwh).toBeLessThan(pairS!.batteryBank!.usableKwh);
  });

  it('batería para una noche, sin días de autonomía', () => {
    for (const a of r.alternatives) {
      const eDcBus = r.demand.designAcKwh / a.inverter.efficiency;
      const night = eDcBus * 0.4;
      expect(a.batteryBank!.usableKwh).toBeGreaterThanOrEqual(night - 1e-9);
      // Una noche, no un día completo de autonomía (margen por unidades enteras).
      expect(a.batteryBank!.usableKwh).toBeLessThan(eDcBus);
      expect(a.checks.some((c) => c.code === 'OFF_AUTONOMY_DEFAULT')).toBe(false);
    }
  });

  it('el balance del peor mes es aviso (la red completa), no falla', () => {
    const balance = r.alternatives.flatMap((a) => a.checks.filter((c) => c.code === 'OFF_ENERGY_BALANCE'));
    expect(balance.length).toBeGreaterThan(0);
    for (const c of balance) {
      expect(c.status).toBe('warn');
      expect(c.message).toMatch(/la red completa/);
    }
    for (const a of r.alternatives) {
      expect(a.selfConsumedAnnualKwh).toBeGreaterThan(0);
      expect(a.curtailedFraction!).toBeGreaterThanOrEqual(0);
    }
  });

  it('rechaza el inversor sin cargador/entrada de red declarada', () => {
    expect(r.rejected.some((x) => x.inverterId === 'inv-chg-1k' && /sin cargador\/entrada de red/.test(x.reason))).toBe(true);
    expect(r.alternatives.some((a) => a.inverter.id === 'inv-chg-1k')).toBe(false);
  });

  it('sin potencia pico falla con INV_LOAD_UNKNOWN', () => {
    const np = designSystem({ ...backup, demand: BILLS }, CATALOG, P);
    expect(np.alternatives).toHaveLength(0);
    expect(np.rejected.some((x) => /potencia simultánea/.test(x.reason))).toBe(true);
  });

  it('sin consumo nocturno: batería de al menos 1 h de la potencia simultánea', () => {
    const day = designSystem({ ...backup, demand: { ...demand, nightFraction: 0 } }, CATALOG, P);
    for (const a of day.alternatives) expect(a.batteryBank!.usableKwh).toBeGreaterThanOrEqual(1.5 / a.inverter.efficiency - 1e-9);
  });

  it('el esquema no exige días de autonomía con respaldo de red', () => {
    expect(designSystemSafe(backup, CATALOG).ok).toBe(true);
    expect(designSystemSafe({ ...backup, gridBackup: undefined }, CATALOG).ok).toBe(false);
  });

  it('el aislado estricto no cambia', () => {
    expect(s.alternatives.every((a) => a.selfConsumedAnnualKwh === undefined)).toBe(true);
  });
});
