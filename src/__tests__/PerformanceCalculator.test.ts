import { describe, expect, it } from 'vitest';
import {
  GT_TUNING_TIERS,
  PARTS_BY_ID,
  getPartsByGtTier,
} from '../data/partsCatalog';
import { STARTER_CAR } from '../data/starterData';
import {
  classifyPerformanceRating,
  computeCarPerformance,
  computePartStatDiff,
  createTierMatchedRivalCar,
} from '../engine/PerformanceCalculator';

describe('PerformanceCalculator', () => {
  it('classifies performance ratings across D..R2 tiers', () => {
    expect(classifyPerformanceRating(120)).toBe('D');
    expect(classifyPerformanceRating(200)).toBe('C');
    expect(classifyPerformanceRating(350)).toBe('B');
    expect(classifyPerformanceRating(500)).toBe('A');
    expect(classifyPerformanceRating(650)).toBe('S');
    expect(classifyPerformanceRating(800)).toBe('R2');
  });

  it('increases power, boost, NOS and reduces weight when higher-tier parts are equipped', () => {
    const stockPerf = computeCarPerformance(STARTER_CAR);
    const tunedPerf = computeCarPerformance(STARTER_CAR, {
      engine: 'eng-stage3-stroker',
      turbo: 'turbo-drag-24psi',
      exhaust: 'exh-titanium-straight',
      tires: 'tire-dragslick',
      weight: 'weight-carbon-130',
      nos: 'nos-150-pro',
    });

    expect(tunedPerf.peakHorsepowerBg).toBeGreaterThan(stockPerf.peakHorsepowerBg);
    expect(tunedPerf.peakTorqueNm).toBeGreaterThan(stockPerf.peakTorqueNm);
    expect(tunedPerf.totalWeightKg).toBeLessThan(stockPerf.totalWeightKg);
    expect(tunedPerf.maxBoostPsi).toBe(24);
    expect(tunedPerf.nosBonusHp).toBe(150);
    expect(tunedPerf.tireGripMu).toBeGreaterThan(stockPerf.tireGripMu);
    expect(tunedPerf.performanceRating).toBeGreaterThan(stockPerf.performanceRating);
    expect(tunedPerf.visualUpgrades.hasCarbonHood).toBe(true);
    expect(tunedPerf.visualUpgrades.hasTitaniumExhaust).toBe(true);
  });

  it('computes accurate stat deltas for candidate parts', () => {
    const turbo = PARTS_BY_ID['turbo-twin-16psi'];
    const diff = computePartStatDiff(STARTER_CAR, turbo);

    expect(diff.bgDelta).toBeGreaterThan(0);
    expect(diff.torqueDelta).toBeGreaterThan(0);
    expect(diff.psiDelta).toBe(16);
    expect(diff.ratingDelta).toBeGreaterThan(0);

    const weightKit = PARTS_BY_ID['weight-strip-65'];
    const weightDiff = computePartStatDiff(STARTER_CAR, weightKit);
    expect(weightDiff.weightDeltaKg).toBe(-65);
  });

  it('generates a valid tier-matched AI rival car', () => {
    const playerPerf = computeCarPerformance(STARTER_CAR);
    const { rivalCar, rivalPerf } = createTierMatchedRivalCar(
      STARTER_CAR,
      playerPerf
    );

    expect(rivalCar.performanceClass).toBe(rivalPerf.performanceClass);
    expect(rivalPerf.performanceClass).toBe(playerPerf.performanceClass);
    expect(rivalCar.visual.paintColorId).not.toBe(STARTER_CAR.visual.paintColorId);
  });

  it('progressively increases peak BG and Nm across ECU software stages 0..3', () => {
    const stock = computeCarPerformance(STARTER_CAR);
    const stage0 = computeCarPerformance(STARTER_CAR, undefined, 0);
    const stage1 = computeCarPerformance(STARTER_CAR, undefined, 1);
    const stage2 = computeCarPerformance(STARTER_CAR, undefined, 2);
    const stage3 = computeCarPerformance(STARTER_CAR, undefined, 3);

    expect(stage0.peakHorsepowerBg).toBe(stock.peakHorsepowerBg);
    expect(stage0.peakTorqueNm).toBe(stock.peakTorqueNm);
    expect(stage1.peakHorsepowerBg).toBeGreaterThan(stage0.peakHorsepowerBg);
    expect(stage2.peakHorsepowerBg).toBeGreaterThan(stage1.peakHorsepowerBg);
    expect(stage3.peakHorsepowerBg).toBeGreaterThan(stage2.peakHorsepowerBg);
    expect(stage1.peakTorqueNm).toBeGreaterThan(stage0.peakTorqueNm);
    expect(stage2.peakTorqueNm).toBeGreaterThan(stage1.peakTorqueNm);
    expect(stage3.peakTorqueNm).toBeGreaterThan(stage2.peakTorqueNm);
  });

  it('populates all 6 GT7 tuning tiers and applies extended intake/ecu/transmission/brakes stats', () => {
    for (const tier of GT_TUNING_TIERS) {
      expect(getPartsByGtTier(tier.id).length).toBeGreaterThanOrEqual(6);
    }

    const basePerf = computeCarPerformance(STARTER_CAR);
    const gtBuild = computeCarPerformance(STARTER_CAR, {
      intake: 'intake-carbon-plenum',
      ecu: 'ecu-racing-full',
      catalytic: 'cat-racing',
      transmission: 'trans-pro-drag',
      drivetrain: 'drive-carbon-shaft',
      suspension: 'susp-full-custom',
      brakes: 'brake-carbon-ceramic',
    });

    expect(gtBuild.peakHorsepowerBg).toBeGreaterThan(basePerf.peakHorsepowerBg);
    expect(gtBuild.peakTorqueNm).toBeGreaterThan(basePerf.peakTorqueNm);
    expect(gtBuild.totalWeightKg).toBeLessThan(basePerf.totalWeightKg);
    expect(gtBuild.tireGripMu).toBeGreaterThan(basePerf.tireGripMu);
    expect(gtBuild.visualUpgrades.intercoolerSize).toBe('large');
    expect(gtBuild.effectiveShiftTimeMs).toBeLessThan(
      basePerf.effectiveShiftTimeMs ?? STARTER_CAR.gearbox.shiftTimeMs
    );
    expect(gtBuild.effectiveDrivetrainEfficiency).toBeGreaterThan(
      basePerf.effectiveDrivetrainEfficiency ?? STARTER_CAR.gearbox.drivetrainEfficiency
    );
  });
});
