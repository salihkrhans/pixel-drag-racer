import type {
  Car,
  RaceDistanceId,
  TrackConditionId,
  VehicleTelemetryState,
} from '../types/game';

export const DEFAULT_LAN_PORT = 3001;
export const LAN_HOST_STORAGE_KEY = 'pixel_drag_lan_host_v1';

export type LanSlot = 'host' | 'guest';

export interface LanRoomConfig {
  distanceId: RaceDistanceId;
  conditionId: TrackConditionId;
}

export interface LanPlayerSummary {
  slot: LanSlot;
  name: string;
  car: Car;
  ready: boolean;
}

export interface LanTelemetrySnapshot {
  distanceM: number;
  speedMs: number;
  rpm: number;
  gear: number;
  tireTempC: number;
  wheelSlip: number;
  wheelAngleRad: number;
  shiftTimerSec: number;
  revLimiterActive: boolean;
  backfireTimerSec: number;
  boostPsi: number;
  nosRemainingSec: number;
  nosMaxSec: number;
  nosActive: boolean;
  hasLaunched: boolean;
  reactionTimeSec: number | null;
  finished: boolean;
  finishTimeSec: number | null;
  trapSpeedKmh: number | null;
}

export interface LanRunnerResult {
  name: string;
  reactionTimeSec: number;
  finishTimeSec: number;
  trapSpeedKmh: number;
  falseStart: boolean;
}

export type LanClientMessage =
  | {
      type: 'create_room';
      playerName: string;
      car: Car;
      config: LanRoomConfig;
    }
  | {
      type: 'join_room';
      roomCode: string;
      playerName: string;
      car: Car;
    }
  | {
      type: 'update_car';
      car: Car;
    }
  | {
      type: 'update_config';
      config: LanRoomConfig;
    }
  | {
      type: 'ready_stage';
      ready: boolean;
      tireTempC: number;
    }
  | {
      type: 'telemetry';
      seq: number;
      state: LanTelemetrySnapshot;
    }
  | {
      type: 'false_start';
    }
  | {
      type: 'finish_run';
      reactionTimeSec: number;
      finishTimeSec: number;
      trapSpeedKmh: number;
    }
  | {
      type: 'rematch_vote';
    }
  | {
      type: 'leave_room';
    }
  | {
      type: 'ping';
      t: number;
    };

export type LanServerMessage =
  | {
      type: 'room_created';
      roomCode: string;
      slot: 'host';
      config: LanRoomConfig;
    }
  | {
      type: 'room_joined';
      roomCode: string;
      slot: 'guest';
      config: LanRoomConfig;
      opponent: LanPlayerSummary | null;
    }
  | {
      type: 'opponent_joined';
      opponent: LanPlayerSummary;
    }
  | {
      type: 'opponent_updated';
      opponent: LanPlayerSummary;
    }
  | {
      type: 'opponent_left';
    }
  | {
      type: 'config_updated';
      config: LanRoomConfig;
    }
  | {
      type: 'opponent_ready';
      ready: boolean;
      tireTempC: number;
    }
  | {
      type: 'start_countdown';
      serverTimeMs: number;
    }
  | {
      type: 'opponent_telemetry';
      seq: number;
      serverTimeMs: number;
      state: LanTelemetrySnapshot;
    }
  | {
      type: 'opponent_false_start';
    }
  | {
      type: 'race_result';
      winnerSlot: LanSlot | 'draw';
      hostResult: LanRunnerResult;
      guestResult: LanRunnerResult;
    }
  | {
      type: 'rematch_start';
    }
  | {
      type: 'error';
      code: string;
      messageTr: string;
    }
  | {
      type: 'pong';
      t: number;
      serverTimeMs: number;
    };

export function extractTelemetrySnapshot(
  state: VehicleTelemetryState
): LanTelemetrySnapshot {
  return {
    distanceM: state.distanceM,
    speedMs: state.speedMs,
    rpm: state.rpm,
    gear: state.gear,
    tireTempC: state.tireTempC,
    wheelSlip: state.wheelSlip,
    wheelAngleRad: state.wheelAngleRad,
    shiftTimerSec: state.shiftTimerSec,
    revLimiterActive: state.revLimiterActive,
    backfireTimerSec: state.backfireTimerSec,
    boostPsi: state.boostPsi,
    nosRemainingSec: state.nosRemainingSec,
    nosMaxSec: state.nosMaxSec,
    nosActive: state.nosActive,
    hasLaunched: state.hasLaunched,
    reactionTimeSec: state.reactionTimeSec,
    finished: state.finished,
    finishTimeSec: state.finishTimeSec,
    trapSpeedKmh: state.trapSpeedKmh,
  };
}

/**
 * Normalizes user-entered LAN/Hotspot IP or URL (supports bare IP like "192.168.43.1",
 * "192.168.43.1:3001", "http://192.168.43.1:3001", or "ws://...") into a WebSocket /ws URL.
 * Works identically in desktop browsers and Android APK WebViews.
 */
export function normalizeLanWsUrl(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return `ws://127.0.0.1:${DEFAULT_LAN_PORT}/ws`;
  }

  let candidate = trimmed;
  if (/^https?:\/\//i.test(candidate)) {
    candidate = candidate.replace(/^https:\/\//i, 'wss://').replace(/^http:\/\//i, 'ws://');
  } else if (!/^wss?:\/\//i.test(candidate)) {
    candidate = `ws://${candidate}`;
  }

  try {
    const parsed = new URL(candidate);
    if (!parsed.port) {
      parsed.port = String(DEFAULT_LAN_PORT);
    }
    if (!parsed.pathname || parsed.pathname === '/') {
      parsed.pathname = '/ws';
    }
    return parsed.toString();
  } catch {
    return `ws://127.0.0.1:${DEFAULT_LAN_PORT}/ws`;
  }
}

export function resolveDefaultLanHostInput(): string {
  if (typeof window === 'undefined') {
    return `127.0.0.1:${DEFAULT_LAN_PORT}`;
  }

  try {
    const saved = window.localStorage.getItem(LAN_HOST_STORAGE_KEY);
    if (saved && saved.trim()) {
      return saved.trim();
    }
  } catch {
    // ignore storage access issues
  }

  const host = window.location.hostname;
  const port = window.location.port;
  const isCapacitorOrLocalhost =
    !host ||
    host === 'localhost' ||
    host === '127.0.0.1' ||
    window.location.protocol === 'capacitor:' ||
    window.location.protocol === 'file:';

  if (isCapacitorOrLocalhost) {
    return `192.168.43.1:${DEFAULT_LAN_PORT}`;
  }

  return `${host}:${port || DEFAULT_LAN_PORT}`;
}
