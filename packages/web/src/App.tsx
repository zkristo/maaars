import React, { useEffect, useState } from 'react';
import { CardDef } from '@maaars/cards';
import { CreateGameConfig, PlayerCommand } from '@maaars/engine';
import {
  GameSessionSnapshot,
  LocalTransport,
  PartyTransport,
} from '@maaars/multiplayer';
import { X } from 'lucide-react';
import { BottomCardDock } from './components/BottomCardDock';
import { CardLightbox } from './components/CardLightbox';
import { LauncherScreen } from './components/LauncherScreen';
import { LeftGlobalRail } from './components/LeftGlobalRail';
import { MarsBoardStage } from './components/MarsBoardStage';
import { GameOverModal, ResearchModal, SetupModal } from './components/PhaseOverlays';
import { RightContextRail } from './components/RightContextRail';
import { TopPlayerMat } from './components/TopPlayerMat';

export function App() {
  const [localTransport, setLocalTransport] = useState<LocalTransport | null>(null);
  const [partyTransport, setPartyTransport] = useState<PartyTransport | null>(null);
  const [snapshot, setSnapshot] = useState<GameSessionSnapshot | null>(null);
  const [inspectedPlayerId, setInspectedPlayerId] = useState<string>('');
  const [selectedHandCardId, setSelectedHandCardId] = useState<string | null>(null);
  const [lightboxCard, setLightboxCard] = useState<CardDef | null>(null);
  const [showLog, setShowLog] = useState(false);

  const activeTransport = localTransport ?? partyTransport;

  useEffect(() => {
    if (!activeTransport) {
      setSnapshot(null);
      return;
    }
    const unsub = activeTransport.subscribe((snap) => {
      setSnapshot(snap);
      if (snap.view?.viewerId) {
        setInspectedPlayerId((prev) =>
          prev && snap.view?.players.some((p) => p.id === prev)
            ? prev
            : snap.view!.viewerId!,
        );
      }
    });
    return unsub;
  }, [activeTransport]);

  const handleStartLocal = (config: CreateGameConfig) => {
    partyTransport?.disconnect();
    setPartyTransport(null);
    const t = LocalTransport.startNew(config);
    setLocalTransport(t);
    setSelectedHandCardId(null);
  };

  const handleResumeLocal = () => {
    const t = LocalTransport.fromSaved();
    if (t) {
      partyTransport?.disconnect();
      setPartyTransport(null);
      setLocalTransport(t);
      setSelectedHandCardId(null);
    }
  };

  const handleImportLocalJson = (raw: string) => {
    const t = LocalTransport.fromJson(raw);
    partyTransport?.disconnect();
    setPartyTransport(null);
    setLocalTransport(t);
    setSelectedHandCardId(null);
  };

  const handleConnectOnline = (opts: {
    host: string;
    roomCode: string;
    playerName: string;
  }) => {
    localTransport?.disconnect();
    setLocalTransport(null);
    partyTransport?.disconnect();
    const p = new PartyTransport(opts);
    setPartyTransport(p);
    setSelectedHandCardId(null);
  };

  const handleLeaveToMenu = () => {
    localTransport?.disconnect();
    partyTransport?.disconnect();
    setLocalTransport(null);
    setPartyTransport(null);
    setSnapshot(null);
    setSelectedHandCardId(null);
  };

  const handleCommand = (cmd: PlayerCommand) => {
    activeTransport?.sendCommand(cmd);
  };

  const view = snapshot?.view ?? null;
  if (!view || snapshot?.status !== 'playing') {
    return (
      <>
        <LauncherScreen
          onlineSnapshot={partyTransport ? snapshot : null}
          activeParty={partyTransport}
          onStartLocal={handleStartLocal}
          onResumeLocal={handleResumeLocal}
          onImportLocalJson={handleImportLocalJson}
          onConnectOnline={handleConnectOnline}
          onDisconnectOnline={handleLeaveToMenu}
          onInspectCard={setLightboxCard}
        />
        <CardLightbox card={lightboxCard} onClose={() => setLightboxCard(null)} />
      </>
    );
  }

  const viewer = view.players.find((p) => p.id === view.viewerId);
  const activePlayer = view.players[view.activePlayerIndex];
  const isViewerTurn = Boolean(viewer && activePlayer?.id === viewer.id);
  const isPromptForViewer = Boolean(
    view.pendingPrompt && viewer && view.pendingPrompt.playerId === viewer.id,
  );
  const canAct = Boolean(viewer && (isViewerTurn || isPromptForViewer));

  const inspectedId = inspectedPlayerId || viewer?.id || view.players[0].id;

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-zinc-950 text-zinc-100">
      <TopPlayerMat
        view={view}
        inspectedPlayerId={inspectedId}
        isPassAndPlay={Boolean(snapshot?.isPassAndPlay)}
        onSelectInspected={setInspectedPlayerId}
        onSwitchPassAndPlaySeat={
          localTransport ? (pid) => localTransport.setViewerSeat(pid) : undefined
        }
        onInspectCard={setLightboxCard}
        onToggleLog={() => setShowLog((v) => !v)}
        onLeaveToMenu={handleLeaveToMenu}
      />

      {snapshot?.error && (
        <div className="flex items-center justify-between border-b border-red-500/40 bg-red-950/90 px-4 py-1.5 text-xs font-semibold text-red-200">
          <span>{snapshot.error}</span>
          <button
            type="button"
            onClick={() => activeTransport?.clearError()}
            className="text-red-300 hover:text-white"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main 3-Column Tabletop Stage */}
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden p-2 lg:flex-row">
        <LeftGlobalRail view={view} canAct={canAct} onCommand={handleCommand} />
        <MarsBoardStage view={view} canAct={canAct} onCommand={handleCommand} />
        <RightContextRail
          view={view}
          inspectedPlayerId={inspectedId}
          selectedHandCardId={selectedHandCardId}
          canAct={canAct}
          onClearSelectedCard={() => setSelectedHandCardId(null)}
          onInspectCard={setLightboxCard}
          onCommand={handleCommand}
        />
      </div>

      {/* Bottom Hand / Tableau Dock */}
      <div className="px-2 pb-2">
        <BottomCardDock
          view={view}
          inspectedPlayerId={inspectedId}
          selectedHandCardId={selectedHandCardId}
          canAct={canAct}
          onSelectHandCard={setSelectedHandCardId}
          onInspectCard={setLightboxCard}
          onCommand={handleCommand}
        />
      </div>

      {/* Phase Modals */}
      {view.phase === 'SETUP_CHOICE' && (
        <SetupModal view={view} onInspectCard={setLightboxCard} onCommand={handleCommand} />
      )}
      {view.phase === 'RESEARCH_PHASE' && (
        <ResearchModal view={view} onInspectCard={setLightboxCard} onCommand={handleCommand} />
      )}
      {view.phase === 'GAME_OVER' && (
        <GameOverModal view={view} onLeaveToMenu={handleLeaveToMenu} />
      )}

      {/* Slide-over Action Log */}
      {showLog && (
        <div className="fixed inset-y-0 right-0 z-40 flex w-80 flex-col border-l border-zinc-800 bg-zinc-900/95 shadow-2xl backdrop-blur-md">
          <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
            <span className="font-display text-xs font-bold uppercase tracking-wider text-amber-300">
              Mission Log
            </span>
            <button
              type="button"
              onClick={() => setShowLog(false)}
              className="rounded p-1 text-zinc-400 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="thin-scroll flex-1 space-y-1.5 overflow-y-auto p-3 text-xs">
            {[...view.log].reverse().map((entry) => (
              <div
                key={entry.id}
                className="rounded border border-zinc-800/80 bg-zinc-950/80 px-2.5 py-1.5 text-zinc-300"
              >
                <span className="mr-1.5 font-mono text-[10px] text-amber-400">
                  G{entry.generation}
                </span>
                {entry.message}
              </div>
            ))}
          </div>
        </div>
      )}

      <CardLightbox
        card={lightboxCard}
        resourceCount={lightboxCard ? viewer?.cardResources[lightboxCard.id] ?? 0 : 0}
        onClose={() => setLightboxCard(null)}
      />
    </div>
  );
}

export default App;
