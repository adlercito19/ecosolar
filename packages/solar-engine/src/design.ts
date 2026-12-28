/**
 * Orquestador: combina demanda, recurso solar y catálogo para proponer sistemas
 * completos (ON_GRID, OFF_GRID, HYBRID) con todas sus verificaciones.
 */
import { recommendedSystemVoltage, sizeBatteryBank, type BatteryBankResult } from './battery';
import { designControllerArray, type ControllerArrayResult } from './chargeController';
import { check, fmt, worstStatus } from './checks';
import {
  acCurrents,
  batteryCurrents,
  pvStringCurrents,
  sizeConductor,
  type ConductorResult,
} from './conductors';
import { computeDemand, type DemandResult } from './demand';
import { monthlyProductionKwh } from './financial';
import { checkAcVoltage, checkGridInverter, checkOffGridInverter, inverterAcVoltage } from './inverter';
import { computePr } from './losses';
import { ENGINE_VERSION, type EngineParams } from './params';
import {
  acBreaker,
  batteryFuse,
  dcProtectionSpec,
  residualCurrentDevice,
  STANDARD_BREAKERS_A,
  stringFuse,
  type DcProtectionSpec,
} from './protections';
import { maxModulesByArea, moduleCountFor, requiredAreaM2 } from './pvArray';
import { DAYS_IN_MONTH, summarizeSolar, type SolarSummary } from './solar';
import { bestStringConfig, moduleVoltages, type StringConfig } from './strings';
import type {
  Battery,
  Catalog,
  ChargeController,
  Check,
  CheckStatus,
  DemandInput,
  Inverter,
  PvModule,
  Site,
  SolarResource,
  SupplyType,
} from './types';

export interface DesignInput {
  systemType: 'ON_GRID' | 'OFF_GRID' | 'HYBRID';
  site: Site;
  resource: SolarResource;
  demand: DemandInput;
  /** Obligatorio en ON_GRID / HYBRID. */
  supply?: SupplyType;
  /** ON_GRID / HYBRID: fracción del consumo anual a cubrir (0..1). */
  coverage?: number;
  /**
   * ON_GRID / HYBRID: ¿se permite inyectar excedentes a la red? Por defecto NO (Perú: aún no hay
   * norma de generación distribuida). Sin inyección, un sistema de red sin baterías se dimensiona
   * con el consumo DIURNO (lo de noche no se puede aprovechar) y el inversor debe tener inyección cero.
   */
  gridExport?: 'NONE' | 'ALLOWED';
  /**
   * HYBRID: para qué es la batería. 'BACKUP' (por defecto): respaldo de cargas críticas por
   * `backupHours`. 'NIGHT': guardar el excedente del día para el consumo nocturno (híbrido a red
   * con inyección cero); la red cubre lo que la batería no alcanza, así que la potencia pico no
   * es obligatoria.
   */
  storageGoal?: 'BACKUP' | 'NIGHT';
  /**
   * OFF_GRID: la red es solo la entrada AC del inversor-cargador (carga la batería y hace
   * bypass cuando falta sol/batería); nunca trabaja en paralelo ni inyecta. Se dimensiona con
   * el rendimiento PROMEDIO anual y una batería para UNA noche (sin días de autonomía).
   */
  gridBackup?: boolean;
  /** OFF_GRID: días de autonomía. */
  autonomyDays?: number;
  /** HYBRID: horas de respaldo de las cargas críticas. */
  backupHours?: number;
  /** Temperatura mínima del ambiente de baterías [°C]; por defecto, la media del mes más frío. */
  batteryRoomMinTempC?: number;
  distances: {
    pvToInverterM: number;
    inverterToBoardM: number;
    batteryToInverterM?: number;
  };
}

export interface ProtectionSummary {
  stringFuseA?: number;
  dc: DcProtectionSpec;
  acBreakerA?: number;
  batteryFuseA?: number;
  /** Fusible en la salida de cada controlador de carga [A]. */
  controllerFuseA?: number;
  rcd: { sensitivityMa: number; type: 'A' | 'B' };
}

export interface Alternative {
  module: PvModule;
  inverter: Inverter;
  inverterQuantity: number;
  strings?: StringConfig;
  controllerArray?: ControllerArrayResult;
  batteryBank?: BatteryBankResult;
  totalModules: number;
  pvKwp: number;
  areaM2: number;
  acPowerW: number;
  dcAcRatio?: number;
  prMonthly: number[];
  productionMonthlyKwh: number[];
  productionAnnualKwh: number;
  /**
   * Sin inyección (red sin baterías, híbrido 'NIGHT', aislado con respaldo de red): energía FV
   * que llega a las cargas [kWh/año].
   */
  selfConsumedAnnualKwh?: number;
  /** Sin inyección: fracción de la producción que se pierde por recorte (0..1). */
  curtailedFraction?: number;
  conductors: ConductorResult[];
  protections: ProtectionSummary;
  estimatedEquipmentCost: number;
  /** false si algún equipo no tiene precio en el catálogo. */
  costComplete: boolean;
  status: CheckStatus;
  checks: Check[];
}

export interface Rejected {
  moduleId: string;
  inverterId: string;
  batteryId?: string;
  controllerId?: string;
  reason: string;
}

export interface DesignResult {
  engineVersion: string;
  systemType: DesignInput['systemType'];
  params: EngineParams;
  demand: DemandResult;
  solar: SolarSummary;
  alternatives: Alternative[];
  rejected: Rejected[];
  checks: Check[];
  status: CheckStatus;
}

// ───────────────────────────── utilidades ─────────────────────────────

function dedupe(checks: Check[]): Check[] {
  const seen = new Set<string>();
  return checks.filter((c) => {
    const key = `${c.code}|${c.message}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function firstFail(checks: Check[]): string {
  return checks.find((c) => c.status === 'fail')?.message ?? 'Configuración no válida';
}

function annualYieldPerKwp(hsp: readonly number[], pr: readonly number[]): number {
  return hsp.reduce((acc, h, i) => acc + h * pr[i]! * DAYS_IN_MONTH[i]!, 0);
}

/**
 * Mayor potencia FV [kWp] (hasta `upTo`) cuyo recorte anual, sin inyección, no supera `maxCurtailed`.
 * Cada mes se aprovecha min(producción, necesidad diaria × días); el recorte crece con la potencia.
 * `dayKwh` es la energía diaria que se puede aprovechar: el consumo diurno en red sin baterías,
 * el consumo total si una batería guarda el excedente para la noche.
 */
export function maxKwpForCurtailment(
  hsp: readonly number[],
  pr: readonly number[],
  dayKwh: number,
  maxCurtailed: number,
  upTo: number,
): number {
  const y = hsp.map((h, i) => h * pr[i]! * DAYS_IN_MONTH[i]!);
  const total = y.reduce((a, b) => a + b, 0);
  const curtail = (kwp: number) => {
    const useful = y.reduce((a, ym, i) => a + Math.min(kwp * ym, dayKwh * DAYS_IN_MONTH[i]!), 0);
    return 1 - useful / (kwp * total);
  };
  if (!(upTo > 0) || curtail(upTo) <= maxCurtailed) return upTo;
  let lo = 0;
  let hi = upTo;
  for (let k = 0; k < 50; k++) {
    const mid = (lo + hi) / 2;
    if (mid > 0 && curtail(mid) <= maxCurtailed) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** Energía aprovechable por mes = min(producción, necesidad diaria × días) [kWh/año]. */
function usableAnnualKwh(prodMonthly: readonly number[], dailyNeedKwh: number): number {
  return prodMonthly.reduce((a, p, m) => a + Math.min(p, dailyNeedKwh * DAYS_IN_MONTH[m]!), 0);
}

function worstDailyYieldPerKwp(hsp: readonly number[], pr: readonly number[]): number {
  return Math.min(...hsp.map((h, i) => h * pr[i]!));
}

function siteChecks(site: Site, resource: SolarResource): Check[] {
  const out: Check[] = [];
  if (site.altitudeM >= 3000 && resource.tMinRecordC > 0) {
    out.push(
      check(
        'SITE_TMIN_SUSPECT',
        'warn',
        `Mínima de diseño ${fmt(resource.tMinRecordC, 1)} °C a ${fmt(site.altitudeM, 0)} m: en sierra suele helar; revisa el dato (afecta el Voc en frío)`,
      ),
    );
  }
  const towardEquator = site.latitudeDeg < 0 ? 0 : 180;
  const diff = Math.abs((((site.azimuthDeg - towardEquator) % 360) + 540) % 360 - 180);
  if (diff > 90 && site.tiltDeg > 5) {
    out.push(
      check(
        'SITE_AZIMUTH',
        'warn',
        `Paneles orientados en contra del ecuador (azimut ${fmt(site.azimuthDeg, 0)}°): producción reducida`,
      ),
    );
  }
  if (site.tiltDeg < 10) {
    out.push(check('SITE_TILT', 'warn', `Inclinación ${fmt(site.tiltDeg, 0)}° < 10°: poca autolimpieza con lluvia`));
  }
  return out;
}

export interface ElectricalInput {
  module: PvModule;
  inverter: Inverter;
  modulesInSeries: number;
  /** Voc del string a la temperatura mínima del sitio [V]. */
  stringVocColdV: number;
  maxParallelPerInput: number;
  supply: SupplyType | undefined;
  distances: DesignInput['distances'];
  batteryVoltageV?: number;
  /** Potencia FV que puede cargar la batería por el cable principal [W]. */
  batteryChargePowerW?: number;
  controller?: { array: ControllerArrayResult; voltageV: number };
  params: EngineParams;
}

/**
 * Conductores y protecciones. Regla de coordinación en todos los circuitos:
 * I_diseño ≤ I_protección ≤ I_admisible del cable → el cable se dimensiona con la
 * corriente nominal de la protección elegida.
 */
export function designElectrical(e: ElectricalInput): {
  conductors: ConductorResult[];
  protections: ProtectionSummary;
  checks: Check[];
} {
  const { module, inverter, params } = e;
  const conductors: ConductorResult[] = [];
  const checks: Check[] = [];

  // ── Strings FV ──
  const sf = stringFuse(module, e.maxParallelPerInput);
  checks.push(...sf.checks);
  const sc = pvStringCurrents(module, 1);
  conductors.push(
    sizeConductor(
      {
        label: 'String FV → inversor/controlador',
        role: 'PV_STRING',
        kind: 'DC',
        designCurrentA: Math.max(sc.designA, sf.ratingA ?? 0),
        operatingCurrentA: sc.operatingA,
        lengthM: e.distances.pvToInverterM,
        voltageV: e.modulesInSeries * module.vmpV,
        maxDropFraction: params.maxDrop.dc,
      },
      params,
    ),
  );

  // ── Salida AC ──
  const vac = inverterAcVoltage(inverter, e.supply);
  const ac = acCurrents(inverter.acRatedPowerW, vac, inverter.phases);
  const breakerRating = STANDARD_BREAKERS_A.find((x) => x >= ac.designA - 1e-9) ?? ac.designA;
  const acCable = sizeConductor(
    {
      label: 'Inversor → tablero',
      role: 'AC_OUTPUT',
      kind: inverter.phases === 1 ? 'AC1' : 'AC3',
      designCurrentA: breakerRating,
      operatingCurrentA: ac.operatingA,
      lengthM: e.distances.inverterToBoardM,
      voltageV: vac,
      maxDropFraction: params.maxDrop.ac,
    },
    params,
  );
  conductors.push(acCable);
  const breaker = acBreaker(ac.designA, acCable.ampacityA);
  checks.push(...breaker.checks);

  // ── Batería ──
  let batteryFuseA: number | undefined;
  if (e.batteryVoltageV !== undefined) {
    const vb = e.batteryVoltageV;
    const discharge = batteryCurrents(inverter.acRatedPowerW, vb, inverter.efficiency, params);
    const chargeA = ((e.batteryChargePowerW ?? 0) * 1.25) / vb;
    const designA = Math.max(discharge.designA, chargeA);
    const bf = batteryFuse(designA);
    batteryFuseA = bf.ratingA;
    checks.push(...bf.checks);
    if (e.distances.batteryToInverterM === undefined) {
      checks.push(
        check('BAT_DISTANCE_DEFAULT', 'warn', 'Distancia batería–inversor no indicada: se asumen 2 m'),
      );
    }
    conductors.push(
      sizeConductor(
        {
          label: 'Batería → inversor',
          role: 'BATTERY',
          kind: 'DC',
          designCurrentA: bf.ratingA ?? designA,
          operatingCurrentA: Math.max(discharge.operatingA, chargeA / 1.25),
          lengthM: e.distances.batteryToInverterM ?? 2,
          voltageV: vb,
          maxDropFraction: params.maxDrop.battery,
        },
        params,
      ),
    );
  }

  // ── Controlador → batería ──
  let controllerFuseA: number | undefined;
  if (e.controller) {
    const vb = e.controller.voltageV;
    const i = e.controller.array.dcPowerW / e.controller.array.quantity / vb;
    const iOut = Math.min(1.25 * i, e.controller.array.controller.maxOutputCurrentA * 1.25);
    const cf = batteryFuse(iOut);
    controllerFuseA = cf.ratingA;
    checks.push(...cf.checks.map((c) => ({ ...c, code: 'PROT_CC_FUSE', message: c.message.replace('batería', 'salida del controlador') })));
    conductors.push(
      sizeConductor(
        {
          label: 'Controlador → batería',
          role: 'CONTROLLER_BATTERY',
          kind: 'DC',
          designCurrentA: cf.ratingA ?? iOut,
          operatingCurrentA: i,
          lengthM: e.distances.batteryToInverterM ?? 2,
          voltageV: vb,
          maxDropFraction: params.maxDrop.battery,
        },
        params,
      ),
    );
  }

  const rcd = residualCurrentDevice(inverter);
  checks.push(...rcd.checks);

  return {
    conductors,
    checks: [...conductors.flatMap((c) => c.checks), ...checks],
    protections: {
      stringFuseA: sf.ratingA,
      dc: dcProtectionSpec(e.stringVocColdV, module, e.maxParallelPerInput),
      acBreakerA: breaker.ratingA,
      batteryFuseA,
      controllerFuseA,
      rcd: { sensitivityMa: rcd.sensitivityMa, type: rcd.type },
    },
  };
}

function cost(items: Array<{ unitCost?: number; qty: number }>): { total: number; complete: boolean } {
  let total = 0;
  let complete = true;
  for (const it of items) {
    if (it.qty === 0) continue;
    if (it.unitCost === undefined) complete = false;
    else total += it.unitCost * it.qty;
  }
  return { total, complete };
}

// ───────────────────────────── ON_GRID / HYBRID ─────────────────────────────

/** Horas de noche con las que se estima la potencia media nocturna. */
const NIGHT_HOURS = 12;
/** Pico / media del consumo nocturno residencial (estimación cuando no hay potencia pico). */
const NIGHT_PEAK_TO_AVERAGE = 3;

/**
 * Banco de baterías del híbrido para la NOCHE (storageGoal 'NIGHT'): energía útil =
 * max(consumo nocturno × cobertura / η_inversor, respaldo de cargas críticas si se pidieron
 * horas de respaldo). Sin potencia pico no se rechaza: la red cubre lo que la batería no alcanza,
 * pero el respaldo ante cortes queda sin verificar (aviso).
 */
function nightBattery(
  input: DesignInput,
  demand: DemandResult,
  inverter: Inverter,
  battery: Battery,
  dcPowerW: number,
  coverage: number,
  params: EngineParams,
): { bank: BatteryBankResult; vsys: number; checks: Check[] } {
  const checks: Check[] = [];
  const useCritical = demand.criticalPowerW > 0;
  const backupW = useCritical ? demand.criticalPowerW : demand.simultaneousPowerW;
  const backupSurgeW = useCritical ? demand.criticalSurgePowerW : demand.surgePowerW;
  const vsys = inverter.batteryVoltageV ?? 48;
  const nightKwh = (demand.designNightKwh * coverage) / inverter.efficiency;
  const backupKwh =
    input.backupHours !== undefined && backupW !== undefined ? ((backupW / 1000) * input.backupHours) / inverter.efficiency : 0;
  let dischargeW: number;
  if (backupW === undefined) {
    checks.push(
      check('HYB_BACKUP_UNVERIFIED', 'warn', 'Sin potencia pico: el respaldo ante cortes de luz no está verificado'),
    );
    // Potencia de descarga estimada: media nocturna × factor de pico, sin pasar la del inversor.
    const avgNightW = (demand.designNightKwh * 1000) / NIGHT_HOURS;
    dischargeW = Math.min(inverter.acRatedPowerW, avgNightW * NIGHT_PEAK_TO_AVERAGE) / inverter.efficiency;
  } else {
    checks.push(...checkOffGridInverter(inverter, backupW, backupSurgeW, input.site.altitudeM, params).checks);
    dischargeW = backupW / inverter.efficiency;
  }
  const required = Math.max(nightKwh, backupKwh);
  checks.push(
    check(
      'HYB_NIGHT_STORAGE',
      'ok',
      `Batería para la noche: ${fmt(required, 2)} kWh útiles (consumo nocturno ${fmt(demand.designNightKwh * coverage, 2)} kWh/día` +
        (backupKwh > nightKwh ? `; manda el respaldo de ${fmt(input.backupHours!, 1)} h` : '') +
        ')',
    ),
  );
  const bank = sizeBatteryBank({
    battery,
    systemVoltageV: vsys,
    requiredUsableKwh: Math.max(required, 1e-3),
    minTempC: input.batteryRoomMinTempC ?? Math.min(...input.resource.tAvgC),
    maxDischargePowerW: dischargeW,
    surgeDischargePowerW: backupW !== undefined && backupSurgeW !== undefined ? backupSurgeW / inverter.efficiency : undefined,
    maxChargePowerW: inverter.maxChargeCurrentA !== undefined ? Math.min(dcPowerW, inverter.maxChargeCurrentA * vsys) : dcPowerW,
    params,
  });
  checks.push(...bank.checks);
  return { bank, vsys, checks };
}

function designGridTied(
  input: DesignInput,
  params: EngineParams,
  demand: DemandResult,
  solar: SolarSummary,
  catalog: Catalog,
  hybrid: boolean,
  out: { alternatives: Alternative[]; rejected: Rejected[] },
): void {
  const supply = input.supply!;
  const coverage = input.coverage ?? 1;
  const exportAllowed = input.gridExport === 'ALLOWED';
  // Sin inyección y sin baterías solo se aprovecha lo que se consume mientras hay sol.
  const dayOnly = !hybrid && !exportAllowed;
  // Híbrido para la noche: la batería guarda el excedente del día → se aprovecha el consumo total.
  const nightGoal = hybrid && input.storageGoal === 'NIGHT';
  // Sin inyección hay recorte cuando la producción supera lo aprovechable: se limita la potencia.
  const capCurtailment = !exportAllowed && (dayOnly || nightGoal);
  const dailyNeedKwh = dayOnly ? demand.designDayKwh : demand.designDailyKwh;
  const annualNeedKwh = dailyNeedKwh * 365 * coverage;
  const tMin = input.resource.tMinRecordC;
  const tCellMax = Math.max(...input.resource.tMaxC) + params.cellTempRiseOverAmbientC;
  const inverters = catalog.inverters.filter((i) => i.type === (hybrid ? 'HYBRID' : 'ON_GRID'));
  const batteries: Array<Battery | undefined> = hybrid ? catalog.batteries : [undefined];

  for (const module of catalog.modules) {
    for (const inverter of inverters) {
      const pr = computePr({
        module,
        site: input.site,
        tAvgC: input.resource.tAvgC,
        tMaxC: input.resource.tMaxC,
        params,
        inverterEfficiency: inverter.efficiency,
        includeAcWiring: true,
      });
      const kwp = annualNeedKwh / annualYieldPerKwp(solar.hspMonthly, pr.monthly);
      let target = moduleCountFor(kwp, module);
      const areaChecks: Check[] = [];
      if (capCurtailment) {
        // Sin inyección: en los meses de más sol la producción supera lo aprovechable (consumo diurno,
        // o el total si hay batería para la noche) y se recorta.
        // Se limita la potencia para que el recorte anual no pase de maxCurtailedFraction.
        // Se evalúa con la potencia ya redondeada a módulos enteros (redondear hacia arriba aumenta el recorte).
        const rounded = (target * module.pmaxW) / 1000;
        const cap = maxKwpForCurtailment(solar.hspMonthly, pr.monthly, dailyNeedKwh * coverage, params.maxCurtailedFraction, rounded);
        if (cap < rounded - 1e-9) {
          target = Math.max(1, Math.floor((cap * 1000) / module.pmaxW + 1e-9));
          areaChecks.push(
            check(
              'GRID_NO_EXPORT_CAP',
              'ok',
              `Potencia limitada a ${fmt(cap, 2)} kWp para no recortar más del ${fmt(params.maxCurtailedFraction * 100, 0)} % ` +
                'en los meses de más sol (sin inyección no conviene más)',
            ),
          );
        }
      }
      let maxByArea = Number.POSITIVE_INFINITY;
      if (input.site.availableAreaM2 !== undefined) {
        maxByArea = maxModulesByArea(input.site.availableAreaM2, module, params.areaFactor);
        if (maxByArea === 0) {
          out.rejected.push({ moduleId: module.id, inverterId: inverter.id, reason: 'El área disponible no admite ni un módulo' });
          continue;
        }
        if (target > maxByArea) {
          areaChecks.push(
            check(
              'AREA_LIMIT',
              'warn',
              `El área disponible limita a ${maxByArea} módulos (se requerían ${target}); cobertura menor a la solicitada`,
            ),
          );
          target = maxByArea;
        }
      }

      const maxQty = hybrid ? 1 : params.maxInvertersPerDesign;
      let reason = 'Sin configuración de strings compatible con este inversor';
      let done = false;

      for (let qty = 1; qty <= maxQty && !done; qty++) {
        // Busca la mayor configuración que no exceda el área.
        let perInv = Math.ceil(target / qty);
        let cfg: StringConfig | undefined;
        while (perInv > 0) {
          cfg = bestStringConfig(module, inverter, perInv, tMin, tCellMax, params.mpptIscSafetyFactor);
          if (!cfg || cfg.totalModules * qty <= maxByArea) break;
          perInv -= 1;
          cfg = undefined;
        }
        if (!cfg) continue;

        const totalModules = cfg.totalModules * qty;
        const dcPowerW = totalModules * module.pmaxW;
        const grid = checkGridInverter(inverter, qty, dcPowerW, supply, input.site.altitudeM, params, exportAllowed);
        const baseChecks = [...areaChecks, ...cfg.checks, ...grid.checks];
        if (worstStatus(baseChecks) === 'fail') {
          reason = firstFail(baseChecks);
          continue;
        }
        done = true;

        for (const battery of batteries) {
          const checks = [...baseChecks];
          let bank: BatteryBankResult | undefined;
          let vsys: number | undefined;
          if (battery && nightGoal) {
            const night = nightBattery(input, demand, inverter, battery, dcPowerW, coverage, params);
            checks.push(...night.checks);
            bank = night.bank;
            vsys = night.vsys;
          } else if (battery) {
            const useCritical = demand.criticalPowerW > 0;
            const backupW = useCritical ? demand.criticalPowerW : demand.simultaneousPowerW;
            const backupSurgeW = useCritical ? demand.criticalSurgePowerW : demand.surgePowerW;
            if (backupW === undefined) {
              checks.push(
                check('HYB_BACKUP_LOAD', 'fail', 'Definir cargas críticas o potencia pico para dimensionar el respaldo'),
              );
            } else {
              const off = checkOffGridInverter(inverter, backupW, backupSurgeW, input.site.altitudeM, params);
              checks.push(...off.checks);
              vsys = inverter.batteryVoltageV ?? 48;
              if (input.backupHours === undefined) {
                checks.push(check('HYB_BACKUP_DEFAULT', 'warn', 'Horas de respaldo no indicadas: se asumen 4 h'));
              }
              const hours = input.backupHours ?? 4;
              bank = sizeBatteryBank({
                battery,
                systemVoltageV: vsys,
                requiredUsableKwh: ((backupW / 1000) * hours) / inverter.efficiency,
                minTempC: input.batteryRoomMinTempC ?? Math.min(...input.resource.tAvgC),
                maxDischargePowerW: backupW / inverter.efficiency,
                surgeDischargePowerW: backupSurgeW !== undefined ? backupSurgeW / inverter.efficiency : undefined,
                maxChargePowerW: inverter.maxChargeCurrentA !== undefined ? Math.min(dcPowerW, inverter.maxChargeCurrentA * vsys) : dcPowerW,
                params,
              });
              checks.push(...bank.checks);
            }
          }
          if (worstStatus(checks) === 'fail') {
            out.rejected.push({
              moduleId: module.id,
              inverterId: inverter.id,
              batteryId: battery?.id,
              reason: firstFail(checks),
            });
            continue;
          }

          const maxParallel = Math.max(...cfg.stringsPerMppt);
          const elec = designElectrical({
            module,
            inverter,
            modulesInSeries: cfg.modulesInSeries,
            stringVocColdV: cfg.modulesInSeries * cfg.voltages.vocColdV,
            maxParallelPerInput: maxParallel,
            supply,
            distances: input.distances,
            batteryVoltageV: vsys,
            batteryChargePowerW:
              vsys !== undefined && inverter.maxChargeCurrentA !== undefined
                ? Math.min(dcPowerW, inverter.maxChargeCurrentA * vsys)
                : vsys !== undefined
                  ? dcPowerW
                  : undefined,
            params,
          });
          const kwpReal = dcPowerW / 1000;
          const prod = monthlyProductionKwh(kwpReal, solar.hspMonthly, pr.monthly);
          const prodAnnual = prod.reduce((a, b) => a + b, 0);
          let selfConsumed: number | undefined;
          let curtailed: number | undefined;
          const exportChecks: Check[] = [];
          if (nightGoal && !exportAllowed) {
            // Con batería para la noche: cada mes se aprovecha como máximo el consumo TOTAL de ese mes.
            selfConsumed = usableAnnualKwh(prod, demand.designDailyKwh);
            curtailed = prodAnnual > 0 ? 1 - selfConsumed / prodAnnual : 0;
            exportChecks.push(
              check(
                'HYB_NIGHT_NO_EXPORT',
                curtailed > params.maxCurtailedFraction ? 'warn' : 'ok',
                `Híbrido sin inyección: el excedente del día carga la batería para la noche; se aprovechan ${fmt(selfConsumed, 0)} kWh/año ` +
                  `de ${fmt(demand.designDailyKwh * 365, 0)} consumidos y se recorta ~${fmt(curtailed * 100, 0)} %`,
                { value: curtailed, limit: params.maxCurtailedFraction, unit: '' },
              ),
            );
          } else if (dayOnly) {
            // Lo aprovechable cada mes: la producción, como máximo el consumo diurno de ese mes.
            selfConsumed = usableAnnualKwh(prod, demand.designDayKwh);
            curtailed = prodAnnual > 0 ? 1 - selfConsumed / prodAnnual : 0;
            exportChecks.push(
              check(
                'GRID_NO_EXPORT',
                curtailed > params.maxCurtailedFraction ? 'warn' : 'ok',
                `Sin inyección a la red: dimensionado con el consumo diurno (${fmt(demand.designDayKwh, 1)} kWh/día de ${fmt(demand.designDailyKwh, 1)}); ` +
                  `se aprovechan ${fmt(selfConsumed, 0)} kWh/año y el inversor recorta ~${fmt(curtailed * 100, 0)} %` +
                  (curtailed > params.maxCurtailedFraction ? ' (excedente alto: revisar consumo diurno o reducir paneles)' : ''),
                { value: curtailed, limit: params.maxCurtailedFraction, unit: '' },
              ),
            );
          }
          const allChecks = dedupe([...checks, ...elec.checks, ...exportChecks]);
          if (worstStatus(allChecks) === 'fail') {
            out.rejected.push({
              moduleId: module.id,
              inverterId: inverter.id,
              batteryId: battery?.id,
              reason: firstFail(allChecks),
            });
            continue;
          }
          const c = cost([
            { unitCost: module.unitCost, qty: totalModules },
            { unitCost: inverter.unitCost, qty },
            { unitCost: battery?.unitCost, qty: bank?.totalUnits ?? 0 },
          ]);
          out.alternatives.push({
            module,
            inverter,
            inverterQuantity: qty,
            strings: cfg,
            batteryBank: bank,
            totalModules,
            pvKwp: kwpReal,
            areaM2: requiredAreaM2(totalModules, module, params.areaFactor),
            acPowerW: grid.acPowerW,
            dcAcRatio: grid.dcAcRatio,
            prMonthly: pr.monthly,
            productionMonthlyKwh: prod,
            productionAnnualKwh: prodAnnual,
            selfConsumedAnnualKwh: selfConsumed,
            curtailedFraction: curtailed,
            conductors: elec.conductors,
            protections: elec.protections,
            estimatedEquipmentCost: c.total,
            costComplete: c.complete,
            status: worstStatus(allChecks),
            checks: allChecks,
          });
        }
      }
      if (!done) out.rejected.push({ moduleId: module.id, inverterId: inverter.id, reason });
    }
  }
}

// ───────────────────────────── OFF_GRID ─────────────────────────────

function designOffGrid(
  input: DesignInput,
  params: EngineParams,
  demand: DemandResult,
  solar: SolarSummary,
  catalog: Catalog,
  out: { alternatives: Alternative[]; rejected: Rejected[] },
): void {
  const tMin = input.resource.tMinRecordC;
  const tCellMax = Math.max(...input.resource.tMaxC) + params.cellTempRiseOverAmbientC;
  // Respaldo de red: el inversor-cargador toma la red como entrada AC (carga y bypass), sin paralelo.
  const gridBackup = input.gridBackup === true;
  const autonomy = input.autonomyDays ?? 1;
  const defaultsChecks: Check[] = gridBackup
    ? [
        check(
          'OFF_GRID_BACKUP',
          'ok',
          'Red como respaldo del inversor-cargador (entrada AC/bypass, sin conexión en paralelo ni inyección): ' +
            'FV con el rendimiento promedio anual y batería para una noche',
        ),
      ]
    : input.autonomyDays === undefined
      ? [check('OFF_AUTONOMY_DEFAULT', 'warn', 'Días de autonomía no indicados: se asume 1 día')]
      : [];
  const batteryMinTemp = input.batteryRoomMinTempC ?? Math.min(...input.resource.tAvgC);
  // Con respaldo de red solo inversores-cargadores aislados (un híbrido de red ya es la opción con inyección cero).
  const inverters = catalog.inverters.filter((i) => (gridBackup ? i.type === 'OFF_GRID' : i.type === 'OFF_GRID' || i.type === 'HYBRID'));

  for (const module of catalog.modules) {
    for (const inverter of inverters) {
      if (gridBackup && inverter.maxChargeCurrentA === undefined) {
        out.rejected.push({
          moduleId: module.id,
          inverterId: inverter.id,
          reason: `${inverter.model}: sin cargador/entrada de red declarada (falta la corriente máxima de carga en la ficha)`,
        });
        continue;
      }
      const vsys = inverter.batteryVoltageV ?? recommendedSystemVoltage(demand.simultaneousPowerW ?? 0);
      const invCheck = checkOffGridInverter(
        inverter,
        demand.simultaneousPowerW,
        demand.surgePowerW,
        input.site.altitudeM,
        params,
      );
      invCheck.checks.push(...checkAcVoltage(inverter, undefined));
      if (worstStatus(invCheck.checks) === 'fail') {
        out.rejected.push({ moduleId: module.id, inverterId: inverter.id, reason: firstFail(invCheck.checks) });
        continue;
      }

      for (const battery of catalog.batteries) {
        const etaBat = battery.roundTripEfficiency ?? params.batteryEfficiency[battery.chemistry];
        const eDcBus = demand.designDcKwh + demand.designAcKwh / inverter.efficiency;
        const nightFrac = demand.designDailyKwh > 0 ? demand.designNightKwh / demand.designDailyKwh : 0;
        const eEff = eDcBus * (1 - nightFrac) + (eDcBus * nightFrac) / etaBat;

        // Rutas de carga FV: MPPT integrado en el inversor, o controladores externos.
        const paths: Array<{ controller?: ChargeController; efficiency: number }> =
          inverter.mppts.length > 0
            ? [{ efficiency: params.losses.mpptEfficiency }]
            : catalog.chargeControllers
                .filter((cc) => cc.batteryVoltagesV.includes(vsys))
                .map((cc) => ({ controller: cc, efficiency: cc.efficiency }));

        if (paths.length === 0) {
          out.rejected.push({
            moduleId: module.id,
            inverterId: inverter.id,
            batteryId: battery.id,
            reason: `Inversor sin entrada FV y sin controlador de carga de ${vsys} V en el catálogo`,
          });
          continue;
        }

        for (const path of paths) {
          const prFor = (eff: number) =>
            computePr({
              module,
              site: input.site,
              tAvgC: input.resource.tAvgC,
              tMaxC: input.resource.tMaxC,
              params,
              mpptEfficiency: eff,
              includeAcWiring: false,
            });
          const checks: Check[] = [...defaultsChecks, ...invCheck.checks];
          // Aislado estricto: el peor mes debe cubrir la demanda. Con respaldo de red: el promedio anual
          // (en los meses de poco sol la red completa), limitado por recorte y por área.
          const targetFor = (prm: readonly number[]): number => {
            if (!gridBackup) return moduleCountFor(eEff / worstDailyYieldPerKwp(solar.hspMonthly, prm), module);
            let t = moduleCountFor(eEff / (annualYieldPerKwp(solar.hspMonthly, prm) / 365), module);
            const rounded = (t * module.pmaxW) / 1000;
            const cap = maxKwpForCurtailment(solar.hspMonthly, prm, eEff, params.maxCurtailedFraction, rounded);
            if (cap < rounded - 1e-9) t = Math.max(1, Math.floor((cap * 1000) / module.pmaxW + 1e-9));
            // Con MPPT integrado, lo que pase de la corriente de carga del inversor no se aprovecha:
            // no se cotizan paneles de más (la red completa).
            if (!path.controller && inverter.maxChargeCurrentA !== undefined) {
              const maxByCharger = Math.max(1, Math.floor((inverter.maxChargeCurrentA * vsys) / module.pmaxW + 1e-9));
              if (t > maxByCharger) {
                checks.push(
                  check(
                    'INV_CHARGE_CAP',
                    'warn',
                    `El cargador FV del inversor (${fmt(inverter.maxChargeCurrentA)} A a ${fmt(vsys)} V) limita a ${maxByCharger} módulos ` +
                      `(se requerían ${t}); la red completa lo que falte`,
                  ),
                );
                t = maxByCharger;
              }
            }
            if (input.site.availableAreaM2 !== undefined) {
              const maxByArea = maxModulesByArea(input.site.availableAreaM2, module, params.areaFactor);
              if (maxByArea > 0 && t > maxByArea) {
                checks.push(
                  check(
                    'AREA_LIMIT',
                    'warn',
                    `El área disponible limita a ${maxByArea} módulos (se requerían ${t}); la red completa lo que falte`,
                  ),
                );
                t = maxByArea;
              }
            }
            return t;
          };
          let pr = prFor(path.efficiency);
          let target = targetFor(pr.monthly);
          let cfg: StringConfig | undefined;
          let arr: ControllerArrayResult | undefined;

          if (path.controller) {
            arr = designControllerArray(module, path.controller, vsys, target, tMin, tCellMax, params.mpptIscSafetyFactor);
            if (arr && arr.pvUtilization < path.efficiency - 1e-9) {
              // PWM: el voltaje excedente se pierde → recalcular con el aprovechamiento real.
              pr = prFor(arr.pvUtilization);
              target = targetFor(pr.monthly);
              arr = designControllerArray(module, path.controller, vsys, target, tMin, tCellMax, params.mpptIscSafetyFactor);
            }
            if (!arr) {
              out.rejected.push({
                moduleId: module.id,
                inverterId: inverter.id,
                batteryId: battery.id,
                controllerId: path.controller.id,
                reason: 'Controlador incompatible con el módulo o capacidad insuficiente',
              });
              continue;
            }
            checks.push(...arr.checks);
          } else {
            cfg = bestStringConfig(module, inverter, target, tMin, tCellMax, params.mpptIscSafetyFactor);
            if (!cfg) {
              out.rejected.push({
                moduleId: module.id,
                inverterId: inverter.id,
                batteryId: battery.id,
                reason: 'Sin configuración de strings compatible con el MPPT del inversor',
              });
              continue;
            }
            checks.push(...cfg.checks);
          }

          const totalModules = cfg?.totalModules ?? arr!.totalModules;
          const dcPowerW = totalModules * module.pmaxW;

          if (input.site.availableAreaM2 !== undefined) {
            const need = requiredAreaM2(totalModules, module, params.areaFactor);
            if (need > input.site.availableAreaM2 + 1e-9) {
              checks.push(
                check(
                  'AREA_LIMIT',
                  'fail',
                  gridBackup
                    ? `Se necesitan ${fmt(need, 1)} m² y hay ${fmt(input.site.availableAreaM2, 1)} m²: ni la configuración mínima de strings entra en el área`
                    : `Se necesitan ${fmt(need, 1)} m² y hay ${fmt(input.site.availableAreaM2, 1)} m²: un sistema aislado no puede reducir su generación`,
                ),
              );
            }
          }
          // Energía que realmente llega a la batería: con MPPT integrado, el cargador del
          // inversor limita la potencia FV aprovechable.
          let usablePvW = dcPowerW;
          if (cfg) {
            if (inverter.maxChargeCurrentA === undefined) {
              checks.push(
                check(
                  'INV_CHARGE_UNKNOWN',
                  'warn',
                  `${inverter.model}: la ficha no indica la corriente máxima de carga FV; verificar que admita ${fmt(dcPowerW / vsys, 1)} A`,
                ),
              );
            } else {
              usablePvW = Math.min(dcPowerW, inverter.maxChargeCurrentA * vsys);
              if (usablePvW < dcPowerW) {
                checks.push(
                  check(
                    'INV_CHARGE_CURRENT',
                    'warn',
                    `Corriente de carga FV ${fmt(dcPowerW / vsys, 1)} A > ${fmt(inverter.maxChargeCurrentA)} A del inversor: se aprovechan ${fmt(usablePvW / 1000, 2)} kWp`,
                  ),
                );
              }
            }
          }
          const worstDayKwh = (usablePvW / 1000) * worstDailyYieldPerKwp(solar.hspMonthly, pr.monthly);
          if (worstDayKwh < eEff * (1 - 1e-6)) {
            checks.push(
              check(
                'OFF_ENERGY_BALANCE',
                gridBackup ? 'warn' : 'fail',
                gridBackup
                  ? `En el peor mes la red completa ${fmt(eEff - worstDayKwh)} kWh/día (llegan ${fmt(worstDayKwh)} de ${fmt(eEff)} kWh/día a la batería)`
                  : `En el peor mes llegan ${fmt(worstDayKwh)} kWh/día a la batería y se necesitan ${fmt(eEff)} kWh/día`,
                { value: worstDayKwh, limit: eEff, unit: 'kWh/día' },
              ),
            );
          }

          // Respaldo de red: batería para UNA noche (la parte nocturna del consumo); si no hay consumo
          // nocturno, al menos 1 h de la potencia simultánea. Aislado: días de autonomía.
          const requiredUsableKwh = gridBackup
            ? nightFrac > 0
              ? eDcBus * nightFrac
              : (demand.simultaneousPowerW ?? inverter.acRatedPowerW) / 1000 / inverter.efficiency
            : eDcBus * autonomy;
          const bank = sizeBatteryBank({
            battery,
            systemVoltageV: vsys,
            requiredUsableKwh,
            minTempC: batteryMinTemp,
            maxDischargePowerW: (demand.simultaneousPowerW ?? inverter.acRatedPowerW) / inverter.efficiency,
            surgeDischargePowerW: demand.surgePowerW !== undefined ? demand.surgePowerW / inverter.efficiency : undefined,
            maxChargePowerW: usablePvW,
            params,
          });
          checks.push(...bank.checks);

          if (worstStatus(checks) === 'fail') {
            out.rejected.push({
              moduleId: module.id,
              inverterId: inverter.id,
              batteryId: battery.id,
              controllerId: path.controller?.id,
              reason: firstFail(checks),
            });
            continue;
          }

          const ns = cfg?.modulesInSeries ?? arr!.modulesInSeries;
          const elec = designElectrical({
            module,
            inverter,
            modulesInSeries: ns,
            stringVocColdV: ns * moduleVoltages(module, tMin, tCellMax).vocColdV,
            maxParallelPerInput: cfg ? Math.max(...cfg.stringsPerMppt) : arr!.stringsPerController,
            supply: undefined,
            distances: input.distances,
            batteryVoltageV: vsys,
            batteryChargePowerW: cfg ? usablePvW : undefined,
            controller: arr ? { array: arr, voltageV: vsys } : undefined,
            params,
          });
          const allChecks = dedupe([...checks, ...elec.checks]);
          if (worstStatus(allChecks) === 'fail') {
            out.rejected.push({
              moduleId: module.id,
              inverterId: inverter.id,
              batteryId: battery.id,
              controllerId: path.controller?.id,
              reason: firstFail(allChecks),
            });
            continue;
          }
          const kwpReal = dcPowerW / 1000;
          const prod = monthlyProductionKwh(usablePvW / 1000, solar.hspMonthly, pr.monthly);
          const prodAnnual = prod.reduce((a, b) => a + b, 0);
          let selfConsumed: number | undefined;
          let curtailed: number | undefined;
          if (gridBackup) {
            // Sin inyección: con la batería llena, el excedente de los meses de sol se pierde.
            // Lo aprovechable (lado DC) se pasa a energía entregada a las cargas con eEff → consumo.
            const usableDc = usableAnnualKwh(prod, eEff);
            curtailed = prodAnnual > 0 ? 1 - usableDc / prodAnnual : 0;
            selfConsumed = eEff > 0 ? (usableDc * demand.designDailyKwh) / eEff : 0;
            const ck = check(
              'OFF_GRID_BACKUP_USE',
              curtailed > params.maxCurtailedFraction ? 'warn' : 'ok',
              `Sin inyección: llegan a las cargas ~${fmt(selfConsumed, 0)} kWh/año de ${fmt(demand.designDailyKwh * 365, 0)} consumidos; ` +
                `se pierde ~${fmt(curtailed * 100, 0)} % de la producción con la batería llena`,
              { value: curtailed, limit: params.maxCurtailedFraction, unit: '' },
            );
            allChecks.push(ck);
          }
          const c = cost([
            { unitCost: module.unitCost, qty: totalModules },
            { unitCost: inverter.unitCost, qty: 1 },
            { unitCost: battery.unitCost, qty: bank.totalUnits },
            { unitCost: arr?.controller.unitCost, qty: arr?.quantity ?? 0 },
          ]);

          out.alternatives.push({
            module,
            inverter,
            inverterQuantity: 1,
            strings: cfg,
            controllerArray: arr,
            batteryBank: bank,
            totalModules,
            pvKwp: kwpReal,
            areaM2: requiredAreaM2(totalModules, module, params.areaFactor),
            acPowerW: invCheck.continuousPowerW,
            prMonthly: pr.monthly,
            productionMonthlyKwh: prod,
            productionAnnualKwh: prodAnnual,
            selfConsumedAnnualKwh: selfConsumed,
            curtailedFraction: curtailed,
            conductors: elec.conductors,
            protections: elec.protections,
            estimatedEquipmentCost: c.total,
            costComplete: c.complete,
            status: worstStatus(allChecks),
            checks: allChecks,
          });
        }
      }
    }
  }
}

// ───────────────────────────── punto de entrada ─────────────────────────────

/**
 * Dimensiona un sistema con los equipos del catálogo y devuelve alternativas ordenadas
 * por costo estimado. Función pura: no accede a red ni a base de datos.
 * Para validar datos externos usar `designSystemSafe` (schemas.ts).
 */
export function designSystem(input: DesignInput, catalog: Catalog, params: EngineParams): DesignResult {
  const demand = computeDemand(input.demand, params);
  const solar = summarizeSolar(input.site, input.resource, params.albedo);
  const checks: Check[] = [...demand.checks, ...siteChecks(input.site, input.resource)];
  if (input.systemType !== 'ON_GRID' && input.batteryRoomMinTempC === undefined) {
    checks.push(
      check(
        'BAT_ROOM_TEMP_DEFAULT',
        'warn',
        `Temperatura mínima del cuarto de baterías no indicada: se usa la media del mes más frío (${fmt(Math.min(...input.resource.tAvgC), 1)} °C)`,
      ),
    );
  }
  const out = { alternatives: [] as Alternative[], rejected: [] as Rejected[] };

  if ((input.systemType === 'ON_GRID' || input.systemType === 'HYBRID') && !input.supply) {
    checks.push(check('INPUT_SUPPLY', 'fail', 'Indicar el tipo de suministro eléctrico'));
  } else if (worstStatus(demand.checks) !== 'fail') {
    if (input.systemType === 'OFF_GRID') designOffGrid(input, params, demand, solar, catalog, out);
    else designGridTied(input, params, demand, solar, catalog, input.systemType === 'HYBRID', out);
  }

  const warnCount = (a: Alternative) => a.checks.filter((c) => c.status === 'warn').length;
  out.alternatives.sort(
    (a, b) =>
      Number(b.costComplete) - Number(a.costComplete) ||
      a.estimatedEquipmentCost - b.estimatedEquipmentCost ||
      warnCount(a) - warnCount(b),
  );
  const alternatives = out.alternatives.slice(0, params.maxAlternatives).map((a) =>
    a.module.datasheetToConfirm
      ? {
          ...a,
          status: a.status === 'fail' ? a.status : ('warn' as const),
          checks: [
            ...a.checks,
            check('MODULE_DATASHEET_TO_CONFIRM', 'warn', `Ficha del panel ${a.module.model} por confirmar con la placa: ${a.module.datasheetToConfirm}`),
          ],
        }
      : a,
  );

  if (alternatives.length === 0 && worstStatus(checks) !== 'fail') {
    checks.push(
      check(
        'NO_ALTERNATIVES',
        'fail',
        'Ninguna combinación de equipos del catálogo cumple todas las verificaciones (ver lista de descartes)',
      ),
    );
  }

  return {
    engineVersion: ENGINE_VERSION,
    systemType: input.systemType,
    params,
    demand,
    solar,
    alternatives,
    rejected: out.rejected,
    checks,
    status: worstStatus(checks),
  };
}
