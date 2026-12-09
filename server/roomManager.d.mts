export interface RoomManagerOptions {
  sendToPeer: (peerId: string, msg: Record<string, unknown>) => void;
  nowMs?: () => number;
}

export interface RoomManager {
  rooms: Map<string, unknown>;
  handleMessage: (peerId: string, msg: Record<string, unknown>) => void;
  removePeer: (peerId: string) => void;
}

export function createRoomManager(options: RoomManagerOptions): RoomManager;
