import {
  GameOptions,
  PlayerColor,
  PlayerCommand,
  PlayerView,
} from '@maaars/engine';

export interface RoomSeatSummary {
  playerId: string;
  name: string;
  color: PlayerColor;
  isBot: boolean;
  connected: boolean;
}

export interface RoomLobbyState {
  roomCode: string;
  hostPlayerId: string | null;
  status: 'lobby' | 'playing';
  options: Omit<GameOptions, 'soloMode'>;
  seats: RoomSeatSummary[];
}

export type ClientMessage =
  | {
      type: 'JOIN_ROOM';
      name: string;
      seatToken?: string;
    }
  | {
      type: 'ADD_BOT';
      name?: string;
    }
  | {
      type: 'REMOVE_SEAT';
      playerId: string;
    }
  | {
      type: 'UPDATE_OPTIONS';
      options: Partial<Omit<GameOptions, 'soloMode'>>;
    }
  | {
      type: 'START_GAME';
      seed?: string;
    }
  | {
      type: 'COMMAND';
      command: PlayerCommand;
    }
  | {
      type: 'REQUEST_SYNC';
    }
  | {
      type: 'UNDO';
    };

export type ServerMessage =
  | {
      type: 'WELCOME';
      playerId: string | null;
      seatToken?: string;
      spectator: boolean;
    }
  | {
      type: 'ROOM_STATE';
      lobby: RoomLobbyState;
    }
  | {
      type: 'GAME_VIEW';
      view: PlayerView;
      canUndo?: boolean;
      undoLabel?: string | null;
    }
  | {
      type: 'ERROR';
      message: string;
    };

export interface GameSessionSnapshot {
  mode: 'none' | 'local' | 'online';
  status: 'idle' | 'connecting' | 'lobby' | 'playing' | 'error';
  roomCode?: string;
  partyHost?: string;
  myPlayerId: string | null;
  isSpectator: boolean;
  isPassAndPlay: boolean;
  lobby: RoomLobbyState | null;
  view: PlayerView | null;
  error: string | null;
  canUndo: boolean;
  undoLabel: string | null;
}
