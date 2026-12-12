import React, { useEffect, useRef, useState } from 'react';
import { CreateGameConfig, PlayerCommand } from '@maaars/engine';
import {
  GameSessionSnapshot,
  LocalTransport,
  PartyTransport,
} from '@maaars/multiplayer';
import { CardLightbox } from './components/CardLightbox';
import { HandCarouselOverlay } from './components/HandCarouselOverlay';
import { LauncherScreen } from './components/LauncherScreen';
import { MarsBoardStage } from './components/MarsBoardStage';
import { GameOverModal, ResearchModal, SetupModal } from './components/PhaseOverlays';
import { PlayerMatPager } from './components/PlayerMatPager';
import { RightContextRail } from './components/RightContextRail';
import { usePreloadActiveCardScans } from './hooks/usePreloadActiveCardScans';
import { useTabletopUiStore } from './store/useTabletopUiStore';
import { buildCardActionCommand, canActivateCardAction } from './utils/viewHelpers';

interface RootSwipeState {
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  startTime: number;
  anchorY: number;
  anchorTime: number;
  wasOpen: boolean;
  engagedHandDrag: boolean;
  axis: 'pending' | 'vertical' | 'horizontal';
}

export function App() {
  const [localTransport, setLocalTransport] = useState<LocalTransport | null>(null);
  const [partyTransport, setPartyTransport] = useState<PartyTransport | null>(null);
  const [snapshot, setSnapshot] = useState<GameSessionSnapshot | null>(null);
  const [dragProgress, setDragProgress] = useState<number | null>(null);

  const {
    handOpen,
    inspectedPlayerId,
    selectedHandCardId,
    lightboxCard,
    setHandOpen,
    toggleHand,
    setInspectedPlayerId,
    setSelectedHandCardId,
    setLightboxCard,
    resetUi,
  } = useTabletopUiStore();

  const tabletopRootRef = useRef<HTMLDivElement | null>(null);
  const stageScrollRef = useRef<HTMLDivElement | null>(null);
  const swipeStateRef = useRef<RootSwipeState | null>(null);
  const blockedGlobalSwipeRef = useRef(false);

  const activeTransport = localTransport ?? partyTransport;

  useEffect(() => {
    if (!activeTransport) {
      setSnapshot(null);
      return;
    }
    const unsub = activeTransport.subscribe((snap) => {
      setSnapshot(snap);
      if (snap.view?.viewerId) {
        const prev = useTabletopUiStore.getState().inspectedPlayerId;
        const validPrev = prev && snap.view.players.some((p) => p.id === prev);
        if (!validPrev) {
          setInspectedPlayerId(snap.view.viewerId);
        }
      }
    });
    return unsub;
  }, [activeTransport, setInspectedPlayerId]);

  const handleStartLocal = (config: CreateGameConfig) => {
    partyTransport?.disconnect();
    setPartyTransport(null);
    setLocalTransport(LocalTransport.startNew(config));
    resetUi();
  };

  const handleResumeLocal = () => {
    const t = LocalTransport.fromSaved();
    if (t) {
      partyTransport?.disconnect();
      setPartyTransport(null);
      setLocalTransport(t);
      resetUi();
    }
  };

  const handleImportLocalJson = (raw: string) => {
    const t = LocalTransport.fromJson(raw);
    partyTransport?.disconnect();
    setPartyTransport(null);
    setLocalTransport(t);
    resetUi();
  };

  const handleConnectOnline = (opts: {
    host: string;
    roomCode: string;
    playerName: string;
  }) => {
    localTransport?.disconnect();
    setLocalTransport(null);
    partyTransport?.disconnect();
    setPartyTransport(new PartyTransport(opts));
    resetUi();
  };

  const handleLeaveToMenu = () => {
    localTransport?.disconnect();
    partyTransport?.disconnect();
    setLocalTransport(null);
    setPartyTransport(null);
    setSnapshot(null);
    resetUi();
  };

  const handleCommand = (cmd: PlayerCommand) => {
    activeTransport?.sendCommand(cmd);
  };

  const view = snapshot?.view ?? null;
  usePreloadActiveCardScans(view);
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
      setHandOpen(false);
      setSelectedHandCardId(null);
    }
  }, [
    pendingPromptId,
    pendingPromptKind,
    pendingPromptPlayer,
    currentViewerId,
    setHandOpen,
    setSelectedHandCardId,
  ]);

  const viewer = view?.players.find((p) => p.id === view.viewerId);
  const activePlayer = view ? view.players[view.activePlayerIndex] : undefined;
  const isViewerTurn = Boolean(viewer && activePlayer?.id === viewer.id);
  const isPromptForViewer = Boolean(
    view?.pendingPrompt && viewer && view.pendingPrompt.playerId === viewer.id,
  );
  const canAct = Boolean(viewer && (isViewerTurn || isPromptForViewer));
  const inspectedId = view ? inspectedPlayerId || viewer?.id || view.players[0].id : '';
  const inspectedPlayer = view
    ? view.players.find((p) => p.id === inspectedId) ?? viewer
    : undefined;

  const hasValidSelectedCard = Boolean(
    view && selectedHandCardId && view.viewerPrivate?.hand.includes(selectedHandCardId),
  );

  const showContextualSheet = Boolean(
    view &&
      viewer &&
      ((isPromptForViewer && view.pendingPrompt?.kind !== 'selectSpace') ||
        (!isPromptForViewer && hasValidSelectedCard) ||
        (!isPromptForViewer &&
          canAct &&
          view.phase === 'PRELUDE_PHASE' &&
          (view.viewerPrivate?.preludeHand.length ?? 0) > 0) ||
        (!isPromptForViewer && canAct && view.phase === 'FINAL_GREENERY_PHASE')),
  );

  const isPlaying = Boolean(view && snapshot?.status === 'playing');
  const hasBlockingOverlay = Boolean(
    !isPlaying ||
      lightboxCard ||
      view?.phase === 'SETUP_CHOICE' ||
      view?.phase === 'RESEARCH_PHASE' ||
      view?.phase === 'GAME_OVER',
  );
  blockedGlobalSwipeRef.current = hasBlockingOverlay;

  // Unified smooth global swipe-up (anywhere on tabletop) / swipe-down (anywhere on Hand overlay)
  useEffect(() => {
    const root = tabletopRootRef.current;
    if (!root || !isPlaying) return;

    const getDragRange = () => Math.max(220, Math.min(420, window.innerHeight * 0.45));

    const onTouchStart = (e: TouchEvent) => {
      const ui = useTabletopUiStore.getState();
      if (e.touches.length !== 1 || blockedGlobalSwipeRef.current || ui.boardLoupeActive) {
        swipeStateRef.current = null;
        setDragProgress(null);
        return;
      }

      const target = e.target as Element | null;
      if (
        target?.closest(
          '[data-testid="contextual-sheet"], [data-testid="turn-action-btn"], [role="dialog"], input, select, textarea',
        )
      ) {
        swipeStateRef.current = null;
        return;
      }

      if (!ui.handOpen && ui.boardZoomed && target?.closest('[data-board-svg="true"]')) {
        swipeStateRef.current = null;
        return;
      }

      const t = e.touches[0];
      const now = performance.now();
      swipeStateRef.current = {
        startX: t.clientX,
        startY: t.clientY,
        lastX: t.clientX,
        lastY: t.clientY,
        startTime: now,
        anchorY: t.clientY,
        anchorTime: now,
        wasOpen: ui.handOpen,
        engagedHandDrag: false,
        axis: 'pending',
      };
    };

    const onTouchMove = (e: TouchEvent) => {
      if (useTabletopUiStore.getState().boardLoupeActive) {
        swipeStateRef.current = null;
        setDragProgress(null);
        return;
      }
      const s = swipeStateRef.current;
      if (!s) return;
      if (e.touches.length !== 1) {
        swipeStateRef.current = null;
        setDragProgress(null);
        return;
      }

      const t = e.touches[0];
      const dx = t.clientX - s.startX;
      const dy = t.clientY - s.startY;
      s.lastX = t.clientX;
      s.lastY = t.clientY;

      if (s.axis === 'pending') {
        if (Math.hypot(dx, dy) < 8) return;
        if (Math.abs(dy) > Math.abs(dx) * 1.15) {
          s.axis = 'vertical';
        } else {
          s.axis = 'horizontal';
          return;
        }
      }

      if (s.axis === 'vertical') {
        const range = getDragRange();

        if (s.wasOpen) {
          if (!s.engagedHandDrag) {
            s.engagedHandDrag = true;
            s.anchorY = s.startY;
            s.anchorTime = s.startTime;
          }
          e.preventDefault();
          const dragDy = t.clientY - s.anchorY;
          setDragProgress(Math.max(0, Math.min(1, 1 - dragDy / range)));
          return;
        }

        const stage = stageScrollRef.current;
        if (dy > 0) {
          if ((stage?.scrollTop ?? 0) <= 1) {
            e.preventDefault();
          }
          return;
        }

        const hasScrollRemaining = Boolean(
          stage &&
            stage.scrollHeight > stage.clientHeight + 4 &&
            stage.scrollTop + stage.clientHeight < stage.scrollHeight - 4,
        );
        if (hasScrollRemaining && !s.engagedHandDrag) {
          return;
        }

        if (!s.engagedHandDrag) {
          s.engagedHandDrag = true;
          const startedNearBottom = Boolean(
            !stage ||
              stage.scrollHeight <= stage.clientHeight + 4 ||
              stage.scrollTop + stage.clientHeight >= stage.scrollHeight - 4,
          );
          s.anchorY = startedNearBottom ? s.startY : t.clientY;
          s.anchorTime = startedNearBottom ? s.startTime : performance.now();
        }
        e.preventDefault();
        const dragDy = t.clientY - s.anchorY;
        setDragProgress(Math.max(0, Math.min(1, -dragDy / range)));
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      const s = swipeStateRef.current;
      swipeStateRef.current = null;
      setDragProgress(null);
      if (!s || s.axis !== 'vertical' || !s.engagedHandDrag) return;

      const t = e.changedTouches[0];
      const endX = t ? t.clientX : s.lastX;
      const endY = t ? t.clientY : s.lastY;
      const dx = endX - s.startX;
      const dy = endY - s.anchorY;
      const dt = Math.max(40, performance.now() - s.anchorTime);
      const vy = dy / dt;

      if (Math.abs(endY - s.startY) < Math.abs(dx)) return;

      if (!s.wasOpen && (dy < -36 || vy < -0.35)) {
        setHandOpen(true);
      } else if (s.wasOpen && (dy > 36 || vy > 0.35)) {
        setHandOpen(false);
      }
    };

    root.addEventListener('touchstart', onTouchStart, { passive: false });
    root.addEventListener('touchmove', onTouchMove, { passive: false });
    root.addEventListener('touchend', onTouchEnd, { passive: false });
    root.addEventListener('touchcancel', onTouchEnd, { passive: false });
    return () => {
      root.removeEventListener('touchstart', onTouchStart);
      root.removeEventListener('touchmove', onTouchMove);
      root.removeEventListener('touchend', onTouchEnd);
      root.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [isPlaying, setHandOpen]);

  // Desktop keyboard shortcut: 'h' toggles Hand carousel when playing
  useEffect(() => {
    if (!isPlaying) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (blockedGlobalSwipeRef.current || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target?.closest('input, select, textarea, [contenteditable="true"], [role="dialog"]') ||
        document.querySelector('[role="dialog"]')
      ) {
        return;
      }
      if (e.key === 'h' || e.key === 'H') {
        e.preventDefault();
        toggleHand();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isPlaying, toggleHand]);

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

  const openProgress = dragProgress !== null ? dragProgress : handOpen ? 1 : 0;
  const isDraggingVertical = dragProgress !== null;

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

  return (
    <div
      ref={tabletopRootRef}
      data-testid="tabletop-root"
      className="relative flex h-full w-full flex-col overflow-hidden bg-zinc-950 text-zinc-100 select-none"
    >
      {/* Full-Width Tabletop Stage: Tharsis Board + Sliding Player Mat Pager */}
      <div
        ref={stageScrollRef}
        data-testid="tabletop-stage"
        className="thin-scroll flex min-h-0 flex-1 w-full flex-col overflow-y-auto overscroll-contain bg-zinc-950"
      >
        <div className="aspect-[1773/1500] w-full shrink-0">
          <MarsBoardStage view={view} canAct={canAct} onCommand={handleCommand} />
        </div>
        <PlayerMatPager
          view={view}
          inspectedPlayerId={inspectedId}
          canAct={canAct}
          handOpen={handOpen}
          onChangeInspectedPlayerId={setInspectedPlayerId}
          onInspectCard={setLightboxCard}
          onCommand={handleCommand}
        />
      </div>

      {/* Single Floating Next / Pass Button */}
      {!handOpen && (canEndTurn || canPassGen) && viewer && (
        <button
          type="button"
          data-testid="turn-action-btn"
          style={{ bottom: 'calc(0.75rem + env(safe-area-inset-bottom, 0px))' }}
          onClick={() =>
            handleCommand(
              canEndTurn
                ? { type: 'END_TURN', playerId: viewer.id }
                : { type: 'PASS_GENERATION', playerId: viewer.id },
            )
          }
          className={`fixed right-3 z-20 rounded-full border px-4 py-1.5 font-display text-xs font-black uppercase tracking-wide shadow-2xl backdrop-blur-md transition ${
            canEndTurn
              ? 'border-sky-300/80 bg-sky-600/95 text-white hover:bg-sky-500'
              : 'border-amber-400/80 bg-amber-950/90 text-amber-200 hover:border-amber-300'
          }`}
        >
          {canEndTurn ? 'Next' : 'Pass'}
        </button>
      )}

      {/* Wheel-of-Fortune 3D Hand Carousel Overlay (smooth swipe-up / swipe-down) */}
      <HandCarouselOverlay
        view={view}
        openProgress={openProgress}
        isDraggingVertical={isDraggingVertical}
        onClose={() => setHandOpen(false)}
        onSelectHandCard={setSelectedHandCardId}
      />

      {/* Floating Error Toast */}
      {snapshot?.error && (
        <div className="fixed bottom-12 left-1/2 z-50 flex w-[92vw] max-w-md -translate-x-1/2 items-center justify-between gap-3 rounded-lg border border-red-500/60 bg-red-950/95 px-3 py-2 text-xs font-semibold text-red-100 shadow-2xl">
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

      {/* Contextual Prompt / Card Payment / Prelude Sheet */}
      {showContextualSheet && (
        <div
          data-testid="contextual-sheet"
          className="thin-scroll fixed inset-x-0 bottom-2 z-40 mx-auto max-h-[58dvh] max-w-xl overflow-y-auto overscroll-contain rounded-t-xl border-t-2 border-amber-400 bg-zinc-900/98 px-3 py-2.5 shadow-[0_-12px_36px_rgba(0,0,0,0.85)] pb-safe"
        >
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

      <CardLightbox
        card={lightboxCard}
        resourceCount={lightboxCard ? inspectedPlayer?.cardResources[lightboxCard.id] ?? 0 : 0}
        actionUsed={Boolean(
          lightboxCard && inspectedPlayer?.usedActionCardIds.includes(lightboxCard.id),
        )}
        playerColor={inspectedPlayer?.color}
        canUseAction={Boolean(
          lightboxCard &&
            viewer &&
            inspectedPlayer?.id === viewer.id &&
            canActivateCardAction(view, lightboxCard, canAct),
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
