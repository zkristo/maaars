import { describe, expect, it } from 'vitest';
import type * as Party from 'partykit/server';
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
});
