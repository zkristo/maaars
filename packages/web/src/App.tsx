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
import { Globe2, Layers, LayoutGrid, X, Zap } from 'lucide-react';
import { BottomCardDock } from './components/BottomCardDock';
import { CardLightbox } from './components/CardLightbox';
import { LauncherScreen } from './components/LauncherScreen';
import { LeftGlobalRail } from './components/LeftGlobalRail';
import { MarsBoardStage } from './components/MarsBoardStage';
import { MobileCardPane } from './components/MobileCardPane';
import { GameOverModal, ResearchModal, SetupModal } from './components/PhaseOverlays';
import { RightContextRail } from './components/RightContextRail';
import { TopPlayerMat } from './components/TopPlayerMat';
import { viewToQueryState } from './utils/viewHelpers';

export function App() {
  const [localTransport, setLocalTransport] = useState<LocalTransport | null>(null);
  const [partyTransport, setPartyTransport] = useState<PartyTransport | null>(null);
  const [snapshot, setSnapshot] = useState<GameSessionSnapshot | null>(null);
  const [inspectedPlayerId, setInspectedPlayerId] = useState<string>('');
  const [selectedHandCardId, setSelectedHandCardId] = useState<string | null>(null);
  const [lightboxCard, setLightboxCard] = useState<CardDef | null>(null);
  const [showLog, setShowLog] = useState(false);
  const [desktopRailOpen, setDesktopRailOpen] = useState(false);
  const [mobileTab, setMobileTab] = useState<'board' | 'hand' | 'tableau' | 'actions'>('board');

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
      setMobileTab('board');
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

  const showMobileSheet = Boolean(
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

  const showDesktopRail = Boolean(
    showMobileSheet ||
      (isPromptForViewer && view.pendingPrompt?.kind === 'selectSpace') ||
      desktopRailOpen,
  );

  return (
    <div className="flex h-dvh-screen w-screen flex-col overflow-hidden bg-zinc-950 text-zinc-100">
      <TopPlayerMat
        view={view}
        inspectedPlayerId={inspectedId}
        isPassAndPlay={Boolean(snapshot?.isPassAndPlay)}
        canAct={canAct}
        onCommand={handleCommand}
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

      {/* Desktop Full-Stage Tharsis Board + Contextual Right Drawer (>= 1024px) */}
      <div className="hidden min-h-0 flex-1 flex-row gap-2 overflow-hidden p-1.5 lg:flex">
        <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
          <button
            type="button"
            onClick={() => setDesktopRailOpen((v) => !v)}
            className={`absolute right-3 top-12 z-20 inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold shadow-xl backdrop-blur-md transition ${
              showDesktopRail
                ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                : 'border-zinc-700/80 bg-zinc-950/85 text-zinc-200 hover:border-amber-400'
            }`}
          >
            <Zap className="h-3.5 w-3.5 text-amber-300" />
            <span>{showDesktopRail ? 'Hide Actions' : 'Actions & Triggers'}</span>
          </button>
          <MarsBoardStage view={view} canAct={canAct} onCommand={handleCommand} />
        </div>

        {showDesktopRail && (
          <RightContextRail
            view={view}
            inspectedPlayerId={inspectedId}
            selectedHandCardId={selectedHandCardId}
            canAct={canAct}
            onClearSelectedCard={() => setSelectedHandCardId(null)}
            onInspectCard={setLightboxCard}
            onCommand={handleCommand}
          />
        )}
      </div>

      {/* Desktop Bottom Hand / Tableau Dock (>= 1024px) */}
      <div className="hidden px-1.5 pb-1.5 lg:block">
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

      {/* Mobile-First Main View + Contextual Slide-Up Sheet + 4-Tab Bar (< 1024px) */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:hidden">
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {mobileTab === 'board' && (
            <div className="flex min-h-0 flex-1 flex-col p-0.5 sm:p-1">
              <MarsBoardStage view={view} canAct={canAct} onCommand={handleCommand} />
            </div>
          )}

          {mobileTab === 'hand' && (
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

          {mobileTab === 'tableau' && (
            <MobileCardPane
              mode="tableau"
              view={view}
              inspectedPlayerId={inspectedId}
              selectedHandCardId={selectedHandCardId}
              canAct={canAct}
              onSelectHandCard={setSelectedHandCardId}
              onInspectCard={setLightboxCard}
              onCommand={handleCommand}
            />
          )}

          {mobileTab === 'actions' && (
            <div className="thin-scroll flex-1 space-y-2.5 overflow-y-auto p-2">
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

        {showMobileSheet && (
          <div className="thin-scroll max-h-[55dvh] shrink-0 overflow-y-auto border-t-2 border-amber-400/80 bg-zinc-900/98 px-3 py-2.5 shadow-[0_-10px_30px_rgba(0,0,0,0.75)]">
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

        <nav
          aria-label="Mobile Navigation"
          className="grid shrink-0 grid-cols-4 border-t border-zinc-800 bg-zinc-950/98 pb-safe"
        >
          {(
            [
              {
                id: 'board' as const,
                label: 'Map',
                icon: Globe2,
                badge: isPromptForViewer && view.pendingPrompt?.kind === 'selectSpace' ? '!' : null,
                highlight: true,
              },
              {
                id: 'hand' as const,
                label: 'Hand',
                icon: Layers,
                badge: String(view.viewerPrivate?.hand.length ?? 0),
                highlight: false,
              },
              {
                id: 'tableau' as const,
                label: 'Player Mat',
                icon: LayoutGrid,
                badge: String(inspectedPlayer.tableau.length),
                highlight: false,
              },
              {
                id: 'actions' as const,
                label: 'Actions',
                icon: Zap,
                badge: hasReadyActionsOrConv ? '•' : null,
                highlight: true,
              },
            ]
          ).map((item) => {
            const Icon = item.icon;
            const active = mobileTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`mobile-tab-${item.id}`}
                onClick={() => setMobileTab(item.id)}
                className={`relative flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-bold transition ${
                  active ? 'bg-amber-500/10 text-amber-300' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <div className="relative">
                  <Icon className="h-4 w-4" />
                  {item.badge && (
                    <span
                      className={`absolute -right-3 -top-1.5 rounded-full px-1 text-[9px] font-black leading-tight ${
                        item.highlight
                          ? 'animate-pulse bg-amber-400 text-zinc-950'
                          : 'bg-zinc-800 text-zinc-200'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </div>
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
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
