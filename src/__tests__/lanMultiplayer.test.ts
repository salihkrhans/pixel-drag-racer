import { describe, expect, it } from 'vitest';
import { createRoomManager } from '../../server/roomManager.mjs';
import { STARTER_CAR } from '../data/starterData';
import {
  DEFAULT_LAN_PORT,
  isHttpsBlockedLanWs,
  normalizeLanWsUrl,
  parseLanServerAddress,
} from '../network/lanProtocol';

function createHarness() {
  const inbox = new Map<string, Array<Record<string, unknown>>>();
  let t = 1000;
  const manager = createRoomManager({
    nowMs: () => t,
    sendToPeer: (peerId: string, msg: Record<string, unknown>) => {
      const list = inbox.get(peerId) ?? [];
      list.push(msg);
      inbox.set(peerId, list);
    },
  });

  const popAll = (peerId: string) => {
    const list = inbox.get(peerId) ?? [];
    inbox.set(peerId, []);
    return list;
  };

  return { manager, popAll, advanceMs: (ms: number) => (t += ms) };
}

describe('LAN / Hotspot protocol & room manager', () => {
  it('normalizes bare IPs, HTTP URLs, and WS URLs for Web and APK clients', () => {
    expect(normalizeLanWsUrl('192.168.43.1')).toBe(
      `ws://192.168.43.1:${DEFAULT_LAN_PORT}/ws`
    );
    expect(normalizeLanWsUrl('192.168.137.1:4000')).toBe(
      'ws://192.168.137.1:4000/ws'
    );
    expect(normalizeLanWsUrl('http://192.168.1.25:3001')).toBe(
      'ws://192.168.1.25:3001/ws'
    );
    expect(normalizeLanWsUrl('ws://10.0.0.5:3001/ws')).toBe(
      'ws://10.0.0.5:3001/ws'
    );
    expect(normalizeLanWsUrl('172.20.10.5:3001')).toBe(
      'ws://172.20.10.5:3001/ws'
    );
  });

  it('validates and parses IPv4:port, hostnames, trimmed/quoted inputs, and detects invalid addresses', () => {
    const validCases: Array<[string, string, string]> = [
      ['10.0.2.2:3001', 'ws://10.0.2.2:3001/ws', 'http://10.0.2.2:3001'],
      ['127.0.0.1:3001', 'ws://127.0.0.1:3001/ws', 'http://127.0.0.1:3001'],
      ['172.20.10.5:3001', 'ws://172.20.10.5:3001/ws', 'http://172.20.10.5:3001'],
      ['  172.20.10.5:3001  ', 'ws://172.20.10.5:3001/ws', 'http://172.20.10.5:3001'],
      ['`172.20.10.5:3001`', 'ws://172.20.10.5:3001/ws', 'http://172.20.10.5:3001'],
      ['172.20.10.5 : 3001', 'ws://172.20.10.5:3001/ws', 'http://172.20.10.5:3001'],
      ['192.168.1.10:3001', 'ws://192.168.1.10:3001/ws', 'http://192.168.1.10:3001'],
      ['localhost:3001', 'ws://localhost:3001/ws', 'http://localhost:3001'],
      ['http://172.20.10.5:3001', 'ws://172.20.10.5:3001/ws', 'http://172.20.10.5:3001'],
      ['http://172.20.10.5:3001/', 'ws://172.20.10.5:3001/ws', 'http://172.20.10.5:3001'],
      ['ws://172.20.10.5:3001', 'ws://172.20.10.5:3001/ws', 'http://172.20.10.5:3001'],
      ['ws://172.20.10.5:3001/ws', 'ws://172.20.10.5:3001/ws', 'http://172.20.10.5:3001'],
      ['https://drag.example.com', 'wss://drag.example.com/ws', 'https://drag.example.com'],
      ['wss://drag.example.com/ws', 'wss://drag.example.com/ws', 'https://drag.example.com'],
    ];

    for (const [input, expectedWs, expectedHttp] of validCases) {
      const parsed = parseLanServerAddress(input);
      expect(parsed.ok, `expected "${input}" to parse`).toBe(true);
      if (parsed.ok) {
        expect(parsed.wsUrl).toBe(expectedWs);
        expect(parsed.httpOrigin).toBe(expectedHttp);
      }
    }

    const invalidCases = [
      '',
      '   ',
      '172.20.10.999:3001',
      '172.20.10:3001',
      '172.20.10.5:0',
      '172.20.10.5:70000',
      '172.20.10.5:abc',
      'ftp://172.20.10.5:3001',
      '172.20.10.5 3001',
    ];

    for (const input of invalidCases) {
      const parsed = parseLanServerAddress(input);
      expect(parsed.ok, `expected "${input}" to fail`).toBe(false);
    }

    expect(isHttpsBlockedLanWs('ws://172.20.10.5:3001/ws', 'https:')).toBe(true);
    expect(isHttpsBlockedLanWs('wss://drag.example.com/ws', 'https:')).toBe(false);
    expect(isHttpsBlockedLanWs('ws://172.20.10.5:3001/ws', 'http:')).toBe(false);
  });

  it('creates room, joins guest, syncs ready_stage countdown, and resolves winner', () => {
    const { manager, popAll } = createHarness();

    manager.handleMessage('p1', {
      type: 'create_room',
      playerName: 'HOST',
      car: STARTER_CAR,
      config: { distanceId: 'quarter', conditionId: 'night-dry' },
    });

    const p1Created = popAll('p1')[0] as { type: string; roomCode: string };
    expect(p1Created.type).toBe('room_created');
    expect(p1Created.roomCode).toHaveLength(4);

    manager.handleMessage('p2', {
      type: 'join_room',
      roomCode: p1Created.roomCode,
      playerName: 'GUEST',
      car: STARTER_CAR,
    });

    const p2Joined = popAll('p2')[0] as { type: string; slot: string };
    const p1Notified = popAll('p1')[0] as { type: string };
    expect(p2Joined.type).toBe('room_joined');
    expect(p2Joined.slot).toBe('guest');
    expect(p1Notified.type).toBe('opponent_joined');

    // Only host ready -> no countdown yet
    manager.handleMessage('p1', { type: 'ready_stage', ready: true, tireTempC: 92 });
    expect(popAll('p1')).toHaveLength(0);
    expect(popAll('p2').some((m) => m.type === 'opponent_ready')).toBe(true);

    // Guest ready -> start_countdown emitted to both
    manager.handleMessage('p2', { type: 'ready_stage', ready: true, tireTempC: 90 });
    expect(popAll('p1').some((m) => m.type === 'start_countdown')).toBe(true);
    expect(popAll('p2').some((m) => m.type === 'start_countdown')).toBe(true);

    // Both finish -> faster total (reaction + ET) wins
    manager.handleMessage('p1', {
      type: 'finish_run',
      reactionTimeSec: 0.25,
      finishTimeSec: 12.4,
      trapSpeedKmh: 185,
    });
    manager.handleMessage('p2', {
      type: 'finish_run',
      reactionTimeSec: 0.18,
      finishTimeSec: 12.3,
      trapSpeedKmh: 189,
    });

    const p1Res = popAll('p1').find((m) => m.type === 'race_result') as {
      winnerSlot: string;
    };
    const p2Res = popAll('p2').find((m) => m.type === 'race_result') as {
      winnerSlot: string;
    };
    expect(p1Res.winnerSlot).toBe('guest');
    expect(p2Res.winnerSlot).toBe('guest');
  });

  it('awards victory to opponent on false start and cleans up on leave', () => {
    const { manager, popAll } = createHarness();
    manager.handleMessage('p1', {
      type: 'create_room',
      playerName: 'HOST',
      car: STARTER_CAR,
      config: { distanceId: 'quarter', conditionId: 'day-dry' },
    });
    const code = (popAll('p1')[0] as { roomCode: string }).roomCode;

    manager.handleMessage('p2', {
      type: 'join_room',
      roomCode: code,
      playerName: 'GUEST',
      car: STARTER_CAR,
    });
    popAll('p1');
    popAll('p2');

    manager.handleMessage('p1', { type: 'false_start' });
    const p2Msgs = popAll('p2');
    const result = p2Msgs.find((m) => m.type === 'race_result') as {
      winnerSlot: string;
    };
    expect(result.winnerSlot).toBe('guest');

    manager.removePeer('p1');
    manager.removePeer('p2');
    expect(manager.rooms.size).toBe(0);
  });

  it('prevents the host from joining their own room as a guest', () => {
    const { manager, popAll } = createHarness();
    manager.handleMessage('p1', {
      type: 'create_room',
      playerName: 'HOST',
      car: STARTER_CAR,
      config: { distanceId: 'quarter', conditionId: 'day-dry' },
    });
    const code = (popAll('p1')[0] as { roomCode: string }).roomCode;

    manager.handleMessage('p1', {
      type: 'join_room',
      roomCode: code,
      playerName: 'HOST',
      car: STARTER_CAR,
    });
    const err = popAll('p1').find((m) => m.type === 'error') as {
      code: string;
      messageTr: string;
    };
    expect(err.code).toBe('ALREADY_IN_ROOM');
    expect(manager.rooms.size).toBe(1);
  });
});
