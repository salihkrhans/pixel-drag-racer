const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRoomCode(existingRooms) {
  for (let attempt = 0; attempt < 30; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)];
    }
    if (!existingRooms.has(code)) return code;
  }
  return String(Date.now()).slice(-4);
}

export function createRoomManager({ sendToPeer, nowMs = () => Date.now() }) {
  const rooms = new Map();
  const peerRoom = new Map();

  function getRoomAndSlot(peerId) {
    const entry = peerRoom.get(peerId);
    if (!entry) return null;
    const room = rooms.get(entry.roomCode);
    if (!room) return null;
    return { room, slot: entry.slot };
  }

  function toSummary(player, slot) {
    if (!player) return null;
    return {
      slot,
      name: player.name,
      car: player.car,
      ready: player.ready,
    };
  }

  function resetRunState(room) {
    room.phase = 'burnout';
    room.finishTimeoutAtMs = null;
    for (const slot of ['host', 'guest']) {
      const p = room[slot];
      if (!p) continue;
      p.ready = false;
      p.tireTempC = 30;
      p.falseStart = false;
      p.result = null;
      p.rematchVote = false;
      p.lastTelemetry = null;
    }
  }

  function finalizeRace(room) {
    if (room.phase === 'finished') return;
    room.phase = 'finished';

    const h = room.host;
    const g = room.guest;
    if (!h || !g) return;

    const hRes = h.result ?? {
      name: h.name,
      reactionTimeSec: h.lastTelemetry?.reactionTimeSec ?? 0.5,
      finishTimeSec: h.lastTelemetry?.finishTimeSec ?? 19.99,
      trapSpeedKmh: h.lastTelemetry?.trapSpeedKmh ?? (h.lastTelemetry?.speedMs ?? 0) * 3.6,
      falseStart: h.falseStart,
    };

    const gRes = g.result ?? {
      name: g.name,
      reactionTimeSec: g.lastTelemetry?.reactionTimeSec ?? 0.5,
      finishTimeSec: g.lastTelemetry?.finishTimeSec ?? 19.99,
      trapSpeedKmh: g.lastTelemetry?.trapSpeedKmh ?? (g.lastTelemetry?.speedMs ?? 0) * 3.6,
      falseStart: g.falseStart,
    };

    let winnerSlot = 'draw';
    if (hRes.falseStart && !gRes.falseStart) {
      winnerSlot = 'guest';
    } else if (gRes.falseStart && !hRes.falseStart) {
      winnerSlot = 'host';
    } else if (!hRes.falseStart && !gRes.falseStart) {
      const hFinished = Boolean(h.result);
      const gFinished = Boolean(g.result);
      if (hFinished && !gFinished) {
        winnerSlot = 'host';
      } else if (gFinished && !hFinished) {
        winnerSlot = 'guest';
      } else {
        const hTotal = hRes.reactionTimeSec + hRes.finishTimeSec;
        const gTotal = gRes.reactionTimeSec + gRes.finishTimeSec;
        if (Math.abs(hTotal - gTotal) < 0.0005) {
          winnerSlot = 'draw';
        } else {
          winnerSlot = hTotal < gTotal ? 'host' : 'guest';
        }
      }
    }

    const payload = {
      type: 'race_result',
      winnerSlot,
      hostResult: hRes,
      guestResult: gRes,
    };
    sendToPeer(h.peerId, payload);
    sendToPeer(g.peerId, payload);
  }

  function removePeer(peerId) {
    const found = getRoomAndSlot(peerId);
    peerRoom.delete(peerId);
    if (!found) return;

    const { room, slot } = found;
    const otherSlot = slot === 'host' ? 'guest' : 'host';
    const other = room[otherSlot];
    room[slot] = null;

    if (!other) {
      rooms.delete(room.code);
      return;
    }

    // If host leaves while guest remains, promote guest to host cleanly
    if (slot === 'host') {
      room.host = other;
      room.guest = null;
      peerRoom.set(other.peerId, { roomCode: room.code, slot: 'host' });
      resetRunState(room);
      sendToPeer(other.peerId, { type: 'opponent_left' });
      sendToPeer(other.peerId, {
        type: 'room_created',
        roomCode: room.code,
        slot: 'host',
        config: room.config,
      });
    } else {
      resetRunState(room);
      sendToPeer(other.peerId, { type: 'opponent_left' });
    }
  }

  function handleMessage(peerId, msg) {
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'ping') {
      sendToPeer(peerId, {
        type: 'pong',
        t: Number(msg.t) || 0,
        serverTimeMs: nowMs(),
      });
      return;
    }

    if (msg.type === 'create_room') {
      removePeer(peerId);
      const code = generateRoomCode(rooms);
      const config = {
        distanceId: msg.config?.distanceId || 'quarter',
        conditionId: msg.config?.conditionId || 'day-dry',
      };
      const room = {
        code,
        config,
        phase: 'burnout',
        host: {
          peerId,
          name: String(msg.playerName || 'EV SAHİBİ').slice(0, 28),
          car: msg.car,
          ready: false,
          tireTempC: 30,
          falseStart: false,
          result: null,
          rematchVote: false,
          lastTelemetry: null,
        },
        guest: null,
      };
      rooms.set(code, room);
      peerRoom.set(peerId, { roomCode: code, slot: 'host' });
      sendToPeer(peerId, {
        type: 'room_created',
        roomCode: code,
        slot: 'host',
        config,
      });
      return;
    }

    if (msg.type === 'join_room') {
      const code = String(msg.roomCode || '').trim().toUpperCase();
      const room = rooms.get(code);
      if (!room) {
        sendToPeer(peerId, {
          type: 'error',
          code: 'ROOM_NOT_FOUND',
          messageTr: `"${code}" kodlu oda bulunamadı.`,
        });
        return;
      }
      if (room.host && room.host.peerId === peerId) {
        sendToPeer(peerId, {
          type: 'error',
          code: 'ALREADY_IN_ROOM',
          messageTr: 'Zaten bu odanın kurucususun.',
        });
        return;
      }
      if (room.guest && room.guest.peerId !== peerId) {
        sendToPeer(peerId, {
          type: 'error',
          code: 'ROOM_FULL',
          messageTr: 'Bu oda dolu (2/2 oyuncu).',
        });
        return;
      }

      removePeer(peerId);
      const guestPlayer = {
        peerId,
        name: String(msg.playerName || 'MİSAFİR').slice(0, 28),
        car: msg.car,
        ready: false,
        tireTempC: 30,
        falseStart: false,
        result: null,
        rematchVote: false,
        lastTelemetry: null,
      };
      room.guest = guestPlayer;
      resetRunState(room);
      peerRoom.set(peerId, { roomCode: code, slot: 'guest' });

      sendToPeer(peerId, {
        type: 'room_joined',
        roomCode: code,
        slot: 'guest',
        config: room.config,
        opponent: toSummary(room.host, 'host'),
      });
      if (room.host) {
        sendToPeer(room.host.peerId, {
          type: 'opponent_joined',
          opponent: toSummary(guestPlayer, 'guest'),
        });
      }
      return;
    }

    if (msg.type === 'leave_room') {
      removePeer(peerId);
      return;
    }

    const found = getRoomAndSlot(peerId);
    if (!found) return;
    const { room, slot } = found;
    const self = room[slot];
    const other = room[slot === 'host' ? 'guest' : 'host'];
    if (!self) return;

    if (msg.type === 'update_car') {
      self.car = msg.car;
      if (other) {
        sendToPeer(other.peerId, {
          type: 'opponent_updated',
          opponent: toSummary(self, slot),
        });
      }
      return;
    }

    if (msg.type === 'update_config' && slot === 'host' && room.phase === 'burnout') {
      room.config = {
        distanceId: msg.config?.distanceId || room.config.distanceId,
        conditionId: msg.config?.conditionId || room.config.conditionId,
      };
      if (other) {
        sendToPeer(other.peerId, {
          type: 'config_updated',
          config: room.config,
        });
      }
      return;
    }

    if (msg.type === 'ready_stage' && room.phase === 'burnout') {
      self.ready = Boolean(msg.ready);
      self.tireTempC = Number(msg.tireTempC) || 30;
      if (other) {
        sendToPeer(other.peerId, {
          type: 'opponent_ready',
          ready: self.ready,
          tireTempC: self.tireTempC,
        });
      }
      if (room.host?.ready && room.guest?.ready) {
        room.phase = 'racing';
        const serverTimeMs = nowMs();
        sendToPeer(room.host.peerId, { type: 'start_countdown', serverTimeMs });
        sendToPeer(room.guest.peerId, { type: 'start_countdown', serverTimeMs });
      }
      return;
    }

    if (msg.type === 'telemetry') {
      self.lastTelemetry = msg.state;
      if (other) {
        sendToPeer(other.peerId, {
          type: 'opponent_telemetry',
          seq: Number(msg.seq) || 0,
          serverTimeMs: nowMs(),
          state: msg.state,
        });
      }
      return;
    }

    if (msg.type === 'false_start') {
      self.falseStart = true;
      self.result = {
        name: self.name,
        reactionTimeSec: 0,
        finishTimeSec: 0,
        trapSpeedKmh: 0,
        falseStart: true,
      };
      if (other) {
        sendToPeer(other.peerId, { type: 'opponent_false_start' });
      }
      finalizeRace(room);
      return;
    }

    if (msg.type === 'finish_run') {
      self.result = {
        name: self.name,
        reactionTimeSec: Number(msg.reactionTimeSec) || 0.2,
        finishTimeSec: Number(msg.finishTimeSec) || 12,
        trapSpeedKmh: Number(msg.trapSpeedKmh) || 150,
        falseStart: false,
      };
      if (room.host?.result && room.guest?.result) {
        finalizeRace(room);
      }
      return;
    }

    if (msg.type === 'rematch_vote') {
      self.rematchVote = true;
      if (room.host?.rematchVote && room.guest?.rematchVote) {
        resetRunState(room);
        sendToPeer(room.host.peerId, { type: 'rematch_start' });
        sendToPeer(room.guest.peerId, { type: 'rematch_start' });
      }
    }
  }

  return {
    rooms,
    handleMessage,
    removePeer,
    finalizeRace,
  };
}
