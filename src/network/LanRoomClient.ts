import type { Car } from '../types/game';
import {
  isHttpsBlockedLanWs,
  LAN_HOST_STORAGE_KEY,
  normalizeLanWsUrl,
  parseLanServerAddress,
  resolveDefaultLanHostInput,
  type LanClientMessage,
  type LanPlayerSummary,
  type LanRoomConfig,
  type LanRunnerResult,
  type LanServerMessage,
  type LanSlot,
  type LanTelemetrySnapshot,
} from './lanProtocol';

export type LanConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'error';

export interface LanSessionSnapshot {
  status: LanConnectionStatus;
  hostInput: string;
  wsUrl: string;
  roomCode: string | null;
  slot: LanSlot | null;
  config: LanRoomConfig;
  opponent: LanPlayerSummary | null;
  selfReady: boolean;
  opponentReady: boolean;
  opponentTireTempC: number;
  rttMs: number | null;
  errorMessageTr: string | null;
}

export interface LanEventHandlers {
  onCountdownStart?: () => void;
  onOpponentTelemetry?: (state: LanTelemetrySnapshot) => void;
  onOpponentFalseStart?: () => void;
  onRaceResult?: (payload: {
    winnerSlot: LanSlot | 'draw';
    hostResult: LanRunnerResult;
    guestResult: LanRunnerResult;
  }) => void;
  onRematchStart?: () => void;
}

export class LanRoomClient {
  private ws: WebSocket | null = null;
  private pingTimer: number | null = null;
  private telemetrySeq = 0;
  private stateListeners = new Set<(snapshot: LanSessionSnapshot) => void>();
  private eventHandlers: LanEventHandlers = {};

  private snapshot: LanSessionSnapshot = {
    status: 'disconnected',
    hostInput: resolveDefaultLanHostInput(),
    wsUrl: normalizeLanWsUrl(resolveDefaultLanHostInput()),
    roomCode: null,
    slot: null,
    config: { distanceId: 'quarter', conditionId: 'day-dry' },
    opponent: null,
    selfReady: false,
    opponentReady: false,
    opponentTireTempC: 30,
    rttMs: null,
    errorMessageTr: null,
  };

  public getSnapshot(): LanSessionSnapshot {
    return this.snapshot;
  }

  public setEventHandlers(handlers: LanEventHandlers): void {
    this.eventHandlers = handlers;
  }

  public subscribe(listener: (snapshot: LanSessionSnapshot) => void): () => void {
    this.stateListeners.add(listener);
    listener(this.snapshot);
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  private patchSnapshot(patch: Partial<LanSessionSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const fn of this.stateListeners) {
      fn(this.snapshot);
    }
  }

  public connect(rawHostInput: string): Promise<boolean> {
    const parsed = parseLanServerAddress(rawHostInput);
    if (!parsed.ok) {
      this.disconnect(false);
      this.patchSnapshot({
        status: 'error',
        hostInput: rawHostInput.trim(),
        errorMessageTr: parsed.errorMessageTr,
        rttMs: null,
      });
      return Promise.resolve(false);
    }

    const { wsUrl, httpOrigin, normalizedHost } = parsed;

    try {
      if (typeof window !== 'undefined' && normalizedHost) {
        window.localStorage.setItem(LAN_HOST_STORAGE_KEY, normalizedHost);
      }
    } catch {
      // ignore storage errors
    }

    if (isHttpsBlockedLanWs(wsUrl)) {
      this.disconnect(false);
      this.patchSnapshot({
        status: 'error',
        hostInput: normalizedHost,
        wsUrl,
        errorMessageTr: `HTTPS sayfasından yerel (${wsUrl}) bağlantısına tarayıcı güvenlik nedeniyle izin vermez. LAN / Hotspot için oyunu doğrudan ${httpOrigin} adresinden veya Android APK'dan aç.`,
        rttMs: null,
      });
      return Promise.resolve(false);
    }

    this.disconnect(false);
    this.patchSnapshot({
      status: 'connecting',
      hostInput: normalizedHost,
      wsUrl,
      errorMessageTr: null,
      rttMs: null,
    });

    return new Promise((resolve) => {
      let settled = false;
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        resolve(ok);
      };

      try {
        const ws = new WebSocket(wsUrl);
        this.ws = ws;

        const connectTimeout = window.setTimeout(() => {
          if (ws.readyState !== WebSocket.OPEN) {
            ws.close();
            this.patchSnapshot({
              status: 'error',
              errorMessageTr:
                'Sunucuya bağlanılamadı. IP adresini ve Hotspot ağını kontrol et.',
            });
            finish(false);
          }
        }, 5000);

        ws.onopen = () => {
          window.clearTimeout(connectTimeout);
          this.patchSnapshot({
            status: 'connected',
            errorMessageTr: null,
          });
          this.startPingLoop();
          finish(true);
        };

        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(String(event.data)) as LanServerMessage;
            this.handleServerMessage(msg);
          } catch {
            // ignore malformed server frame
          }
        };

        ws.onerror = () => {
          window.clearTimeout(connectTimeout);
          this.patchSnapshot({
            status: 'error',
            errorMessageTr:
              'Bağlantı hatası. PC üzerinde "npm run host" sunucusunun açık olduğundan emin ol.',
          });
          finish(false);
        };

        ws.onclose = () => {
          window.clearTimeout(connectTimeout);
          this.stopPingLoop();
          if (this.ws === ws) {
            this.ws = null;
            this.patchSnapshot({
              status:
                this.snapshot.status === 'error' ? 'error' : 'disconnected',
              roomCode: null,
              slot: null,
              opponent: null,
              selfReady: false,
              opponentReady: false,
              rttMs: null,
            });
          }
          finish(false);
        };
      } catch (err) {
        const isSecurityError =
          (typeof DOMException !== 'undefined' &&
            err instanceof DOMException &&
            err.name === 'SecurityError') ||
          /security|insecure|mixed|https/i.test(String(err));
        this.patchSnapshot({
          status: 'error',
          errorMessageTr: isSecurityError
            ? `HTTPS sayfasından yerel (${wsUrl}) bağlantısına tarayıcı güvenlik nedeniyle izin vermez. LAN / Hotspot için oyunu doğrudan ${httpOrigin} adresinden veya Android APK'dan aç.`
            : 'Geçersiz sunucu adresi. Örn: 172.20.10.5:3001',
        });
        finish(false);
      }
    });
  }

  public disconnect(resetError = true): void {
    this.stopPingLoop();
    if (this.ws) {
      const target = this.ws;
      this.ws = null;
      try {
        target.close();
      } catch {
        // ignore close errors
      }
    }
    this.patchSnapshot({
      status: 'disconnected',
      roomCode: null,
      slot: null,
      opponent: null,
      selfReady: false,
      opponentReady: false,
      rttMs: null,
      errorMessageTr: resetError ? null : this.snapshot.errorMessageTr,
    });
  }

  private startPingLoop(): void {
    this.stopPingLoop();
    this.send({ type: 'ping', t: performance.now() });
    this.pingTimer = window.setInterval(() => {
      this.send({ type: 'ping', t: performance.now() });
    }, 2000);
  }

  private stopPingLoop(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private send(msg: LanClientMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  public createRoom(playerName: string, car: Car, config: LanRoomConfig): void {
    this.patchSnapshot({ errorMessageTr: null });
    this.send({ type: 'create_room', playerName, car, config });
  }

  public joinRoom(roomCode: string, playerName: string, car: Car): void {
    this.patchSnapshot({ errorMessageTr: null });
    this.send({
      type: 'join_room',
      roomCode: roomCode.trim().toUpperCase(),
      playerName,
      car,
    });
  }

  public leaveRoom(): void {
    this.send({ type: 'leave_room' });
    this.patchSnapshot({
      roomCode: null,
      slot: null,
      opponent: null,
      selfReady: false,
      opponentReady: false,
    });
  }

  public updateCar(car: Car): void {
    if (this.snapshot.roomCode) {
      this.send({ type: 'update_car', car });
    }
  }

  public updateConfig(config: LanRoomConfig): void {
    if (this.snapshot.roomCode && this.snapshot.slot === 'host') {
      this.patchSnapshot({ config });
      this.send({ type: 'update_config', config });
    }
  }

  public sendReadyStage(ready: boolean, tireTempC: number): void {
    this.patchSnapshot({ selfReady: ready });
    this.send({ type: 'ready_stage', ready, tireTempC });
  }

  public sendTelemetry(state: LanTelemetrySnapshot): void {
    this.telemetrySeq += 1;
    this.send({ type: 'telemetry', seq: this.telemetrySeq, state });
  }

  public sendFalseStart(): void {
    this.send({ type: 'false_start' });
  }

  public sendFinishRun(
    reactionTimeSec: number,
    finishTimeSec: number,
    trapSpeedKmh: number
  ): void {
    this.send({
      type: 'finish_run',
      reactionTimeSec,
      finishTimeSec,
      trapSpeedKmh,
    });
  }

  public sendRematchVote(): void {
    this.send({ type: 'rematch_vote' });
  }

  private handleServerMessage(msg: LanServerMessage): void {
    switch (msg.type) {
      case 'pong': {
        const rtt = Math.max(1, Math.round(performance.now() - msg.t));
        this.patchSnapshot({ rttMs: rtt });
        break;
      }
      case 'error': {
        this.patchSnapshot({ errorMessageTr: msg.messageTr });
        break;
      }
      case 'room_created': {
        this.patchSnapshot({
          roomCode: msg.roomCode,
          slot: 'host',
          config: msg.config,
          selfReady: false,
          opponentReady: false,
          errorMessageTr: null,
        });
        break;
      }
      case 'room_joined': {
        this.patchSnapshot({
          roomCode: msg.roomCode,
          slot: 'guest',
          config: msg.config,
          opponent: msg.opponent,
          selfReady: false,
          opponentReady: Boolean(msg.opponent?.ready),
          errorMessageTr: null,
        });
        break;
      }
      case 'opponent_joined':
      case 'opponent_updated': {
        this.patchSnapshot({
          opponent: msg.opponent,
          opponentReady: msg.opponent.ready,
        });
        break;
      }
      case 'opponent_left': {
        this.patchSnapshot({
          opponent: null,
          selfReady: false,
          opponentReady: false,
          errorMessageTr: 'Rakip odadan ayrıldı.',
        });
        break;
      }
      case 'config_updated': {
        this.patchSnapshot({ config: msg.config });
        break;
      }
      case 'opponent_ready': {
        this.patchSnapshot({
          opponentReady: msg.ready,
          opponentTireTempC: msg.tireTempC,
        });
        break;
      }
      case 'start_countdown': {
        this.patchSnapshot({ selfReady: true, opponentReady: true });
        this.eventHandlers.onCountdownStart?.();
        break;
      }
      case 'opponent_telemetry': {
        this.eventHandlers.onOpponentTelemetry?.(msg.state);
        break;
      }
      case 'opponent_false_start': {
        this.eventHandlers.onOpponentFalseStart?.();
        break;
      }
      case 'race_result': {
        this.eventHandlers.onRaceResult?.({
          winnerSlot: msg.winnerSlot,
          hostResult: msg.hostResult,
          guestResult: msg.guestResult,
        });
        break;
      }
      case 'rematch_start': {
        this.patchSnapshot({
          selfReady: false,
          opponentReady: false,
          opponentTireTempC: 30,
        });
        this.eventHandlers.onRematchStart?.();
        break;
      }
    }
  }
}
