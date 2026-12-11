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

export type LanAddressParseResult =
  | {
      ok: true;
      wsUrl: string;
      httpOrigin: string;
      normalizedHost: string;
    }
  | {
      ok: false;
      errorMessageTr: string;
    };

const IPV4_REGEX = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const HOSTNAME_REGEX =
  /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;

function sanitizeRawLanInput(rawInput: string): string {
  const cleaned = rawInput
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\u00A0/g, ' ')
    .trim()
    .replace(/^['"`]+|['"`]+$/g, '')
    .trim();

  // Collapse stray spaces around the host:port colon (e.g. "172.20.10.5 : 3001")
  return cleaned.replace(/\s*:\s*(\d+(?:[/?#].*)?)$/, ':$1');
}

/**
 * Parses and validates user-entered LAN/Hotspot IP, hostname, or URL
 * (e.g. "172.20.10.5:3001", "192.168.43.1", "http://172.20.10.5:3001", "ws://...").
 */
export function parseLanServerAddress(rawInput: string): LanAddressParseResult {
  const sanitized = sanitizeRawLanInput(rawInput);
  if (!sanitized) {
    return {
      ok: false,
      errorMessageTr: 'Sunucu adresi boş olamaz. Örn: 172.20.10.5:3001',
    };
  }

  const schemeMatch = sanitized.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):\/\//);
  let candidate = sanitized;
  if (schemeMatch) {
    const scheme = schemeMatch[1].toLowerCase();
    if (scheme !== 'http' && scheme !== 'https' && scheme !== 'ws' && scheme !== 'wss') {
      return {
        ok: false,
        errorMessageTr:
          'Geçersiz protokol. Örn: 172.20.10.5:3001 veya http://172.20.10.5:3001',
      };
    }
    candidate = candidate
      .replace(/^https:\/\//i, 'wss://')
      .replace(/^http:\/\//i, 'ws://');
  } else {
    candidate = `ws://${candidate}`;
  }

  if (/\s/.test(candidate)) {
    return {
      ok: false,
      errorMessageTr: 'Sunucu adresinde boşluk olmamalı. Örn: 172.20.10.5:3001',
    };
  }

  const afterScheme = candidate.slice(candidate.indexOf('://') + 3);
  const authority = afterScheme.split(/[/?#]/, 1)[0] ?? '';
  if (!authority || authority.includes('@')) {
    return {
      ok: false,
      errorMessageTr: 'Geçersiz sunucu adresi. Örn: 172.20.10.5:3001',
    };
  }

  let rawHost = '';
  let rawPort: string | undefined;
  let isBracketedIpv6 = false;

  if (authority.startsWith('[')) {
    const ipv6Match = authority.match(/^\[([^\]]+)\](?::(.*))?$/);
    if (!ipv6Match) {
      return {
        ok: false,
        errorMessageTr: 'Geçersiz sunucu adresi. Örn: 172.20.10.5:3001',
      };
    }
    isBracketedIpv6 = true;
    rawHost = ipv6Match[1];
    rawPort = ipv6Match[2];
  } else {
    const colonIdx = authority.indexOf(':');
    if (colonIdx !== -1) {
      rawHost = authority.slice(0, colonIdx);
      rawPort = authority.slice(colonIdx + 1);
      if (rawPort.includes(':')) {
        return {
          ok: false,
          errorMessageTr: 'Geçersiz port biçimi. Örn: 172.20.10.5:3001',
        };
      }
    } else {
      rawHost = authority;
    }
  }

  if (rawPort !== undefined) {
    if (!/^\d+$/.test(rawPort)) {
      return {
        ok: false,
        errorMessageTr: 'Geçersiz port numarası (1-65535). Örn: 172.20.10.5:3001',
      };
    }
    const portNum = Number(rawPort);
    if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
      return {
        ok: false,
        errorMessageTr: 'Geçersiz port numarası (1-65535). Örn: 172.20.10.5:3001',
      };
    }
  }

  if (!rawHost) {
    return {
      ok: false,
      errorMessageTr: 'Sunucu adresi boş olamaz. Örn: 172.20.10.5:3001',
    };
  }

  if (!isBracketedIpv6) {
    if (/^[0-9.]+$/.test(rawHost)) {
      if (!IPV4_REGEX.test(rawHost)) {
        return {
          ok: false,
          errorMessageTr: 'Geçersiz IPv4 adresi. Örn: 172.20.10.5:3001',
        };
      }
      const octetsValid = rawHost
        .split('.')
        .every((part) => Number(part) >= 0 && Number(part) <= 255);
      if (!octetsValid) {
        return {
          ok: false,
          errorMessageTr: 'Geçersiz IPv4 adresi. Örn: 172.20.10.5:3001',
        };
      }
    } else if (!HOSTNAME_REGEX.test(rawHost)) {
      return {
        ok: false,
        errorMessageTr: 'Geçersiz sunucu adresi. Örn: 172.20.10.5:3001',
      };
    }
  }

  try {
    const parsed = new URL(candidate);
    if (!parsed.port && parsed.protocol === 'ws:') {
      parsed.port = String(DEFAULT_LAN_PORT);
    }
    if (!parsed.pathname || parsed.pathname === '/') {
      parsed.pathname = '/ws';
    }
    const httpProto = parsed.protocol === 'wss:' ? 'https:' : 'http:';
    return {
      ok: true,
      wsUrl: parsed.toString(),
      httpOrigin: `${httpProto}//${parsed.host}`,
      normalizedHost: parsed.host,
    };
  } catch {
    return {
      ok: false,
      errorMessageTr: 'Geçersiz sunucu adresi. Örn: 172.20.10.5:3001',
    };
  }
}

/**
 * Returns true when an HTTPS origin attempts to open a plain ws:// LAN connection,
 * which browsers reject with a SecurityError (Mixed Content).
 */
export function isHttpsBlockedLanWs(wsUrl: string, pageProtocol?: string): boolean {
  const protocol =
    pageProtocol ?? (typeof window !== 'undefined' ? window.location.protocol : 'http:');
  return protocol.toLowerCase() === 'https:' && wsUrl.toLowerCase().startsWith('ws://');
}

/**
 * Normalizes user-entered LAN/Hotspot IP or URL (supports bare IP like "192.168.43.1",
 * "192.168.43.1:3001", "http://192.168.43.1:3001", or "ws://...") into a WebSocket /ws URL.
 * Works identically in desktop browsers and Android APK WebViews.
 */
export function normalizeLanWsUrl(rawInput: string): string {
  const parsed = parseLanServerAddress(rawInput);
  return parsed.ok ? parsed.wsUrl : `ws://127.0.0.1:${DEFAULT_LAN_PORT}/ws`;
}

export function resolveDefaultLanHostInput(): string {
  if (typeof window === 'undefined') {
    return `127.0.0.1:${DEFAULT_LAN_PORT}`;
  }

  try {
    const saved = window.localStorage.getItem(LAN_HOST_STORAGE_KEY);
    if (saved && saved.trim()) {
      const parsed = parseLanServerAddress(saved);
      if (parsed.ok) {
        return parsed.normalizedHost;
      }
    }
  } catch {
    // ignore storage access issues
  }

  const host = window.location.hostname;
  const port = window.location.port;
  const protocol = window.location.protocol;
  if (
    protocol === 'http:' &&
    (host === 'localhost' || host === '127.0.0.1') &&
    port === String(DEFAULT_LAN_PORT)
  ) {
    return `${host}:${port}`;
  }

  const isCapacitorLocalhostOrHttps =
    !host ||
    host === 'localhost' ||
    host === '127.0.0.1' ||
    protocol === 'https:' ||
    protocol === 'capacitor:' ||
    protocol === 'file:';

  if (isCapacitorLocalhostOrHttps) {
    return `192.168.43.1:${DEFAULT_LAN_PORT}`;
  }

  return `${host}:${port || DEFAULT_LAN_PORT}`;
}
