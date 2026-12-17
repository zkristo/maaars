import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ALL_CARDS, CardDef, CardSet } from '@maaars/cards';
import { CreateGameConfig, PLAYER_COLORS } from '@maaars/engine';
import { GameSessionSnapshot, loadSavedLocalGameState, PartyTransport } from '@maaars/multiplayer';
import {
  Download,
  FlaskConical,
  Globe2,
  Layers,
  Play,
  RotateCcw,
  Search,
  Upload,
  Users,
} from 'lucide-react';
import { useTabletopUiStore } from '../store/useTabletopUiStore';
import { DevScenarioId } from '../utils/devScenarios';
import { CardView } from './CardView';

const BUCKET_FILTERS: Array<{ id: number | 'all'; label: string }> = [
  { id: 'all', label: 'All (268)' },
  { id: 1, label: 'B1 Math (121)' },
  { id: 2, label: 'B2 Prompt (63)' },
  { id: 3, label: 'B3 Actions (34)' },
  { id: 4, label: 'B4 Modifiers (20)' },
  { id: 5, label: 'B5 Observers (20)' },
  { id: 6, label: 'B6 Bespoke (10)' },
];

export const LauncherScreen: React.FC<{
  onlineSnapshot: GameSessionSnapshot | null;
  activeParty: PartyTransport | null;
  onStartLocal: (config: CreateGameConfig) => void;
  onStartDevSandbox?: (scenarioId?: DevScenarioId) => void;
  onResumeLocal: () => void;
  onImportLocalJson: (raw: string) => void;
  onConnectOnline: (opts: { host: string; roomCode: string; playerName: string }) => void;
  onDisconnectOnline: () => void;
  onInspectCard: (card: CardDef) => void;
}> = ({
  onlineSnapshot,
  activeParty,
  onStartLocal,
  onStartDevSandbox,
  onResumeLocal,
  onImportLocalJson,
  onConnectOnline,
  onDisconnectOnline,
  onInspectCard,
}) => {
  const savedLocal = useMemo(() => loadSavedLocalGameState(), []);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const urlRoom =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('room') ?? ''
      : '';

  const section = useTabletopUiStore((s) => s.launcherSection);
  const setSection = useTabletopUiStore((s) => s.setLauncherSection);

  useEffect(() => {
    if (urlRoom) {
      setSection('online');
    }
  }, [urlRoom, setSection]);

  // Local settings
  const [localPreset, setLocalPreset] = useState<'solo' | 'bots' | 'passplay'>('bots');
  const [botCount, setBotCount] = useState(1);
  const [humanCount, setHumanCount] = useState(2);
  const [playerName, setPlayerName] = useState('Commander');
  const [corporateEra, setCorporateEra] = useState(true);
  const [prelude, setPrelude] = useState(true);
  const [draftVariant, setDraftVariant] = useState(true);
  const [seed, setSeed] = useState('');

  // Online settings
  const defaultHost =
    (import.meta as any).env?.VITE_PARTYKIT_HOST || 'maaars-party.zkristo.partykit.dev';
  const [partyHost, setPartyHost] = useState<string>(defaultHost);
  const [roomCode, setRoomCode] = useState<string>(
    urlRoom || Math.random().toString(36).slice(2, 8).toUpperCase(),
  );

  // Explorer settings
  const [query, setQuery] = useState('');
  const [setFilter, setSetFilter] = useState<'all' | CardSet>('all');
  const [bucketFilter, setBucketFilter] = useState<number | 'all'>('all');

  const filteredCards = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ALL_CARDS.filter((c) => {
      if (setFilter !== 'all' && c.set !== setFilter) return false;
      if (bucketFilter !== 'all' && c.bucket !== bucketFilter) return false;
      if (q) {
        const hay = `${c.name} ${c.number} ${c.description} ${c.tags.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [query, setFilter, bucketFilter]);

  const handleLaunchLocal = () => {
    const players: CreateGameConfig['players'] = [];
    if (localPreset === 'solo') {
      players.push({ id: 'p1', name: playerName || 'Solo Pioneer', color: 'yellow' });
    } else if (localPreset === 'bots') {
      players.push({ id: 'p1', name: playerName || 'You', color: 'yellow' });
      for (let i = 0; i < botCount; i++) {
        players.push({
          id: `p${i + 2}`,
          name: `MarsBot ${i + 1}`,
          color: PLAYER_COLORS[(i + 1) % PLAYER_COLORS.length],
          isBot: true,
        });
      }
    } else {
      for (let i = 0; i < humanCount; i++) {
        players.push({
          id: `p${i + 1}`,
          name: i === 0 ? playerName || 'Player 1' : `Player ${i + 1}`,
          color: PLAYER_COLORS[i % PLAYER_COLORS.length],
        });
      }
    }

    onStartLocal({
      seed: seed.trim() || undefined,
      players,
      options: { corporateEra, prelude, draftVariant },
    });
  };

  const handleExportSavedJson = () => {
    if (!savedLocal) return;
    const blob = new Blob([JSON.stringify(savedLocal, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `maaars-save-gen${savedLocal.generation}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      setImportError(null);
      const raw = await file.text();
      onImportLocalJson(raw);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Invalid Maaars save JSON.');
    }
  };

  return (
    <div className="thin-scroll h-full w-full overflow-y-auto overscroll-contain bg-[radial-gradient(ellipse_at_top,#3b150e_0%,#09090b_55%)] px-4 py-8 pb-safe text-zinc-100">
      <div className="mx-auto max-w-6xl">
        {/* Hero */}
        <header className="flex flex-col items-center text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-amber-500/40 bg-amber-950/40 px-3 py-1 text-xs font-bold uppercase tracking-widest text-amber-300">
            Base + Corporate Era + Prelude · 268 Cards
          </div>
          <h1 className="mt-3 font-display text-4xl font-black tracking-[0.25em] text-white sm:text-5xl">
            MAAARS
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-zinc-300">
            Single-viewport physical tabletop UI powered by a JSON schema card catalog, pulled modifiers, and turn-ordered derived observers.
          </p>

          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => setSection('local')}
              className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-bold transition ${
                section === 'local'
                  ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                  : 'border-zinc-700 bg-zinc-900/80 text-zinc-300 hover:border-zinc-500'
              }`}
            >
              <Play className="h-4 w-4" /> Local Tabletop
            </button>
            <button
              type="button"
              onClick={() => setSection('online')}
              className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-bold transition ${
                section === 'online'
                  ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                  : 'border-zinc-700 bg-zinc-900/80 text-zinc-300 hover:border-zinc-500'
              }`}
            >
              <Globe2 className="h-4 w-4" /> Online Room (PartyKit)
            </button>
            <button
              type="button"
              onClick={() => setSection('explorer')}
              className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-bold transition ${
                section === 'explorer'
                  ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                  : 'border-zinc-700 bg-zinc-900/80 text-zinc-300 hover:border-zinc-500'
              }`}
            >
              <Layers className="h-4 w-4" /> 268-Card &amp; Trigger Explorer
            </button>
            {onStartDevSandbox && (
              <button
                type="button"
                data-testid="launch-dev-sandbox-btn"
                onClick={() => onStartDevSandbox('showcase')}
                className="inline-flex items-center gap-2 rounded-lg border border-emerald-400/70 bg-emerald-950/50 px-4 py-2 text-sm font-bold text-emerald-200 transition hover:border-emerald-300 hover:bg-emerald-900/60"
              >
                <FlaskConical className="h-4 w-4" /> Dev Sandbox
              </button>
            )}
          </div>
        </header>

        {/* LOCAL SETUP */}
        {section === 'local' && (
          <div className="mx-auto mt-7 max-w-2xl rounded-2xl border border-zinc-800 bg-zinc-900/90 p-6 shadow-2xl">
            {savedLocal && savedLocal.phase !== 'GAME_OVER' && (
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/40 bg-emerald-950/30 p-3.5">
                <div>
                  <div className="text-sm font-bold text-emerald-200">
                    Saved Local Game Available
                  </div>
                  <div className="text-xs text-zinc-400">
                    Generation {savedLocal.generation} · {savedLocal.players.map((p) => p.name).join(', ')}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleExportSavedJson}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-zinc-950 px-3 py-2 text-xs font-bold text-emerald-200 hover:border-emerald-400"
                  >
                    <Download className="h-3.5 w-3.5" /> Export Save JSON
                  </button>
                  <button
                    type="button"
                    onClick={onResumeLocal}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-black uppercase text-zinc-950 hover:bg-emerald-400"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Resume Game
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'solo' as const, label: 'Solo (14 Gen)' },
                { id: 'bots' as const, label: 'vs MarsBots' },
                { id: 'passplay' as const, label: 'Pass & Play' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setLocalPreset(m.id)}
                  className={`rounded-lg border py-2.5 text-xs font-bold transition ${
                    localPreset === m.id
                      ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                      : 'border-zinc-700 bg-zinc-950 text-zinc-300'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block text-xs">
                <span className="font-bold text-zinc-400">Your Name</span>
                <input
                  value={playerName}
                  onChange={(e) => setPlayerName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white outline-none focus:border-amber-400"
                />
              </label>

              {localPreset === 'bots' && (
                <label className="block text-xs">
                  <span className="font-bold text-zinc-400">AI Opponents</span>
                  <select
                    value={botCount}
                    onChange={(e) => setBotCount(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                  >
                    <option value={1}>1 MarsBot (2P)</option>
                    <option value={2}>2 MarsBots (3P)</option>
                    <option value={3}>3 MarsBots (4P)</option>
                  </select>
                </label>
              )}

              {localPreset === 'passplay' && (
                <label className="block text-xs">
                  <span className="font-bold text-zinc-400">Local Human Seats</span>
                  <select
                    value={humanCount}
                    onChange={(e) => setHumanCount(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                  >
                    <option value={2}>2 Players</option>
                    <option value={3}>3 Players</option>
                    <option value={4}>4 Players</option>
                  </select>
                </label>
              )}

              {localPreset === 'solo' && (
                <label className="block text-xs">
                  <span className="font-bold text-zinc-400">Optional Seed</span>
                  <input
                    value={seed}
                    onChange={(e) => setSeed(e.target.value)}
                    placeholder="random"
                    className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white outline-none focus:border-amber-400"
                  />
                </label>
              )}
            </div>

            <div className="mt-4 flex flex-wrap gap-4 border-y border-zinc-800 py-3 text-xs">
              <label className="flex cursor-pointer items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={corporateEra}
                  onChange={(e) => setCorporateEra(e.target.checked)}
                  className="accent-amber-400"
                />
                Corporate Era
              </label>
              <label className="flex cursor-pointer items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={prelude}
                  onChange={(e) => setPrelude(e.target.checked)}
                  className="accent-amber-400"
                />
                Prelude
              </label>
              {localPreset !== 'solo' && (
                <label className="flex cursor-pointer items-center gap-2 font-semibold">
                  <input
                    type="checkbox"
                    checked={draftVariant}
                    onChange={(e) => setDraftVariant(e.target.checked)}
                    className="accent-amber-400"
                  />
                  Draft Variant
                </label>
              )}
            </div>

            <button
              type="button"
              onClick={handleLaunchLocal}
              className="mt-5 w-full rounded-xl bg-gradient-to-b from-amber-400 to-amber-600 py-3 font-display text-sm font-black uppercase tracking-wider text-zinc-950 shadow-lg hover:from-amber-300"
            >
              Launch Terraforming Mission
            </button>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <input
                ref={importInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleImportFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs font-bold text-zinc-300 hover:border-amber-400 hover:text-amber-200"
              >
                <Upload className="h-3.5 w-3.5" /> Import Save JSON
              </button>
              {savedLocal && savedLocal.phase === 'GAME_OVER' && (
                <button
                  type="button"
                  onClick={handleExportSavedJson}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs font-bold text-zinc-300 hover:border-emerald-400 hover:text-emerald-200"
                >
                  <Download className="h-3.5 w-3.5" /> Export Save JSON
                </button>
              )}
            </div>

            {importError && (
              <div className="mt-2 rounded-lg border border-red-500/50 bg-red-950/50 p-2.5 text-xs text-red-200">
                {importError}
              </div>
            )}
          </div>
        )}

        {/* ONLINE MULTIPLAYER LOBBY */}
        {section === 'online' && (
          <div className="mx-auto mt-7 max-w-2xl rounded-2xl border border-zinc-800 bg-zinc-900/90 p-6 shadow-2xl">
            {!activeParty || !onlineSnapshot || onlineSnapshot.status === 'error' ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block text-xs">
                    <span className="font-bold text-zinc-400">Player Name</span>
                    <input
                      value={playerName}
                      onChange={(e) => setPlayerName(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                    />
                  </label>
                  <label className="block text-xs">
                    <span className="font-bold text-zinc-400">Room Code</span>
                    <input
                      value={roomCode}
                      onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                      className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-sm uppercase text-white"
                    />
                  </label>
                </div>

                <label className="block text-xs">
                  <span className="font-bold text-zinc-400">PartyKit Server Host</span>
                  <input
                    value={partyHost}
                    onChange={(e) => setPartyHost(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-xs text-sky-200"
                  />
                </label>

                {onlineSnapshot?.error && (
                  <div className="rounded-lg border border-red-500/50 bg-red-950/50 p-2.5 text-xs text-red-200">
                    {onlineSnapshot.error}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() =>
                    onConnectOnline({ host: partyHost, roomCode, playerName })
                  }
                  className="w-full rounded-xl bg-sky-500 py-2.5 font-display text-sm font-black uppercase text-zinc-950 hover:bg-sky-400"
                >
                  Connect / Create Room {roomCode}
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-3">
                  <div>
                    <div className="font-display text-lg font-black text-sky-300">
                      Room {onlineSnapshot.lobby?.roomCode ?? onlineSnapshot.roomCode}
                    </div>
                    <div className="text-xs text-zinc-400">
                      {onlineSnapshot.isSpectator
                        ? 'Joined as Spectator'
                        : `Connected as ${onlineSnapshot.myPlayerId}`}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onDisconnectOnline}
                    className="rounded border border-zinc-700 px-3 py-1 text-xs text-zinc-300 hover:border-red-400"
                  >
                    Leave Room
                  </button>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-400">
                    <Users className="h-3.5 w-3.5" /> Players in Lobby
                  </div>
                  {onlineSnapshot.lobby?.seats.map((s) => (
                    <div
                      key={s.playerId}
                      className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs"
                    >
                      <span className="font-bold">
                        {s.name} {s.isBot ? '(Bot)' : ''}
                      </span>
                      <span className={s.connected ? 'text-emerald-400' : 'text-zinc-500'}>
                        {s.connected ? 'Connected' : 'Disconnected'}
                      </span>
                    </div>
                  ))}
                </div>

                {onlineSnapshot.lobby?.hostPlayerId === onlineSnapshot.myPlayerId && (
                  <div className="flex flex-wrap gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => activeParty.addBot()}
                      className="rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-bold hover:border-amber-400"
                    >
                      + Add MarsBot
                    </button>
                    <button
                      type="button"
                      onClick={() => activeParty.startGame()}
                      className="flex-1 rounded-lg bg-amber-500 py-2 font-display text-xs font-black uppercase text-zinc-950 hover:bg-amber-400"
                    >
                      Start Online Match
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* 268-CARD & TRIGGER EXPLORER */}
        {section === 'explorer' && (
          <div className="mt-7 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/90 p-3">
              <div className="relative min-w-[220px] flex-1">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search 268 cards by name, #, tag, or rule..."
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 py-1.5 pl-9 pr-3 text-sm text-white outline-none focus:border-amber-400"
                />
              </div>

              <div className="flex flex-wrap gap-1.5 text-xs">
                {(['all', 'base', 'corpera', 'prelude'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSetFilter(s)}
                    className={`rounded-md border px-2.5 py-1 font-bold uppercase ${
                      setFilter === s
                        ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                        : 'border-zinc-700 bg-zinc-950 text-zinc-400'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {BUCKET_FILTERS.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setBucketFilter(b.id)}
                  className={`rounded-full border px-3 py-1 text-xs font-bold transition ${
                    bucketFilter === b.id
                      ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:border-zinc-600'
                  }`}
                >
                  {b.label}
                </button>
              ))}
            </div>

            <div className="text-xs text-zinc-400">
              Showing {filteredCards.length} of {ALL_CARDS.length} cards. Click any card to inspect its scan and JSON trigger definition.
            </div>

            <div className="flex flex-wrap justify-center gap-3">
              {filteredCards.slice(0, 80).map((card) => (
                <CardView
                  key={card.id}
                  card={card}
                  size="sm"
                  onClick={() => onInspectCard(card)}
                />
              ))}
            </div>
            {filteredCards.length > 80 && (
              <p className="text-center text-xs text-zinc-500">
                Showing first 80 matches — narrow your search or bucket filter to inspect the rest.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
