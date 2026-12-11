import React, { useEffect, useState } from 'react';
import { CardDef, getCardOrThrow } from '@maaars/cards';
import {
  CreateGameConfig,
  getGreeneryPlantCost,
  PlayerCommand,
} from '@maaars/engine';
import {
  GameSessionSnapshot,
  LocalTransport,
  PartyTransport,
} from '@maaars/multiplayer';
import {
  FastForward,
  Globe2,
  Home,
  Layers,
  LayoutGrid,
  Maximize2,
  Minimize2,
  ScrollText,
  SkipForward,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { CardLightbox } from './components/CardLightbox';
import { LauncherScreen } from './components/LauncherScreen';
import { LeftGlobalRail } from './components/LeftGlobalRail';
import { MarsBoardStage } from './components/MarsBoardStage';
import { MobileCardPane } from './components/MobileCardPane';
import { GameOverModal, ResearchModal, SetupModal } from './components/PhaseOverlays';
import { PlayerBoardMat } from './components/PlayerBoardMat';
import { PLAYER_COLOR_HEX } from './components/ResourceIcons';
import { RightContextRail } from './components/RightContextRail';
import { viewToQueryState } from './utils/viewHelpers';

type DrawerTab = 'none' | 'hand' | 'tableau' | 'actions';

export function App() {
  const [localTransport, setLocalTransport] = useState<LocalTransport | null>(null);
  const [partyTransport, setPartyTransport] = useState<PartyTransport | null>(null);
  const [snapshot, setSnapshot] = useState<GameSessionSnapshot | null>(null);
  const [inspectedPlayerId, setInspectedPlayerId] = useState<string>('');
  const [selectedHandCardId, setSelectedHandCardId] = useState<string | null>(null);
  const [lightboxCard, setLightboxCard] = useState<CardDef | null>(null);
  const [showLog, setShowLog] = useState(false);
  const [activeDrawer, setActiveDrawer] = useState<DrawerTab>('none');
  const [wideMode, setWideMode] = useState(false);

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
    setActiveDrawer('none');
  };

  const handleResumeLocal = () => {
    const t = LocalTransport.fromSaved();
    if (t) {
      partyTransport?.disconnect();
      setPartyTransport(null);
      setLocalTransport(t);
      setSelectedHandCardId(null);
      setActiveDrawer('none');
    }
  };

  const handleImportLocalJson = (raw: string) => {
    const t = LocalTransport.fromJson(raw);
    partyTransport?.disconnect();
    setPartyTransport(null);
    setLocalTransport(t);
    setSelectedHandCardId(null);
    setActiveDrawer('none');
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
    setActiveDrawer('none');
  };

  const handleLeaveToMenu = () => {
    localTransport?.disconnect();
    partyTransport?.disconnect();
    setLocalTransport(null);
    setPartyTransport(null);
    setSnapshot(null);
    setSelectedHandCardId(null);
    setActiveDrawer('none');
  };

  const handleCommand = (cmd: PlayerCommand) => {
    activeTransport?.sendCommand(cmd);
  };

  const view = snapshot?.view ?? null;
  const pendingPromptId = view?.pendingPrompt?.id;
  const pendingPromptKind = view?.pendingPrompt?.kind;
  const pendingPromptPlayer = view?.pendingPrompt?.playerId;
  const currentViewerId = view?.viewerId;

  useEffect(() => {
    if (
      currentViewerId &&
      pendingPromptPlayer === currentViewerId &&
      pendingPromptKind === 'selectSpace'
    ) {
      setActiveDrawer('none');
      setSelectedHandCardId(null);
    }
  }, [pendingPromptId, pendingPromptKind, pendingPromptPlayer, currentViewerId]);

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
  const inspectedPlayer =
    view.players.find((p) => p.id === inspectedId) ?? viewer ?? view.players[0];

  const hasValidSelectedCard = Boolean(
    selectedHandCardId && view.viewerPrivate?.hand.includes(selectedHandCardId),
  );

  const showContextualSheet = Boolean(
    viewer &&
      ((isPromptForViewer && view.pendingPrompt?.kind !== 'selectSpace') ||
        (!isPromptForViewer && hasValidSelectedCard) ||
        (!isPromptForViewer &&
          canAct &&
          view.phase === 'PRELUDE_PHASE' &&
          (view.viewerPrivate?.preludeHand.length ?? 0) > 0) ||
        (!isPromptForViewer && canAct && view.phase === 'FINAL_GREENERY_PHASE')),
  );

  const queryState = viewToQueryState(view);
  const hasReadyActionsOrConv = (() => {
    if (!canAct || !viewer || view.phase !== 'ACTION_PHASE') return false;
    const plantCost = getGreeneryPlantCost(queryState, viewer.id);
    if (viewer.stock.plants >= plantCost) return true;
    if (viewer.stock.heat >= 8 && view.globals.temperature < 8) return true;
    if (
      viewer.corporationId &&
      !viewer.usedActionCardIds.includes(viewer.corporationId)
    ) {
      const corp = getCardOrThrow(viewer.corporationId);
      if (corp.action || corp.bespoke === 'unmi' || corp.bespoke === 'robinson_industries') {
        return true;
      }
    }
    return viewer.tableau.some((id) => {
      if (viewer.usedActionCardIds.includes(id)) return false;
      const c = getCardOrThrow(id);
      return Boolean(
        c.action || c.bespoke === 'search_for_life' || c.bespoke === 'power_infrastructure',
      );
    });
  })();

  const canEndTurn = Boolean(
    canAct &&
      viewer &&
      !view.pendingPrompt &&
      view.phase === 'ACTION_PHASE' &&
      !view.options.soloMode &&
      view.actionsTakenThisTurn >= 1,
  );

  const canPassGen = Boolean(
    canAct &&
      viewer &&
      !view.pendingPrompt &&
      view.phase === 'ACTION_PHASE' &&
      (view.options.soloMode || view.actionsTakenThisTurn === 0),
  );

  const drawerTitle =
    activeDrawer === 'hand'
      ? `Hand (${view.viewerPrivate?.hand.length ?? 0})`
      : activeDrawer === 'tableau'
        ? `${inspectedPlayer.name}'s Played Cards (${inspectedPlayer.tableau.length})`
        : 'Global Actions & Card Abilities';

  return (
    <div className="flex h-dvh-screen w-screen flex-col overflow-hidden bg-zinc-950 text-zinc-100">
      {/* Main Tabletop Canvas: Original Tharsis Board at Top + Original Player Mat Directly Below */}
      <div className="thin-scroll flex min-h-0 flex-1 flex-col items-center justify-start overflow-y-auto bg-zinc-950">
        <div
          className={`flex w-full flex-col ${
            wideMode
              ? 'max-w-5xl'
              : 'max-w-[min(100vw,calc((100dvh-2.75rem)*0.635))]'
          }`}
        >
          <div className="aspect-[1773/1500] w-full shrink-0">
            <MarsBoardStage view={view} canAct={canAct} onCommand={handleCommand} />
          </div>
          <div className="aspect-[2062/1500] w-full shrink-0">
            <PlayerBoardMat
              view={view}
              inspectedPlayerId={inspectedId}
              canAct={canAct}
              bare
              onInspectCard={setLightboxCard}
              onCommand={handleCommand}
            />
          </div>
        </div>
      </div>

      {/* Floating Error Toast (anchored near bottom, never above the map) */}
      {snapshot?.error && (
        <div className="fixed bottom-14 left-1/2 z-50 flex w-[92vw] max-w-md -translate-x-1/2 items-center justify-between gap-3 rounded-lg border border-red-500/60 bg-red-950/95 px-3 py-2 text-xs font-semibold text-red-100 shadow-2xl">
          <span>{snapshot.error}</span>
          <button
            type="button"
            onClick={() => activeTransport?.clearError()}
            className="shrink-0 rounded border border-red-400/50 px-2 py-0.5 text-[11px] text-red-200 hover:bg-red-900 hover:text-white"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Slide-Up Drawer for Hand / Played Cards / Actions */}
      {activeDrawer !== 'none' && (
        <div className="fixed inset-x-0 bottom-11 z-30 flex h-[56dvh] max-h-[540px] flex-col border-t-2 border-amber-400/70 bg-zinc-950/96 shadow-[0_-12px_36px_rgba(0,0,0,0.85)] backdrop-blur-md">
          <div className="flex shrink-0 items-center justify-between border-b border-zinc-800 bg-zinc-900/90 px-3 py-1.5">
            <span className="font-display text-xs font-extrabold uppercase tracking-wider text-amber-300">
              {drawerTitle}
            </span>
            <button
              type="button"
              onClick={() => setActiveDrawer('none')}
              className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-xs font-semibold text-zinc-200 hover:border-amber-400"
            >
              <X className="h-3.5 w-3.5" />
              Close
            </button>
          </div>

          {activeDrawer === 'hand' && (
            <MobileCardPane
              mode="hand"
              view={view}
              inspectedPlayerId={inspectedId}
              selectedHandCardId={selectedHandCardId}
              canAct={canAct}
              onSelectHandCard={setSelectedHandCardId}
              onInspectCard={setLightboxCard}
              onCommand={handleCommand}
            />
          )}

          {activeDrawer === 'tableau' && (
            <MobileCardPane
              mode="tableau"
              view={view}
              inspectedPlayerId={inspectedId}
              selectedHandCardId={selectedHandCardId}
              canAct={canAct}
              hidePlayerBoard
              onSelectHandCard={setSelectedHandCardId}
              onInspectCard={setLightboxCard}
              onCommand={handleCommand}
            />
          )}

          {activeDrawer === 'actions' && (
            <div className="thin-scroll flex-1 space-y-2.5 overflow-y-auto p-2.5">
              <LeftGlobalRail view={view} canAct={canAct} onCommand={handleCommand} />
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/90 p-2.5">
                <RightContextRail
                  view={view}
                  inspectedPlayerId={inspectedId}
                  selectedHandCardId={null}
                  canAct={canAct}
                  mode="actionsOnly"
                  onClearSelectedCard={() => {}}
                  onInspectCard={setLightboxCard}
                  onCommand={handleCommand}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Contextual Prompt / Card Payment / Prelude Sheet */}
      {showContextualSheet && (
        <div className="thin-scroll fixed inset-x-0 bottom-11 z-40 mx-auto max-h-[55dvh] max-w-xl overflow-y-auto rounded-t-xl border-t-2 border-amber-400 bg-zinc-900/98 px-3 py-2.5 shadow-[0_-12px_36px_rgba(0,0,0,0.85)]">
          <RightContextRail
            view={view}
            inspectedPlayerId={inspectedId}
            selectedHandCardId={selectedHandCardId}
            canAct={canAct}
            mode="sheet"
            onClearSelectedCard={() => setSelectedHandCardId(null)}
            onInspectCard={setLightboxCard}
            onCommand={handleCommand}
          />
        </div>
      )}

      {/* Slim Bottom Edge Bar (never above the map) */}
      <nav
        aria-label="Tabletop Controls"
        className="flex h-11 shrink-0 items-center justify-between gap-2 border-t border-zinc-800/90 bg-zinc-950/98 px-2 pb-safe"
      >
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            data-testid="mobile-tab-board"
            onClick={() => setActiveDrawer('none')}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-bold transition ${
              activeDrawer === 'none'
                ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-600'
            }`}
          >
            <Globe2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Board</span>
          </button>

          <button
            type="button"
            data-testid="mobile-tab-hand"
            onClick={() => setActiveDrawer((d) => (d === 'hand' ? 'none' : 'hand'))}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-bold transition ${
              activeDrawer === 'hand'
                ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-600'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>Hand</span>
            <span className="rounded bg-zinc-800 px-1 font-mono text-[10px] text-zinc-200">
              {view.viewerPrivate?.hand.length ?? 0}
            </span>
          </button>

          <button
            type="button"
            data-testid="mobile-tab-tableau"
            onClick={() => setActiveDrawer((d) => (d === 'tableau' ? 'none' : 'tableau'))}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-bold transition ${
              activeDrawer === 'tableau'
                ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-600'
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Cards</span>
            <span className="rounded bg-zinc-800 px-1 font-mono text-[10px] text-zinc-200">
              {inspectedPlayer.tableau.length}
            </span>
          </button>

          <button
            type="button"
            data-testid="mobile-tab-actions"
            onClick={() => setActiveDrawer((d) => (d === 'actions' ? 'none' : 'actions'))}
            className={`relative inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-bold transition ${
              activeDrawer === 'actions'
                ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-600'
            }`}
          >
            <Zap className="h-3.5 w-3.5 text-amber-300" />
            <span className="hidden sm:inline">Actions</span>
            {hasReadyActionsOrConv && (
              <span className="h-2 w-2 animate-pulse rounded-full bg-amber-400" />
            )}
          </button>
        </div>

        {/* Right: Player Selector, Quick End/Pass, Fit/Wide, Log & Menu */}
        <div className="thin-scroll flex min-w-0 items-center gap-1 overflow-x-auto">
          {view.players.map((p, idx) => {
            const palette = PLAYER_COLOR_HEX[p.color];
            const isActive = idx === view.activePlayerIndex && view.phase !== 'GAME_OVER';
            const isInspected = p.id === inspectedId;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setInspectedPlayerId(p.id)}
                title={`View ${p.name}'s Player Mat (TR ${p.tr})`}
                className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-bold transition ${
                  isInspected
                    ? 'border-amber-400 bg-amber-500/15 text-amber-100'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-600'
                }`}
              >
                <span
                  style={{
                    backgroundColor: palette.glass,
                    borderColor: palette.edge,
                  }}
                  className={`h-2.5 w-2.5 rounded-[2px] border ${
                    isActive ? 'ring-2 ring-amber-400 animate-pulse' : ''
                  }`}
                />
                <span className="max-w-[56px] truncate">{p.name}</span>
                {p.passedThisGen && (
                  <span className="rounded bg-zinc-700 px-1 text-[8.5px] text-zinc-300">P</span>
                )}
              </button>
            );
          })}

          {snapshot?.isPassAndPlay && localTransport && (
            <button
              type="button"
              onClick={() => localTransport.setViewerSeat(activePlayer.id)}
              title="Switch Pass & Play active seat"
              className="inline-flex shrink-0 items-center gap-1 rounded border border-sky-500/40 bg-sky-950/60 px-1.5 py-1 text-[10px] font-bold text-sky-200 hover:border-sky-400"
            >
              <Users className="h-3 w-3" />
              <span className="hidden md:inline">{viewer?.name}</span>
            </button>
          )}

          {canEndTurn && viewer && (
            <button
              type="button"
              onClick={() => handleCommand({ type: 'END_TURN', playerId: viewer.id })}
              className="inline-flex shrink-0 items-center gap-1 rounded border border-sky-400/70 bg-sky-600 px-2 py-1 text-[10.5px] font-extrabold text-white hover:bg-sky-500"
            >
              <SkipForward className="h-3 w-3" />
              End
            </button>
          )}

          {canPassGen && viewer && (
            <button
              type="button"
              onClick={() => handleCommand({ type: 'PASS_GENERATION', playerId: viewer.id })}
              className="inline-flex shrink-0 items-center gap-1 rounded border border-amber-500/60 bg-amber-950/90 px-2 py-1 text-[10.5px] font-extrabold text-amber-200 hover:border-amber-400"
            >
              <FastForward className="h-3 w-3" />
              Pass
            </button>
          )}

          <button
            type="button"
            onClick={() => setWideMode((v) => !v)}
            title={wideMode ? 'Fit Map & Player Mat in one screen' : 'Expand desktop board width'}
            className="hidden shrink-0 items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[10.5px] font-semibold text-zinc-300 hover:border-amber-400 lg:inline-flex"
          >
            {wideMode ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
            <span>{wideMode ? 'Fit' : 'Wide'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowLog((v) => !v)}
            aria-label="Mission Log"
            className="inline-flex shrink-0 items-center rounded border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-300 hover:border-amber-400"
          >
            <ScrollText className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={handleLeaveToMenu}
            aria-label="Leave to menu"
            className="inline-flex shrink-0 items-center rounded border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-300 hover:border-red-400"
          >
            <Home className="h-3.5 w-3.5" />
          </button>
        </div>
      </nav>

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
        <div className="fixed inset-y-0 right-0 z-50 flex w-80 max-w-full flex-col border-l border-zinc-800 bg-zinc-900/95 shadow-2xl backdrop-blur-md">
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
