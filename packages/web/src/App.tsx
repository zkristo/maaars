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
import { MissionLogDrawer } from './components/MissionLogDrawer';
import { GameOverModal, ResearchModal, SetupModal } from './components/PhaseOverlays';
import { PlayedCardsArea } from './components/PlayedCardsArea';
import { PlayerBoardMat } from './components/PlayerBoardMat';
import { RightContextRail } from './components/RightContextRail';
import { TabletopBottomBar } from './components/TabletopBottomBar';
import { useTabletopUiStore } from './store/useTabletopUiStore';
import { buildCardActionCommand, canActivateCardAction } from './utils/viewHelpers';

interface RootSwipeState {
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  startTime: number;
  wasOpen: boolean;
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
    showLog,
    wideMode,
    setHandOpen,
    setInspectedPlayerId,
    setSelectedHandCardId,
    setLightboxCard,
    setShowLog,
    resetUi,
  } = useTabletopUiStore();

  const tabletopRootRef = useRef<HTMLDivElement | null>(null);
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
      showLog ||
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
      if (e.touches.length !== 1 || blockedGlobalSwipeRef.current) {
        swipeStateRef.current = null;
        setDragProgress(null);
        return;
      }

      const target = e.target as Element | null;
      if (
        target?.closest('[data-testid="contextual-sheet"], [role="dialog"], input, select, textarea')
      ) {
        swipeStateRef.current = null;
        return;
      }

      const ui = useTabletopUiStore.getState();
      if (!ui.handOpen && ui.boardZoomed && target?.closest('[data-board-svg="true"]')) {
        swipeStateRef.current = null;
        return;
      }

      const t = e.touches[0];
      swipeStateRef.current = {
        startX: t.clientX,
        startY: t.clientY,
        lastX: t.clientX,
        lastY: t.clientY,
        startTime: performance.now(),
        wasOpen: ui.handOpen,
        axis: 'pending',
      };
    };

    const onTouchMove = (e: TouchEvent) => {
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
        e.preventDefault();
        const range = getDragRange();
        const nextProgress = s.wasOpen
          ? Math.max(0, Math.min(1, 1 - dy / range))
          : Math.max(0, Math.min(1, -dy / range));
        setDragProgress(nextProgress);
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      const s = swipeStateRef.current;
      swipeStateRef.current = null;
      setDragProgress(null);
      if (!s || s.axis !== 'vertical') return;

      const t = e.changedTouches[0];
      const endX = t ? t.clientX : s.lastX;
      const endY = t ? t.clientY : s.lastY;
      const dx = endX - s.startX;
      const dy = endY - s.startY;
      const dt = Math.max(40, performance.now() - s.startTime);
      const vy = dy / dt;

      if (Math.abs(dy) < Math.abs(dx)) return;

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

  return (
    <div
      ref={tabletopRootRef}
      data-testid="tabletop-root"
      className="relative flex h-full w-full flex-col overflow-hidden bg-zinc-950 text-zinc-100 select-none"
    >
      {/* Locked Tabletop Stage: Original Tharsis Board + Player Mat + Played Cards Directly Below */}
      <div
        className={`flex min-h-0 flex-1 flex-col items-center bg-zinc-950 ${
          wideMode
            ? 'thin-scroll overflow-y-auto overscroll-contain'
            : 'tabletop-stage-fit overflow-hidden'
        }`}
      >
        <div
          className={`flex flex-col shrink-0 ${
            wideMode ? 'w-full max-w-5xl' : 'tabletop-column-fit'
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

        <div
          className={`flex w-full max-w-4xl flex-col ${
            wideMode ? 'min-h-[168px] shrink-0' : 'min-h-0 flex-1'
          }`}
        >
          <PlayedCardsArea
            view={view}
            inspectedPlayerId={inspectedId}
            canAct={canAct}
            onInspectCard={setLightboxCard}
            onCommand={handleCommand}
          />
        </div>
      </div>

      {/* Slim Bottom Bar */}
      <TabletopBottomBar
        view={view}
        canAct={canAct}
        isPassAndPlay={snapshot?.isPassAndPlay}
        localTransport={localTransport}
        onCommand={handleCommand}
        onLeaveToMenu={handleLeaveToMenu}
      />

      {/* 3D Rotating Hand Carousel Overlay (smooth swipe-up / swipe-down) */}
      <HandCarouselOverlay
        view={view}
        canAct={canAct}
        openProgress={openProgress}
        isDraggingVertical={isDraggingVertical}
        onClose={() => setHandOpen(false)}
        onSelectHandCard={setSelectedHandCardId}
        onInspectCard={setLightboxCard}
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

      <MissionLogDrawer
        open={showLog}
        log={view.log}
        onClose={() => setShowLog(false)}
      />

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
