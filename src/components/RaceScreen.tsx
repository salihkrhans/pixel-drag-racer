import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { soundEngine } from '../audio/SoundEngine';
import { CAREER_BOSSES, cloneCarForGarage } from '../data/careerBosses';
import {
  AMBIENT_TIRE_TEMP_C,
  MAX_TIRE_TEMP_C,
  RACE_DISTANCE_OPTIONS,
  TRACK_CONDITION_OPTIONS,
  computeAiRivalInput,
  createAiRivalDriverConfig,
  createInitialVehicleState,
  getDistanceOption,
  getTrackConditionOption,
  shiftVehicleGear,
  stepVehiclePhysics,
  type AiRivalDriverConfig,
} from '../engine/DragPhysicsEngine';
import { GameLoop } from '../engine/GameLoop';
import {
  computeCarPerformance,
  createTierMatchedRivalCar,
  getTierRaceRewards,
} from '../engine/PerformanceCalculator';
import { DragStripRenderer } from '../graphics/DragStripRenderer';
import type {
  Car,
  CareerBoss,
  ChristmasTreeState,
  ComputedCarPerformance,
  RaceDistanceId,
  RaceModeId,
  RacePhase,
  RaceSummaryResult,
  TrackConditionId,
  VehicleTelemetryState,
} from '../types/game';

interface RaceScreenProps {
  car: Car;
  garageCars: Car[];
  defeatedBossIds: string[];
  onRaceComplete: (result: RaceSummaryResult) => void;
  onReturnGarage: () => void;
}

interface HudSnapshot {
  phase: RacePhase;
  treeState: ChristmasTreeState;
  rpm: number;
  speedKmh: number;
  gear: number;
  tireTempC: number;
  wheelSlip: number;
  revLimiterActive: boolean;
  boostPsi: number;
  nosRemainingSec: number;
  nosMaxSec: number;
  nosActive: boolean;
  playerDistanceM: number;
  rivalDistanceM: number;
  raceClockSec: number;
  playerReactionSec: number | null;
  isShifting: boolean;
}

function getTireTempStatus(
  tempC: number,
  idealMinC: number,
  idealMaxC: number
): { label: string; colorClass: string } {
  if (tempC < idealMinC) {
    return { label: 'SOĞUK', colorClass: 'text-sky-300' };
  }
  if (tempC <= idealMaxC) {
    return { label: 'İDEAL TUTUŞ', colorClass: 'text-emerald-400' };
  }
  return { label: 'AŞIRI SICAK', colorClass: 'text-rose-400' };
}

function getPhaseBanner(
  phase: RacePhase,
  treeState: ChristmasTreeState,
  tireTempC: number,
  idealMinC: number,
  idealMaxC: number,
  distanceLabelTr: string
): { title: string; subtitle: string; accentClass: string } {
  if (phase === 'burnout') {
    const inWindow = tireTempC >= idealMinC && tireTempC <= idealMaxC;
    return {
      title: 'AŞAMA 1 — LASTİK ISITMA',
      subtitle: inWindow
        ? 'Lastikler ideal sıcaklıkta! ÇİZGİYE GEÇ (STAGE) butonuna bas.'
        : `GAZ + FREN basılı tutarak lastikleri ${idealMinC}°C–${idealMaxC}°C aralığına ısıt.`,
      accentClass: inWindow
        ? 'border-emerald-400/70 bg-emerald-950/50 text-emerald-200'
        : 'border-amber-400/70 bg-amber-950/40 text-amber-200',
    };
  }
  if (phase === 'staging') {
    const lightText =
      treeState === 'staged'
        ? 'Işıklar hazırlanıyor... Fren + Gaz ile devir tut veya yeşili bekle!'
        : 'DİKKAT! 3 sarı ışıktan sonra YEŞİL yandığında fırlama yap!';
    return {
      title: 'AŞAMA 2 — BAŞLANGIÇ ÇİZGİSİ',
      subtitle: lightText,
      accentClass: 'border-amber-400 bg-amber-950/50 text-amber-200',
    };
  }
  if (phase === 'false_start') {
    return {
      title: 'ERKEN KALKIŞ! (DİSKALİFİYE)',
      subtitle: 'Yeşil ışık yanmadan çizgiyi geçtin. Tekrar deneyebilirsin.',
      accentClass: 'border-rose-500 bg-rose-950/70 text-rose-200',
    };
  }
  if (phase === 'racing') {
    return {
      title: `YEŞİL IŞIK — ${distanceLabelTr} YARIŞ!`,
      subtitle: 'Vites ışığını takip et ve devir kesiciye girmeden vites yükselt!',
      accentClass: 'border-emerald-400 bg-emerald-950/50 text-emerald-200',
    };
  }
  return {
    title: 'YARIŞ TAMAMLANDI',
    subtitle: `${distanceLabelTr} dereceleri aşağıda listelendi.`,
    accentClass: 'border-sky-400 bg-sky-950/50 text-sky-200',
  };
}

const TOURNAMENT_ROUNDS: Array<{
  round: 1 | 2 | 3;
  nameTr: string;
  driverNameTr: string;
  nextButtonTr: string;
}> = [
  {
    round: 1,
    nameTr: 'Çeyrek Final',
    driverNameTr: 'Deniz "Sürat" Aksoy',
    nextButtonTr: 'SONRAKİ TUR (YARI FİNAL) →',
  },
  {
    round: 2,
    nameTr: 'Yarı Final',
    driverNameTr: 'Mert "Kırmızı Hat" Çelik',
    nextButtonTr: 'BÜYÜK FİNALE ÇIK →',
  },
  {
    round: 3,
    nameTr: 'Büyük Final',
    driverNameTr: 'Alper "Kupa Avcısı" Özkan',
    nextButtonTr: 'YENİ TURNUVA BAŞLAT',
  },
];

export function RaceScreen({
  car,
  garageCars,
  defeatedBossIds,
  onRaceComplete,
  onReturnGarage,
}: RaceScreenProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [raceRunId, setRaceRunId] = useState(0);
  const [summary, setSummary] = useState<RaceSummaryResult | null>(null);
  const [throttlePressed, setThrottlePressed] = useState(false);
  const [brakePressed, setBrakePressed] = useState(false);
  const [nosPressed, setNosPressed] = useState(false);

  // Phase 4 & 6: Race Mode, Multi-Distance, Track Condition, Boss & 3-Round Tournament
  const [raceMode, setRaceMode] = useState<RaceModeId>('quick');
  const [distanceId, setDistanceId] = useState<RaceDistanceId>('quarter');
  const [conditionId, setConditionId] = useState<TrackConditionId>('day-dry');
  const [tournamentRound, setTournamentRound] = useState<1 | 2 | 3>(1);
  const [selectedBossId, setSelectedBossId] = useState<string>(() => {
    const nextUndefeated = CAREER_BOSSES.find((b) => !defeatedBossIds.includes(b.id));
    return (nextUndefeated ?? CAREER_BOSSES[0]).id;
  });

  const selectedBoss: CareerBoss = useMemo(
    () => CAREER_BOSSES.find((b) => b.id === selectedBossId) ?? CAREER_BOSSES[0],
    [selectedBossId]
  );

  const currentTournamentInfo = TOURNAMENT_ROUNDS[tournamentRound - 1];
  const distanceOpt = useMemo(() => getDistanceOption(distanceId), [distanceId]);
  const conditionOpt = useMemo(() => getTrackConditionOption(conditionId), [conditionId]);
  const playerPerf = useMemo(() => computeCarPerformance(car), [car]);
  const baseTierRewards = useMemo(
    () => getTierRaceRewards(playerPerf.performanceClass),
    [playerPerf.performanceClass]
  );
  const tournamentChampionPrize = Math.round(baseTierRewards.winCash * 3.5);

  const { rivalCar, rivalPerf, rivalClassLabel, activeRewards } = useMemo(() => {
    if (raceMode === 'boss') {
      const bPerf = computeCarPerformance(selectedBoss.car);
      return {
        rivalCar: selectedBoss.car,
        rivalPerf: bPerf,
        rivalClassLabel: `${selectedBoss.badgeClass} ${selectedBoss.badgeRating}`,
        activeRewards: {
          winCash: selectedBoss.rewardCash,
          lossCash: Math.round(selectedBoss.rewardCash * 0.12),
        },
      };
    }

    const tierMatched = createTierMatchedRivalCar(car, playerPerf);
    if (raceMode === 'tournament') {
      const roundPaints: Car['visual']['paintColorId'][] = [
        'sunburst-yellow',
        'midnight-purple',
        'milano-red',
      ];
      const roundStyles: Car['bodyStyle'][] = ['e30-coupe', 'rx7-fd', 'skyline-gtr'];
      const tCar: Car = {
        ...tierMatched.rivalCar,
        name: currentTournamentInfo.driverNameTr,
        bodyStyle: roundStyles[(tournamentRound - 1) % roundStyles.length],
        visual: {
          ...tierMatched.rivalCar.visual,
          paintColorId: roundPaints[(tournamentRound - 1) % roundPaints.length],
        },
      };
      return {
        rivalCar: tCar,
        rivalPerf: tierMatched.rivalPerf,
        rivalClassLabel: `${tierMatched.rivalPerf.performanceClass} ${tierMatched.rivalPerf.performanceRating}`,
        activeRewards: {
          // Grand Champion 3.5x cash prize paid on Round 3 victory; small round bonus on R1/R2
          winCash:
            tournamentRound === 3
              ? tournamentChampionPrize
              : Math.round(baseTierRewards.winCash * 0.35),
          lossCash: baseTierRewards.lossCash,
        },
      };
    }

    return {
      rivalCar: tierMatched.rivalCar,
      rivalPerf: tierMatched.rivalPerf,
      rivalClassLabel: `${tierMatched.rivalPerf.performanceClass} ${tierMatched.rivalPerf.performanceRating}`,
      activeRewards: {
        winCash: Math.round(baseTierRewards.winCash * distanceOpt.rewardMultiplier),
        lossCash: Math.round(baseTierRewards.lossCash * distanceOpt.rewardMultiplier),
      },
    };
  }, [
    raceMode,
    selectedBoss,
    car,
    playerPerf,
    baseTierRewards,
    tournamentRound,
    tournamentChampionPrize,
    currentTournamentInfo.driverNameTr,
    distanceOpt.rewardMultiplier,
    raceRunId,
  ]);

  // Refs synced for the decoupled 60 FPS GameLoop
  const playerCarRef = useRef<Car>(car);
  const playerPerfRef = useRef<ComputedCarPerformance>(playerPerf);
  const rivalCarRef = useRef<Car>(rivalCar);
  const rivalPerfRef = useRef<ComputedCarPerformance>(rivalPerf);
  const rivalClassLabelRef = useRef<string>(rivalClassLabel);
  const rewardsRef = useRef(activeRewards);
  const distanceOptRef = useRef(distanceOpt);
  const conditionOptRef = useRef(conditionOpt);
  const raceModeRef = useRef(raceMode);
  const tournamentRoundRef = useRef<1 | 2 | 3>(tournamentRound);
  const selectedBossRef = useRef(selectedBoss);
  const garageCarsRef = useRef(garageCars);
  const onRaceCompleteRef = useRef(onRaceComplete);

  useEffect(() => {
    playerCarRef.current = car;
    playerPerfRef.current = playerPerf;
    rivalCarRef.current = rivalCar;
    rivalPerfRef.current = rivalPerf;
    rivalClassLabelRef.current = rivalClassLabel;
    rewardsRef.current = activeRewards;
    distanceOptRef.current = distanceOpt;
    conditionOptRef.current = conditionOpt;
    raceModeRef.current = raceMode;
    tournamentRoundRef.current = tournamentRound;
    selectedBossRef.current = selectedBoss;
    garageCarsRef.current = garageCars;
  }, [
    car,
    playerPerf,
    rivalCar,
    rivalPerf,
    rivalClassLabel,
    activeRewards,
    distanceOpt,
    conditionOpt,
    raceMode,
    tournamentRound,
    selectedBoss,
    garageCars,
  ]);

  useEffect(() => {
    onRaceCompleteRef.current = onRaceComplete;
  }, [onRaceComplete]);

  const simRef = useRef<{
    phase: RacePhase;
    treeState: ChristmasTreeState;
    stagingTimerSec: number;
    raceElapsedFromGreenSec: number;
    finishWaitSec: number;
    rewardDispatched: boolean;
    playerState: VehicleTelemetryState;
    rivalState: VehicleTelemetryState;
    rivalDriver: AiRivalDriverConfig;
    renderer: DragStripRenderer | null;
    keys: { gas: boolean; brake: boolean; nos: boolean };
    pointer: { gas: boolean; brake: boolean; nos: boolean };
  }>({
    phase: 'burnout',
    treeState: 'off',
    stagingTimerSec: 0,
    raceElapsedFromGreenSec: 0,
    finishWaitSec: 0,
    rewardDispatched: false,
    playerState: createInitialVehicleState(car, playerPerf, AMBIENT_TIRE_TEMP_C, 1),
    rivalState: createInitialVehicleState(rivalCar, rivalPerf, AMBIENT_TIRE_TEMP_C, 1),
    rivalDriver: createAiRivalDriverConfig(),
    renderer: null,
    keys: { gas: false, brake: false, nos: false },
    pointer: { gas: false, brake: false, nos: false },
  });

  const [hud, setHud] = useState<HudSnapshot>(() => ({
    phase: 'burnout',
    treeState: 'off',
    rpm: playerPerf.effectiveEngine.idleRpm,
    speedKmh: 0,
    gear: 1,
    tireTempC: AMBIENT_TIRE_TEMP_C,
    wheelSlip: 0,
    revLimiterActive: false,
    boostPsi: 0,
    nosRemainingSec: playerPerf.nosDurationSec,
    nosMaxSec: playerPerf.nosDurationSec,
    nosActive: false,
    playerDistanceM: 0,
    rivalDistanceM: 0,
    raceClockSec: 0,
    playerReactionSec: null,
    isShifting: false,
  }));

  const ensureAudioStarted = useCallback(() => {
    soundEngine.unlock();
    soundEngine.startEngine();
  }, []);

  const handleShift = useCallback(
    (delta: 1 | -1) => {
      ensureAudioStarted();
      const sim = simRef.current;
      if (sim.phase === 'finished' || sim.phase === 'false_start') return;

      const prevBoost = sim.playerState.boostPsi;
      const shifted = shiftVehicleGear(
        playerCarRef.current,
        sim.playerState,
        delta,
        playerPerfRef.current
      );

      if (shifted && delta > 0) {
        if (playerPerfRef.current.maxBoostPsi > 0 && prevBoost > 2.5) {
          soundEngine.playTurboBov(prevBoost);
        }
        if (sim.playerState.backfireTimerSec > 0.18) {
          soundEngine.playExhaustBackfire();
          sim.renderer?.spawnExhaustFlame(
            playerCarRef.current,
            sim.playerState,
            'player'
          );
        }
      }
    },
    [ensureAudioStarted]
  );

  const handleAdvanceToStaging = useCallback(() => {
    ensureAudioStarted();
    const sim = simRef.current;
    if (sim.phase !== 'burnout') return;

    const preservedPlayerTemp = sim.playerState.tireTempC;
    const preservedRivalTemp = Math.max(88, Math.min(98, sim.rivalState.tireTempC));

    sim.phase = 'staging';
    sim.treeState = 'staged';
    sim.stagingTimerSec = 0;
    sim.raceElapsedFromGreenSec = 0;
    sim.finishWaitSec = 0;
    sim.playerState = createInitialVehicleState(
      playerCarRef.current,
      playerPerfRef.current,
      preservedPlayerTemp,
      1
    );
    sim.rivalState = createInitialVehicleState(
      rivalCarRef.current,
      rivalPerfRef.current,
      preservedRivalTemp,
      1
    );
    sim.renderer?.resetEffects();
  }, [ensureAudioStarted]);

  const handleRestartRace = useCallback(() => {
    if (raceMode === 'tournament' && summary) {
      if (summary.won && tournamentRound < 3) {
        setTournamentRound((prev) => (prev + 1) as 1 | 2 | 3);
      } else {
        setTournamentRound(1);
      }
    }
    setSummary(null);
    setRaceRunId((prev) => prev + 1);
  }, [raceMode, summary, tournamentRound]);

  const handleSelectBoss = (boss: CareerBoss) => {
    if (hud.phase !== 'burnout') return;
    setSelectedBossId(boss.id);
    setConditionId(boss.defaultCondition);
    setDistanceId('quarter');
    setRaceRunId((prev) => prev + 1);
  };

  // Reset simulation cleanly on restart or opponent/mode switch
  useEffect(() => {
    const sim = simRef.current;
    sim.phase = 'burnout';
    sim.treeState = 'off';
    sim.stagingTimerSec = 0;
    sim.raceElapsedFromGreenSec = 0;
    sim.finishWaitSec = 0;
    sim.rewardDispatched = false;
    sim.playerState = createInitialVehicleState(
      playerCarRef.current,
      playerPerfRef.current,
      AMBIENT_TIRE_TEMP_C,
      1
    );
    sim.rivalState = createInitialVehicleState(
      rivalCarRef.current,
      rivalPerfRef.current,
      AMBIENT_TIRE_TEMP_C,
      1
    );
    sim.rivalDriver = createAiRivalDriverConfig();
    sim.keys.gas = false;
    sim.keys.brake = false;
    sim.keys.nos = false;
    sim.pointer.gas = false;
    sim.pointer.brake = false;
    sim.pointer.nos = false;
    sim.renderer?.resetEffects();
    setThrottlePressed(false);
    setBrakePressed(false);
    setNosPressed(false);
  }, [raceRunId, raceMode, selectedBossId, tournamentRound]);

  // Keyboard bindings
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (
        key === 'arrowup' ||
        key === 'arrowdown' ||
        key === 'arrowleft' ||
        key === 'arrowright' ||
        e.code === 'Space'
      ) {
        e.preventDefault();
      }

      if (key === 'w' || key === 'arrowup') {
        ensureAudioStarted();
        simRef.current.keys.gas = true;
        setThrottlePressed(true);
      } else if (key === 's' || key === 'arrowdown') {
        ensureAudioStarted();
        simRef.current.keys.brake = true;
        setBrakePressed(true);
      } else if (e.code === 'Space') {
        ensureAudioStarted();
        simRef.current.keys.nos = true;
        setNosPressed(true);
      } else if ((key === 'e' || key === 'arrowright') && !e.repeat) {
        handleShift(1);
      } else if ((key === 'q' || key === 'arrowleft') && !e.repeat) {
        handleShift(-1);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (key === 'w' || key === 'arrowup') {
        simRef.current.keys.gas = false;
        setThrottlePressed(simRef.current.pointer.gas);
      } else if (key === 's' || key === 'arrowdown') {
        simRef.current.keys.brake = false;
        setBrakePressed(simRef.current.pointer.brake);
      } else if (e.code === 'Space') {
        simRef.current.keys.nos = false;
        setNosPressed(simRef.current.pointer.nos);
      }
    };

    const onBlur = () => {
      simRef.current.keys.gas = false;
      simRef.current.keys.brake = false;
      simRef.current.keys.nos = false;
      simRef.current.pointer.gas = false;
      simRef.current.pointer.brake = false;
      simRef.current.pointer.nos = false;
      setThrottlePressed(false);
      setBrakePressed(false);
      setNosPressed(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [ensureAudioStarted, handleShift]);

  // Main 60 FPS decoupled GameLoop + SoundEngine sync
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const renderer = new DragStripRenderer();
    simRef.current.renderer = renderer;

    let hudSyncAccumSec = 0;

    const loop = new GameLoop({
      onUpdate: (dt) => {
        const sim = simRef.current;
        const pCar = playerCarRef.current;
        const pPerf = playerPerfRef.current;
        const rCar = rivalCarRef.current;
        const rPerf = rivalPerfRef.current;
        const distOpt = distanceOptRef.current;
        const condOpt = conditionOptRef.current;

        // 1. Advance Christmas Tree staging lights + trigger tree countdown beeps
        if (sim.phase === 'staging') {
          const prevTree = sim.treeState;
          sim.stagingTimerSec += dt;
          if (sim.stagingTimerSec < 0.65) {
            sim.treeState = 'staged';
          } else if (sim.stagingTimerSec < 1.15) {
            sim.treeState = 'amber1';
          } else if (sim.stagingTimerSec < 1.65) {
            sim.treeState = 'amber2';
          } else if (sim.stagingTimerSec < 2.15) {
            sim.treeState = 'amber3';
          } else {
            sim.treeState = 'green';
            sim.phase = 'racing';
            sim.raceElapsedFromGreenSec = 0;
          }

          if (sim.treeState !== prevTree) {
            if (
              sim.treeState === 'amber1' ||
              sim.treeState === 'amber2' ||
              sim.treeState === 'amber3'
            ) {
              soundEngine.playTreeBeep('amber');
            } else if (sim.treeState === 'green') {
              soundEngine.playTreeBeep('green');
            }
          }
        } else if (sim.phase === 'racing') {
          sim.raceElapsedFromGreenSec += dt;
        }

        const stepCtx = {
          phase: sim.phase,
          raceElapsedFromGreenSec: sim.raceElapsedFromGreenSec,
          allowForwardMotion: sim.phase === 'racing',
          raceDistanceM: distOpt.meters,
          surfaceGripMultiplier: condOpt.gripMultiplier,
        };

        // 2. Step Player physics
        const playerInput = {
          throttle: sim.keys.gas || sim.pointer.gas ? 1 : 0,
          brake: sim.keys.brake || sim.pointer.brake ? 1 : 0,
          nos: sim.keys.nos || sim.pointer.nos,
        };

        const playerEvents = stepVehiclePhysics(
          pCar,
          sim.playerState,
          playerInput,
          dt,
          stepCtx,
          pPerf
        );

        if (playerEvents.triggeredFalseStart && sim.phase === 'staging') {
          sim.phase = 'false_start';
          sim.treeState = 'foul';
          soundEngine.playTreeBeep('foul');
        }

        if (playerEvents.spawnTireSmoke > 0.05) {
          renderer.spawnTireSmoke(
            pCar,
            sim.playerState,
            'player',
            playerEvents.spawnTireSmoke
          );
        }

        // 3. Step Rival physics (Quick Race tier-matched OR Career Boss)
        const rivalInput = computeAiRivalInput(
          rCar,
          rPerf,
          sim.rivalState,
          sim.rivalDriver,
          sim.phase,
          sim.raceElapsedFromGreenSec
        );
        const rivalEvents = stepVehiclePhysics(
          rCar,
          sim.rivalState,
          rivalInput,
          dt,
          stepCtx,
          rPerf
        );

        if (rivalEvents.spawnTireSmoke > 0.05) {
          renderer.spawnTireSmoke(
            rCar,
            sim.rivalState,
            'rival',
            rivalEvents.spawnTireSmoke
          );
        }
        if (rivalEvents.triggeredBackfire) {
          renderer.spawnExhaustFlame(rCar, sim.rivalState, 'rival');
        }

        // 4. Spawn wet-track water spray behind tires in Rainy Night
        if (condOpt.isRain && sim.phase === 'racing') {
          renderer.spawnWaterSpray(sim.playerState, 'player');
          renderer.spawnWaterSpray(sim.rivalState, 'rival');
        }

        // 5. Update procedural Web Audio engine synth
        if (sim.phase === 'finished') {
          soundEngine.stopEngine();
        } else {
          soundEngine.updateEngine({
            rpm: sim.playerState.rpm,
            maxRpm: pPerf.effectiveEngine.redlineRpm,
            throttle: playerInput.throttle,
            revLimiterActive: sim.playerState.revLimiterActive,
            wheelSlip: sim.playerState.wheelSlip,
            nosActive: sim.playerState.nosActive,
            boostPsi: sim.playerState.boostPsi,
          });
        }

        // 6. Update particles & speed zoom
        renderer.updateParticles(dt, sim.playerState.speedMs);

        // 7. Check completion
        if (sim.phase === 'racing') {
          const bothFinished = sim.playerState.finished && sim.rivalState.finished;
          const oneFinished = sim.playerState.finished || sim.rivalState.finished;
          if (oneFinished) {
            sim.finishWaitSec += dt;
          }

          if (bothFinished || sim.finishWaitSec >= 5.5) {
            sim.phase = 'finished';
            soundEngine.stopEngine();

            if (!sim.rewardDispatched) {
              sim.rewardDispatched = true;

              const pRt = sim.playerState.reactionTimeSec ?? 0.5;
              const pEt =
                sim.playerState.finishTimeSec ??
                Math.max(8, sim.raceElapsedFromGreenSec - pRt);
              const pTrap =
                sim.playerState.trapSpeedKmh ?? sim.playerState.speedMs * 3.6;

              const rRt =
                sim.rivalState.reactionTimeSec ?? sim.rivalDriver.reactionTimeSec;
              const rEt =
                sim.rivalState.finishTimeSec ??
                Math.max(8, sim.raceElapsedFromGreenSec - rRt);
              const rTrap =
                sim.rivalState.trapSpeedKmh ?? sim.rivalState.speedMs * 3.6;

              const playerTotal = pRt + pEt;
              const rivalTotal = rRt + rEt;
              const won =
                sim.playerState.finished &&
                (!sim.rivalState.finished || playerTotal <= rivalTotal);
              const rewardCash = won
                ? rewardsRef.current.winCash
                : rewardsRef.current.lossCash;

              const isBoss = raceModeRef.current === 'boss';
              const isTournament = raceModeRef.current === 'tournament';
              const tRound = tournamentRoundRef.current;
              const boss = selectedBossRef.current;
              const alreadyOwnedPinkSlip =
                isBoss &&
                boss.hasPinkSlip &&
                garageCarsRef.current.some((g) => g.id === boss.car.id);
              const unlockPinkSlip =
                isBoss && won && boss.hasPinkSlip && !alreadyOwnedPinkSlip;

              const result: RaceSummaryResult = {
                won,
                rewardCash,
                distanceM: distOpt.meters,
                distanceLabelTr: distOpt.labelTr,
                conditionLabelTr: condOpt.labelTr,
                playerEtSec: pEt,
                playerReactionSec: pRt,
                playerTrapSpeedKmh: pTrap,
                rivalName: isBoss
                  ? `${boss.driverNameTr} (${boss.carNameTr})`
                  : rCar.name,
                rivalClassLabel: rivalClassLabelRef.current,
                rivalEtSec: rEt,
                rivalReactionSec: rRt,
                rivalTrapSpeedKmh: rTrap,
                bossId: isBoss ? boss.id : undefined,
                bossQuoteTr: isBoss
                  ? won
                    ? boss.defeatQuoteTr
                    : boss.victoryQuoteTr
                  : undefined,
                pinkSlipCar: unlockPinkSlip ? cloneCarForGarage(boss.car) : undefined,
                pinkSlipNewlyUnlocked: unlockPinkSlip,
                tournamentRound: isTournament ? tRound : undefined,
                tournamentChampion: isTournament && won && tRound === 3,
              };

              setSummary(result);
              onRaceCompleteRef.current(result);
            }
          }
        }

        // 8. Sync HUD telemetry (~30 Hz)
        hudSyncAccumSec += dt;
        if (hudSyncAccumSec >= 1 / 30) {
          hudSyncAccumSec = 0;
          setHud({
            phase: sim.phase,
            treeState: sim.treeState,
            rpm: sim.playerState.rpm,
            speedKmh: sim.playerState.speedMs * 3.6,
            gear: sim.playerState.gear,
            tireTempC: sim.playerState.tireTempC,
            wheelSlip: sim.playerState.wheelSlip,
            revLimiterActive: sim.playerState.revLimiterActive,
            boostPsi: sim.playerState.boostPsi,
            nosRemainingSec: sim.playerState.nosRemainingSec,
            nosMaxSec: sim.playerState.nosMaxSec,
            nosActive: sim.playerState.nosActive,
            playerDistanceM: Math.min(distOpt.meters, sim.playerState.distanceM),
            rivalDistanceM: Math.min(distOpt.meters, sim.rivalState.distanceM),
            raceClockSec: sim.raceElapsedFromGreenSec,
            playerReactionSec: sim.playerState.reactionTimeSec,
            isShifting: sim.playerState.shiftTimerSec > 0,
          });
        }
      },
      onRender: (_alpha, elapsedSec) => {
        const sim = simRef.current;
        ctx.imageSmoothingEnabled = false;
        renderer.render(ctx, {
          playerCar: playerCarRef.current,
          playerUpgrades: playerPerfRef.current.visualUpgrades,
          playerState: sim.playerState,
          rivalCar: rivalCarRef.current,
          rivalUpgrades: rivalPerfRef.current.visualUpgrades,
          rivalState: sim.rivalState,
          treeState: sim.treeState,
          raceDistanceM: distanceOptRef.current.meters,
          trackCondition: conditionOptRef.current.id,
          elapsedSec,
        });
      },
    });

    loop.start();
    return () => {
      loop.stop();
      soundEngine.stopEngine();
      simRef.current.renderer = null;
    };
  }, []);

  const setGasPointer = (active: boolean) => {
    if (active) ensureAudioStarted();
    simRef.current.pointer.gas = active;
    setThrottlePressed(active || simRef.current.keys.gas);
  };

  const setBrakePointer = (active: boolean) => {
    if (active) ensureAudioStarted();
    simRef.current.pointer.brake = active;
    setBrakePressed(active || simRef.current.keys.brake);
  };

  const setNosPointer = (active: boolean) => {
    if (active) ensureAudioStarted();
    simRef.current.pointer.nos = active;
    setNosPressed(active || simRef.current.keys.nos);
  };

  const idealMinC = playerPerf.idealTireTempMinC;
  const idealMaxC = playerPerf.idealTireTempMaxC;
  const banner = getPhaseBanner(
    hud.phase,
    hud.treeState,
    hud.tireTempC,
    idealMinC,
    idealMaxC,
    distanceOpt.labelTr
  );
  const tireStatus = getTireTempStatus(hud.tireTempC, idealMinC, idealMaxC);
  const tirePct = Math.max(
    0,
    Math.min(
      100,
      ((hud.tireTempC - AMBIENT_TIRE_TEMP_C) /
        (MAX_TIRE_TEMP_C - AMBIENT_TIRE_TEMP_C)) *
        100
    )
  );
  const idealStartPct =
    ((idealMinC - AMBIENT_TIRE_TEMP_C) / (MAX_TIRE_TEMP_C - AMBIENT_TIRE_TEMP_C)) * 100;
  const idealWidthPct =
    ((idealMaxC - idealMinC) / (MAX_TIRE_TEMP_C - AMBIENT_TIRE_TEMP_C)) * 100;

  const playerPct = Math.min(100, (hud.playerDistanceM / distanceOpt.meters) * 100);
  const rivalPct = Math.min(100, (hud.rivalDistanceM / distanceOpt.meters) * 100);

  const redlineRpm = playerPerf.effectiveEngine.redlineRpm;
  const maxScaleRpm = redlineRpm > 8800 ? 10000 : 9000;
  const optimalShiftRpm = redlineRpm - 850;
  const urgentShiftRpm = redlineRpm - 300;
  const shiftLightMode: 'off' | 'green' | 'red' =
    hud.gear >= 1 && hud.gear < car.gearbox.gearRatios.length
      ? hud.rpm >= urgentShiftRpm
        ? 'red'
        : hud.rpm >= optimalShiftRpm
          ? 'green'
          : 'off'
      : hud.revLimiterActive
        ? 'red'
        : 'off';

  const hasTurbo = playerPerf.maxBoostPsi > 0;
  const hasNos = hud.nosMaxSec > 0;
  const nosPct = hasNos
    ? Math.max(0, Math.min(100, (hud.nosRemainingSec / hud.nosMaxSec) * 100))
    : 0;
  const setupLocked = hud.phase !== 'burnout';

  return (
    <div className="mx-auto flex h-full w-full max-w-[1440px] flex-col gap-2 p-2.5 sm:p-3">
      {/* PRE-RACE SETUP BAR: Race Mode, Multi-Distance & Track Condition */}
      <section className="pixel-panel flex flex-col gap-2 p-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Mode Switch: Quick Race, Career Bosses, 3-Round Knockout Tournament */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={setupLocked}
              onClick={() => setRaceMode('quick')}
              className={`pixel-btn px-2.5 py-1.5 font-pixel text-[10px] ${
                raceMode === 'quick'
                  ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                  : 'bg-[#121824] text-slate-300 hover:border-slate-500'
              } ${setupLocked ? 'cursor-not-allowed opacity-60' : ''}`}
            >
              SERBEST YARIŞ (HIZLI KAPIŞMA)
            </button>
            <button
              type="button"
              disabled={setupLocked}
              onClick={() => {
                setRaceMode('boss');
                setConditionId(selectedBoss.defaultCondition);
                setDistanceId('quarter');
              }}
              className={`pixel-btn px-2.5 py-1.5 font-pixel text-[10px] ${
                raceMode === 'boss'
                  ? 'border-rose-400 bg-rose-500/20 text-rose-200'
                  : 'bg-[#121824] text-slate-300 hover:border-slate-500'
              } ${setupLocked ? 'cursor-not-allowed opacity-60' : ''}`}
            >
              KARİYER PATRONLARI (BOSS SAVAŞI)
            </button>
            <button
              type="button"
              disabled={setupLocked}
              onClick={() => {
                setRaceMode('tournament');
                setTournamentRound(1);
                setDistanceId('quarter');
              }}
              className={`pixel-btn px-2.5 py-1.5 font-pixel text-[10px] ${
                raceMode === 'tournament'
                  ? 'border-fuchsia-400 bg-fuchsia-500/20 text-fuchsia-200'
                  : 'bg-[#121824] text-slate-300 hover:border-slate-500'
              } ${setupLocked ? 'cursor-not-allowed opacity-60' : ''}`}
            >
              ELEME TURNUVASI (3 TUR)
            </button>
          </div>

          {/* Distance Selector */}
          <div className="flex flex-wrap items-center gap-1">
            <span className="mr-1 text-[10px] tracking-wider text-slate-400">
              MESAFE:
            </span>
            {RACE_DISTANCE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                disabled={setupLocked}
                onClick={() => setDistanceId(opt.id)}
                className={`pixel-btn px-2 py-1 font-pixel text-[10px] ${
                  distanceId === opt.id
                    ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                    : 'bg-[#121824] text-slate-400 hover:text-slate-200'
                } ${setupLocked ? 'cursor-not-allowed opacity-60' : ''}`}
              >
                {opt.labelTr}
              </button>
            ))}
          </div>

          {/* Track Condition Selector */}
          <div className="flex flex-wrap items-center gap-1">
            <span className="mr-1 text-[10px] tracking-wider text-slate-400">
              PİST KOŞULU:
            </span>
            {TRACK_CONDITION_OPTIONS.map((cond) => (
              <button
                key={cond.id}
                type="button"
                disabled={setupLocked}
                onClick={() => setConditionId(cond.id)}
                className={`pixel-btn px-2 py-1 font-pixel text-[10px] ${
                  conditionId === cond.id
                    ? cond.isRain
                      ? 'border-cyan-400 bg-cyan-950/70 text-cyan-200'
                      : cond.isNight
                        ? 'border-indigo-400 bg-indigo-950/70 text-indigo-200'
                        : 'border-amber-400 bg-amber-950/50 text-amber-200'
                    : 'bg-[#121824] text-slate-400 hover:text-slate-200'
                } ${setupLocked ? 'cursor-not-allowed opacity-60' : ''}`}
              >
                {cond.labelTr}
              </button>
            ))}
          </div>
        </div>

        {/* 3-Round Single-Elimination Tournament Bracket Strip */}
        {raceMode === 'tournament' && hud.phase === 'burnout' && (
          <div className="space-y-2 border-t border-slate-800 pt-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-pixel text-fuchsia-300">
                ELEME TURNUVASI FİKSTÜRÜ — SINIF {playerPerf.performanceClass}
              </span>
              <span className="border border-amber-400/60 bg-amber-950/50 px-2 py-0.5 font-pixel text-[10px] text-amber-300">
                ★ ŞAMPİYONLUK ÖDÜLÜ (3.5x): {tournamentChampionPrize.toLocaleString('tr-TR')} $
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {TOURNAMENT_ROUNDS.map((tr) => {
                const isCurrent = tr.round === tournamentRound;
                const isDone = tr.round < tournamentRound;
                return (
                  <div
                    key={tr.round}
                    className={`border-2 px-3 py-2 text-xs ${
                      isDone
                        ? 'border-emerald-500/70 bg-emerald-950/35 text-emerald-200'
                        : isCurrent
                          ? 'border-fuchsia-400 bg-fuchsia-950/45 text-white'
                          : 'border-slate-800 bg-[#101622] text-slate-500'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-pixel text-[11px]">
                        {tr.round}. TUR — {tr.nameTr.toUpperCase()}
                      </span>
                      <span className="font-pixel text-[10px]">
                        {isDone ? '✓ GEÇİLDİ' : isCurrent ? '● AKTİF' : 'KİLİTLİ'}
                      </span>
                    </div>
                    <div className="mt-1 text-[10px] opacity-90">
                      Rakip: {tr.driverNameTr} ({rivalClassLabel})
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Career Bosses Strip (visible in Boss Battle mode during pre-race burnout) */}
        {raceMode === 'boss' && hud.phase === 'burnout' && (
          <div className="space-y-2 border-t border-slate-800 pt-2">
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
              {CAREER_BOSSES.map((boss) => {
                const isSelected = boss.id === selectedBoss.id;
                const isDefeated = defeatedBossIds.includes(boss.id);
                return (
                  <button
                    key={boss.id}
                    type="button"
                    onClick={() => handleSelectBoss(boss)}
                    className={`pixel-btn flex flex-col gap-1 p-2 text-left ${
                      isSelected
                        ? 'border-rose-400 bg-rose-950/40 text-white'
                        : 'bg-[#111723] text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="truncate font-pixel text-[11px] text-amber-300">
                        {boss.driverNameTr}
                      </span>
                      <span className="shrink-0 border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-pixel text-[9px] text-slate-200">
                        {boss.badgeClass} {boss.badgeRating}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-slate-400">
                      <span>{boss.carNameTr}</span>
                      <span className="font-mono font-bold text-emerald-400">
                        {boss.rewardCash.toLocaleString('tr-TR')} $
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-1 pt-0.5 text-[9px]">
                      {boss.hasPinkSlip ? (
                        <span className="border border-fuchsia-400/60 bg-fuchsia-950/60 px-1.5 py-0.5 font-pixel text-fuchsia-200">
                          PEMBE KAĞIT / ARAÇ ÖDÜLÜ
                        </span>
                      ) : (
                        <span className="text-slate-500">Nakit Ödül</span>
                      )}
                      {isDefeated && (
                        <span className="font-pixel text-emerald-400">✓ YENİLDİ</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Active Boss Trash-Talk Dialogue Banner */}
            <div className="pixel-inset flex flex-wrap items-center justify-between gap-2 border-rose-500/40 px-3 py-1.5 text-xs">
              <div className="flex items-center gap-2">
                <span className="font-pixel text-[10px] text-rose-400">
                  {selectedBoss.driverNameTr}:
                </span>
                <span className="italic text-slate-200">{selectedBoss.introQuoteTr}</span>
              </div>
              {selectedBoss.hasPinkSlip && (
                <span className="font-pixel text-[10px] text-fuchsia-300">
                  ★ KAZANIRSAN {selectedBoss.carNameTr.toUpperCase()} GARAJINA EKLENİR!
                </span>
              )}
            </div>
          </div>
        )}
      </section>

      {/* TOP STRIP: Distance Progress, Race Prompt & Tire Temperature */}
      <section className="pixel-panel grid grid-cols-1 gap-2.5 p-2.5 lg:grid-cols-12 lg:items-center">
        {/* Distance Progress Bar */}
        <div className="space-y-1.5 lg:col-span-4">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-pixel text-slate-200">
              PİST MESAFESİ (0m — {distanceOpt.meters}m)
            </span>
            <span className="font-mono font-bold text-amber-300">
              {Math.round(hud.playerDistanceM)} m / {distanceOpt.meters} m
            </span>
          </div>
          <div className="pixel-inset relative h-7 overflow-hidden px-1.5 py-1">
            {[25, 50, 75].map((pct) => (
              <div
                key={pct}
                className="absolute top-0 bottom-0 w-px bg-slate-700/70"
                style={{ left: `${pct}%` }}
              />
            ))}
            <div
              className="absolute top-1 h-2 w-4 -translate-x-1/2 border border-sky-200 bg-sky-500 shadow-[0_0_6px_#38bdf8]"
              style={{ left: `${Math.max(3, Math.min(97, rivalPct))}%` }}
              title={`Rakip: ${Math.round(hud.rivalDistanceM)} m`}
            />
            <div
              className="absolute bottom-1 h-2 w-4 -translate-x-1/2 border border-amber-100 bg-amber-400 shadow-[0_0_6px_#fbbf24]"
              style={{ left: `${Math.max(3, Math.min(97, playerPct))}%` }}
              title={`Sen: ${Math.round(hud.playerDistanceM)} m`}
            />
          </div>
          <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
            <span className="flex items-center gap-1 truncate">
              <span className="inline-block h-2 w-2 shrink-0 bg-amber-400" />
              SEN ({playerPerf.performanceClass} {playerPerf.performanceRating})
            </span>
            <span className="flex items-center gap-1 truncate">
              <span className="inline-block h-2 w-2 shrink-0 bg-sky-400" />
              {raceMode === 'boss' ? selectedBoss.driverNameTr : rivalCar.name} (
              {rivalClassLabel})
            </span>
          </div>
        </div>

        {/* Center Phase Prompt & Stage Action */}
        <div className={`border-2 px-3 py-2 lg:col-span-5 ${banner.accentClass}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-pixel text-xs tracking-wide">{banner.title}</span>
                <span className="border border-emerald-400/50 bg-slate-950/60 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
                  ÖDÜL: {activeRewards.winCash.toLocaleString('tr-TR')} $
                </span>
                {conditionOpt.isRain && (
                  <span className="border border-cyan-400/60 bg-cyan-950/70 px-1.5 py-0.5 font-mono text-[10px] text-cyan-200">
                    ISLAK ZEMİN (%78 TUTUŞ)
                  </span>
                )}
              </div>
              <div className="mt-0.5 text-[11px] opacity-90">{banner.subtitle}</div>
            </div>

            {hud.phase === 'burnout' && (
              <button
                type="button"
                onClick={handleAdvanceToStaging}
                className="pixel-btn shrink-0 border-amber-300 bg-amber-500 px-3 py-2 font-pixel text-xs font-bold text-slate-950 hover:bg-amber-400"
              >
                ÇİZGİYE GEÇ (STAGE)
              </button>
            )}

            {hud.phase === 'racing' && (
              <div className="shrink-0 text-right font-mono text-xs">
                <div className="text-[10px] opacity-75">SÜRE</div>
                <div className="font-pixel text-sm text-white">
                  {hud.raceClockSec.toFixed(2)} sn
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Tire Temperature Gauge */}
        <div className="space-y-1.5 lg:col-span-3">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-pixel text-slate-200">LASTİK SICAKLIĞI</span>
            <span className={`font-pixel text-[11px] ${tireStatus.colorClass}`}>
              {Math.round(hud.tireTempC)}°C • {tireStatus.label}
            </span>
          </div>
          <div className="pixel-inset relative h-5 overflow-hidden">
            <div
              className="absolute top-0 bottom-0 border-x border-emerald-400/80 bg-emerald-500/20"
              style={{
                left: `${idealStartPct}%`,
                width: `${idealWidthPct}%`,
              }}
            />
            <div
              className={`h-full transition-[width] duration-75 ${
                hud.tireTempC < idealMinC
                  ? 'bg-sky-500'
                  : hud.tireTempC <= idealMaxC
                    ? 'bg-emerald-400'
                    : 'bg-rose-500'
              }`}
              style={{ width: `${tirePct}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[10px] text-slate-400">
            <span>30°C</span>
            <span className="text-emerald-400">
              İDEAL: {idealMinC}°C–{idealMaxC}°C
            </span>
            <span>135°C</span>
          </div>
        </div>
      </section>

      {/* MAIN PARALLAX DRAG STRIP CANVAS VIEWPORT (480x270) */}
      <section className="pixel-panel relative flex min-h-[200px] flex-1 items-center justify-center overflow-hidden p-2">
        <div className="pixel-inset relative flex h-full w-full items-center justify-center overflow-hidden bg-[#090d16]">
          <canvas
            ref={canvasRef}
            width={DragStripRenderer.LOGICAL_WIDTH}
            height={DragStripRenderer.LOGICAL_HEIGHT}
            className="pixel-canvas aspect-video max-h-full max-w-full w-full object-contain"
          />

          {/* Live Badges: Wheelspin & NOS Active */}
          <div className="pointer-events-none absolute top-3 left-3 flex flex-col gap-1.5">
            {hud.phase === 'racing' && hud.wheelSlip > 0.25 && (
              <div className="border-2 border-amber-400 bg-amber-950/85 px-2.5 py-1 font-pixel text-xs text-amber-300 shadow-lg">
                PATİNAJ!
              </div>
            )}
            {hud.nosActive && (
              <div className="border-2 border-cyan-300 bg-blue-950/90 px-2.5 py-1 font-pixel text-xs text-cyan-200 shadow-[0_0_12px_#38bdf8]">
                NİTRO AKTİF! (+{playerPerf.nosBonusHp} BG)
              </div>
            )}
          </div>

          {/* Live Reaction Time Toast */}
          {hud.phase === 'racing' && hud.playerReactionSec !== null && (
            <div className="pointer-events-none absolute top-3 right-3 border border-emerald-400/70 bg-slate-950/85 px-2.5 py-1 font-mono text-xs text-emerald-300">
              TEPKİ: {hud.playerReactionSec.toFixed(3)} sn
            </div>
          )}

          {/* False Start Disqualification Overlay */}
          {hud.phase === 'false_start' && (
            <div className="absolute inset-0 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-[1px]">
              <div className="pixel-panel w-full max-w-md border-rose-500 p-5 text-center">
                <div className="font-pixel text-lg text-rose-400">
                  ERKEN KALKIŞ! (DİSKALİFİYE)
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-300">
                  Yeşil ışık yanmadan önce gaz vererek başlangıç fotoselini ihlal ettin.
                  Başlangıçta devir tutmak için{' '}
                  <span className="text-amber-300">FREN + GAZ</span> birlikte basılı
                  tutabilir veya yeşili bekleyebilirsin.
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleRestartRace}
                    className="pixel-btn border-amber-400 bg-amber-500 px-4 py-2 font-pixel text-xs font-bold text-slate-950 hover:bg-amber-400"
                  >
                    TEKRAR DENE
                  </button>
                  <button
                    type="button"
                    onClick={onReturnGarage}
                    className="pixel-btn bg-[#182032] px-4 py-2 font-pixel text-xs text-slate-200 hover:border-slate-400"
                  >
                    GARAJA DÖN
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Stage 4: Post-Race Results Modal */}
          {summary && (
            <div className="absolute inset-0 flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-[2px]">
              <div className="pixel-panel w-full max-w-lg space-y-3.5 border-amber-400/80 p-5">
                <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                  <div>
                    <div className="text-[10px] tracking-widest text-slate-400">
                      {summary.distanceLabelTr} • {summary.conditionLabelTr}
                    </div>
                    <h2
                      className={`mt-1 font-pixel text-xl ${
                        summary.won ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {summary.won ? 'KAZANDIN!' : 'KAYBETTİN'}
                    </h2>
                    <div className="mt-0.5 text-[11px] text-slate-400">
                      Rakip: {summary.rivalName} ({summary.rivalClassLabel})
                    </div>
                  </div>
                  <div className="pixel-inset border-emerald-500/50 px-3 py-2 text-right">
                    <div className="text-[10px] text-slate-400">ÖDÜL</div>
                    <div className="font-pixel text-base text-emerald-400">
                      +{summary.rewardCash.toLocaleString('tr-TR')} $
                    </div>
                  </div>
                </div>

                {/* Boss Dialogue Quote */}
                {summary.bossQuoteTr && (
                  <div className="pixel-inset border-amber-500/40 px-3 py-2 text-xs italic text-slate-200">
                    {summary.bossQuoteTr}
                  </div>
                )}

                {/* Tournament Champion Banner */}
                {summary.tournamentChampion && (
                  <div className="border-2 border-amber-400 bg-amber-950/60 px-3 py-2.5 text-center">
                    <div className="font-pixel text-sm text-amber-300">
                      ★ TURNUVA ŞAMPİYONU! (3/3 TUR KAZANILDI) ★
                    </div>
                    <div className="mt-1 text-xs text-white">
                      3.5x Büyük Şampiyon Ödülü (
                      <strong>+{summary.rewardCash.toLocaleString('tr-TR')} $</strong>)
                      hesabına yatırıldı ve kupa koleksiyonuna eklendi!
                    </div>
                  </div>
                )}

                {/* Tournament Round Eliminated Banner */}
                {summary.tournamentRound && !summary.won && (
                  <div className="border border-rose-500/70 bg-rose-950/50 px-3 py-2 text-center font-pixel text-xs text-rose-200">
                    {TOURNAMENT_ROUNDS[summary.tournamentRound - 1].nameTr.toUpperCase()}{' '}
                    TURUNDA ELENDİN!
                  </div>
                )}

                {/* Pink Slip Car Unlocked Celebration */}
                {summary.pinkSlipNewlyUnlocked && summary.pinkSlipCar && (
                  <div className="border-2 border-fuchsia-400 bg-fuchsia-950/60 px-3 py-2.5 text-center">
                    <div className="font-pixel text-xs text-fuchsia-200">
                      ★ PEMBE KAĞIT KAZANILDI! ★
                    </div>
                    <div className="mt-1 text-xs text-white">
                      <strong>{summary.pinkSlipCar.name}</strong> kalıcı olarak garajına
                      eklendi! Garaj ekranından aracını değiştirebilirsin.
                    </div>
                  </div>
                )}

                <div className="pixel-inset overflow-hidden text-xs">
                  <div className="grid grid-cols-3 border-b border-slate-800 bg-slate-900/90 px-3 py-2 font-pixel text-[11px] text-slate-400">
                    <span>TELEMETRİ</span>
                    <span className="text-right text-amber-300">SEN</span>
                    <span className="text-right text-sky-300">RAKİP</span>
                  </div>
                  <div className="divide-y divide-slate-800/80 px-3 font-mono">
                    <div className="grid grid-cols-3 py-2">
                      <span className="text-slate-300">
                        Bitiş Süresi ({summary.distanceM}m)
                      </span>
                      <span className="text-right font-bold text-white">
                        {summary.playerEtSec.toFixed(2)} sn
                      </span>
                      <span className="text-right text-slate-300">
                        {summary.rivalEtSec.toFixed(2)} sn
                      </span>
                    </div>
                    <div className="grid grid-cols-3 py-2">
                      <span className="text-slate-300">Tepki Süresi</span>
                      <span className="text-right font-bold text-emerald-300">
                        {summary.playerReactionSec.toFixed(3)} sn
                      </span>
                      <span className="text-right text-slate-300">
                        {summary.rivalReactionSec.toFixed(3)} sn
                      </span>
                    </div>
                    <div className="grid grid-cols-3 py-2">
                      <span className="text-slate-300">Bitiş Hızı</span>
                      <span className="text-right font-bold text-amber-300">
                        {Math.round(summary.playerTrapSpeedKmh)} km/s
                      </span>
                      <span className="text-right text-slate-300">
                        {Math.round(summary.rivalTrapSpeedKmh)} km/s
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap justify-end gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={onReturnGarage}
                    className="pixel-btn bg-[#182032] px-4 py-2 font-pixel text-xs text-slate-200 hover:border-slate-400"
                  >
                    GARAJA DÖN
                  </button>
                  <button
                    type="button"
                    onClick={handleRestartRace}
                    className="pixel-btn border-amber-400 bg-amber-500 px-4 py-2 font-pixel text-xs font-bold text-slate-950 hover:bg-amber-400"
                  >
                    {summary.tournamentRound
                      ? summary.won
                        ? TOURNAMENT_ROUNDS[summary.tournamentRound - 1].nextButtonTr
                        : 'YENİ TURNUVA BAŞLAT'
                      : 'TEKRAR YARIŞ'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* BOTTOM COCKPIT HUD */}
      <section className="pixel-panel grid grid-cols-1 gap-3 p-3 md:grid-cols-12 md:items-center">
        {/* LEFT CONTROLS: FREN + VİTES - */}
        <div className="grid grid-cols-2 gap-2 md:col-span-3">
          <button
            type="button"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              setBrakePointer(true);
            }}
            onPointerUp={() => setBrakePointer(false)}
            onPointerCancel={() => setBrakePointer(false)}
            className={`pixel-btn flex h-20 select-none flex-col items-center justify-center gap-1 ${
              brakePressed
                ? 'border-rose-400 bg-rose-600/45 text-white shadow-[inset_0_0_14px_rgba(244,63,94,0.45)]'
                : 'bg-[#191522] text-rose-200 hover:border-rose-400/70'
            }`}
          >
            <span className="font-pixel text-sm">FREN</span>
            <span className="text-[10px] text-slate-400">[S / ↓]</span>
          </button>

          <button
            type="button"
            onClick={() => handleShift(-1)}
            className="pixel-btn flex h-20 select-none flex-col items-center justify-center gap-1 bg-[#141c2b] text-slate-100 hover:border-sky-400 hover:text-sky-200"
          >
            <span className="font-pixel text-sm">VİTES -</span>
            <span className="text-[10px] text-slate-400">[Q / ←]</span>
          </button>
        </div>

        {/* CENTER COCKPIT CLUSTER */}
        <div className="flex flex-wrap items-center justify-center gap-2.5 md:col-span-6">
          <RpmTachometer
            rpm={hud.rpm}
            redlineRpm={redlineRpm}
            maxScaleRpm={maxScaleRpm}
            shiftLightMode={shiftLightMode}
          />

          {hasTurbo && (
            <TurboBoostGauge
              boostPsi={hud.boostPsi}
              maxBoostPsi={playerPerf.maxBoostPsi}
            />
          )}

          <div className="flex items-stretch gap-2">
            <div className="pixel-inset flex min-w-[96px] flex-col justify-between px-2.5 py-2 text-center">
              <div className="text-[10px] tracking-widest text-slate-400">HIZ</div>
              <div className="font-pixel text-2xl text-sky-300">
                {Math.round(hud.speedKmh)}
              </div>
              <div className="font-pixel text-[10px] text-slate-400">KM/S</div>
            </div>

            <div className="pixel-inset flex min-w-[74px] flex-col justify-between border-amber-400/50 px-2.5 py-2 text-center">
              <div className="text-[10px] tracking-widest text-slate-400">VİTES</div>
              <div
                className={`font-pixel text-3xl ${
                  hud.isShifting
                    ? 'text-slate-500'
                    : hud.gear === 0
                      ? 'text-sky-300'
                      : 'text-amber-400'
                }`}
              >
                {hud.gear === 0 ? 'N' : hud.gear}
              </div>
              <div className="text-[10px] text-slate-400">
                {hud.isShifting ? 'GEÇİŞ' : '6 İLERİ'}
              </div>
            </div>
          </div>

          {hasNos && (
            <div className="pixel-inset flex items-center gap-2 border-cyan-500/50 px-2.5 py-1.5">
              <div className="flex w-20 flex-col gap-1">
                <div className="flex items-center justify-between text-[9px]">
                  <span className="font-pixel text-cyan-300">NİTRO</span>
                  <span className="font-mono text-cyan-200">{Math.round(nosPct)}%</span>
                </div>
                <div className="h-3 w-full border border-cyan-700/80 bg-slate-950">
                  <div
                    className={`h-full transition-[width] duration-75 ${
                      hud.nosActive
                        ? 'bg-cyan-300 shadow-[0_0_8px_#67e8f9]'
                        : 'bg-sky-500'
                    }`}
                    style={{ width: `${nosPct}%` }}
                  />
                </div>
                <div className="text-[9px] text-slate-400">
                  +{playerPerf.nosBonusHp} BG
                </div>
              </div>

              <button
                type="button"
                disabled={hud.nosRemainingSec <= 0 || hud.phase !== 'racing'}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setNosPointer(true);
                }}
                onPointerUp={() => setNosPointer(false)}
                onPointerCancel={() => setNosPointer(false)}
                className={`pixel-btn flex h-14 w-16 select-none flex-col items-center justify-center ${
                  hud.nosRemainingSec <= 0
                    ? 'cursor-not-allowed border-slate-700 bg-slate-900 text-slate-500'
                    : nosPressed || hud.nosActive
                      ? 'border-cyan-200 bg-cyan-500/60 text-white shadow-[0_0_14px_#38bdf8]'
                      : 'border-cyan-400 bg-blue-950/80 text-cyan-200 hover:bg-blue-900'
                }`}
              >
                <span className="font-pixel text-xs">NOS</span>
                <span className="text-[8px] text-cyan-100/80">[BOŞLUK]</span>
              </button>
            </div>
          )}
        </div>

        {/* RIGHT CONTROLS: VİTES + & GAZ */}
        <div className="grid grid-cols-2 gap-2 md:col-span-3">
          <button
            type="button"
            onClick={() => handleShift(1)}
            className={`pixel-btn flex h-20 select-none flex-col items-center justify-center gap-1 ${
              shiftLightMode === 'red'
                ? 'border-rose-400 bg-rose-900/40 text-rose-100'
                : shiftLightMode === 'green'
                  ? 'border-emerald-400 bg-emerald-900/40 text-emerald-100'
                  : 'bg-[#141c2b] text-slate-100 hover:border-amber-400 hover:text-amber-200'
            }`}
          >
            <span className="font-pixel text-sm">VİTES +</span>
            <span className="text-[10px] text-slate-400">[E / →]</span>
          </button>

          <button
            type="button"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              setGasPointer(true);
            }}
            onPointerUp={() => setGasPointer(false)}
            onPointerCancel={() => setGasPointer(false)}
            className={`pixel-btn flex h-20 select-none flex-col items-center justify-center gap-1 ${
              throttlePressed
                ? 'border-emerald-400 bg-emerald-600/45 text-white shadow-[inset_0_0_16px_rgba(16,185,129,0.5)]'
                : 'bg-[#12211c] text-emerald-200 hover:border-emerald-400/70'
            }`}
          >
            <span className="font-pixel text-sm">GAZ</span>
            <span className="text-[10px] text-slate-400">[W / ↑]</span>
          </button>
        </div>
      </section>
    </div>
  );
}

interface TurboBoostGaugeProps {
  boostPsi: number;
  maxBoostPsi: number;
}

function TurboBoostGauge({ boostPsi, maxBoostPsi }: TurboBoostGaugeProps) {
  const pct = Math.max(0, Math.min(100, (boostPsi / Math.max(1, maxBoostPsi)) * 100));
  const nearPeak = pct >= 82;

  return (
    <div className="pixel-inset flex h-[108px] w-[72px] flex-col items-center justify-between border-sky-500/40 px-2 py-2">
      <div className="font-pixel text-[9px] text-sky-300">TURBO</div>
      <div className="relative h-12 w-5 overflow-hidden border border-slate-700 bg-slate-950">
        <div
          className={`absolute right-0 bottom-0 left-0 transition-[height] duration-75 ${
            nearPeak
              ? 'bg-gradient-to-t from-sky-500 via-cyan-300 to-amber-300'
              : 'bg-gradient-to-t from-blue-600 to-sky-400'
          }`}
          style={{ height: `${pct}%` }}
        />
      </div>
      <div className="text-center leading-none">
        <div className="font-mono text-xs font-bold text-white">
          {boostPsi.toFixed(1)}
        </div>
        <div className="text-[8px] text-slate-400">PSI</div>
      </div>
    </div>
  );
}

interface RpmTachometerProps {
  rpm: number;
  redlineRpm: number;
  maxScaleRpm: number;
  shiftLightMode: 'off' | 'green' | 'red';
}

function RpmTachometer({
  rpm,
  redlineRpm,
  maxScaleRpm,
  shiftLightMode,
}: RpmTachometerProps) {
  const clampedRpm = Math.max(0, Math.min(maxScaleRpm, rpm));
  const startAngleDeg = -135;
  const totalSweepDeg = 270;
  const needleAngleDeg = startAngleDeg + (clampedRpm / maxScaleRpm) * totalSweepDeg;
  const redlineStartDeg = startAngleDeg + (redlineRpm / maxScaleRpm) * totalSweepDeg;

  const cx = 68;
  const cy = 62;
  const radius = 50;

  const polarToCartesian = (deg: number, r: number) => {
    const rad = ((deg - 90) * Math.PI) / 180;
    return {
      x: cx + r * Math.cos(rad),
      y: cy + r * Math.sin(rad),
    };
  };

  const describeArc = (a0: number, a1: number, r: number) => {
    const start = polarToCartesian(a0, r);
    const end = polarToCartesian(a1, r);
    const largeArc = a1 - a0 > 180 ? 1 : 0;
    return `M ${start.x.toFixed(1)} ${start.y.toFixed(1)} A ${r} ${r} 0 ${largeArc} 1 ${end.x.toFixed(1)} ${end.y.toFixed(1)}`;
  };

  const maxTick = Math.round(maxScaleRpm / 1000);
  const ticks = Array.from({ length: maxTick + 1 }, (_, i) => i);

  return (
    <div className="pixel-inset relative flex items-center gap-2.5 px-2.5 py-1.5">
      <div className="relative h-[104px] w-[132px]">
        <svg viewBox="0 0 136 112" className="h-full w-full">
          <path
            d={describeArc(startAngleDeg, startAngleDeg + totalSweepDeg, radius)}
            fill="none"
            stroke="#1e293b"
            strokeWidth="7"
          />
          <path
            d={describeArc(redlineStartDeg, startAngleDeg + totalSweepDeg, radius)}
            fill="none"
            stroke="#ef4444"
            strokeWidth="7"
          />
          {ticks.map((t) => {
            const deg = startAngleDeg + (t / maxTick) * totalSweepDeg;
            const pOuter = polarToCartesian(deg, radius + 3);
            const pInner = polarToCartesian(deg, radius - 6);
            const pLabel = polarToCartesian(deg, radius - 14);
            const isRed = t * 1000 >= redlineRpm;
            return (
              <g key={t}>
                <line
                  x1={pOuter.x}
                  y1={pOuter.y}
                  x2={pInner.x}
                  y2={pInner.y}
                  stroke={isRed ? '#f87171' : '#94a3b8'}
                  strokeWidth="2"
                />
                <text
                  x={pLabel.x}
                  y={pLabel.y + 3}
                  textAnchor="middle"
                  fontSize="8"
                  fontFamily="monospace"
                  fontWeight="bold"
                  fill={isRed ? '#fca5a5' : '#cbd5e1'}
                >
                  {t}
                </text>
              </g>
            );
          })}

          <g transform={`rotate(${needleAngleDeg} ${cx} ${cy})`}>
            <polygon
              points={`${cx - 2.5},${cy + 8} ${cx + 2.5},${cy + 8} ${cx},${cy - 44}`}
              fill="#f59e0b"
            />
            <circle cx={cx} cy={cy} r="5" fill="#e2e8f0" stroke="#0f172a" strokeWidth="2" />
          </g>

          <text
            x={cx}
            y={cy + 27}
            textAnchor="middle"
            fontSize="11"
            fontFamily="monospace"
            fontWeight="bold"
            fill="#f8fafc"
          >
            {Math.round(clampedRpm)}
          </text>
          <text
            x={cx}
            y={cy + 37}
            textAnchor="middle"
            fontSize="7"
            fontFamily="monospace"
            fill="#94a3b8"
          >
            DEVİR (RPM)
          </text>
        </svg>
      </div>

      {/* Dedicated VİTES IŞIĞI (Shift Light) */}
      <div className="flex flex-col items-center gap-1.5 pr-1">
        <div
          className={`h-7 w-7 border-2 ${
            shiftLightMode === 'red'
              ? 'animate-pulse border-rose-200 bg-rose-500 shadow-[0_0_16px_#ef4444]'
              : shiftLightMode === 'green'
                ? 'border-emerald-200 bg-emerald-400 shadow-[0_0_14px_#34d399]'
                : 'border-slate-700 bg-slate-900'
          }`}
        />
        <span className="font-pixel text-center text-[9px] leading-tight text-slate-300">
          VİTES
          <br />
          IŞIĞI
        </span>
      </div>
    </div>
  );
}
