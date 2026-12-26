import { describe, expect, it } from 'vitest';
import type * as Party from 'partykit/server';
import { createGame, type GameState } from '@maaars/engine';
import MaaarsPartyServer from '../server';
import { ServerMessage } from '../protocol';
import { LocalTransport } from '../transport';

function createMockRoom(roomId = 'MARS01') {
  const store = new Map<string, unknown>();
  const connections = new Map<string, { id: string; sent: ServerMessage[] }>();

  const room = {
    id: roomId,
    internalID: roomId,
    name: 'main',
    env: {},
    storage: {
      async get<T>(key: string): Promise<T | undefined> {
        return store.get(key) as T | undefined;
      },
      async put(key: string, val: unknown): Promise<void> {
        store.set(key, structuredClone(val));
      },
    },
    getConnections() {
      return [...connections.values()].map((c) => ({
        id: c.id,
        send(raw: string) {
          c.sent.push(JSON.parse(raw));
        },
      })) as unknown as Iterable<Party.Connection>;
    },
  } as unknown as Party.Room;

  function connect(connId: string) {
    const rec = { id: connId, sent: [] as ServerMessage[] };
    connections.set(connId, rec);
    const conn = {
      id: connId,
      send(raw: string) {
        rec.sent.push(JSON.parse(raw));
      },
    } as unknown as Party.Connection;
    return { conn, rec };
  }

  function disconnect(connId: string) {
    connections.delete(connId);
  }

  return { room, connect, disconnect, store };
}

describe('@maaars/multiplayer server & transports', () => {
  it('handles room join, authoritative setup, hidden-info redaction, anti-spoof, and reconnect tokens', async () => {
    const mock = createMockRoom('RED42');
    const server = new MaaarsPartyServer(mock.room);
    await server.onStart();

    const c1 = mock.connect('conn-1');
    const c2 = mock.connect('conn-2');
    await server.onConnect(c1.conn);
    await server.onConnect(c2.conn);

    await server.onMessage(JSON.stringify({ type: 'JOIN_ROOM', name: 'Alice' }), c1.conn);
    await server.onMessage(JSON.stringify({ type: 'JOIN_ROOM', name: 'Bob' }), c2.conn);

    const welcome1 = c1.rec.sent.find((m) => m.type === 'WELCOME') as Extract<
      ServerMessage,
      { type: 'WELCOME' }
    >;
    const welcome2 = c2.rec.sent.find((m) => m.type === 'WELCOME') as Extract<
      ServerMessage,
      { type: 'WELCOME' }
    >;
    expect(welcome1.playerId).toBe('p1');
    expect(welcome2.playerId).toBe('p2');
    expect(welcome1.seatToken).toBeTruthy();

    // Non-host cannot start
    await server.onMessage(JSON.stringify({ type: 'START_GAME', seed: 'mp-seed' }), c2.conn);
    expect(c2.rec.sent.some((m) => m.type === 'ERROR')).toBe(true);

    // Host starts game
    c1.rec.sent.length = 0;
    c2.rec.sent.length = 0;
    await server.onMessage(JSON.stringify({ type: 'START_GAME', seed: 'mp-seed' }), c1.conn);

    const view1Msg = c1.rec.sent.find((m) => m.type === 'GAME_VIEW') as Extract<
      ServerMessage,
      { type: 'GAME_VIEW' }
    >;
    const view2Msg = c2.rec.sent.find((m) => m.type === 'GAME_VIEW') as Extract<
      ServerMessage,
      { type: 'GAME_VIEW' }
    >;

    expect(view1Msg.view.viewerId).toBe('p1');
    expect(view2Msg.view.viewerId).toBe('p2');
    expect(view1Msg.view.viewerPrivate?.setupOffer?.projectIds).not.toEqual(
      view2Msg.view.viewerPrivate?.setupOffer?.projectIds,
    );

    // Anti-spoof: p2 cannot submit setup for p1
    c2.rec.sent.length = 0;
    const offer1 = view1Msg.view.viewerPrivate!.setupOffer!;
    await server.onMessage(
      JSON.stringify({
        type: 'COMMAND',
        command: {
          type: 'SUBMIT_SETUP',
          playerId: 'p1',
          corporationId: offer1.corporationIds[0],
          preludeIds: offer1.preludeIds.slice(0, 2),
          keepCardIds: [],
        },
      }),
      c2.conn,
    );
    expect(c2.rec.sent.some((m) => m.type === 'ERROR' && m.message.includes('Unauthorized'))).toBe(
      true,
    );

    // Reconnect p1 with a new socket using seatToken
    await server.onClose(c1.conn);
    mock.disconnect('conn-1');
    const c1Re = mock.connect('conn-1-re');
    await server.onConnect(c1Re.conn);
    c1Re.rec.sent.length = 0;
    await server.onMessage(
      JSON.stringify({ type: 'JOIN_ROOM', name: 'Alice', seatToken: welcome1.seatToken }),
      c1Re.conn,
    );

    const reWelcome = c1Re.rec.sent.find((m) => m.type === 'WELCOME') as Extract<
      ServerMessage,
      { type: 'WELCOME' }
    >;
    const reView = c1Re.rec.sent.find((m) => m.type === 'GAME_VIEW') as Extract<
      ServerMessage,
      { type: 'GAME_VIEW' }
    >;
    expect(reWelcome.playerId).toBe('p1');
    expect(reView.view.viewerPrivate?.setupOffer?.projectIds).toEqual(offer1.projectIds);
  });

  it('auto-advances bots in LocalTransport and preserves valid PlayerView', () => {
    const transport = LocalTransport.startNew({
      seed: 'local-bot-1',
      players: [
        { id: 'p1', name: 'Human' },
        { id: 'p2', name: 'MarsBot', isBot: true },
      ],
      options: { prelude: true, corporateEra: true, draftVariant: false },
    });

    const snap = transport.getSnapshot();
    expect(snap.myPlayerId).toBe('p1');
    expect(snap.isPassAndPlay).toBe(false);
    // Bot already submitted its setup choice automatically!
    expect(snap.view?.players[1].setupSubmitted).toBe(true);
    expect(snap.view?.players[0].setupSubmitted).toBe(false);

    const offer = snap.view!.viewerPrivate!.setupOffer!;
    transport.sendCommand({
      type: 'SUBMIT_SETUP',
      playerId: 'p1',
      corporationId: offer.corporationIds[0],
      preludeIds: offer.preludeIds.slice(0, 2),
      keepCardIds: offer.projectIds.slice(0, 2),
    });

    const after = transport.getSnapshot();
    expect(['PRELUDE_PHASE', 'ACTION_PHASE']).toContain(after.view?.phase);
  });

  it('supports LocalTransport multi-step undo including bot revert and ignores throwing commands', () => {
    const transport = LocalTransport.startNew({
      seed: 'local-undo-1',
      players: [
        { id: 'p1', name: 'Human' },
        { id: 'p2', name: 'MarsBot', isBot: true },
      ],
      options: { prelude: false, corporateEra: true, draftVariant: false },
    });

    const initial = transport.getSnapshot();
    expect(initial.canUndo).toBe(false);
    expect(initial.undoLabel).toBeNull();

    // Invalid command must NOT push onto undo stack
    transport.sendCommand({ type: 'CONVERT_HEAT', playerId: 'p1' });
    const afterInvalid = transport.getSnapshot();
    expect(afterInvalid.error).toBeTruthy();
    expect(afterInvalid.canUndo).toBe(false);

    // Move to ACTION_PHASE with known state via replaceState (resets undo stack)
    const raw = transport.getRawState();
    raw.phase = 'ACTION_PHASE';
    raw.activePlayerIndex = 0;
    raw.actionsTakenThisTurn = 0;
    raw.players[0].corporationId = 'credicor';
    raw.players[0].stock.megacredits = 30;
    raw.players[0].stock.heat = 8;
    raw.players[0].hand = ['power_plant'];
    raw.players[1].passedThisGen = true;
    transport.replaceState(raw);
    expect(transport.getSnapshot().canUndo).toBe(false);

    // Step 1: Convert Heat
    transport.sendCommand({ type: 'CONVERT_HEAT', playerId: 'p1' });
    let snap = transport.getSnapshot();
    expect(snap.canUndo).toBe(true);
    expect(snap.undoLabel).toBe('Convert Heat');
    expect(snap.view?.players[0].stock.heat).toBe(0);
    expect(snap.view?.globals.temperature).toBe(-28);

    // Step 2: Play Power Plant
    transport.sendCommand({
      type: 'PLAY_CARD',
      playerId: 'p1',
      cardId: 'power_plant',
      payment: { megacredits: 4, steel: 0, titanium: 0, heat: 0, microbes: 0 },
    });
    snap = transport.getSnapshot();
    expect(snap.canUndo).toBe(true);
    expect(snap.undoLabel).toBe('Play Power Plant');
    expect(snap.view?.players[0].tableau).toContain('power_plant');
    expect(snap.view?.players[0].stock.megacredits).toBe(26);

    // Undo Step 2
    transport.undo();
    snap = transport.getSnapshot();
    expect(snap.canUndo).toBe(true);
    expect(snap.undoLabel).toBe('Convert Heat');
    expect(snap.view?.players[0].tableau).not.toContain('power_plant');
    expect(snap.view?.players[0].stock.megacredits).toBe(30);
    expect(snap.view?.players[0].stock.heat).toBe(0);

    // Undo Step 1 -> empty stack
    transport.undo();
    snap = transport.getSnapshot();
    expect(snap.canUndo).toBe(false);
    expect(snap.undoLabel).toBeNull();
    expect(snap.view?.players[0].stock.heat).toBe(8);
    expect(snap.view?.globals.temperature).toBe(-30);

    // Extra undo is a safe no-op
    transport.undo();
    expect(transport.getSnapshot().canUndo).toBe(false);
  });

  it('undoes LocalTransport edits with the same merge key in one step and can undo a table swap', () => {
    const transport = LocalTransport.fromSandboxState(
      createGame({ seed: 'local-edits-1', players: [{ id: 'p1', name: 'Human' }] }),
    );
    const readTr = () => transport.getRawState().players[0].tr;
    const setTr = (tr: number, mergeKey?: string) =>
      transport.mutateState(
        (draft) => {
          draft.players[0].tr = tr;
        },
        { mergeKey },
      );
    const startTr = readTr();

    setTr(31, 'tr');
    setTr(32, 'tr');
    setTr(40);
    setTr(41);
    transport.undo();
    expect(readTr()).toBe(40);
    transport.undo();
    expect(readTr()).toBe(32);

    // An undo ends the run, so the next edit gets a step of its own
    setTr(33, 'tr');
    transport.undo();
    expect(readTr()).toBe(32);
    transport.undo();
    expect(readTr()).toBe(startTr);
    expect(transport.getSnapshot().canUndo).toBe(false);

    const other = createGame({ seed: 'local-edits-2', players: [{ id: 'p1', name: 'Other' }] });
    transport.replaceState(other, { undoable: true });
    expect(transport.getRawState().players[0].name).toBe('Other');
    transport.undo();
    expect(transport.getRawState().players[0].name).toBe('Human');
  });

  it('enforces actor-only undo and clears undo history on hidden-info reveals in MaaarsPartyServer', async () => {
    const mock = createMockRoom('UNDO01');
    const server = new MaaarsPartyServer(mock.room);
    await server.onStart();

    const c1 = mock.connect('c1');
    const c2 = mock.connect('c2');
    await server.onConnect(c1.conn);
    await server.onConnect(c2.conn);
    await server.onMessage(JSON.stringify({ type: 'JOIN_ROOM', name: 'Alice' }), c1.conn);
    await server.onMessage(JSON.stringify({ type: 'JOIN_ROOM', name: 'Bob' }), c2.conn);

    const w1 = c1.rec.sent.find((m) => m.type === 'WELCOME') as Extract<
      ServerMessage,
      { type: 'WELCOME' }
    >;
    const w2 = c2.rec.sent.find((m) => m.type === 'WELCOME') as Extract<
      ServerMessage,
      { type: 'WELCOME' }
    >;

    await server.onMessage(
      JSON.stringify({
        type: 'UPDATE_OPTIONS',
        options: { prelude: false, draftVariant: false },
      }),
      c1.conn,
    );
    await server.onMessage(JSON.stringify({ type: 'START_GAME', seed: 'undo-mp' }), c1.conn);

    const getLastView = (rec: { sent: ServerMessage[] }) =>
      [...rec.sent].reverse().find((m) => m.type === 'GAME_VIEW') as Extract<
        ServerMessage,
        { type: 'GAME_VIEW' }
      >;

    // Completing setup reveals starting hands / transitions out of SETUP_CHOICE -> clears undo
    const offer1 = getLastView(c1.rec).view.viewerPrivate!.setupOffer!;
    const offer2 = getLastView(c2.rec).view.viewerPrivate!.setupOffer!;
    await server.onMessage(
      JSON.stringify({
        type: 'COMMAND',
        command: {
          type: 'SUBMIT_SETUP',
          playerId: 'p1',
          corporationId: offer1.corporationIds[0],
          preludeIds: [],
          keepCardIds: [],
        },
      }),
      c1.conn,
    );
    await server.onMessage(
      JSON.stringify({
        type: 'COMMAND',
        command: {
          type: 'SUBMIT_SETUP',
          playerId: 'p2',
          corporationId: offer2.corporationIds[0],
          preludeIds: [],
          keepCardIds: [],
        },
      }),
      c2.conn,
    );
    expect(getLastView(c1.rec).canUndo).toBe(false);
    expect(getLastView(c2.rec).canUndo).toBe(false);

    // Seed clean ACTION_PHASE state in room storage and reload server
    const stored = mock.store.get('roomData') as { gameState: GameState };
    stored.gameState.phase = 'ACTION_PHASE';
    stored.gameState.activePlayerIndex = 0;
    stored.gameState.actionsTakenThisTurn = 0;
    stored.gameState.players[0].corporationId = 'credicor';
    stored.gameState.players[0].stock.megacredits = 30;
    stored.gameState.players[0].stock.heat = 8;
    stored.gameState.players[0].hand = ['power_plant', 'research'];
    stored.gameState.players[1].stock.heat = 8;
    mock.store.set('roomData', stored);

    const server2 = new MaaarsPartyServer(mock.room);
    await server2.onStart();
    const s1 = mock.connect('s1');
    const s2 = mock.connect('s2');
    await server2.onConnect(s1.conn);
    await server2.onConnect(s2.conn);
    await server2.onMessage(
      JSON.stringify({ type: 'JOIN_ROOM', name: 'Alice', seatToken: w1.seatToken }),
      s1.conn,
    );
    await server2.onMessage(
      JSON.stringify({ type: 'JOIN_ROOM', name: 'Bob', seatToken: w2.seatToken }),
      s2.conn,
    );

    // Non-revealing action by p1 -> canUndo true for p1 only
    await server2.onMessage(
      JSON.stringify({ type: 'COMMAND', command: { type: 'CONVERT_HEAT', playerId: 'p1' } }),
      s1.conn,
    );
    expect(getLastView(s1.rec).canUndo).toBe(true);
    expect(getLastView(s1.rec).undoLabel).toBe('Convert Heat');
    expect(getLastView(s2.rec).canUndo).toBe(false);

    // p2 cannot undo p1's action
    s2.rec.sent.length = 0;
    await server2.onMessage(JSON.stringify({ type: 'UNDO' }), s2.conn);
    expect(s2.rec.sent.some((m) => m.type === 'ERROR' && m.message.includes('Nothing to undo'))).toBe(
      true,
    );

    // p1 undoes their Convert Heat cleanly
    await server2.onMessage(JSON.stringify({ type: 'UNDO' }), s1.conn);
    expect(getLastView(s1.rec).canUndo).toBe(false);
    expect(getLastView(s1.rec).view.players[0].stock.heat).toBe(8);
    expect(getLastView(s1.rec).view.globals.temperature).toBe(-30);

    // When p2 subsequently acts, p1's previous undo entry is cleared
    await server2.onMessage(
      JSON.stringify({ type: 'COMMAND', command: { type: 'CONVERT_HEAT', playerId: 'p1' } }),
      s1.conn,
    );
    await server2.onMessage(
      JSON.stringify({ type: 'COMMAND', command: { type: 'END_TURN', playerId: 'p1' } }),
      s1.conn,
    );
    await server2.onMessage(
      JSON.stringify({ type: 'COMMAND', command: { type: 'CONVERT_HEAT', playerId: 'p2' } }),
      s2.conn,
    );
    expect(getLastView(s1.rec).canUndo).toBe(false);
    expect(getLastView(s2.rec).canUndo).toBe(true);
    await server2.onMessage(JSON.stringify({ type: 'UNDO' }), s2.conn);
    await server2.onMessage(
      JSON.stringify({ type: 'COMMAND', command: { type: 'END_TURN', playerId: 'p2' } }),
      s2.conn,
    );

    // Hidden-info draw (Research draws 2 cards) clears undoStack
    const deckBefore = getLastView(s1.rec).view.deckCount;
    await server2.onMessage(
      JSON.stringify({
        type: 'COMMAND',
        command: {
          type: 'PLAY_CARD',
          playerId: 'p1',
          cardId: 'research',
          payment: { megacredits: 11, steel: 0, titanium: 0, heat: 0, microbes: 0 },
        },
      }),
      s1.conn,
    );
    expect(getLastView(s1.rec).view.deckCount).toBe(deckBefore - 2);
    expect(getLastView(s1.rec).canUndo).toBe(false);
  });
});
