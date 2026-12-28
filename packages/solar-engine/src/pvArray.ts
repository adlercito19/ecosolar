import type { PvModule } from './types';

/** Potencia FV requerida [kWp] = energía / (HSP · PR). */
export function requiredPvKwp(energyKwhDay: number, hsp: number, pr: number): number {
  if (hsp <= 0 || pr <= 0) throw new RangeError('HSP y PR deben ser positivos');
  return energyKwhDay / (hsp * pr);
}

export function moduleCountFor(kwp: number, module: PvModule): number {
  return Math.max(1, Math.ceil((kwp * 1000) / module.pmaxW - 1e-9));
}

export function requiredAreaM2(modules: number, module: PvModule, areaFactor: number): number {
  return modules * module.areaM2 * areaFactor;
}

export function maxModulesByArea(areaM2: number, module: PvModule, areaFactor: number): number {
  return Math.floor(areaM2 / (module.areaM2 * areaFactor) + 1e-9);
}
