import React, { useEffect, useRef, useState } from 'react';
import { CardDef, getCardOrThrow } from '@maaars/cards';
import {
  canPlayProjectCard,
  CreateGameConfig,
  PlayerCommand,
} from '@maaars/engine';
import {
  GameSessionSnapshot,
  LocalTransport,
  PartyTransport,
} from '@maaars/multiplayer';
import {
  ChevronDown,
  FastForward,
  Home,
  Layers,
  LayoutGrid,
  Maximize2,
  Minimize2,
  ScrollText,
  SkipForward,
  Users,
  X,
} from 'lucide-react';
import { CardLightbox } from './components/CardLightbox';
import { CardView } from './components/CardView';
import { LauncherScreen } from './components/LauncherScreen';
import { MarsBoardStage } from './components/MarsBoardStage';
import { MobileCardPane } from './components/MobileCardPane';
import { GameOverModal, ResearchModal, SetupModal } from './components/PhaseOverlays';
import { PlayerBoardMat } from './components/PlayerBoardMat';
import { PLAYER_COLOR_HEX } from './components/ResourceIcons';
import { RightContextRail } from './components/RightContextRail';
import {
  buildCardActionCommand,
  canActivateCardAction,
  viewToQueryState,
} from './utils/viewHelpers';

type DrawerTab = 'none' | 'hand' | 'tableau';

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

  const mainScrollRef = useRef<HTMLDivElement | null>(null);
  const mainSwipeRef = useRef<{ startX: number; startY: number } | null>(null);
  const dockSwipeRef = useRef<{
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
  } | null>(null);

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
  const handIds = view.viewerPrivate?.hand ?? [];
  const playedCount =
    inspectedPlayer.tableau.length + (inspectedPlayer.corporationId ? 1 : 0);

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

  const handleDockTouchStart = (e: React.TouchEvent<HTMLElement>) => {
    const t = e.touches[0];
    if (!t) return;
    dockSwipeRef.current = {
      startX: t.clientX,
      startY: t.clientY,
      lastX: t.clientX,
      lastY: t.clientY,
    };
  };

  const handleDockTouchMove = (e: React.TouchEvent<HTMLElement>) => {
    const t = e.touches[0];
    if (!t || !dockSwipeRef.current) return;
    dockSwipeRef.current.lastX = t.clientX;
    dockSwipeRef.current.lastY = t.clientY;
  };

  const handleDockTouchEnd = (e: React.TouchEvent<HTMLElement>) => {
    const swipe = dockSwipeRef.current;
    dockSwipeRef.current = null;
    if (!swipe) return;
    const t = e.changedTouches[0];
    const endX = t ? t.clientX : swipe.lastX;
    const endY = t ? t.clientY : swipe.lastY;
    const dx = endX - swipe.startX;
    const dy = endY - swipe.startY;
    if (Math.abs(dy) < Math.abs(dx)) return;
    if (activeDrawer === 'none' && dy < -24) {
      setActiveDrawer('hand');
    } else if (activeDrawer !== 'none' && dy > 28) {
      setActiveDrawer('none');
    }
  };

  return (
    <div className="flex h-dvh-screen w-screen flex-col overflow-hidden bg-zinc-950 text-zinc-100">
      {/* Main Tabletop Canvas: Original Tharsis Board at Top + Original Player Mat Directly Below */}
      <div
        ref={mainScrollRef}
        onTouchStart={(e) => {
          if (e.touches.length !== 1) {
            mainSwipeRef.current = null;
            return;
          }
          mainSwipeRef.current = {
            startX: e.touches[0].clientX,
            startY: e.touches[0].clientY,
          };
        }}
        onTouchEnd={(e) => {
          const start = mainSwipeRef.current;
          mainSwipeRef.current = null;
          const el = mainScrollRef.current;
          const t = e.changedTouches[0];
          if (!start || !el || !t || activeDrawer !== 'none') return;
          const dx = t.clientX - start.startX;
          const dy = t.clientY - start.startY;
          const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 12;
          if (atBottom && dy < -36 && Math.abs(dy) > Math.abs(dx)) {
            setActiveDrawer('hand');
          }
        }}
        className="thin-scroll flex min-h-0 flex-1 flex-col items-center justify-start overflow-y-auto bg-zinc-950 pb-32"
      >
        <div
          className={`flex w-full flex-col ${
            wideMode
              ? 'max-w-5xl'
              : 'max-w-[min(100vw,calc((100dvh-7.5rem)*0.635))]'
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
        <div className="fixed bottom-32 left-1/2 z-50 flex w-[92vw] max-w-md -translate-x-1/2 items-center justify-between gap-3 rounded-lg border border-red-500/60 bg-red-950/95 px-3 py-2 text-xs font-semibold text-red-100 shadow-2xl">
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

      {/* Dismissible Backdrop when Card Sheet is Expanded */}
      {activeDrawer !== 'none' && (
        <div
          aria-hidden="true"
          onClick={() => setActiveDrawer('none')}
          className="fixed inset-0 z-20 bg-black/45 backdrop-blur-[1px]"
        />
      )}

      {/* Contextual Prompt / Card Payment / Prelude Sheet */}
      {showContextualSheet && (
        <div className="thin-scroll fixed inset-x-0 bottom-2 z-40 mx-auto max-h-[58dvh] max-w-xl overflow-y-auto rounded-t-xl border-t-2 border-amber-400 bg-zinc-900/98 px-3 py-2.5 shadow-[0_-12px_36px_rgba(0,0,0,0.85)] pb-safe">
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

      {/* Bottom Swipe-Up Card Dock & Peeking Hand Below Player Mat */}
      <section
        aria-label="Card Dock"
        data-testid="bottom-card-dock"
        className={`fixed inset-x-0 bottom-0 z-30 flex flex-col border-t bg-zinc-950/96 shadow-[0_-10px_32px_rgba(0,0,0,0.85)] backdrop-blur-md transition-all duration-200 pb-safe ${
          activeDrawer !== 'none'
            ? 'h-[68dvh] max-h-[580px] border-t-2 border-amber-400/75'
            : 'border-zinc-800/90'
        }`}
      >
        {/* Drag Handle + Slim Tabletop Control Bar */}
        <div
          onTouchStart={handleDockTouchStart}
          onTouchMove={handleDockTouchMove}
          onTouchEnd={handleDockTouchEnd}
          className="flex shrink-0 flex-col border-b border-zinc-800/70 bg-zinc-950/95"
        >
          <div className="mx-auto mt-1 h-1 w-10 rounded-full bg-zinc-600/80" />
          <div className="flex items-center justify-between gap-2 px-2 py-1">
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                data-testid="mobile-tab-hand"
                onClick={() => setActiveDrawer((d) => (d === 'hand' ? 'none' : 'hand'))}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-bold transition ${
                  activeDrawer === 'hand'
                    ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-200 hover:border-zinc-600'
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                <span>Hand</span>
                <span className="rounded bg-zinc-800 px-1 font-mono text-[10px] text-zinc-200">
                  {handIds.length}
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
                <span>Played</span>
                <span className="rounded bg-zinc-800 px-1 font-mono text-[10px] text-zinc-200">
                  {playedCount}
                </span>
              </button>

              {activeDrawer !== 'none' && (
                <button
                  type="button"
                  data-testid="mobile-tab-board"
                  aria-label="Collapse cards"
                  onClick={() => setActiveDrawer('none')}
                  className="inline-flex items-center rounded-md border border-zinc-700 bg-zinc-900 p-1 text-zinc-300 hover:border-amber-400 hover:text-white"
                >
                  <ChevronDown className="h-3.5 w-3.5" />
                </button>
              )}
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
                        background: `linear-gradient(135deg, ${palette.light} 0%, ${palette.glass} 48%, ${palette.shadow} 100%)`,
                        borderColor: palette.edge,
                      }}
                      className={`h-2.5 w-2.5 rounded-[3px] border ${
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
          </div>
        </div>

        {/* Collapsed: Hand Cards Peeking Below Player Mat | Expanded: Full Swipe-Up Hand / Played Sheet */}
        {activeDrawer === 'none' ? (
          <div
            data-testid="peeking-hand-strip"
            onTouchStart={handleDockTouchStart}
            onTouchMove={handleDockTouchMove}
            onTouchEnd={handleDockTouchEnd}
            className="thin-scroll flex h-[78px] items-start gap-2 overflow-x-auto overflow-y-hidden px-2.5 pb-1 pt-0.5 sm:h-[88px]"
          >
            {handIds.length === 0 ? (
              <div className="flex h-full w-full items-center justify-center text-[11px] text-zinc-500">
                Swipe up to open Hand · No cards in hand
              </div>
            ) : (
              handIds.map((cid) => {
                const card = getCardOrThrow(cid);
                const check = viewer ? canPlayProjectCard(queryState, viewer.id, card) : null;
                return (
                  <div key={cid} className="shrink-0">
                    <CardView
                      card={card}
                      size="sm"
                      effectiveCost={check?.effectiveCost}
                      playerColor={viewer?.color}
                      selected={selectedHandCardId === card.id}
                      lockedReason={check && !check.ok ? check.reason : undefined}
                      onClick={() =>
                        setSelectedHandCardId(selectedHandCardId === card.id ? null : card.id)
                      }
                    />
                  </div>
                );
              })
            )}
          </div>
        ) : (
          <MobileCardPane
            mode={activeDrawer}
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
      </section>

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
        canUseAction={Boolean(
          lightboxCard && viewer && canActivateCardAction(view, lightboxCard, canAct),
        )}
        onUseAction={() => {
          if (!lightboxCard) return;
          const cmd = buildCardActionCommand(view, lightboxCard);
          if (cmd) handleCommand(cmd);
        }}
        onClose={() => setLightboxCard(null)}
      />
    </div>
  );
}

export default App;
