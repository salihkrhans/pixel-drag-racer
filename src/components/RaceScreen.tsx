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
import { useIsTouchDevice } from '../hooks/useIsTouchDevice';
import { LanLobbyModal } from './LanLobbyModal';
import { LanRoomClient, type LanSessionSnapshot } from '../network/LanRoomClient';
import {
  extractTelemetrySnapshot,
  type LanTelemetrySnapshot,
} from '../network/lanProtocol';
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
  playerName: string;
  car: Car;
  garageCars: Car[];
  defeatedBossIds: string[];
  initialRaceMode?: RaceModeId;
  autoOpenLanLobby?: boolean;
  lanOpenRequestId?: number;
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
  playerName,
  car,
  garageCars,
  defeatedBossIds,
  initialRaceMode = 'quick',
  autoOpenLanLobby = false,
  lanOpenRequestId = 0,
  onRaceComplete,
  onReturnGarage,
}: RaceScreenProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isTouchDevice = useIsTouchDevice();
  const [raceRunId, setRaceRunId] = useState(0);
  const [setupDrawerOpen, setSetupDrawerOpen] = useState(false);
  const [lanModalOpen, setLanModalOpen] = useState<boolean>(() =>
    Boolean(autoOpenLanLobby && initialRaceMode === 'lan')
  );
  const [lanRematchVoted, setLanRematchVoted] = useState(false);
  const [summary, setSummary] = useState<RaceSummaryResult | null>(null);
  const [throttlePressed, setThrottlePressed] = useState(false);
  const [brakePressed, setBrakePressed] = useState(false);
  const [nosPressed, setNosPressed] = useState(false);

  const lanClient = useMemo(() => new LanRoomClient(), []);
  const [lanSession, setLanSession] = useState<LanSessionSnapshot>(() =>
    lanClient.getSnapshot()
  );
  const lanSessionRef = useRef(lanSession);
  lanSessionRef.current = lanSession;
  const remoteTelemetryRef = useRef<LanTelemetrySnapshot | null>(null);

  useEffect(() => {
    const unsub = lanClient.subscribe(setLanSession);
    return () => {
      unsub();
      lanClient.disconnect();
    };
  }, [lanClient]);

  // Phase 4 & 6: Race Mode, Multi-Distance, Track Condition, Boss & 3-Round Tournament
  const [raceMode, setRaceMode] = useState<RaceModeId>(initialRaceMode);

  useEffect(() => {
    if (lanOpenRequestId > 0) {
      setRaceMode('lan');
      setSetupDrawerOpen(false);
      setLanModalOpen(true);
    }
  }, [lanOpenRequestId]);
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
    if (raceMode === 'lan' && lanSession.opponent) {
      const oppPerf = computeCarPerformance(lanSession.opponent.car);
      return {
        rivalCar: lanSession.opponent.car,
        rivalPerf: oppPerf,
        rivalClassLabel: `${oppPerf.performanceClass} ${oppPerf.performanceRating}`,
        activeRewards: {
          winCash: Math.round(baseTierRewards.winCash * distanceOpt.rewardMultiplier),
          lossCash: Math.round(baseTierRewards.lossCash * distanceOpt.rewardMultiplier),
        },
      };
    }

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
    lanSession.opponent,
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
    setSetupDrawerOpen(false);
    const sim = simRef.current;
    if (sim.phase !== 'burnout') return;

    if (raceModeRef.current === 'lan') {
      const sess = lanSessionRef.current;
      if (!sess.roomCode || !sess.opponent) {
        setLanModalOpen(true);
        return;
      }
      lanClient.sendReadyStage(!sess.selfReady, sim.playerState.tireTempC);
      return;
    }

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
    if (raceMode === 'lan') {
      setLanRematchVoted(true);
      lanClient.sendRematchVote();
      return;
    }
    if (raceMode === 'tournament' && summary) {
      if (summary.won && tournamentRound < 3) {
        setTournamentRound((prev) => (prev + 1) as 1 | 2 | 3);
      } else {
        setTournamentRound(1);
      }
    }
    setSummary(null);
    setRaceRunId((prev) => prev + 1);
  }, [lanClient, raceMode, summary, tournamentRound]);

  // Sync guest race config & active car with LAN room
  useEffect(() => {
    if (raceMode !== 'lan' || !lanSession.roomCode) return;
    if (lanSession.slot === 'guest') {
      setDistanceId(lanSession.config.distanceId);
      setConditionId(lanSession.config.conditionId);
    }
  }, [raceMode, lanSession.roomCode, lanSession.slot, lanSession.config]);

  useEffect(() => {
    if (raceMode === 'lan' && lanSession.roomCode) {
      lanClient.updateCar(car);
    }
  }, [car, lanClient, raceMode, lanSession.roomCode]);

  // Register LAN room event handlers for synchronized countdown, telemetry, and results
  useEffect(() => {
    lanClient.setEventHandlers({
      onCountdownStart: () => {
        const sim = simRef.current;
        const preservedPlayerTemp = sim.playerState.tireTempC;
        const preservedRivalTemp = lanSessionRef.current.opponentTireTempC || 88;
        remoteTelemetryRef.current = null;
        sim.phase = 'staging';
        sim.treeState = 'staged';
        sim.stagingTimerSec = 0;
        sim.raceElapsedFromGreenSec = 0;
        sim.finishWaitSec = 0;
        sim.rewardDispatched = false;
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
        soundEngine.playTreeBeep('amber');
      },
      onOpponentTelemetry: (remote) => {
        remoteTelemetryRef.current = remote;
      },
      onOpponentFalseStart: () => {
        // Server immediately emits race_result
      },
      onRaceResult: ({ winnerSlot, hostResult, guestResult }) => {
        const sim = simRef.current;
        sim.phase = 'finished';
        soundEngine.stopEngine();
        if (sim.rewardDispatched) return;
        sim.rewardDispatched = true;

        const sess = lanSessionRef.current;
        const isHost = sess.slot === 'host';
        const selfRes = isHost ? hostResult : guestResult;
        const oppRes = isHost ? guestResult : hostResult;
        const won = winnerSlot === sess.slot;
        const rewardCash = won
          ? rewardsRef.current.winCash
          : rewardsRef.current.lossCash;

        const result: RaceSummaryResult = {
          won,
          rewardCash,
          distanceM: distanceOptRef.current.meters,
          distanceLabelTr: distanceOptRef.current.labelTr,
          conditionLabelTr: conditionOptRef.current.labelTr,
          playerEtSec: selfRes.falseStart ? 0 : selfRes.finishTimeSec,
          playerReactionSec: selfRes.falseStart ? 0 : selfRes.reactionTimeSec,
          playerTrapSpeedKmh: selfRes.falseStart ? 0 : selfRes.trapSpeedKmh,
          rivalName: `${oppRes.name} (${rivalCarRef.current.name})`,
          rivalClassLabel: rivalClassLabelRef.current,
          rivalEtSec: oppRes.falseStart ? 0 : oppRes.finishTimeSec,
          rivalReactionSec: oppRes.falseStart ? 0 : oppRes.reactionTimeSec,
          rivalTrapSpeedKmh: oppRes.falseStart ? 0 : oppRes.trapSpeedKmh,
        };
        setLanRematchVoted(false);
        setSummary(result);
        onRaceCompleteRef.current(result);
      },
      onRematchStart: () => {
        remoteTelemetryRef.current = null;
        setLanRematchVoted(false);
        setSummary(null);
        setRaceRunId((prev) => prev + 1);
      },
    });
  }, [lanClient]);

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
    let netSyncAccumSec = 0;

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
          if (raceModeRef.current === 'lan') {
            lanClient.sendFalseStart();
          }
        }

        if (playerEvents.spawnTireSmoke > 0.05) {
          renderer.spawnTireSmoke(
            pCar,
            sim.playerState,
            'player',
            playerEvents.spawnTireSmoke
          );
        }

        if (
          (pCar.ecuTuneStage ?? 0) > 0 &&
          sim.phase !== 'finished' &&
          (playerInput.throttle > 0 || sim.playerState.nosActive)
        ) {
          const rpmNorm = Math.max(
            0.3,
            Math.min(
              1,
              (sim.playerState.rpm - 1800) /
                Math.max(1000, pPerf.effectiveEngine.redlineRpm - 1800)
            )
          );
          renderer.spawnBlackExhaustSmoke(
            pCar,
            sim.playerState,
            'player',
            sim.playerState.nosActive ? 1.15 : rpmNorm
          );
        }

        // 3. Step Rival physics (LAN remote snapshot OR AI driver)
        if (raceModeRef.current === 'lan') {
          const remote = remoteTelemetryRef.current;
          if (remote) {
            const prevBackfire = sim.rivalState.backfireTimerSec;
            const prevDist = sim.rivalState.distanceM;
            const extrapolatedDist =
              sim.phase === 'racing' && !remote.finished
                ? Math.max(prevDist, remote.distanceM) + remote.speedMs * dt * 0.25
                : remote.distanceM;

            sim.rivalState.distanceM = Math.min(distOpt.meters, extrapolatedDist);
            sim.rivalState.speedMs = remote.speedMs;
            sim.rivalState.rpm = remote.rpm;
            sim.rivalState.gear = remote.gear;
            sim.rivalState.tireTempC = remote.tireTempC;
            sim.rivalState.wheelSlip = remote.wheelSlip;
            sim.rivalState.wheelAngleRad +=
              (remote.speedMs / Math.max(0.2, rCar.wheelRadiusM)) * dt +
              remote.wheelSlip * 0.35;
            sim.rivalState.shiftTimerSec = remote.shiftTimerSec;
            sim.rivalState.revLimiterActive = remote.revLimiterActive;
            sim.rivalState.backfireTimerSec = remote.backfireTimerSec;
            sim.rivalState.boostPsi = remote.boostPsi;
            sim.rivalState.nosRemainingSec = remote.nosRemainingSec;
            sim.rivalState.nosMaxSec = remote.nosMaxSec;
            sim.rivalState.nosActive = remote.nosActive;
            sim.rivalState.hasLaunched = remote.hasLaunched;
            sim.rivalState.reactionTimeSec = remote.reactionTimeSec;
            sim.rivalState.finished = remote.finished;
            sim.rivalState.finishTimeSec = remote.finishTimeSec;
            sim.rivalState.trapSpeedKmh = remote.trapSpeedKmh;

            if (remote.wheelSlip > 0.15) {
              renderer.spawnTireSmoke(rCar, sim.rivalState, 'rival', remote.wheelSlip);
            }
            if (remote.backfireTimerSec > 0.18 && prevBackfire <= 0.05) {
              renderer.spawnExhaustFlame(rCar, sim.rivalState, 'rival');
            }
          }

          // Stream local telemetry at 25 Hz during LAN match
          netSyncAccumSec += dt;
          if (netSyncAccumSec >= 0.04) {
            netSyncAccumSec = 0;
            const sess = lanSessionRef.current;
            if (sess.roomCode && sess.opponent) {
              lanClient.sendTelemetry(extractTelemetrySnapshot(sim.playerState));
            }
          }
        } else {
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
          if (raceModeRef.current === 'lan') {
            if (playerEvents.justCrossedFinish && !sim.rewardDispatched) {
              const pRt = sim.playerState.reactionTimeSec ?? 0.3;
              const pEt =
                sim.playerState.finishTimeSec ??
                Math.max(5, sim.raceElapsedFromGreenSec - pRt);
              const pTrap =
                sim.playerState.trapSpeedKmh ?? sim.playerState.speedMs * 3.6;
              lanClient.sendFinishRun(pRt, pEt, pTrap);
              lanClient.sendTelemetry(extractTelemetrySnapshot(sim.playerState));
            }
          } else {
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
  const tireInWindow = hud.tireTempC >= idealMinC && hud.tireTempC <= idealMaxC;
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
  const rpmPct = Math.max(0, Math.min(100, (hud.rpm / maxScaleRpm) * 100));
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
    <div className="relative flex h-full min-h-0 w-full flex-col overflow-hidden bg-[#070a11]">
      {/* COMPACT TOP RACE SETUP & TELEMETRY STRIP */}
      <section className="relative z-20 shrink-0 border-b border-[#252e3f] bg-[#0d111a]/95 px-2 py-1.5 sm:px-3">
        <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-1.5">
          {/* Row 1: Mode, Distance, Condition (only visible pre-race or compact summary) */}
          {!setupLocked && (
            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setRaceMode('quick');
                    setSetupDrawerOpen(false);
                  }}
                  className={`pixel-btn px-2 py-1 font-pixel text-[10px] ${
                    raceMode === 'quick'
                      ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                      : 'bg-[#121824] text-slate-300 hover:border-slate-500'
                  }`}
                >
                  SERBEST
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRaceMode('boss');
                    setConditionId(selectedBoss.defaultCondition);
                    setDistanceId('quarter');
                    setSetupDrawerOpen(true);
                  }}
                  className={`pixel-btn px-2 py-1 font-pixel text-[10px] ${
                    raceMode === 'boss'
                      ? 'border-rose-400 bg-rose-500/20 text-rose-200'
                      : 'bg-[#121824] text-slate-300 hover:border-slate-500'
                  }`}
                >
                  PATRON ({selectedBoss.order}/{CAREER_BOSSES.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRaceMode('tournament');
                    setTournamentRound(1);
                    setDistanceId('quarter');
                    setSetupDrawerOpen(true);
                  }}
                  className={`pixel-btn px-2 py-1 font-pixel text-[10px] ${
                    raceMode === 'tournament'
                      ? 'border-fuchsia-400 bg-fuchsia-500/20 text-fuchsia-200'
                      : 'bg-[#121824] text-slate-300 hover:border-slate-500'
                  }`}
                >
                  TURNUVA ({tournamentRound}/3)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRaceMode('lan');
                    setSetupDrawerOpen(false);
                    if (!lanSession.roomCode || !lanSession.opponent) {
                      setLanModalOpen(true);
                    }
                  }}
                  className={`pixel-btn inline-flex items-center gap-1.5 whitespace-nowrap px-2 py-1 font-pixel text-[10px] ${
                    raceMode === 'lan'
                      ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                      : 'border-cyan-500/50 bg-[#121824] text-cyan-300 hover:border-cyan-400'
                  }`}
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  <span>LAN / HOTSPOT</span>
                </button>
              </div>

              {raceMode === 'lan' && (
                <button
                  type="button"
                  onClick={() => setLanModalOpen(true)}
                  className={`pixel-btn shrink-0 px-2 py-1 font-pixel text-[10px] ${
                    lanSession.roomCode && lanSession.opponent
                      ? 'border-emerald-400/70 bg-emerald-950/50 text-emerald-200'
                      : 'border-cyan-400/70 bg-cyan-950/50 text-cyan-200'
                  }`}
                >
                  {lanSession.roomCode
                    ? `ODA: ${lanSession.roomCode}${lanSession.rttMs !== null ? ` • ${lanSession.rttMs}ms` : ''}`
                    : 'LAN LOBİ AÇ'}
                </button>
              )}

              {(raceMode === 'boss' || raceMode === 'tournament') && (
                <button
                  type="button"
                  onClick={() => setSetupDrawerOpen((v) => !v)}
                  className={`pixel-btn shrink-0 px-2 py-1 font-pixel text-[10px] ${
                    setupDrawerOpen
                      ? 'border-amber-400 bg-amber-500/15 text-amber-300'
                      : 'bg-[#141b29] text-slate-200'
                  }`}
                >
                  {setupDrawerOpen ? '▲ LİSTEYİ GİZLE' : '▼ SEÇİM / FİKSTÜR'}
                </button>
              )}

              <div className="mx-0.5 h-4 w-px shrink-0 bg-slate-800" />

              <div className="flex shrink-0 items-center gap-1">
                {RACE_DISTANCE_OPTIONS.map((opt) => {
                  const lockedByLanGuest =
                    raceMode === 'lan' && lanSession.roomCode !== null && lanSession.slot === 'guest';
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={lockedByLanGuest}
                      onClick={() => {
                        setDistanceId(opt.id);
                        if (raceMode === 'lan' && lanSession.slot === 'host') {
                          lanClient.updateConfig({
                            distanceId: opt.id,
                            conditionId,
                          });
                        }
                      }}
                      className={`pixel-btn px-2 py-1 font-pixel text-[10px] ${
                        distanceId === opt.id
                          ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                          : 'bg-[#121824] text-slate-400 hover:text-slate-200'
                      } ${lockedByLanGuest ? 'cursor-not-allowed opacity-60' : ''}`}
                    >
                      {opt.labelTr}
                    </button>
                  );
                })}
              </div>

              <div className="mx-0.5 h-4 w-px shrink-0 bg-slate-800" />

              <div className="flex shrink-0 items-center gap-1">
                {TRACK_CONDITION_OPTIONS.map((cond) => {
                  const lockedByLanGuest =
                    raceMode === 'lan' && lanSession.roomCode !== null && lanSession.slot === 'guest';
                  return (
                    <button
                      key={cond.id}
                      type="button"
                      disabled={lockedByLanGuest}
                      onClick={() => {
                        setConditionId(cond.id);
                        if (raceMode === 'lan' && lanSession.slot === 'host') {
                          lanClient.updateConfig({
                            distanceId,
                            conditionId: cond.id,
                          });
                        }
                      }}
                      className={`pixel-btn px-2 py-1 font-pixel text-[10px] ${
                        conditionId === cond.id
                          ? cond.isRain
                            ? 'border-cyan-400 bg-cyan-950/70 text-cyan-200'
                            : cond.isNight
                              ? 'border-indigo-400 bg-indigo-950/70 text-indigo-200'
                              : 'border-amber-400 bg-amber-950/50 text-amber-200'
                          : 'bg-[#121824] text-slate-400 hover:text-slate-200'
                      } ${lockedByLanGuest ? 'cursor-not-allowed opacity-60' : ''}`}
                    >
                      {cond.labelTr}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Row 2: Compact Distance Progress + Stage Action / Clock + Tire Temp */}
          <div className="flex items-center justify-between gap-2 sm:gap-3">
            {/* Distance bar */}
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <span className="hidden font-pixel text-[10px] text-slate-400 sm:inline">
                {distanceOpt.meters}m
              </span>
              <div className="pixel-inset relative h-4 flex-1 overflow-hidden px-1">
                {[25, 50, 75].map((pct) => (
                  <div
                    key={pct}
                    className="absolute top-0 bottom-0 w-px bg-slate-700/60"
                    style={{ left: `${pct}%` }}
                  />
                ))}
                <div
                  className="absolute top-0.5 h-1.5 w-3 -translate-x-1/2 bg-sky-400 shadow-[0_0_5px_#38bdf8]"
                  style={{ left: `${Math.max(3, Math.min(97, rivalPct))}%` }}
                />
                <div
                  className="absolute bottom-0.5 h-1.5 w-3 -translate-x-1/2 bg-amber-400 shadow-[0_0_5px_#fbbf24]"
                  style={{ left: `${Math.max(3, Math.min(97, playerPct))}%` }}
                />
              </div>
              <span className="shrink-0 font-mono text-[11px] font-bold text-amber-300">
                {Math.round(hud.playerDistanceM)}m
              </span>
            </div>

            {/* Center Stage Action or Live Timer */}
            <div className="flex shrink-0 items-center gap-2">
              <span className="hidden rounded border border-emerald-500/40 bg-emerald-950/40 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300 md:inline">
                +{activeRewards.winCash.toLocaleString('tr-TR')} $
              </span>
              {conditionOpt.isRain && (
                <span className="hidden rounded border border-cyan-400/50 bg-cyan-950/60 px-1.5 py-0.5 font-mono text-[10px] text-cyan-200 lg:inline">
                  ISLAK %78
                </span>
              )}
              {hud.phase === 'burnout' ? (
                raceMode === 'lan' ? (
                  !lanSession.roomCode || !lanSession.opponent ? (
                    <button
                      type="button"
                      onClick={() => setLanModalOpen(true)}
                      className="pixel-btn border-cyan-400 bg-cyan-500/25 px-2.5 py-1 font-pixel text-[10px] font-bold text-cyan-200 hover:bg-cyan-500/35 sm:px-3 sm:text-[11px]"
                    >
                      {lanSession.roomCode ? 'RAKİP BEKLENİYOR...' : 'LAN LOBİ AÇ'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleAdvanceToStaging}
                      className={`pixel-btn px-2.5 py-1 font-pixel text-[10px] font-bold sm:px-3 sm:text-[11px] ${
                        lanSession.selfReady
                          ? 'border-cyan-300 bg-cyan-600/40 text-cyan-100'
                          : tireInWindow
                            ? 'border-emerald-300 bg-emerald-400 text-slate-950 shadow-[0_0_12px_rgba(52,211,153,0.45)] hover:bg-emerald-300'
                            : 'border-amber-300 bg-amber-500 text-slate-950 hover:bg-amber-400'
                      }`}
                    >
                      {lanSession.selfReady
                        ? 'RAKİP HAZIRLANIYOR...'
                        : lanSession.opponentReady
                          ? 'RAKİP HAZIR — ÇİZGİYE GEÇ!'
                          : 'ÇİZGİYE GEÇ (STAGE)'}
                    </button>
                  )
                ) : (
                  <button
                    type="button"
                    onClick={handleAdvanceToStaging}
                    className={`pixel-btn px-2.5 py-1 font-pixel text-[10px] font-bold sm:px-3 sm:text-[11px] ${
                      tireInWindow
                        ? 'border-emerald-300 bg-emerald-400 text-slate-950 shadow-[0_0_12px_rgba(52,211,153,0.45)] hover:bg-emerald-300'
                        : 'border-amber-300 bg-amber-500 text-slate-950 hover:bg-amber-400'
                    }`}
                  >
                    ÇİZGİYE GEÇ (STAGE)
                  </button>
                )
              ) : hud.phase === 'staging' ? (
                <span className="rounded border border-amber-400/70 bg-amber-950/60 px-2 py-0.5 font-pixel text-[10px] text-amber-300">
                  {hud.treeState === 'staged' ? 'HAZIRLAN' : 'YEŞİLİ BEKLE'}
                </span>
              ) : (
                <span className="rounded border border-slate-700 bg-slate-900/90 px-2 py-0.5 font-mono text-xs font-bold text-white">
                  {hud.raceClockSec.toFixed(2)} sn
                </span>
              )}
            </div>

            {/* Compact Tire Temp */}
            <div className="flex w-28 shrink-0 items-center gap-1.5 sm:w-44">
              <div className="pixel-inset relative h-3.5 flex-1 overflow-hidden">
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
              <span className={`font-mono text-[10px] font-bold ${tireStatus.colorClass}`}>
                {Math.round(hud.tireTempC)}°C
              </span>
            </div>
          </div>
        </div>

        {/* Floating Boss / Tournament Picker Overlay (never pushes canvas) */}
        {setupDrawerOpen && !setupLocked && (raceMode === 'boss' || raceMode === 'tournament') && (
          <div className="pixel-panel absolute top-full right-2 left-2 z-30 mx-auto mt-1 max-h-[65dvh] max-w-[1200px] overflow-y-auto p-3 shadow-2xl">
            {raceMode === 'tournament' ? (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-pixel text-fuchsia-300">
                    ELEME TURNUVASI — SINIF {playerPerf.performanceClass}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="border border-amber-400/60 bg-amber-950/50 px-2 py-0.5 font-pixel text-[10px] text-amber-300">
                      ★ ŞAMPİYONLUK: {tournamentChampionPrize.toLocaleString('tr-TR')} $
                    </span>
                    <button
                      type="button"
                      onClick={() => setSetupDrawerOpen(false)}
                      className="pixel-btn bg-slate-900 px-2 py-0.5 font-pixel text-[10px] text-slate-300"
                    >
                      KAPAT
                    </button>
                  </div>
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
            ) : (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-pixel text-xs text-rose-300">
                    KARİYER PATRONU SEÇ
                  </span>
                  <button
                    type="button"
                    onClick={() => setSetupDrawerOpen(false)}
                    className="pixel-btn bg-slate-900 px-2 py-0.5 font-pixel text-[10px] text-slate-300"
                  >
                    KAPAT
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                  {CAREER_BOSSES.map((boss) => {
                    const isSelected = boss.id === selectedBoss.id;
                    const isDefeated = defeatedBossIds.includes(boss.id);
                    return (
                      <button
                        key={boss.id}
                        type="button"
                        onClick={() => {
                          handleSelectBoss(boss);
                          setSetupDrawerOpen(false);
                        }}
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
          </div>
        )}
      </section>

      {/* FULL-VIEWPORT DRAG STRIP CANVAS */}
      <section className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-[#090d16]">
        <canvas
          ref={canvasRef}
          width={DragStripRenderer.LOGICAL_WIDTH}
          height={DragStripRenderer.LOGICAL_HEIGHT}
          className="pixel-canvas h-full w-full object-contain"
        />

        {/* Live Badges: Wheelspin & NOS Active */}
        <div className="pointer-events-none absolute top-2 left-2 z-10 flex flex-col gap-1">
          {hud.phase === 'racing' && hud.wheelSlip > 0.25 && (
            <div className="border border-amber-400 bg-amber-950/85 px-2 py-0.5 font-pixel text-[11px] text-amber-300 shadow-lg">
              PATİNAJ!
            </div>
          )}
          {hud.nosActive && (
            <div className="border border-cyan-300 bg-blue-950/90 px-2 py-0.5 font-pixel text-[11px] text-cyan-200 shadow-[0_0_12px_#38bdf8]">
              NİTRO AKTİF! (+{playerPerf.nosBonusHp} BG)
            </div>
          )}
        </div>

        {/* Live Reaction Time Toast */}
        {hud.phase === 'racing' && hud.playerReactionSec !== null && (
          <div className="pointer-events-none absolute top-2 right-2 z-10 border border-emerald-400/70 bg-slate-950/85 px-2 py-0.5 font-mono text-[11px] text-emerald-300">
            TEPKİ: {hud.playerReactionSec.toFixed(3)} sn
          </div>
        )}

        {/* FLOATING COMPACT BOTTOM-CENTER TELEMETRY CLUSTER */}
        <div className="safe-pb pointer-events-none absolute bottom-1 left-1/2 z-20 -translate-x-1/2">
          <div className="flex items-center gap-2.5 rounded-lg border border-slate-700/80 bg-slate-950/80 px-3 py-1.5 shadow-xl backdrop-blur-md">
            <div className="flex flex-col items-end leading-none">
              <span className="font-mono text-lg font-bold text-sky-300 sm:text-xl">
                {Math.round(hud.speedKmh)}
              </span>
              <span className="font-pixel text-[8px] text-slate-400">KM/S</span>
            </div>

            <div className="flex w-28 flex-col gap-1 sm:w-40">
              <div className="flex items-center justify-between font-mono text-[10px]">
                <span className="font-bold text-slate-200">{Math.round(hud.rpm)} RPM</span>
                {hasTurbo && (
                  <span className="text-cyan-300">{hud.boostPsi.toFixed(1)} PSI</span>
                )}
              </div>
              <div className="h-2 w-full overflow-hidden rounded-sm border border-slate-700 bg-slate-950">
                <div
                  className={`h-full transition-[width] duration-75 ${
                    shiftLightMode === 'red'
                      ? 'bg-rose-500'
                      : shiftLightMode === 'green'
                        ? 'bg-emerald-400'
                        : 'bg-amber-400'
                  }`}
                  style={{ width: `${rpmPct}%` }}
                />
              </div>
              {hasNos && (
                <div className="flex items-center gap-1.5">
                  <span className="font-pixel text-[8px] text-cyan-300">NOS</span>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-sm bg-slate-900">
                    <div
                      className={`h-full ${hud.nosActive ? 'bg-cyan-300' : 'bg-sky-500'}`}
                      style={{ width: `${nosPct}%` }}
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <div
                className={`flex h-9 w-9 items-center justify-center rounded border bg-slate-900/90 font-pixel text-lg ${
                  hud.isShifting
                    ? 'border-slate-700 text-slate-500'
                    : hud.gear === 0
                      ? 'border-sky-500/60 text-sky-300'
                      : 'border-amber-400/70 text-amber-400'
                }`}
              >
                {hud.gear === 0 ? 'N' : hud.gear}
              </div>
              <span
                className={`h-3.5 w-3.5 rounded-full border ${
                  shiftLightMode === 'red'
                    ? 'animate-pulse border-rose-200 bg-rose-500 shadow-[0_0_10px_#ef4444]'
                    : shiftLightMode === 'green'
                      ? 'border-emerald-200 bg-emerald-400 shadow-[0_0_10px_#34d399]'
                      : 'border-slate-700 bg-slate-900'
                }`}
              />
            </div>
          </div>
        </div>

        {/* MOBILE / TOUCH EDGE CONTROLS (overlaid along left & right edges, never shrinking track) */}
        {isTouchDevice && !summary && hud.phase !== 'false_start' && (
          <div className="safe-pl safe-pr safe-pb pointer-events-none absolute inset-x-0 bottom-0 top-0 z-20 flex items-end justify-between px-2 pb-2">
            {/* Left Edge: VİTES - above FREN */}
            <div className="pointer-events-auto flex flex-col gap-2">
              <button
                type="button"
                onClick={() => handleShift(-1)}
                className="pixel-btn flex h-12 w-16 touch-none select-none items-center justify-center rounded-lg border-slate-600/80 bg-slate-950/70 font-pixel text-xs text-sky-200 backdrop-blur-sm active:scale-95"
              >
                VİTES -
              </button>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setBrakePointer(true);
                }}
                onPointerUp={() => setBrakePointer(false)}
                onPointerCancel={() => setBrakePointer(false)}
                className={`pixel-btn flex h-16 w-16 touch-none select-none items-center justify-center rounded-lg font-pixel text-xs backdrop-blur-sm ${
                  brakePressed
                    ? 'border-rose-400 bg-rose-600/70 text-white shadow-[0_0_14px_rgba(244,63,94,0.5)]'
                    : 'border-rose-500/60 bg-slate-950/70 text-rose-200'
                }`}
              >
                FREN
              </button>
            </div>

            {/* Right Edge: optional NOS, VİTES +, GAZ */}
            <div className="pointer-events-auto flex flex-col items-end gap-2">
              {hasNos && (
                <button
                  type="button"
                  disabled={hud.nosRemainingSec <= 0 || hud.phase !== 'racing'}
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    setNosPointer(true);
                  }}
                  onPointerUp={() => setNosPointer(false)}
                  onPointerCancel={() => setNosPointer(false)}
                  className={`pixel-btn flex h-11 w-16 touch-none select-none items-center justify-center rounded-lg font-pixel text-xs backdrop-blur-sm ${
                    hud.nosRemainingSec <= 0 || hud.phase !== 'racing'
                      ? 'border-slate-800 bg-slate-950/50 text-slate-600'
                      : nosPressed || hud.nosActive
                        ? 'border-cyan-200 bg-cyan-500/75 text-white shadow-[0_0_14px_#38bdf8]'
                        : 'border-cyan-400/70 bg-blue-950/75 text-cyan-200'
                  }`}
                >
                  NOS
                </button>
              )}
              <button
                type="button"
                onClick={() => handleShift(1)}
                className={`pixel-btn flex h-12 w-16 touch-none select-none items-center justify-center rounded-lg font-pixel text-xs backdrop-blur-sm active:scale-95 ${
                  shiftLightMode === 'red'
                    ? 'border-rose-400 bg-rose-900/75 text-rose-100'
                    : shiftLightMode === 'green'
                      ? 'border-emerald-400 bg-emerald-900/75 text-emerald-100'
                      : 'border-slate-600/80 bg-slate-950/70 text-amber-200'
                }`}
              >
                VİTES +
              </button>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setGasPointer(true);
                }}
                onPointerUp={() => setGasPointer(false)}
                onPointerCancel={() => setGasPointer(false)}
                className={`pixel-btn flex h-16 w-16 touch-none select-none items-center justify-center rounded-lg font-pixel text-xs backdrop-blur-sm ${
                  throttlePressed
                    ? 'border-emerald-400 bg-emerald-600/75 text-white shadow-[0_0_16px_rgba(16,185,129,0.55)]'
                    : 'border-emerald-500/60 bg-slate-950/70 text-emerald-200'
                }`}
              >
                GAZ
              </button>
            </div>
          </div>
        )}

        {/* False Start Disqualification Overlay */}
        {!summary && hud.phase === 'false_start' && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/75 p-3 backdrop-blur-[1px]">
            <div className="pixel-panel max-h-[92%] w-full max-w-md overflow-y-auto border-rose-500 p-4 text-center sm:p-5">
              <div className="font-pixel text-base text-rose-400 sm:text-lg">
                ERKEN KALKIŞ! (DİSKALİFİYE)
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-300">
                Yeşil ışık yanmadan önce gaz vererek başlangıç fotoselini ihlal ettin.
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
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-[2px]">
            <div className="pixel-panel max-h-[92%] w-full max-w-lg space-y-3 overflow-y-auto border-amber-400/80 p-4 sm:p-5">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                <div>
                  <div className="text-[10px] tracking-widest text-slate-400">
                    {summary.distanceLabelTr} • {summary.conditionLabelTr}
                  </div>
                  <h2
                    className={`mt-1 font-pixel text-lg sm:text-xl ${
                      summary.won ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {summary.won ? 'KAZANDIN!' : 'KAYBETTİN'}
                  </h2>
                  <div className="mt-0.5 text-[11px] text-slate-400">
                    Rakip: {summary.rivalName} ({summary.rivalClassLabel})
                  </div>
                </div>
                <div className="pixel-inset border-emerald-500/50 px-3 py-1.5 text-right">
                  <div className="text-[10px] text-slate-400">ÖDÜL</div>
                  <div className="font-pixel text-sm text-emerald-400 sm:text-base">
                    +{summary.rewardCash.toLocaleString('tr-TR')} $
                  </div>
                </div>
              </div>

              {summary.bossQuoteTr && (
                <div className="pixel-inset border-amber-500/40 px-3 py-2 text-xs italic text-slate-200">
                  {summary.bossQuoteTr}
                </div>
              )}

              {summary.tournamentChampion && (
                <div className="border-2 border-amber-400 bg-amber-950/60 px-3 py-2 text-center">
                  <div className="font-pixel text-xs text-amber-300 sm:text-sm">
                    ★ TURNUVA ŞAMPİYONU! (3/3 TUR KAZANILDI) ★
                  </div>
                  <div className="mt-1 text-xs text-white">
                    3.5x Büyük Şampiyon Ödülü (
                    <strong>+{summary.rewardCash.toLocaleString('tr-TR')} $</strong>)
                    hesabına yatırıldı!
                  </div>
                </div>
              )}

              {summary.tournamentRound && !summary.won && (
                <div className="border border-rose-500/70 bg-rose-950/50 px-3 py-2 text-center font-pixel text-xs text-rose-200">
                  {TOURNAMENT_ROUNDS[summary.tournamentRound - 1].nameTr.toUpperCase()}{' '}
                  TURUNDA ELENDİN!
                </div>
              )}

              {summary.pinkSlipNewlyUnlocked && summary.pinkSlipCar && (
                <div className="border-2 border-fuchsia-400 bg-fuchsia-950/60 px-3 py-2 text-center">
                  <div className="font-pixel text-xs text-fuchsia-200">
                    ★ PEMBE KAĞIT KAZANILDI! ★
                  </div>
                  <div className="mt-1 text-xs text-white">
                    <strong>{summary.pinkSlipCar.name}</strong> kalıcı olarak garajına
                    eklendi!
                  </div>
                </div>
              )}

              <div className="pixel-inset overflow-hidden text-xs">
                <div className="grid grid-cols-3 border-b border-slate-800 bg-slate-900/90 px-3 py-1.5 font-pixel text-[11px] text-slate-400">
                  <span>TELEMETRİ</span>
                  <span className="text-right text-amber-300">SEN</span>
                  <span className="text-right text-sky-300">RAKİP</span>
                </div>
                <div className="divide-y divide-slate-800/80 px-3 font-mono">
                  <div className="grid grid-cols-3 py-1.5">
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
                  <div className="grid grid-cols-3 py-1.5">
                    <span className="text-slate-300">Tepki Süresi</span>
                    <span className="text-right font-bold text-emerald-300">
                      {summary.playerReactionSec.toFixed(3)} sn
                    </span>
                    <span className="text-right text-slate-300">
                      {summary.rivalReactionSec.toFixed(3)} sn
                    </span>
                  </div>
                  <div className="grid grid-cols-3 py-1.5">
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

              <div className="flex flex-wrap justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onReturnGarage}
                  className="pixel-btn bg-[#182032] px-4 py-2 font-pixel text-xs text-slate-200 hover:border-slate-400"
                >
                  GARAJA DÖN
                </button>
                <button
                  type="button"
                  disabled={raceMode === 'lan' && lanRematchVoted}
                  onClick={handleRestartRace}
                  className="pixel-btn border-amber-400 bg-amber-500 px-4 py-2 font-pixel text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-60"
                >
                  {raceMode === 'lan'
                    ? lanRematchVoted
                      ? 'RAKİP ONAYI BEKLENİYOR...'
                      : 'TEKRAR YARIŞ (RÖVANŞ)'
                    : summary.tournamentRound
                      ? summary.won
                        ? TOURNAMENT_ROUNDS[summary.tournamentRound - 1].nextButtonTr
                        : 'YENİ TURNUVA BAŞLAT'
                      : 'TEKRAR YARIŞ'}
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {lanModalOpen && (
        <LanLobbyModal
          client={lanClient}
          session={lanSession}
          playerName={playerName}
          car={car}
          distanceId={distanceId}
          conditionId={conditionId}
          onClose={() => setLanModalOpen(false)}
        />
      )}
    </div>
  );
}
