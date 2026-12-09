import { describe, expect, it } from 'vitest';
import {
  computeHighwayHandlingParams,
  computeLookAheadAnchorX,
  computeSlipstreamFactor,
  evaluateTrafficInteraction,
  getLaneTierSpeedRangeKmh,
  getVehicleVisualLengthM,
  spawnTrafficCar,
  stepTrafficVehicles,
  TRAFFIC_POOL_BY_LANE,
  triggerHighBeamYield,
} from '../engine/HighwayPhysics';
import { CAR_BLUEPRINTS } from '../graphics/carBlueprints';

describe('HighwayPhysics', () => {
  it('defines curated realistic lane tiers with valid blueprint models', () => {
    expect(TRAFFIC_POOL_BY_LANE[0].length).toBeGreaterThanOrEqual(4);
    expect(TRAFFIC_POOL_BY_LANE[1].length).toBeGreaterThanOrEqual(4);
    expect(TRAFFIC_POOL_BY_LANE[2].length).toBeGreaterThanOrEqual(3);

    for (const lane of [0, 1, 2] as const) {
      for (const preset of TRAFFIC_POOL_BY_LANE[lane]) {
        expect(CAR_BLUEPRINTS[preset.bodyStyle]).toBeDefined();
      }
    }

    const [fastMin, fastMax] = getLaneTierSpeedRangeKmh(0);
    const [midMin, midMax] = getLaneTierSpeedRangeKmh(1);
    const [slowMin, slowMax] = getLaneTierSpeedRangeKmh(2);

    expect(fastMin).toBeGreaterThanOrEqual(145);
    expect(fastMax).toBeLessThanOrEqual(190);
    expect(midMin).toBeGreaterThanOrEqual(110);
    expect(midMax).toBeLessThanOrEqual(145);
    expect(slowMin).toBeGreaterThanOrEqual(80);
    expect(slowMax).toBeLessThanOrEqual(110);
  });

  it('scales lateral handling by speed, tire grip, and suspension tier', () => {
    const cityStock = computeHighwayHandlingParams(100, 0.76, 'susp-stock');
    const highSpeedStock = computeHighwayHandlingParams(300, 0.76, 'susp-stock');
    const highSpeedBuilt = computeHighwayHandlingParams(300, 1.18, 'susp-full-custom');

    // Agile at 100 km/h, heavier/planted at 300+ km/h
    expect(cityStock.lateralAccel).toBeGreaterThan(highSpeedStock.lateralAccel);
    expect(highSpeedStock.lateralDamping).toBeGreaterThan(cityStock.lateralDamping);

    // Performance tires + custom suspension improve lateral responsiveness and stability
    expect(highSpeedBuilt.lateralAccel).toBeGreaterThan(highSpeedStock.lateralAccel);
    expect(highSpeedBuilt.lateralDamping).toBeGreaterThan(highSpeedStock.lateralDamping);
  });

  it('calculates slipstream drafting behind same-lane traffic above 100 km/h', () => {
    const leadCar = spawnTrafficCar(1, 100, [], () => 0.1, 1)!;
    leadCar.distanceM = 112; // 12m ahead in lane 1

    const drafting = computeSlipstreamFactor(100, 1.0, 165, [leadCar]);
    expect(drafting.factor).toBeGreaterThan(0.5);
    expect(drafting.aeroDragMultiplier).toBeLessThan(0.8);
    expect(drafting.extraAccelMs2).toBeGreaterThan(0);

    // Adjacent lane or too slow -> zero slipstream
    const otherLane = computeSlipstreamFactor(100, 0.0, 165, [leadCar]);
    const tooSlow = computeSlipstreamFactor(100, 1.0, 85, [leadCar]);
    expect(otherLane.factor).toBe(0);
    expect(otherLane.aeroDragMultiplier).toBe(1);
    expect(tooSlow.factor).toBe(0);
  });

  it('brakes smoothly for slower vehicles ahead and supports 1.5-2.0s signaled lane changes', () => {
    const slowLead = spawnTrafficCar(1, 0, [], () => 0.1, 1)!;
    slowLead.distanceM = 90;
    slowLead.speedMs = 95 / 3.6;
    slowLead.cruiseSpeedMs = 95 / 3.6;
    slowLead.laneChangeCooldownSec = 99;

    const follower = spawnTrafficCar(2, 0, [], () => 0.5, 1)!;
    follower.distanceM = 72; // 18m behind slower lead in lane 1
    follower.speedMs = 140 / 3.6;
    follower.cruiseSpeedMs = 140 / 3.6;
    follower.laneChangeCooldownSec = 0;

    // Step simulation cleanly with deterministic RNG
    stepTrafficVehicles([slowLead, follower], 0, 2.0, 0.1, () => 0.2);

    expect(follower.isBraking).toBe(true);
    expect(follower.pendingTargetLane).not.toBeNull();
    expect(follower.turnSignal).not.toBeNull();
    // Pre-announces blinker between ~1.4s and 2.0s before moving over
    expect(follower.signalTimerSec).toBeGreaterThanOrEqual(1.4);
    expect(follower.signalTimerSec).toBeLessThanOrEqual(2.0);
  });

  it('makes slower traffic ahead signal right and yield on high-beam flash', () => {
    const cruiser = spawnTrafficCar(10, 50, [], () => 0.2, 0)!;
    cruiser.distanceM = 74; // 24m ahead in fast lane 0

    const yielded = triggerHighBeamYield([cruiser], 50, 0.05);
    expect(yielded).not.toBeNull();
    expect(cruiser.yieldTriggered).toBe(true);
    expect(cruiser.turnSignal).toBe('right');
    expect(cruiser.pendingTargetLane).toBe(1);

    // Step past the ~0.72s reaction delay so it glides smoothly into lane 1
    for (let i = 0; i < 20; i++) {
      stepTrafficVehicles([cruiser], 50, 0.05, 0.1, () => 0.5);
    }
    expect(cruiser.lane).toBe(1);
    expect(cruiser.visualLane).toBeGreaterThan(0.4);
  });

  it('uses per-model visual lengths for tight bumper collision & near-miss detection and shifts camera left with speed', () => {
    const fiorino = spawnTrafficCar(20, 100, [], () => 0.0, 2)!;
    const fiorinoLen = getVehicleVisualLengthM('fiat-fiorino', 2);
    const supraLen = getVehicleVisualLengthM('supra-rz', 2);
    expect(supraLen).toBeGreaterThan(fiorinoLen);

    // Touching bumpers in the same lane -> collision
    fiorino.distanceM = 102;
    const hit = evaluateTrafficInteraction('supra-rz', 100, 2.0, 55, fiorino);
    expect(hit.collided).toBe(true);

    // Just threaded past in adjacent lane at high speed -> clean near-miss
    fiorino.distanceM = 96.5;
    const pass = evaluateTrafficInteraction('supra-rz', 100, 1.1, 55, fiorino);
    expect(pass.collided).toBe(false);
    expect(pass.nearMiss).toBe(true);
    expect(pass.closingSpeedKmh).toBeGreaterThan(80);

    // Dynamic look-ahead shifts player car left as speed climbs from 150 -> 310 km/h
    const anchorSlow = computeLookAheadAnchorX(110);
    const anchorFast = computeLookAheadAnchorX(310);
    expect(anchorFast).toBeLessThan(anchorSlow);
  });
});
