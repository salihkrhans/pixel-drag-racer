import { getEcuTuneSpec } from '../data/ecuTunes';
import { PARTS_BY_ID, STOCK_EQUIPPED_PART_IDS } from '../data/partsCatalog';
import { conditionPctToEfficiency } from '../data/usedPartsMarket';
import type {
  Car,
  ComputedCarPerformance,
  EcuTuneStage,
  EngineSpec,
  EquippedPartIds,
  PaintColorId,
  PerformanceClass,
  ShopPart,
  TorqueCurvePoint,
  WheelStyleId,
} from '../types/game';

export const BASE_TIRE_MU = 0.76;
export const BASE_IDEAL_TEMP_MIN_C = 85;
export const BASE_IDEAL_TEMP_MAX_C = 105;

/**
 * Converts torque (Nm) at a given RPM into Metric Horsepower (BG / PS).
 * Formula: Power (kW) = Torque (Nm) * RPM / 9549.3; 1 kW = 1.35962 BG -> / 7023.5
 */
export function torqueToBg(torqueNm: number, rpm: number): number {
  return (torqueNm * rpm) / 7023.5;
}

export function classifyPerformanceRating(rating: number): PerformanceClass {
  if (rating >= 800) return 'R2';
  if (rating >= 650) return 'S';
  if (rating >= 500) return 'A';
  if (rating >= 350) return 'B';
  if (rating >= 200) return 'C';
  return 'D';
}

export function getClassBadgeTheme(perfClass: PerformanceClass): {
  bgClass: string;
  textClass: string;
  borderClass: string;
} {
  switch (perfClass) {
    case 'R2':
      return {
        bgClass: 'bg-fuchsia-500',
        textClass: 'text-fuchsia-200',
        borderClass: 'border-fuchsia-400',
      };
    case 'S':
      return {
        bgClass: 'bg-rose-500',
        textClass: 'text-rose-200',
        borderClass: 'border-rose-400',
      };
    case 'A':
      return {
        bgClass: 'bg-orange-500',
        textClass: 'text-orange-200',
        borderClass: 'border-orange-400',
      };
    case 'B':
      return {
        bgClass: 'bg-sky-400',
        textClass: 'text-sky-200',
        borderClass: 'border-sky-400',
      };
    case 'C':
      return {
        bgClass: 'bg-emerald-400',
        textClass: 'text-emerald-200',
        borderClass: 'border-emerald-400',
      };
    default:
      return {
        bgClass: 'bg-amber-400',
        textClass: 'text-amber-200',
        borderClass: 'border-amber-400',
      };
  }
}

export function getTierRaceRewards(perfClass: PerformanceClass): {
  winCash: number;
  lossCash: number;
} {
  switch (perfClass) {
    case 'R2':
      return { winCash: 3500, lossCash: 600 };
    case 'S':
      return { winCash: 2600, lossCash: 450 };
    case 'A':
      return { winCash: 1900, lossCash: 320 };
    case 'B':
      return { winCash: 1300, lossCash: 225 };
    case 'C':
      return { winCash: 800, lossCash: 140 };
    default:
      return { winCash: 450, lossCash: 75 };
  }
}

/**
 * Computes effective torque curve, peak BG/Nm, weight, grip, turbo PSI, NOS,
 * visual upgrade cues, and dynamic Class Rating (D 120 up to R2 800+) from a car's equipped parts.
 */
export function computeCarPerformance(
  car: Car,
  overridePartIds?: Partial<EquippedPartIds>,
  overrideEcuTuneStage?: EcuTuneStage,
  overridePartConditions?: Record<string, number>
): ComputedCarPerformance {
  const partIds: EquippedPartIds = {
    ...STOCK_EQUIPPED_PART_IDS,
    ...car.equippedPartIds,
    ...overridePartIds,
  };
  const mergedConditions: Record<string, number> = {
    ...(car.partConditions ?? {}),
    ...(overridePartConditions ?? {}),
  };
  const effOf = (part: ShopPart): number =>
    part.price <= 0 ? 1 : conditionPctToEfficiency(mergedConditions[part.id]);

  const ecuStage: EcuTuneStage = overrideEcuTuneStage ?? car.ecuTuneStage ?? 0;
  const ecuSpec = getEcuTuneSpec(ecuStage);

  const equippedParts: ShopPart[] = Object.values(partIds)
    .map((id) => PARTS_BY_ID[id])
    .filter((p): p is ShopPart => Boolean(p));

  const enginePart = PARTS_BY_ID[partIds.engine] ?? PARTS_BY_ID['eng-stock'];
  const turboPart = PARTS_BY_ID[partIds.turbo] ?? PARTS_BY_ID['turbo-none'];
  const exhaustPart = PARTS_BY_ID[partIds.exhaust] ?? PARTS_BY_ID['exh-stock'];
  const weightPart = PARTS_BY_ID[partIds.weight] ?? PARTS_BY_ID['weight-stock'];
  const nosPart = PARTS_BY_ID[partIds.nos] ?? PARTS_BY_ID['nos-none'];
  const intakePart =
    PARTS_BY_ID[partIds.intake ?? STOCK_EQUIPPED_PART_IDS.intake] ??
    PARTS_BY_ID['intake-stock'];
  const ecuPart =
    PARTS_BY_ID[partIds.ecu ?? STOCK_EQUIPPED_PART_IDS.ecu] ??
    PARTS_BY_ID['ecu-stock'];
  const catPart =
    PARTS_BY_ID[partIds.catalytic ?? STOCK_EQUIPPED_PART_IDS.catalytic] ??
    PARTS_BY_ID['cat-stock'];
  const transPart =
    PARTS_BY_ID[partIds.transmission ?? STOCK_EQUIPPED_PART_IDS.transmission] ??
    PARTS_BY_ID['trans-stock'];
  const drivePart =
    PARTS_BY_ID[partIds.drivetrain ?? STOCK_EQUIPPED_PART_IDS.drivetrain] ??
    PARTS_BY_ID['drive-stock'];
  const suspPart =
    PARTS_BY_ID[partIds.suspension ?? STOCK_EQUIPPED_PART_IDS.suspension] ??
    PARTS_BY_ID['susp-stock'];
  const brakePart =
    PARTS_BY_ID[partIds.brakes ?? STOCK_EQUIPPED_PART_IDS.brakes] ??
    PARTS_BY_ID['brake-stock'];

  let redlineDeltaRpm = 0;
  let weightDeltaKg = 0;
  let tireGripBonus = 0;
  let idealTempMinDeltaC = 0;
  let idealTempMaxDeltaC = 0;
  let backfireBonus = 0;
  let shiftTimeDeltaMs = 0;
  let drivetrainEffBonus = 0;

  for (const part of equippedParts) {
    const eff = effOf(part);
    redlineDeltaRpm += Math.round(part.redlineDeltaRpm * eff);
    weightDeltaKg += part.weightDeltaKg;
    tireGripBonus += part.tireGripBonus * eff;
    idealTempMinDeltaC += part.idealTempMinDeltaC;
    idealTempMaxDeltaC += part.idealTempMaxDeltaC;
    backfireBonus += part.backfireBonus * eff;
    shiftTimeDeltaMs += Math.round((part.shiftTimeDeltaMs ?? 0) * eff);
    drivetrainEffBonus += (part.drivetrainEffBonus ?? 0) * eff;
  }

  const auxParts = [intakePart, ecuPart, catPart, transPart, drivePart, suspPart, brakePart];
  let auxTorqueGainPct = 0;
  let auxHighRpmGainPct = 0;
  for (const p of auxParts) {
    const eff = effOf(p);
    auxTorqueGainPct += p.torqueGainPct * eff;
    auxHighRpmGainPct += p.highRpmGainPct * eff;
  }

  const baseEngine = car.engine;
  const newRedlineRpm = baseEngine.redlineRpm + redlineDeltaRpm;
  const newMaxRpm = baseEngine.maxRpm + redlineDeltaRpm;
  const rpmScale = newRedlineRpm / baseEngine.redlineRpm;

  // Build effective torque curve cleanly across the new RPM range
  const effectiveCurve: TorqueCurvePoint[] = baseEngine.torqueCurve.map((pt) => {
    const scaledRpm =
      pt.rpm <= baseEngine.idleRpm
        ? pt.rpm
        : Math.round((pt.rpm * rpmScale) / 50) * 50;

    // High-RPM breathing factor ramps smoothly from 4500 RPM to redline
    const highRpmFactor = Math.max(
      0,
      Math.min(1, (scaledRpm - 4500) / Math.max(1000, newRedlineRpm - 4500))
    );

    // Turbo spool factor ramps from 2800 RPM to 5200 RPM
    const turboSpoolFactor = Math.max(
      0.18,
      Math.min(1, (scaledRpm - 2400) / 2600)
    );

    // Combine multiplicative gains from engine, turbo, exhaust, auxiliary GT7 mods, and ECU software
    const engineEff = effOf(enginePart);
    const turboEff = effOf(turboPart);
    const exhaustEff = effOf(exhaustPart);
    const engineMult =
      1 +
      (enginePart.torqueGainPct + enginePart.highRpmGainPct * highRpmFactor) *
        engineEff;
    const turboMult =
      1 +
      (turboPart.torqueGainPct + turboPart.highRpmGainPct * highRpmFactor) *
        turboSpoolFactor *
        turboEff;
    const exhaustMult =
      1 +
      (exhaustPart.torqueGainPct + exhaustPart.highRpmGainPct * highRpmFactor) *
        exhaustEff;
    const auxMult = 1 + auxTorqueGainPct + auxHighRpmGainPct * highRpmFactor;
    const ecuMult =
      1 + ecuSpec.powerGainPct + ecuSpec.highRpmBonusPct * highRpmFactor;

    const torqueNm = Math.round(
      pt.torqueNm * engineMult * turboMult * exhaustMult * auxMult * ecuMult
    );
    return { rpm: scaledRpm, torqueNm };
  });

  // Ensure exact peak horsepower & torque readouts from dense curve sampling
  let peakTorqueNm = 0;
  let peakTorqueRpm = baseEngine.idleRpm;
  let peakBg = 0;
  let peakBgRpm = baseEngine.idleRpm;

  for (let i = 0; i < effectiveCurve.length; i++) {
    const pt = effectiveCurve[i];
    if (pt.torqueNm > peakTorqueNm) {
      peakTorqueNm = pt.torqueNm;
      peakTorqueRpm = pt.rpm;
    }
    const bg = torqueToBg(pt.torqueNm, pt.rpm);
    if (bg > peakBg) {
      peakBg = bg;
      peakBgRpm = pt.rpm;
    }
  }

  // Calibrate exact stock readout to match starter 185 BG cleanly
  const isAllStock =
    enginePart.tierIndex === 0 &&
    turboPart.tierIndex === 0 &&
    exhaustPart.tierIndex === 0 &&
    auxParts.every((p) => p.tierIndex === 0) &&
    ecuStage === 0;
  const peakHorsepowerBg = isAllStock ? baseEngine.peakHorsepower : Math.round(peakBg);

  const totalWeightKg = Math.max(720, Math.round(car.weightKg + weightDeltaKg));
  const maxBoostPsi =
    turboPart.maxBoostPsi > 0
      ? Math.max(1, Math.round(turboPart.maxBoostPsi * effOf(turboPart)))
      : 0;
  const tireGripMu = BASE_TIRE_MU + tireGripBonus;
  const idealTireTempMinC = BASE_IDEAL_TEMP_MIN_C + idealTempMinDeltaC;
  const idealTireTempMaxC = BASE_IDEAL_TEMP_MAX_C + idealTempMaxDeltaC;
  const nosBonusHp =
    nosPart.nosBonusHp > 0
      ? Math.round(nosPart.nosBonusHp * effOf(nosPart))
      : 0;
  const nosDurationSec = nosPart.nosDurationSec;
  const effectiveShiftTimeMs = Math.max(
    55,
    Math.round(car.gearbox.shiftTimeMs + shiftTimeDeltaMs)
  );
  const effectiveDrivetrainEfficiency = Math.min(
    0.96,
    Number((car.gearbox.drivetrainEfficiency + drivetrainEffBonus).toFixed(3))
  );

  // Dynamic Performance Index calibrated so stock starter = D 120,
  // and full Ultimate/Extreme builds reach high R2 / X ratings
  const basePowerToWeight = 185 / 1065; // ~0.1737 BG/kg
  const currentPowerToWeight = (peakHorsepowerBg + nosBonusHp * 0.45) / totalWeightKg;
  const powerWeightScore = (currentPowerToWeight / basePowerToWeight - 1) * 205;
  const gripScore = tireGripBonus * 175;
  const nosScore = nosBonusHp * 0.42;
  const drivetrainScore = drivetrainEffBonus * 320 + Math.max(0, -shiftTimeDeltaMs) * 0.25;

  const rawRating = Math.round(
    120 + powerWeightScore + gripScore + nosScore + drivetrainScore
  );
  const performanceRating = Math.max(100, rawRating);
  const performanceClass = classifyPerformanceRating(performanceRating);

  const effectiveEngine: EngineSpec = {
    ...baseEngine,
    aspiration: maxBoostPsi > 0 ? 'Turbo' : 'NA',
    redlineRpm: newRedlineRpm,
    maxRpm: newMaxRpm,
    peakHorsepower: peakHorsepowerBg,
    peakTorqueNm,
    torqueCurve: effectiveCurve,
  };

  const exhaustLevel = Math.min(2, Math.max(0, exhaustPart.tierIndex)) as 0 | 1 | 2;
  const turboIc = turboPart.visualCues?.intercoolerSize;
  const intakeIc = intakePart.visualCues?.intercoolerSize;
  const intercoolerSize: 'none' | 'medium' | 'large' =
    turboIc === 'large' || intakeIc === 'large'
      ? 'large'
      : turboIc === 'medium' || intakeIc === 'medium'
        ? 'medium'
        : 'none';
  const visualUpgrades: ComputedCarPerformance['visualUpgrades'] = {
    intercoolerSize,
    exhaustLevel,
    hasTitaniumExhaust: Boolean(exhaustPart.visualCues?.titaniumExhaust),
    hasCarbonHood: Boolean(weightPart.visualCues?.carbonHood),
    hasCarbonWing:
      Boolean(weightPart.visualCues?.carbonWing) || car.visual.carbonWingEnabled,
  };

  return {
    effectiveEngine,
    totalWeightKg,
    maxBoostPsi,
    tireGripMu,
    idealTireTempMinC,
    idealTireTempMaxC,
    backfireBonus,
    nosBonusHp,
    nosDurationSec,
    peakHorsepowerBg,
    peakHorsepowerRpm: peakBgRpm,
    peakTorqueNm,
    peakTorqueRpm,
    performanceRating,
    performanceClass,
    visualUpgrades,
    effectiveShiftTimeMs,
    effectiveDrivetrainEfficiency,
  };
}

export interface PartStatDiff {
  bgDelta: number;
  torqueDelta: number;
  weightDeltaKg: number;
  gripDelta: number;
  psiDelta: number;
  nosHpDelta: number;
  redlineDelta: number;
  shiftMsDelta: number;
  ratingDelta: number;
}

export function computePartStatDiff(
  car: Car,
  candidate: ShopPart,
  candidateConditionPct?: number
): PartStatDiff {
  const current = computeCarPerformance(car);
  const overrideCond =
    candidateConditionPct !== undefined
      ? { [candidate.id]: candidateConditionPct }
      : candidate.price > 0
        ? { [candidate.id]: 100 }
        : undefined;
  const next = computeCarPerformance(
    car,
    { [candidate.category]: candidate.id },
    undefined,
    overrideCond
  );

  return {
    bgDelta: next.peakHorsepowerBg - current.peakHorsepowerBg,
    torqueDelta: next.peakTorqueNm - current.peakTorqueNm,
    weightDeltaKg: next.totalWeightKg - current.totalWeightKg,
    gripDelta: Number((next.tireGripMu - current.tireGripMu).toFixed(2)),
    psiDelta: next.maxBoostPsi - current.maxBoostPsi,
    nosHpDelta: next.nosBonusHp - current.nosBonusHp,
    redlineDelta:
      next.effectiveEngine.redlineRpm - current.effectiveEngine.redlineRpm,
    shiftMsDelta:
      (next.effectiveShiftTimeMs ?? car.gearbox.shiftTimeMs) -
      (current.effectiveShiftTimeMs ?? car.gearbox.shiftTimeMs),
    ratingDelta: next.performanceRating - current.performanceRating,
  };
}

/**
 * Generates a fair, physics-driven AI Rival matched to the player's current class tier (D -> R2).
 * Uses real parts from the catalog so races stay competitive without rubber-banding.
 */
export function createTierMatchedRivalCar(
  playerCar: Car,
  playerPerf: ComputedCarPerformance
): { rivalCar: Car; rivalPerf: ComputedCarPerformance } {
  const rivalPaintPool: PaintColorId[] = [
    'bayside-blue',
    'milano-red',
    'midnight-purple',
    'sunburst-yellow',
    'gunmetal-grey',
    'championship-white',
  ].filter((c) => c !== playerCar.visual.paintColorId) as PaintColorId[];

  const rivalWheelPool: WheelStyleId[] = ['bbs-mesh', 'deep-5spoke', 'te37-6spoke'];
  const tierNames: Record<PerformanceClass, string> = {
    F: '1991 Sokak Coupe',
    E: '1992 Gece Coupe',
    D: '1993 Wangan Coupe',
    C: '1995 Touge Spec-C',
    B: '1997 Kanjō Turbo-B',
    A: '1998 Otoyol GT-A',
    S: '1999 Şampiyon Drag-S',
    R2: '2000 Pro-Mod Canavar',
    X: '2000 Pro-Mod Canavar',
  };

  // Pick rival equipped parts matching the player's tier cleanly
  const cls = playerPerf.performanceClass;
  const pickTierParts = (): {
    parts: EquippedPartIds;
    baseWeight: number;
    paintIdx: number;
    wheelIdx: number;
  } => {
    switch (cls) {
      case 'C':
        return {
          parts: {
            engine: 'eng-stage1-cam',
            turbo: 'turbo-street-8psi',
            exhaust: 'exh-stock',
            tires: 'tire-semislick',
            weight: 'weight-stock',
            nos: 'nos-none',
          },
          baseWeight: 1095,
          paintIdx: 0,
          wheelIdx: 0,
        };
      case 'B':
        return {
          parts: {
            engine: 'eng-stage2-forged',
            turbo: 'turbo-street-8psi',
            exhaust: 'exh-sport-ss',
            tires: 'tire-semislick',
            weight: 'weight-strip-65',
            nos: 'nos-none',
          },
          baseWeight: 1090,
          paintIdx: 1,
          wheelIdx: 1,
        };
      case 'A':
        return {
          parts: {
            engine: 'eng-stage2-forged',
            turbo: 'turbo-twin-16psi',
            exhaust: 'exh-sport-ss',
            tires: 'tire-semislick',
            weight: 'weight-strip-65',
            nos: 'nos-none',
          },
          baseWeight: 1085,
          paintIdx: 2,
          wheelIdx: 2,
        };
      case 'S':
        return {
          parts: {
            engine: 'eng-stage2-forged',
            turbo: 'turbo-twin-16psi',
            exhaust: 'exh-titanium-straight',
            tires: 'tire-dragslick',
            weight: 'weight-strip-65',
            nos: 'nos-50-dry',
          },
          baseWeight: 1080,
          paintIdx: 3,
          wheelIdx: 1,
        };
      case 'R2':
      case 'X':
        return {
          parts: {
            engine: 'eng-stage3-stroker',
            turbo: 'turbo-drag-24psi',
            exhaust: 'exh-titanium-straight',
            tires: 'tire-dragslick',
            weight: 'weight-carbon-130',
            nos: 'nos-100-wet',
          },
          baseWeight: 1075,
          paintIdx: 4,
          wheelIdx: 2,
        };
      default:
        return {
          parts: { ...STOCK_EQUIPPED_PART_IDS },
          baseWeight: 1095,
          paintIdx: 0,
          wheelIdx: 0,
        };
    }
  };

  const preset = pickTierParts();
  const baseRival: Car = {
    id: `rival-${cls.toLowerCase()}`,
    name: tierNames[cls],
    year: 1994,
    chassisCode: `R-${cls}13`,
    bodyStyle:
      cls === 'R2' || cls === 'S'
        ? 'skyline-gtr'
        : cls === 'A' || cls === 'B'
          ? 'supra-rz'
          : 'silvia-s14',
    drivetrain: 'RWD',
    weightKg: preset.baseWeight,
    dragCoefficient: 0.32,
    frontalAreaM2: 1.94,
    wheelRadiusM: 0.305,
    performanceClass: cls,
    performanceRating: playerPerf.performanceRating,
    engine: {
      id: 'eng-rival-base',
      name: '1.8L DOHC Sıralı 4',
      code: 'W18-DE',
      displacementCc: 1798,
      aspiration: 'NA',
      idleRpm: 900,
      redlineRpm: 8000,
      maxRpm: 8400,
      peakHorsepower: 178,
      peakTorqueNm: 173,
      torqueCurve: [
        { rpm: 1000, torqueNm: 110 },
        { rpm: 2000, torqueNm: 126 },
        { rpm: 3000, torqueNm: 140 },
        { rpm: 4000, torqueNm: 152 },
        { rpm: 5000, torqueNm: 162 },
        { rpm: 5800, torqueNm: 169 },
        { rpm: 6500, torqueNm: 173 },
        { rpm: 7100, torqueNm: 169 },
        { rpm: 7600, torqueNm: 161 },
        { rpm: 8000, torqueNm: 150 },
        { rpm: 8400, torqueNm: 132 },
      ],
    },
    gearbox: {
      id: 'gb-rival-6spd',
      name: '6 İleri Spor Şanzıman',
      gearRatios: [3.18, 2.08, 1.44, 1.09, 0.85, 0.70],
      finalDrive: cls === 'S' || cls === 'R2' ? 3.75 : cls === 'A' ? 3.95 : 4.3,
      shiftTimeMs: cls === 'S' || cls === 'R2' ? 135 : 160,
      drivetrainEfficiency: 0.87,
    },
    equippedPartIds: preset.parts,
    ownedPartIds: Object.values(preset.parts),
    visual: {
      paintColorId: rivalPaintPool[preset.paintIdx % rivalPaintPool.length],
      wheelStyleId: rivalWheelPool[preset.wheelIdx % rivalWheelPool.length],
      rideHeightPx: cls === 'D' ? -1 : -2,
      caliperColor: '#eab308',
      headlightsOn: true,
      carbonWingEnabled: cls === 'A' || cls === 'S' || cls === 'R2',
    },
  };

  const rivalPerf = computeCarPerformance(baseRival);
  baseRival.performanceClass = rivalPerf.performanceClass;
  baseRival.performanceRating = rivalPerf.performanceRating;

  return { rivalCar: baseRival, rivalPerf };
}
