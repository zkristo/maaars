import type * as Party from 'partykit/server';
import {
  chooseBotCommand,
  createGame,
  GameState,
  PLAYER_COLORS,
  projectForPlayer,
  step,
} from '@maaars/engine';
import { ClientMessage, RoomLobbyState, ServerMessage } from './protocol';
import {
  commandRevealedHiddenInfo,
  describeCommandLabel,
  MAX_ONLINE_UNDO,
  UndoEntry,
} from './undo';

interface StoredRoomData {
  lobby: RoomLobbyState;
  gameState: GameState | null;
  seatTokens: Record<string, string>;
}

function makeToken(): string {
  return Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
}

export default class MaaarsPartyServer implements Party.Server {
  private data: StoredRoomData | null = null;
  private connToPlayer = new Map<string, string | null>();
  private undoStack: UndoEntry[] = [];

  constructor(readonly room: Party.Room) {}

  private async ensureLoaded(): Promise<StoredRoomData> {
    if (this.data) return this.data;
    const saved = await this.room.storage.get<StoredRoomData>('roomData');
    if (saved) {
      // Mark seats disconnected until connections reattach
      for (const seat of saved.lobby.seats) {
        if (!seat.isBot) seat.connected = false;
      }
      this.data = saved;
    } else {
      this.data = {
        lobby: {
          roomCode: this.room.id,
          hostPlayerId: null,
          status: 'lobby',
          options: {
            corporateEra: true,
            prelude: true,
            draftVariant: true,
          },
          seats: [],
        },
        gameState: null,
        seatTokens: {},
      };
    }
    return this.data;
  }

  private async persist(): Promise<void> {
    if (this.data) {
      await this.room.storage.put('roomData', this.data);
    }
  }

  private send(conn: Party.Connection, msg: ServerMessage): void {
    conn.send(JSON.stringify(msg));
  }

  private getUndoMeta(playerId: string | null): {
    canUndo: boolean;
    undoLabel: string | null;
  } {
    const top = this.undoStack[this.undoStack.length - 1];
    if (playerId && top && top.actorId === playerId) {
      return { canUndo: true, undoLabel: top.label };
    }
    return { canUndo: false, undoLabel: null };
  }

  private broadcastRoomAndViews(): void {
    if (!this.data) return;
    for (const conn of this.room.getConnections()) {
      const playerId = this.connToPlayer.get(conn.id) ?? null;
      this.send(conn, { type: 'ROOM_STATE', lobby: this.data.lobby });
      if (this.data.gameState) {
        this.send(conn, {
          type: 'GAME_VIEW',
          view: projectForPlayer(this.data.gameState, playerId),
          ...this.getUndoMeta(playerId),
        });
      }
    }
  }

  private drainBots(state: GameState): GameState {
    let cur = state;
    let guard = 300;
    while (cur.phase !== 'GAME_OVER' && guard-- > 0) {
      let moved = false;
      if (cur.pendingPrompt) {
        const target = cur.players.find((p) => p.id === cur.pendingPrompt!.playerId);
        if (target?.isBot) {
          const cmd = chooseBotCommand(cur, target.id);
          if (cmd) {
            cur = step(cur, cmd).state;
            moved = true;
          }
        }
      } else {
        for (const p of cur.players) {
          if (!p.isBot) continue;
          const cmd = chooseBotCommand(cur, p.id);
          if (cmd) {
            cur = step(cur, cmd).state;
            moved = true;
            break;
          }
        }
      }
      if (!moved) break;
    }
    return cur;
  }

  async onStart(): Promise<void> {
    await this.ensureLoaded();
  }

  async onConnect(conn: Party.Connection): Promise<void> {
    const data = await this.ensureLoaded();
    this.connToPlayer.set(conn.id, null);
    this.send(conn, { type: 'ROOM_STATE', lobby: data.lobby });
    if (data.gameState) {
      this.send(conn, {
        type: 'GAME_VIEW',
        view: projectForPlayer(data.gameState, null),
        ...this.getUndoMeta(null),
      });
    }
  }

  async onClose(conn: Party.Connection): Promise<void> {
    const data = await this.ensureLoaded();
    const pid = this.connToPlayer.get(conn.id);
    this.connToPlayer.delete(conn.id);
    if (pid) {
      const stillConnected = [...this.connToPlayer.values()].includes(pid);
      if (!stillConnected) {
        const seat = data.lobby.seats.find((s) => s.playerId === pid);
        if (seat && !seat.isBot) seat.connected = false;
        this.broadcastRoomAndViews();
      }
    }
  }

  async onMessage(raw: string | ArrayBuffer | ArrayBufferView, sender: Party.Connection): Promise<void> {
    const data = await this.ensureLoaded();
    if (typeof raw !== 'string') return;

    let msg: ClientMessage;
    try {
      msg = JSON.parse(raw) as ClientMessage;
    } catch {
      this.send(sender, { type: 'ERROR', message: 'Malformed JSON message.' });
      return;
    }

    try {
      switch (msg.type) {
        case 'JOIN_ROOM': {
          // 1. Reconnect via existing seatToken
          if (msg.seatToken) {
            const matchedPid = Object.entries(data.seatTokens).find(
              ([, tok]) => tok === msg.seatToken,
            )?.[0];
            if (matchedPid) {
              const seat = data.lobby.seats.find((s) => s.playerId === matchedPid);
              if (seat) {
                seat.connected = true;
                this.connToPlayer.set(sender.id, matchedPid);
                this.send(sender, {
                  type: 'WELCOME',
                  playerId: matchedPid,
                  seatToken: msg.seatToken,
                  spectator: false,
                });
                this.broadcastRoomAndViews();
                return;
              }
            }
          }

          // 2. If game already started or room full -> join as spectator
          if (data.lobby.status === 'playing' || data.lobby.seats.length >= 5) {
            this.connToPlayer.set(sender.id, null);
            this.send(sender, { type: 'WELCOME', playerId: null, spectator: true });
            this.send(sender, { type: 'ROOM_STATE', lobby: data.lobby });
            if (data.gameState) {
              this.send(sender, {
                type: 'GAME_VIEW',
                view: projectForPlayer(data.gameState, null),
                ...this.getUndoMeta(null),
              });
            }
            return;
          }

          // 3. Assign new human seat
          const idx = data.lobby.seats.length;
          const playerId = `p${idx + 1}`;
          const seatToken = makeToken();
          data.seatTokens[playerId] = seatToken;
          data.lobby.seats.push({
            playerId,
            name: msg.name.trim() || `Player ${idx + 1}`,
            color: PLAYER_COLORS[idx % PLAYER_COLORS.length],
            isBot: false,
            connected: true,
          });
          if (!data.lobby.hostPlayerId) {
            data.lobby.hostPlayerId = playerId;
          }
          this.connToPlayer.set(sender.id, playerId);
          await this.persist();
          this.send(sender, {
            type: 'WELCOME',
            playerId,
            seatToken,
            spectator: false,
          });
          this.broadcastRoomAndViews();
          return;
        }

        case 'ADD_BOT': {
          const senderPid = this.connToPlayer.get(sender.id);
          if (senderPid !== data.lobby.hostPlayerId) {
            throw new Error('Only the room host can add bots.');
          }
          if (data.lobby.status !== 'lobby' || data.lobby.seats.length >= 5) {
            throw new Error('Cannot add bot right now.');
          }
          const idx = data.lobby.seats.length;
          const playerId = `p${idx + 1}`;
          data.lobby.seats.push({
            playerId,
            name: msg.name?.trim() || `MarsBot ${idx}`,
            color: PLAYER_COLORS[idx % PLAYER_COLORS.length],
            isBot: true,
            connected: true,
          });
          await this.persist();
          this.broadcastRoomAndViews();
          return;
        }

        case 'REMOVE_SEAT': {
          const senderPid = this.connToPlayer.get(sender.id);
          if (senderPid !== data.lobby.hostPlayerId) {
            throw new Error('Only the room host can remove seats.');
          }
          if (data.lobby.status !== 'lobby') throw new Error('Game already started.');
          if (msg.playerId === data.lobby.hostPlayerId) {
            throw new Error('Host cannot remove themselves.');
          }
          data.lobby.seats = data.lobby.seats.filter((s) => s.playerId !== msg.playerId);
          delete data.seatTokens[msg.playerId];
          await this.persist();
          this.broadcastRoomAndViews();
          return;
        }

        case 'UPDATE_OPTIONS': {
          const senderPid = this.connToPlayer.get(sender.id);
          if (senderPid !== data.lobby.hostPlayerId) {
            throw new Error('Only the room host can change options.');
          }
          if (data.lobby.status !== 'lobby') throw new Error('Game already started.');
          data.lobby.options = { ...data.lobby.options, ...msg.options };
          await this.persist();
          this.broadcastRoomAndViews();
          return;
        }

        case 'START_GAME': {
          const senderPid = this.connToPlayer.get(sender.id);
          if (senderPid !== data.lobby.hostPlayerId) {
            throw new Error('Only the room host can start the game.');
          }
          if (data.lobby.status !== 'lobby' || data.lobby.seats.length < 1) {
            throw new Error('Need at least 1 player to start.');
          }
          const state = createGame({
            id: this.room.id,
            seed: msg.seed,
            players: data.lobby.seats.map((s) => ({
              id: s.playerId,
              name: s.name,
              color: s.color,
              isBot: s.isBot,
            })),
            options: data.lobby.options,
          });
          data.lobby.status = 'playing';
          this.undoStack = [];
          data.gameState = this.drainBots(state);
          await this.persist();
          this.broadcastRoomAndViews();
          return;
        }

        case 'COMMAND': {
          if (!data.gameState) throw new Error('Game has not started yet.');
          const senderPid = this.connToPlayer.get(sender.id);
          if (!senderPid) throw new Error('Spectators cannot issue commands.');
          if (msg.command.playerId !== senderPid) {
            throw new Error(`Unauthorized: seat ${senderPid} cannot act as ${msg.command.playerId}.`);
          }
          const before = structuredClone(data.gameState);
          const afterCmd = step(data.gameState, msg.command).state;
          const afterBots = this.drainBots(afterCmd);
          if (commandRevealedHiddenInfo(before, afterBots)) {
            this.undoStack = [];
          } else {
            const top = this.undoStack[this.undoStack.length - 1];
            if (top && top.actorId !== senderPid) {
              this.undoStack = [];
            }
            this.undoStack.push({
              state: before,
              actorId: senderPid,
              label: describeCommandLabel(msg.command),
            });
            if (this.undoStack.length > MAX_ONLINE_UNDO) {
              this.undoStack.shift();
            }
          }
          data.gameState = afterBots;
          await this.persist();
          this.broadcastRoomAndViews();
          return;
        }

        case 'UNDO': {
          if (!data.gameState) throw new Error('Game has not started yet.');
          const senderPid = this.connToPlayer.get(sender.id);
          if (!senderPid) throw new Error('Spectators cannot undo.');
          const top = this.undoStack[this.undoStack.length - 1];
          if (!top || top.actorId !== senderPid) {
            throw new Error('Nothing to undo.');
          }
          this.undoStack.pop();
          data.gameState = top.state;
          await this.persist();
          this.broadcastRoomAndViews();
          return;
        }

        case 'REQUEST_SYNC': {
          const senderPid = this.connToPlayer.get(sender.id) ?? null;
          this.send(sender, { type: 'ROOM_STATE', lobby: data.lobby });
          if (data.gameState) {
            this.send(sender, {
              type: 'GAME_VIEW',
              view: projectForPlayer(data.gameState, senderPid),
              ...this.getUndoMeta(senderPid),
            });
          }
          return;
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unexpected server error.';
      this.send(sender, { type: 'ERROR', message });
    }
  }
}
