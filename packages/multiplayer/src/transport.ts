import PartySocket from 'partysocket';
import {
  chooseBotCommand,
  createGame,
  CreateGameConfig,
  GameOptions,
  GameState,
  PlayerCommand,
  projectForPlayer,
  step,
} from '@maaars/engine';
import {
  ClientMessage,
  GameSessionSnapshot,
  RoomLobbyState,
  ServerMessage,
} from './protocol';
import { describeCommandLabel, MAX_LOCAL_UNDO, UndoEntry } from './undo';

const LOCAL_SAVE_KEY = 'maaars:local-save-v1';

export type SnapshotListener = (snapshot: GameSessionSnapshot) => void;

export interface GameTransport {
  getSnapshot(): GameSessionSnapshot;
  subscribe(listener: SnapshotListener): () => void;
  sendCommand(command: PlayerCommand): void;
  undo(): void;
  clearError(): void;
  disconnect(): void;
}

function getStorage(): Storage | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function loadSavedLocalGameState(): GameState | null {
  const storage = getStorage();
  if (!storage) return null;
  const raw = storage.getItem(LOCAL_SAVE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as GameState;
    if (parsed && Array.isArray(parsed.players) && Array.isArray(parsed.spaces)) {
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
}

export function clearSavedLocalGameState(): void {
  getStorage()?.removeItem(LOCAL_SAVE_KEY);
}

export class LocalTransport implements GameTransport {
  private state: GameState;
  /** A sandbox is never saved. */
  readonly sandbox: boolean;
  private lastEditKey: string | null = null;
  private listeners = new Set<SnapshotListener>();
  private error: string | null = null;
  private undoStack: UndoEntry[] = [];

  constructor(initialState: GameState, options?: { sandbox?: boolean }) {
    this.sandbox = options?.sandbox ?? false;
    this.state = this.drainBots(initialState);
    this.persistLocal();
  }

  static startNew(config: CreateGameConfig): LocalTransport {
    return new LocalTransport(createGame(config));
  }

  static fromSaved(): LocalTransport | null {
    const saved = loadSavedLocalGameState();
    return saved ? new LocalTransport(saved) : null;
  }

  static fromSandboxState(initialState: GameState): LocalTransport {
    return new LocalTransport(initialState, { sandbox: true });
  }

  /**
   * Parse and validate a serialized GameState JSON save into a LocalTransport.
   */
  static fromJson(raw: string): LocalTransport {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new Error('Invalid Maaars save JSON.');
    }
    const candidate = parsed as Partial<GameState> | null;
    if (!candidate || !Array.isArray(candidate.players) || !Array.isArray(candidate.spaces)) {
      throw new Error('Invalid Maaars save JSON.');
    }
    return new LocalTransport(candidate as GameState);
  }

  private persistLocal(): void {
    if (this.sandbox) return;
    const storage = getStorage();
    if (storage) {
      try {
        storage.setItem(LOCAL_SAVE_KEY, JSON.stringify(this.state));
      } catch {
        // Ignore storage quota errors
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

  private resolveViewerId(): string {
    const humans = this.state.players.filter((p) => !p.isBot);
    if (humans.length === 1) return humans[0].id;

    if (this.state.pendingPrompt) {
      const promptPlayer = this.state.players.find((p) => p.id === this.state.pendingPrompt!.playerId);
      if (promptPlayer && !promptPlayer.isBot) return promptPlayer.id;
    }

    if (this.state.phase === 'SETUP_CHOICE') {
      const pending = humans.find((p) => !p.setupSubmitted);
      if (pending) return pending.id;
    }

    if (this.state.phase === 'RESEARCH_PHASE') {
      const pendingDraft = humans.find((p) => p.draftHand.length > 0 && !p.draftPickedThisRound);
      if (pendingDraft) return pendingDraft.id;
      const pendingBuy = humans.find((p) => p.draftHand.length === 0 && !p.researchSubmitted);
      if (pendingBuy) return pendingBuy.id;
    }

    const active = this.state.players[this.state.activePlayerIndex];
    if (active && !active.isBot) return active.id;

    return humans[0]?.id ?? this.state.players[0].id;
  }

  getRawState(): GameState {
    return this.state;
  }

  /** Swaps in another table and forgets the undo history, unless `undoable` keeps the way back. */
  replaceState(nextState: GameState, options?: { undoable?: boolean }): void {
    const cloned = JSON.parse(JSON.stringify(nextState)) as GameState;
    if (options?.undoable) {
      this.pushDevUndo('Dev jump');
    } else {
      this.undoStack = [];
    }
    this.lastEditKey = null;
    this.state = cloned;
    this.error = null;
    this.persistLocal();
    this.emit();
  }

  /** Edits in a row that share a `mergeKey`, such as holding down +, are undone in one step. */
  mutateState(updater: (draft: GameState) => void, options?: { mergeKey?: string }): void {
    const draft = JSON.parse(JSON.stringify(this.state)) as GameState;
    updater(draft);
    const editKey = options?.mergeKey ?? null;
    if (editKey === null || editKey !== this.lastEditKey) {
      this.pushDevUndo('Dev edit');
    }
    this.lastEditKey = editKey;
    this.state = draft;
    this.error = null;
    this.persistLocal();
    this.emit();
  }

  private pushDevUndo(label: string): void {
    this.pushUndo({
      state: structuredClone(this.state),
      actorId: this.resolveViewerId(),
      label,
    });
  }

  private pushUndo(entry: UndoEntry): void {
    this.undoStack.push(entry);
    if (this.undoStack.length > MAX_LOCAL_UNDO) {
      this.undoStack.shift();
    }
  }

  exportJson(): string {
    return JSON.stringify(this.state, null, 2);
  }

  getSnapshot(): GameSessionSnapshot {
    const viewerId = this.resolveViewerId();
    const humans = this.state.players.filter((p) => !p.isBot);
    return {
      mode: 'local',
      status: 'playing',
      myPlayerId: viewerId,
      isSpectator: false,
      isPassAndPlay: humans.length > 1,
      lobby: null,
      view: projectForPlayer(this.state, viewerId),
      error: this.error,
      canUndo: this.undoStack.length > 0,
      undoLabel: this.undoStack[this.undoStack.length - 1]?.label ?? null,
    };
  }

  subscribe(listener: SnapshotListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const l of this.listeners) l(snap);
  }

  sendCommand(command: PlayerCommand): void {
    try {
      this.error = null;
      const before = structuredClone(this.state);
      const next = step(this.state, command).state;
      this.pushUndo({
        state: before,
        actorId: command.playerId,
        label: describeCommandLabel(command),
      });
      this.lastEditKey = null;
      this.state = this.drainBots(next);
      this.persistLocal();
      this.emit();
    } catch (err) {
      this.error = err instanceof Error ? err.message : 'Invalid command.';
      this.emit();
    }
  }

  undo(): void {
    const entry = this.undoStack.pop();
    if (!entry) return;
    this.error = null;
    this.lastEditKey = null;
    this.state = entry.state;
    this.persistLocal();
    this.emit();
  }

  clearError(): void {
    this.error = null;
    this.emit();
  }

  disconnect(): void {
    this.listeners.clear();
  }
}

export class PartyTransport implements GameTransport {
  private socket: PartySocket;
  private listeners = new Set<SnapshotListener>();
  private snapshot: GameSessionSnapshot;

  constructor(options: { host: string; roomCode: string; playerName: string }) {
    const cleanCode = options.roomCode.trim().toUpperCase();
    this.snapshot = {
      mode: 'online',
      status: 'connecting',
      roomCode: cleanCode,
      partyHost: options.host,
      myPlayerId: null,
      isSpectator: false,
      isPassAndPlay: false,
      lobby: null,
      view: null,
      error: null,
      canUndo: false,
      undoLabel: null,
    };

    const tokenKey = `maaars:room:${cleanCode}:token`;
    const savedToken = getStorage()?.getItem(tokenKey) ?? undefined;

    this.socket = new PartySocket({
      host: options.host,
      room: cleanCode,
    });

    this.socket.addEventListener('open', () => {
      this.sendRaw({
        type: 'JOIN_ROOM',
        name: options.playerName,
        ...(savedToken ? { seatToken: savedToken } : {}),
      });
    });

    this.socket.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data)) as ServerMessage;
      switch (msg.type) {
        case 'WELCOME': {
          if (msg.seatToken) {
            getStorage()?.setItem(tokenKey, msg.seatToken);
          }
          this.snapshot = {
            ...this.snapshot,
            myPlayerId: msg.playerId,
            isSpectator: msg.spectator,
          };
          break;
        }
        case 'ROOM_STATE': {
          this.snapshot = {
            ...this.snapshot,
            status: msg.lobby.status,
            lobby: msg.lobby,
            error: null,
          };
          break;
        }
        case 'GAME_VIEW': {
          this.snapshot = {
            ...this.snapshot,
            status: 'playing',
            view: msg.view,
            error: null,
            canUndo: Boolean(msg.canUndo),
            undoLabel: msg.undoLabel ?? null,
          };
          break;
        }
        case 'ERROR': {
          this.snapshot = {
            ...this.snapshot,
            error: msg.message,
          };
          break;
        }
      }
      this.emit();
    });

    this.socket.addEventListener('error', () => {
      this.snapshot = {
        ...this.snapshot,
        status: 'error',
        error: `Could not connect to PartyKit host (${options.host}). Check host URL or play Local mode.`,
      };
      this.emit();
    });
  }

  private sendRaw(msg: ClientMessage): void {
    this.socket.send(JSON.stringify(msg));
  }

  private emit(): void {
    for (const l of this.listeners) l(this.snapshot);
  }

  getSnapshot(): GameSessionSnapshot {
    return this.snapshot;
  }

  subscribe(listener: SnapshotListener): () => void {
    this.listeners.add(listener);
    listener(this.snapshot);
    return () => this.listeners.delete(listener);
  }

  addBot(name?: string): void {
    this.sendRaw({ type: 'ADD_BOT', name });
  }

  removeSeat(playerId: string): void {
    this.sendRaw({ type: 'REMOVE_SEAT', playerId });
  }

  updateOptions(options: Partial<Omit<GameOptions, 'soloMode'>>): void {
    this.sendRaw({ type: 'UPDATE_OPTIONS', options });
  }

  startGame(seed?: string): void {
    this.sendRaw({ type: 'START_GAME', seed });
  }

  sendCommand(command: PlayerCommand): void {
    this.sendRaw({ type: 'COMMAND', command });
  }

  undo(): void {
    this.sendRaw({ type: 'UNDO' });
  }

  clearError(): void {
    this.snapshot = { ...this.snapshot, error: null };
    this.emit();
  }

  disconnect(): void {
    this.socket.close();
    this.listeners.clear();
  }
}

export type { RoomLobbyState };
