import { describe, expect, it } from 'vitest';
import { STARTER_CAR } from '../data/starterData';
import {
  AMBIENT_TIRE_TEMP_C,
  computeTireGripFactor,
  createInitialVehicleState,
  interpolateEngineTorque,
  QUARTER_MILE_METERS,
  shiftVehicleGear,
  stepVehiclePhysics,
} from '../engine/DragPhysicsEngine';
import { computeCarPerformance } from '../engine/PerformanceCalculator';

describe('DragPhysicsEngine', () => {
  it('interpolates and clamps engine torque across RPM band', () => {
    const engine = STARTER_CAR.engine;
    const first = engine.torqueCurve[0];
    const last = engine.torqueCurve[engine.torqueCurve.length - 1];

    expect(interpolateEngineTorque(engine, first.rpm - 500)).toBe(first.torqueNm);
    expect(interpolateEngineTorque(engine, last.rpm + 500)).toBe(last.torqueNm);

    const p0 = engine.torqueCurve[2];
    const p1 = engine.torqueCurve[3];
    const midRpm = (p0.rpm + p1.rpm) * 0.5;
    expect(interpolateEngineTorque(engine, midRpm)).toBeCloseTo(
      (p0.torqueNm + p1.torqueNm) * 0.5,
      5
    );
  });

  it('computes cold, ideal window peak, and overheated tire grip factors', () => {
    const cold = computeTireGripFactor(AMBIENT_TIRE_TEMP_C, 85, 105);
    const idealMid = computeTireGripFactor(95, 85, 105);
    const hot = computeTireGripFactor(135, 85, 105);

    expect(cold).toBeCloseTo(0.6, 5);
    expect(idealMid).toBeCloseTo(1.04, 5);
    expect(hot).toBeCloseTo(0.78, 5);
    expect(idealMid).toBeGreaterThan(cold);
    expect(idealMid).toBeGreaterThan(hot);
  });

  it('enforces gear bounds, applies shift delay, and triggers high-RPM backfire', () => {
    const perf = computeCarPerformance(STARTER_CAR);
    const state = createInitialVehicleState(STARTER_CAR, perf, undefined, 0);

    expect(shiftVehicleGear(STARTER_CAR, state, -1, perf)).toBe(false);
    expect(state.gear).toBe(0);

    expect(shiftVehicleGear(STARTER_CAR, state, 1, perf)).toBe(true);
    expect(state.gear).toBe(1);
    expect(state.shiftTimerSec).toBe(0);

    state.rpm = perf.effectiveEngine.redlineRpm * 0.9;
    expect(shiftVehicleGear(STARTER_CAR, state, 1, perf)).toBe(true);
    expect(state.gear).toBe(2);
    expect(state.shiftTimerSec).toBeGreaterThan(0);
    expect(state.backfireTimerSec).toBeGreaterThan(0);

    state.gear = STARTER_CAR.gearbox.gearRatios.length;
    expect(shiftVehicleGear(STARTER_CAR, state, 1, perf)).toBe(false);
  });

  it('heats tires in burnout while stationary and completes a quarter-mile run', () => {
    const perf = computeCarPerformance(STARTER_CAR);
    const state = createInitialVehicleState(STARTER_CAR, perf);
    state.gear = 1;

    for (let i = 0; i < 60; i++) {
      stepVehiclePhysics(
        STARTER_CAR,
        state,
        { throttle: 1, brake: 1 },
        1 / 60,
        { phase: 'burnout', allowForwardMotion: false, raceElapsedFromGreenSec: 0 },
        perf
      );
    }
    expect(state.distanceM).toBe(0);
    expect(state.tireTempC).toBeGreaterThan(AMBIENT_TIRE_TEMP_C + 5);

    let elapsedSec = 0;
    const dt = 1 / 60;
    for (let step = 0; step < 60 * 25 && !state.finished; step++) {
      elapsedSec += dt;
      if (state.rpm >= perf.effectiveEngine.redlineRpm - 250 && state.gear < 6) {
        shiftVehicleGear(STARTER_CAR, state, 1, perf);
      }
      stepVehiclePhysics(
        STARTER_CAR,
        state,
        { throttle: 1, brake: 0 },
        dt,
        {
          phase: 'racing',
          allowForwardMotion: true,
          raceElapsedFromGreenSec: elapsedSec,
          raceDistanceM: QUARTER_MILE_METERS,
        },
        perf
      );
    }

    expect(state.finished).toBe(true);
    expect(state.distanceM).toBeGreaterThanOrEqual(QUARTER_MILE_METERS);
    expect(state.finishTimeSec).not.toBeNull();
    expect(state.finishTimeSec!).toBeGreaterThan(8);
    expect(state.finishTimeSec!).toBeLessThan(20);
    expect(state.trapSpeedKmh).toBeGreaterThan(100);
  });
});
