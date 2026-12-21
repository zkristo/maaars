import React, { useEffect, useRef, useState } from 'react';
import { Undo2 } from 'lucide-react';
import { CardDef, getCardOrThrow, Resource } from '@maaars/cards';
import {
  canPlayProjectCard,
  CreateGameConfig,
  PaymentSpec,
  PlayerCommand,
} from '@maaars/engine';
import {
  GameSessionSnapshot,
  LocalTransport,
  PartyTransport,
} from '@maaars/multiplayer';
import {
  CardChoiceOverlay,
  CardMatChoiceMapOverlay,
} from './components/CardChoiceOverlay';
import {
  CardSelectPromptOverlay,
  PlayedCardGridOverlay,
} from './components/CardGridOverlay';
import { CardLightbox } from './components/CardLightbox';
import { CardPaymentOverlay } from './components/CardPaymentMapOverlay';
import { ConfirmDialogModal } from './components/ConfirmDialogModal';
import { DevModeDrawer } from './components/DevModeDrawer';
import { FinalScoringBar } from './components/FinalScoringBar';
import { HandCarouselOverlay } from './components/HandCarouselOverlay';
import { LauncherScreen } from './components/LauncherScreen';
import { MarsBoardStage } from './components/MarsBoardStage';
import {
  PreludeModal,
  ResearchModal,
  SetupModal,
} from './components/PhaseOverlays';
import { PlayerMatChoiceSession, PlayerMatPaymentSession } from './components/PlayerBoardMat';
import { PlayerMatPager } from './components/PlayerMatPager';
import { RightContextRail } from './components/RightContextRail';
import { TabletopActivityLayer } from './components/TabletopActivityLayer';
import { useBackNavigationStack } from './hooks/useBackNavigationStack';
import { usePreloadActiveCardScans } from './hooks/usePreloadActiveCardScans';
import { useTabletopUiStore } from './store/useTabletopUiStore';
import {
  appendThrownCubes,
  computeNextWellAllocation,
  computePaidTotal,
  PaymentWellKey,
  removeWellUnitsFromThrownCubes,
  resolvePaymentContext,
  ThrownPaymentCube,
  trimPaymentExcess,
  ZERO_PAYMENT,
} from './utils/paymentHelpers';
import {
  buildDevScenarioState,
  DEV_TILE_BRUSHES,
  DevScenarioId,
  parseDevScenarioParam,
} from './utils/devScenarios';
import {
  getCardChoiceHotzones,
  getPreCommitActionOptions,
} from './utils/cardLayoutGeometry';
import {
  buildCardActionCommand,
  canActivateCardAction,
  getCardActionCostInfo,
  viewToQueryState,
} from './utils/viewHelpers';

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
  const [paymentDraft, setPaymentDraft] = useState<PaymentSpec>(ZERO_PAYMENT);
  const [thrownCubes, setThrownCubes] = useState<ThrownPaymentCube[]>([]);
  const [paymentSwipeY, setPaymentSwipeY] = useState(0);
  const [isSwipingPayment, setIsSwipingPayment] = useState(false);
  const [devMode, setDevMode] = useState(false);
  const [preludeModalMinimized, setPreludeModalMinimized] = useState(false);
  const prevPhaseRef = useRef<string | undefined>(undefined);

  const {
    handOpen,
    inspectedPlayerId,
    expandedPlayedGroup,
    actionChoiceCardId,
    matChoiceActionCardId,
    devDrawerOpen,
    devBrush,
    paymentTarget,
    confirmDialog,
    lightboxCard,
    setHandOpen,
    toggleHand,
    setInspectedPlayerId,
    setExpandedPlayedGroup,
    setActionChoiceCardId,
    setMatChoiceActionCardId,
    setDevDrawerOpen,
    setDevBrush,
    setPaymentTarget,
    setConfirmDialog,
    setLightboxCard,
    resetUi,
  } = useTabletopUiStore();

  const tabletopRootRef = useRef<HTMLDivElement | null>(null);
  const swipeStateRef = useRef<RootSwipeState | null>(null);
  const blockedGlobalSwipeRef = useRef(false);
  const paymentDraftRef = useRef<PaymentSpec>(ZERO_PAYMENT);
  const thrownCubesRef = useRef<ThrownPaymentCube[]>([]);
  const paymentSwipeRef = useRef<{
    startX: number;
    startY: number;
    lastY: number;
    startTime: number;
    axis: 'pending' | 'vertical' | 'horizontal';
    moved: boolean;
    startedOnOverlay: boolean;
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
    localTransport?.disconnect();
    setPartyTransport(null);
    setLocalTransport(LocalTransport.startNew(config));
    setDevMode(false);
    setDevBrush(null);
    resetUi();
  };

  const handleStartDevSandbox = (scenarioId: DevScenarioId = 'showcase') => {
    partyTransport?.disconnect();
    localTransport?.disconnect();
    setPartyTransport(null);
    setLocalTransport(LocalTransport.fromSandboxState(buildDevScenarioState(scenarioId)));
    resetUi();
    setDevMode(true);
    setDevBrush(null);
    setInspectedPlayerId('p1');
  };

  const handleResumeLocal = () => {
    const t = LocalTransport.fromSaved();
    if (t) {
      partyTransport?.disconnect();
      localTransport?.disconnect();
      setPartyTransport(null);
      setLocalTransport(t);
      setDevMode(false);
      setDevBrush(null);
      resetUi();
    }
  };

  const handleImportLocalJson = (raw: string) => {
    const t = LocalTransport.fromJson(raw);
    partyTransport?.disconnect();
    localTransport?.disconnect();
    setPartyTransport(null);
    setLocalTransport(t);
    setDevMode(false);
    setDevBrush(null);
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
    setDevMode(false);
    setDevBrush(null);
    resetUi();
  };

  const handleLeaveToMenu = () => {
    localTransport?.disconnect();
    partyTransport?.disconnect();
    setLocalTransport(null);
    setPartyTransport(null);
    setSnapshot(null);
    setDevMode(false);
    setDevBrush(null);
    resetUi();
    if (typeof window !== 'undefined' && window.history?.replaceState) {
      const params = new URLSearchParams(window.location.search);
      if (params.has('dev')) {
        try {
          window.history.replaceState(window.history.state, '', window.location.pathname);
        } catch {
          // Ignore
        }
      }
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const scenarioId = parseDevScenarioParam(
      new URLSearchParams(window.location.search).get('dev'),
    );
    if (!scenarioId) return;
    const t = LocalTransport.fromSandboxState(buildDevScenarioState(scenarioId));
    setLocalTransport(t);
    resetUi();
    setDevMode(true);
    setDevBrush(null);
    setInspectedPlayerId('p1');
    return () => t.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCommand = (cmd: PlayerCommand) => {
    activeTransport?.sendCommand(cmd);
  };

  const canUndo = Boolean(snapshot?.canUndo && !snapshot?.isSpectator);
  const undoLabel = snapshot?.undoLabel ?? null;

  const handleUndo = () => {
    if (!activeTransport || !canUndo) return;
    setPaymentTarget(null);
    setActionChoiceCardId(null);
    setMatChoiceActionCardId(null);
    setConfirmDialog(null);
    setExpandedPlayedGroup(null);
    setLightboxCard(null);
    setHandOpen(false);
    activeTransport.undo();
    const restoredViewerId = activeTransport.getSnapshot().view?.viewerId;
    if (restoredViewerId) {
      setInspectedPlayerId(restoredViewerId);
    }
  };

  const undoShortcutRef = useRef({ canUndo, handleUndo });
  undoShortcutRef.current = { canUndo, handleUndo };

  const view = snapshot?.view ?? null;
  const isPlaying = Boolean(view && snapshot?.status === 'playing');

  useEffect(() => {
    const prevPhase = prevPhaseRef.current;
    const nextPhase = view?.phase;
    prevPhaseRef.current = nextPhase;
    if (nextPhase === 'GAME_OVER' && prevPhase !== 'GAME_OVER') {
      const winnerId = view?.finalScores?.[0]?.playerId;
      if (winnerId) {
        setInspectedPlayerId(winnerId);
      }
    }
  }, [view?.phase, view?.finalScores, setInspectedPlayerId]);
  const viewer = view?.players.find((p) => p.id === view.viewerId);
  const isPromptForViewer = Boolean(
    view?.pendingPrompt && viewer && view.pendingPrompt.playerId === viewer.id,
  );
  useBackNavigationStack({
    isPlaying,
    viewerId: viewer?.id,
    hasMandatoryPrompt: Boolean(isPromptForViewer && view?.pendingPrompt),
  });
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
    }
  }, [
    pendingPromptId,
    pendingPromptKind,
    pendingPromptPlayer,
    currentViewerId,
    setHandOpen,
  ]);

  const paymentTargetKey = paymentTarget
    ? paymentTarget.kind === 'standardProject'
      ? `sp:${paymentTarget.projectId}`
      : paymentTarget.kind === 'milestone'
        ? `ms:${paymentTarget.milestoneId}`
        : paymentTarget.kind === 'award'
          ? `aw:${paymentTarget.awardId}`
          : paymentTarget.kind === 'promptCardPlay'
            ? `pcp:${paymentTarget.promptId}:${paymentTarget.cardId}`
            : `${paymentTarget.kind}:${paymentTarget.cardId}`
    : '';

  useEffect(() => {
    paymentDraftRef.current = ZERO_PAYMENT;
    thrownCubesRef.current = [];
    setPaymentDraft(ZERO_PAYMENT);
    setThrownCubes([]);
    setPaymentSwipeY(0);
    setIsSwipingPayment(false);
    paymentSwipeRef.current = null;
  }, [
    paymentTargetKey,
    view?.generation,
    view?.actionsTakenThisTurn,
    view?.activePlayerIndex,
  ]);

  const resolvedPayment =
    view && paymentTarget ? resolvePaymentContext(view, paymentTarget) : null;

  useEffect(() => {
    if (paymentTarget && !resolvedPayment) {
      setPaymentTarget(null);
    }
  }, [paymentTarget, resolvedPayment, setPaymentTarget]);

  useEffect(() => {
    if (!paymentTargetKey || !resolvedPayment) return;
    if (view?.viewerId) {
      setInspectedPlayerId(view.viewerId);
    }
  }, [paymentTargetKey, Boolean(resolvedPayment), view?.viewerId, setInspectedPlayerId]);

  // Swipe down while buying a card cancels payment and restores the previous layer
  const isPaymentActive = Boolean(resolvedPayment);
  const isPaymentBlockedByModal = Boolean(confirmDialog || lightboxCard);
  useEffect(() => {
    const root = tabletopRootRef.current;
    if (!root || !isPlaying || !isPaymentActive) return;

    const resetSwipe = () => {
      paymentSwipeRef.current = null;
      setIsSwipingPayment(false);
      setPaymentSwipeY(0);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1 || isPaymentBlockedByModal) {
        resetSwipe();
        return;
      }
      const target = e.target as Element | null;
      if (target?.closest('input, select, textarea')) {
        resetSwipe();
        return;
      }
      const t = e.touches[0];
      paymentSwipeRef.current = {
        startX: t.clientX,
        startY: t.clientY,
        lastY: t.clientY,
        startTime: performance.now(),
        axis: 'pending',
        moved: false,
        startedOnOverlay: Boolean(target?.closest('[data-testid="card-payment-overlay"]')),
      };
    };

    const onTouchMove = (e: TouchEvent) => {
      const s = paymentSwipeRef.current;
      if (!s) return;
      if (e.touches.length !== 1) {
        resetSwipe();
        return;
      }
      const t = e.touches[0];
      const dx = t.clientX - s.startX;
      const dy = t.clientY - s.startY;
      s.lastY = t.clientY;

      if (s.axis === 'pending') {
        if (Math.hypot(dx, dy) < 10) return;
        if (dy > 0 && Math.abs(dy) > Math.abs(dx) * 1.15) {
          s.axis = 'vertical';
        } else {
          s.axis = 'horizontal';
          return;
        }
      }

      if (s.axis === 'vertical') {
        const dragDy = Math.max(0, dy);
        if (dragDy > 0) {
          e.preventDefault();
          s.moved = true;
          setIsSwipingPayment(true);
          setPaymentSwipeY(dragDy);
        }
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      const s = paymentSwipeRef.current;
      resetSwipe();
      if (!s || s.axis !== 'vertical' || !s.moved) return;
      const t = e.changedTouches[0];
      const endY = t ? t.clientY : s.lastY;
      const dy = endY - s.startY;
      const dt = Math.max(40, performance.now() - s.startTime);
      const vy = dy / dt;
      if (dy > 42 || vy > 0.35) {
        setPaymentTarget(null, { restoreReturn: true });
      }
    };

    root.addEventListener('touchstart', onTouchStart, { passive: false });
    root.addEventListener('touchmove', onTouchMove, { passive: false });
    root.addEventListener('touchend', onTouchEnd, { passive: false });
    root.addEventListener('touchcancel', resetSwipe, { passive: false });
    return () => {
      root.removeEventListener('touchstart', onTouchStart);
      root.removeEventListener('touchmove', onTouchMove);
      root.removeEventListener('touchend', onTouchEnd);
      root.removeEventListener('touchcancel', resetSwipe);
    };
  }, [isPlaying, isPaymentActive, isPaymentBlockedByModal, setPaymentTarget]);

  const activePlayer = view ? view.players[view.activePlayerIndex] : undefined;
  const isViewerTurn = Boolean(viewer && activePlayer?.id === viewer.id);
  const canAct = Boolean(viewer && (isViewerTurn || isPromptForViewer));
  const inspectedId = view ? inspectedPlayerId || viewer?.id || view.players[0].id : '';
  const inspectedPlayer = view
    ? view.players.find((p) => p.id === inspectedId) ?? viewer
    : undefined;

  const activePromptForViewer = isPromptForViewer ? view?.pendingPrompt ?? null : null;
  const promptMatChoice =
    activePromptForViewer?.kind === 'chooseOption' &&
    (activePromptForViewer.sourceCardId === 'robinson_industries' ||
      activePromptForViewer.sourceCardId === 'electro_catapult')
      ? activePromptForViewer
      : null;
  const promptCardChoice =
    activePromptForViewer?.kind === 'chooseOption' &&
    !promptMatChoice &&
    Boolean(
      activePromptForViewer.sourceCardId &&
        getCardChoiceHotzones(activePromptForViewer.sourceCardId),
    )
      ? activePromptForViewer
      : null;
  const promptSelectCard =
    activePromptForViewer?.kind === 'selectCard' ? activePromptForViewer : null;

  const rawActionChoiceCard = actionChoiceCardId ? getCardOrThrow(actionChoiceCardId) : null;
  const actionChoiceCard =
    view && rawActionChoiceCard && canActivateCardAction(view, rawActionChoiceCard, canAct)
      ? rawActionChoiceCard
      : null;

  const rawPreCommitMatCard = matChoiceActionCardId
    ? getCardOrThrow(matChoiceActionCardId)
    : null;
  const preCommitMatChoiceCard =
    view && rawPreCommitMatCard && canActivateCardAction(view, rawPreCommitMatCard, canAct)
      ? rawPreCommitMatCard
      : null;

  useEffect(() => {
    if (actionChoiceCardId && !actionChoiceCard) {
      setActionChoiceCardId(null);
    }
  }, [actionChoiceCardId, actionChoiceCard, setActionChoiceCardId]);

  useEffect(() => {
    if (matChoiceActionCardId && !preCommitMatChoiceCard) {
      setMatChoiceActionCardId(null);
    }
  }, [matChoiceActionCardId, preCommitMatChoiceCard, setMatChoiceActionCardId]);

  const matChoiceActiveKey = promptMatChoice
    ? `prompt:${promptMatChoice.id}`
    : preCommitMatChoiceCard
      ? `action:${preCommitMatChoiceCard.id}`
      : '';

  useEffect(() => {
    if (!matChoiceActiveKey) return;
    setHandOpen(false);
    if (view?.viewerId) {
      setInspectedPlayerId(view.viewerId);
    }
  }, [matChoiceActiveKey, view?.viewerId, setHandOpen, setInspectedPlayerId]);

  const promptSelectCardOverlay =
    promptSelectCard && resolvedPayment?.target.kind !== 'promptCardPlay'
      ? promptSelectCard
      : null;

  useEffect(() => {
    setPreludeModalMinimized(false);
  }, [view?.phase, view?.activePlayerIndex, view?.viewerPrivate?.preludeHand.length]);

  const hasPlayablePreludeModal = Boolean(
    view &&
      view.phase === 'PRELUDE_PHASE' &&
      !view.pendingPrompt &&
      canAct &&
      viewer &&
      (view.viewerPrivate?.preludeHand.length ?? 0) > 0,
  );
  const showPreludeModal = hasPlayablePreludeModal && !preludeModalMinimized;

  const showContextualSheet = Boolean(
    view &&
      viewer &&
      !promptMatChoice &&
      !promptCardChoice &&
      !promptSelectCard &&
      ((isPromptForViewer && view.pendingPrompt?.kind !== 'selectSpace') ||
        (!isPromptForViewer && canAct && view.phase === 'FINAL_GREENERY_PHASE')),
  );

  const hasBlockingOverlay = Boolean(
    !isPlaying ||
      lightboxCard ||
      confirmDialog ||
      devDrawerOpen ||
      actionChoiceCard ||
      preCommitMatChoiceCard ||
      promptMatChoice ||
      promptCardChoice ||
      promptSelectCardOverlay ||
      paymentTarget ||
      expandedPlayedGroup ||
      showPreludeModal ||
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
          '[data-testid="contextual-sheet"], [data-testid="turn-action-btn"], [data-testid="undo-action-btn"], [data-testid="dev-drawer-toggle-btn"], [data-testid="prelude-reopen-btn"], [role="dialog"], input, select, textarea',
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

        if (dy > 0) {
          e.preventDefault();
          return;
        }

        if (!s.engagedHandDrag) {
          s.engagedHandDrag = true;
          s.anchorY = s.startY;
          s.anchorTime = s.startTime;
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

  // Desktop keyboard shortcuts: Ctrl/Cmd+Z undoes last action; 'h' toggles Hand carousel; Shift+D toggles Dev Sandbox drawer
  useEffect(() => {
    if (!isPlaying) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest('input, select, textarea, [contenteditable="true"]')) {
        return;
      }
      if (
        (e.metaKey || e.ctrlKey) &&
        !e.shiftKey &&
        !e.altKey &&
        (e.key === 'z' || e.key === 'Z')
      ) {
        if (undoShortcutRef.current.canUndo) {
          e.preventDefault();
          undoShortcutRef.current.handleUndo();
        }
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (localTransport && e.shiftKey && (e.key === 'd' || e.key === 'D')) {
        e.preventDefault();
        setDevMode(true);
        setDevDrawerOpen(!useTabletopUiStore.getState().devDrawerOpen);
        return;
      }
      if (
        blockedGlobalSwipeRef.current ||
        target?.closest('[role="dialog"]') ||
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
  }, [isPlaying, localTransport, toggleHand, setDevDrawerOpen]);

  if (!view || snapshot?.status !== 'playing') {
    return (
      <>
        <LauncherScreen
          onlineSnapshot={partyTransport ? snapshot : null}
          activeParty={partyTransport}
          onStartLocal={handleStartLocal}
          onStartDevSandbox={handleStartDevSandbox}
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

  const handleActivateHandCard = (card: CardDef, playable: boolean) => {
    if (playable) {
      setPaymentTarget({ kind: 'projectCard', cardId: card.id });
    } else {
      setLightboxCard(card);
    }
  };

  const addOneCube = (well: PaymentWellKey): boolean => {
    if (!resolvedPayment) return false;
    const curDraft = paymentDraftRef.current;
    const curCubes = thrownCubesRef.current;
    const paid = computePaidTotal(curDraft, resolvedPayment.caps);
    const remainingNeed = Math.max(0, resolvedPayment.cost - paid);
    const nextVal = computeNextWellAllocation(
      curDraft[well],
      resolvedPayment.maxAmounts[well],
      resolvedPayment.unitValues[well],
      remainingNeed,
      1,
    );
    const added = nextVal - curDraft[well];
    if (added <= 0) return false;

    const updated: PaymentSpec = { ...curDraft, [well]: nextVal };
    const trimmed =
      well === 'steel' || well === 'titanium'
        ? trimPaymentExcess(updated, resolvedPayment.cost, resolvedPayment.caps)
        : updated;

    let nextCubes = appendThrownCubes(curCubes, well, added);
    if (trimmed.heat < curDraft.heat) {
      nextCubes = removeWellUnitsFromThrownCubes(
        nextCubes,
        'heat',
        curDraft.heat - trimmed.heat,
      );
    }
    if (trimmed.megacredits < curDraft.megacredits) {
      nextCubes = removeWellUnitsFromThrownCubes(
        nextCubes,
        'megacredits',
        curDraft.megacredits - trimmed.megacredits,
      );
    }

    paymentDraftRef.current = trimmed;
    thrownCubesRef.current = nextCubes;
    setPaymentDraft(trimmed);
    setThrownCubes(nextCubes);

    const nextPaid = computePaidTotal(trimmed, resolvedPayment.caps);
    const nextRemainingStock = resolvedPayment.maxAmounts[well] - trimmed[well];
    return nextPaid < resolvedPayment.cost && nextRemainingStock > 0;
  };

  const addOneMicrobe = (): boolean => {
    if (!resolvedPayment) return false;
    const curDraft = paymentDraftRef.current;
    const curCubes = thrownCubesRef.current;
    const paid = computePaidTotal(curDraft, resolvedPayment.caps);
    const remainingNeed = Math.max(0, resolvedPayment.cost - paid);
    if (
      remainingNeed <= 0 ||
      curDraft.microbes >= resolvedPayment.caps.availableMicrobes ||
      resolvedPayment.caps.microbeValue <= 0
    ) {
      return false;
    }

    const updated: PaymentSpec = { ...curDraft, microbes: curDraft.microbes + 1 };
    const trimmed = trimPaymentExcess(
      updated,
      resolvedPayment.cost,
      resolvedPayment.caps,
    );

    let nextCubes = curCubes;
    if (trimmed.heat < curDraft.heat) {
      nextCubes = removeWellUnitsFromThrownCubes(
        nextCubes,
        'heat',
        curDraft.heat - trimmed.heat,
      );
    }
    if (trimmed.megacredits < curDraft.megacredits) {
      nextCubes = removeWellUnitsFromThrownCubes(
        nextCubes,
        'megacredits',
        curDraft.megacredits - trimmed.megacredits,
      );
    }

    if (nextCubes !== curCubes) {
      thrownCubesRef.current = nextCubes;
      setThrownCubes(nextCubes);
    }
    paymentDraftRef.current = trimmed;
    setPaymentDraft(trimmed);

    const nextPaid = computePaidTotal(trimmed, resolvedPayment.caps);
    return (
      nextPaid < resolvedPayment.cost &&
      trimmed.microbes < resolvedPayment.caps.availableMicrobes
    );
  };

  const returnOneCube = (preferredCubeId?: string): boolean => {
    const curCubes = thrownCubesRef.current;
    const curDraft = paymentDraftRef.current;
    const target =
      (preferredCubeId ? curCubes.find((c) => c.id === preferredCubeId) : undefined) ??
      curCubes[curCubes.length - 1];

    if (target) {
      const nextCubes = curCubes.filter((c) => c.id !== target.id);
      const nextDraft: PaymentSpec = {
        ...curDraft,
        [target.well]: Math.max(0, curDraft[target.well] - target.units),
      };
      thrownCubesRef.current = nextCubes;
      paymentDraftRef.current = nextDraft;
      setThrownCubes(nextCubes);
      setPaymentDraft(nextDraft);
      return nextCubes.length > 0 || nextDraft.microbes > 0;
    }

    if (curDraft.microbes > 0) {
      const nextDraft: PaymentSpec = {
        ...curDraft,
        microbes: curDraft.microbes - 1,
      };
      paymentDraftRef.current = nextDraft;
      setPaymentDraft(nextDraft);
      return nextDraft.microbes > 0;
    }

    return false;
  };

  const playerMatPaymentSession: PlayerMatPaymentSession | null = resolvedPayment
    ? {
        cost: resolvedPayment.cost,
        paidTotal: computePaidTotal(paymentDraft, resolvedPayment.caps),
        payment: paymentDraft,
        caps: resolvedPayment.caps,
        maxAmounts: resolvedPayment.maxAmounts,
        onAddOneCube: addOneCube,
      }
    : null;

  const confirmActionCard =
    confirmDialog?.kind === 'cardAction' ? getCardOrThrow(confirmDialog.cardId) : null;
  const confirmActionCostInfo = confirmActionCard
    ? getCardActionCostInfo(confirmActionCard)
    : null;

  let matChoiceSession: PlayerMatChoiceSession | null = null;
  let matChoiceOverlay: {
    card: CardDef;
    title: string;
    subtitle: string;
    onCancel?: () => void;
    onUndo?: () => void;
    undoLabel?: string | null;
  } | null = null;

  if (viewer && promptMatChoice && promptMatChoice.sourceCardId) {
    const matCard = getCardOrThrow(promptMatChoice.sourceCardId);
    if (matCard.id === 'robinson_industries') {
      const idxByRes = new Map<Resource, number>();
      promptMatChoice.options.forEach((opt, idx) => {
        if (opt.robinsonResource) idxByRes.set(opt.robinsonResource, idx);
      });
      const eligibleResources = Array.from(idxByRes.keys());
      matChoiceOverlay = {
        card: matCard,
        title: matCard.name,
        subtitle: 'Tap a glowing brown production track below to increase it 1 step.',
        onUndo: canUndo ? handleUndo : undefined,
        undoLabel,
      };
      matChoiceSession = {
        mode: 'productionTrack',
        eligibleResources,
        onPickResource: (res) => {
          const idx = idxByRes.get(res);
          if (idx === undefined) return;
          setConfirmDialog({
            kind: 'promptOption',
            promptId: promptMatChoice.id,
            playerId: viewer.id,
            cardId: matCard.id,
            optionIndex: idx,
            title: 'Increase Production?',
            label: `Are you sure you want to ${promptMatChoice.options[idx].label.toLowerCase()}?`,
          });
        },
      };
    } else if (matCard.id === 'electro_catapult') {
      const idxByRes = new Map<Resource, number>();
      promptMatChoice.options.forEach((opt, idx) => {
        const res = Object.keys(opt.cost?.stock ?? {})[0] as Resource | undefined;
        if (res) idxByRes.set(res, idx);
      });
      const eligibleResources = Array.from(idxByRes.keys());
      matChoiceOverlay = {
        card: matCard,
        title: matCard.name,
        subtitle: 'Tap Plants or Steel well below to spend 1 cube for 7 M€.',
        onUndo: canUndo ? handleUndo : undefined,
        undoLabel,
      };
      matChoiceSession = {
        mode: 'stockWell',
        eligibleResources,
        onPickResource: (res) => {
          const idx = idxByRes.get(res);
          if (idx === undefined) return;
          setConfirmDialog({
            kind: 'promptOption',
            promptId: promptMatChoice.id,
            playerId: viewer.id,
            cardId: matCard.id,
            optionIndex: idx,
            title: 'Activate Electro Catapult?',
            label: `Are you sure you want to ${promptMatChoice.options[idx].label.replace(/\.$/, '')}?`,
          });
        },
      };
    }
  } else if (viewer && preCommitMatChoiceCard) {
    const preOpts = getPreCommitActionOptions(view, preCommitMatChoiceCard);
    const optByRes = new Map<Resource, (typeof preOpts)[number]>();
    for (const o of preOpts) {
      if (o.available && o.costResource) optByRes.set(o.costResource, o);
    }
    matChoiceOverlay = {
      card: preCommitMatChoiceCard,
      title: preCommitMatChoiceCard.name,
      subtitle: 'Tap an eligible resource well below to spend 1 cube for 7 M€.',
      onCancel: () => setMatChoiceActionCardId(null, { restoreReturn: true }),
    };
    matChoiceSession = {
      mode: 'stockWell',
      eligibleResources: Array.from(optByRes.keys()),
      onPickResource: (res) => {
        const chosen = optByRes.get(res);
        if (!chosen) return;
        setConfirmDialog({
          kind: 'cardActionOption',
          cardId: preCommitMatChoiceCard.id,
          optionIndex: chosen.sourceOptionIndex,
          label: `Are you sure you want to ${chosen.label.replace(/\.$/, '')}?`,
        });
      },
    };
  }

  let cardChoiceOverlayProps: {
    card: CardDef;
    title: string;
    subtitle: string;
    options: Array<{
      sourceOptionIndex: number;
      label: string;
      available: boolean;
      onSelect: () => void;
    }>;
    onCancel?: () => void;
    onUndo?: () => void;
    undoLabel?: string | null;
  } | null = null;

  if (viewer && promptCardChoice && promptCardChoice.sourceCardId) {
    const choiceCard = getCardOrThrow(promptCardChoice.sourceCardId);
    cardChoiceOverlayProps = {
      card: choiceCard,
      title: choiceCard.name,
      subtitle: promptCardChoice.title,
      onUndo: canUndo ? handleUndo : undefined,
      undoLabel,
      options: promptCardChoice.options.map((opt, idx) => ({
        sourceOptionIndex: opt.sourceOptionIndex ?? idx,
        label: opt.label,
        available: true,
        onSelect: () =>
          handleCommand({
            type: 'RESPOND_PROMPT',
            playerId: viewer.id,
            promptId: promptCardChoice.id,
            optionIndex: idx,
          }),
      })),
    };
  } else if (viewer && actionChoiceCard) {
    const preOpts = getPreCommitActionOptions(view, actionChoiceCard);
    cardChoiceOverlayProps = {
      card: actionChoiceCard,
      title: actionChoiceCard.name,
      subtitle: 'Tap the printed action option directly on the card',
      options: preOpts.map((opt) => ({
        sourceOptionIndex: opt.sourceOptionIndex,
        label: opt.label,
        available: opt.available,
        onSelect: () => {
          setActionChoiceCardId(null);
          handleCommand({
            type: 'USE_CARD_ACTION',
            playerId: viewer.id,
            cardId: actionChoiceCard.id,
            optionIndex: opt.sourceOptionIndex,
          });
        },
      })),
      onCancel: () => setActionChoiceCardId(null, { restoreReturn: true }),
    };
  }

  const handleDevPaintTile =
    devMode && localTransport && devBrush
      ? (spaceId: string) => {
          localTransport.mutateState((draft) => {
            const sp = draft.spaces.find((s) => s.id === spaceId);
            if (!sp) return;
            if (devBrush.kind === 'erase') {
              sp.tile = null;
            } else if (devBrush.kind === 'ocean') {
              sp.tile = { kind: 'ocean', ownerId: 'neutral' };
            } else {
              sp.tile = { kind: devBrush.kind, ownerId: devBrush.ownerId };
            }
            draft.globals.oceansPlaced = Math.min(
              9,
              draft.spaces.filter((s) => s.tile?.kind === 'ocean').length,
            );
          });
        }
      : null;

  const activeBrushLabel = devBrush
    ? DEV_TILE_BRUSHES.find((b) => b.kind === devBrush.kind)?.label ?? devBrush.kind
    : null;

  const lightboxEffectiveCost =
    lightboxCard && viewer && view.viewerPrivate?.hand.includes(lightboxCard.id)
      ? canPlayProjectCard(viewToQueryState(view), viewer.id, lightboxCard).effectiveCost
      : undefined;

  return (
    <div
      ref={tabletopRootRef}
      data-testid="tabletop-root"
      className="relative flex h-full w-full flex-col overflow-hidden bg-zinc-950 text-zinc-100 select-none"
    >
      {/* Full-Width Tabletop Stage: Tharsis Board + Player Mat (No Page Scroll) */}
      <div
        data-testid="tabletop-stage"
        className={`flex min-h-0 flex-1 w-full flex-col overflow-hidden overscroll-none bg-zinc-950 ${
          resolvedPayment ? 'pb-[248px]' : ''
        }`}
      >
        <div
          data-testid="board-stage-wrapper"
          className={`relative flex w-full flex-col justify-end overflow-hidden ${
            resolvedPayment ? 'min-h-0 shrink' : 'shrink-0'
          }`}
        >
          <div className="relative aspect-[1773/1500] w-full shrink-0">
            <MarsBoardStage
              view={view}
              inspectedPlayerId={inspectedId}
              canAct={canAct}
              devPaintTile={handleDevPaintTile}
              onCommand={handleCommand}
            />
            {devMode && devBrush && activeBrushLabel && (
              <div
                data-testid="dev-paint-banner"
                className="fixed left-1/2 top-2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-full border border-emerald-400/75 bg-zinc-950/92 px-3 py-1 text-xs font-bold text-emerald-200 shadow-2xl backdrop-blur"
              >
                <span>
                  Paint: {activeBrushLabel} ({devBrush.ownerId})
                </span>
                <button
                  type="button"
                  data-testid="dev-paint-done-btn"
                  onClick={() => setDevBrush(null)}
                  className="rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-black uppercase text-zinc-950 hover:bg-emerald-400"
                >
                  Done
                </button>
              </div>
            )}
            {matChoiceOverlay && viewer && (
              <CardMatChoiceMapOverlay
                card={matChoiceOverlay.card}
                title={matChoiceOverlay.title}
                subtitle={matChoiceOverlay.subtitle}
                resourceCount={viewer.cardResources[matChoiceOverlay.card.id] ?? 0}
                actionUsed={viewer.usedActionCardIds.includes(matChoiceOverlay.card.id)}
                playerColor={viewer.color}
                onCancel={matChoiceOverlay.onCancel}
                onUndo={matChoiceOverlay.onUndo}
                undoLabel={matChoiceOverlay.undoLabel}
              />
            )}
          </div>
          {resolvedPayment && (
            <div
              data-testid="payment-map-dim-scrim"
              onClick={() => setPaymentTarget(null, { restoreReturn: true })}
              className="absolute inset-0 z-30 bg-black/65 backdrop-blur-[1px]"
            />
          )}
        </div>

        {view.phase === 'GAME_OVER' && (
          <FinalScoringBar
            view={view}
            inspectedPlayerId={inspectedId}
            onSelectPlayer={setInspectedPlayerId}
            onUndo={canUndo ? handleUndo : undefined}
            undoLabel={undoLabel}
            onLeaveToMenu={handleLeaveToMenu}
          />
        )}

        <PlayerMatPager
          view={view}
          inspectedPlayerId={inspectedId}
          canAct={canAct}
          handOpen={handOpen}
          paymentSession={playerMatPaymentSession}
          matChoiceSession={matChoiceSession}
          disableSwipe={Boolean(
            expandedPlayedGroup ||
              confirmDialog ||
              devDrawerOpen ||
              actionChoiceCard ||
              promptCardChoice ||
              promptSelectCard,
          )}
          onChangeInspectedPlayerId={setInspectedPlayerId}
          onInspectCard={setLightboxCard}
          onCommand={handleCommand}
        />
      </div>

      {/* Single Floating Next / Pass Button */}
      {!handOpen &&
        !resolvedPayment &&
        !expandedPlayedGroup &&
        !actionChoiceCard &&
        !preCommitMatChoiceCard &&
        !promptMatChoice &&
        !promptCardChoice &&
        !promptSelectCard &&
        (canEndTurn || canPassGen) &&
        viewer && (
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

      {/* Floating Bottom-Left Pills (DEV + Undo) */}
      {(() => {
        const showBottomPills =
          !handOpen &&
          !resolvedPayment &&
          !expandedPlayedGroup &&
          !actionChoiceCard &&
          !preCommitMatChoiceCard &&
          !promptMatChoice &&
          !promptCardChoice &&
          !promptSelectCard;
        const showDevBtn = Boolean(devMode && localTransport && showBottomPills);
        const showFloatingUndo = Boolean(
          canUndo &&
            showBottomPills &&
            !showPreludeModal &&
            view.phase !== 'SETUP_CHOICE' &&
            view.phase !== 'RESEARCH_PHASE' &&
            view.phase !== 'GAME_OVER',
        );
        if (!showDevBtn && !showFloatingUndo) return null;
        return (
          <div
            style={{ bottom: 'calc(0.75rem + env(safe-area-inset-bottom, 0px))' }}
            className="fixed left-3 z-20 flex items-center gap-2"
          >
            {showDevBtn && (
              <button
                type="button"
                data-testid="dev-drawer-toggle-btn"
                onClick={() => setDevDrawerOpen(true)}
                className="rounded-full border border-emerald-400/80 bg-zinc-950/90 px-3 py-1.5 font-display text-xs font-black uppercase tracking-wider text-emerald-300 shadow-2xl backdrop-blur-md transition hover:border-emerald-300 hover:bg-emerald-950"
              >
                DEV
              </button>
            )}
            {showFloatingUndo && (
              <button
                type="button"
                data-testid="undo-action-btn"
                aria-label={undoLabel ? `Undo ${undoLabel}` : 'Undo'}
                title={undoLabel ? `Undo: ${undoLabel}` : 'Undo last action'}
                onClick={handleUndo}
                className="flex items-center gap-1 rounded-full border border-zinc-500/80 bg-zinc-950/90 px-3 py-1.5 font-display text-xs font-black uppercase tracking-wide text-zinc-100 shadow-2xl backdrop-blur-md transition hover:border-amber-400 hover:text-amber-200"
              >
                <Undo2 className="h-3.5 w-3.5" />
                <span>Undo</span>
              </button>
            )}
          </div>
        );
      })()}

      {/* Dev Sandbox Drawer */}
      {devMode && devDrawerOpen && localTransport && (
        <DevModeDrawer
          transport={localTransport}
          state={localTransport.getRawState()}
          activeBrush={devBrush}
          onSetBrush={setDevBrush}
          onInspectPlayerChange={setInspectedPlayerId}
          onClose={() => setDevDrawerOpen(false)}
        />
      )}

      {/* Non-blocking Draw & Opponent-Play Tabletop Animations */}
      <TabletopActivityLayer view={view} />

      {/* Wheel-of-Fortune 3D Hand Carousel Overlay (smooth swipe-up / swipe-down) */}
      <HandCarouselOverlay
        view={view}
        canAct={canAct}
        openProgress={openProgress}
        isDraggingVertical={isDraggingVertical}
        onClose={() => setHandOpen(false)}
        onActivateHandCard={handleActivateHandCard}
      />

      {/* Bottom-Docked Card Payment Overlay (Card Never on Map; Tap/Hold Wells & Card, Swipe Down to Cancel) */}
      {resolvedPayment && (
        <CardPaymentOverlay
          context={resolvedPayment}
          payment={paymentDraft}
          thrownCubes={thrownCubes}
          swipeOffsetY={paymentSwipeY}
          isSwipingDown={isSwipingPayment}
          onReturnCube={returnOneCube}
          onAddMicrobe={addOneMicrobe}
          onCancel={() => setPaymentTarget(null, { restoreReturn: true })}
          onConfirm={() => {
            const cmd = resolvedPayment.buildCommand(paymentDraft);
            setPaymentTarget(null);
            handleCommand(cmd);
          }}
        />
      )}

      {/* Reusable 2-Up Scrollable Grid for Played Card Groups */}
      <PlayedCardGridOverlay view={view} canAct={canAct} onInspectCard={setLightboxCard} />

      {/* Diegetic 2-Up Scrollable Grid for `selectCard` Prompts */}
      {promptSelectCardOverlay && (
        <CardSelectPromptOverlay
          view={view}
          prompt={promptSelectCardOverlay}
          onInspectCard={setLightboxCard}
          onUndo={canUndo ? handleUndo : undefined}
          undoLabel={undoLabel}
          onCommand={handleCommand}
        />
      )}

      {/* Diegetic Fullscreen Card-Choice Overlay (`chooseOne` Hotzones) */}
      {cardChoiceOverlayProps && viewer && (
        <CardChoiceOverlay
          card={cardChoiceOverlayProps.card}
          title={cardChoiceOverlayProps.title}
          subtitle={cardChoiceOverlayProps.subtitle}
          options={cardChoiceOverlayProps.options}
          resourceCount={viewer.cardResources[cardChoiceOverlayProps.card.id] ?? 0}
          actionUsed={viewer.usedActionCardIds.includes(cardChoiceOverlayProps.card.id)}
          playerColor={viewer.color}
          onCancel={cardChoiceOverlayProps.onCancel}
          onUndo={cardChoiceOverlayProps.onUndo}
          undoLabel={cardChoiceOverlayProps.undoLabel}
        />
      )}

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

      {/* Contextual Engine Prompt / Prelude / Final Greenery Sheet */}
      {showContextualSheet && (
        <div
          data-testid="contextual-sheet"
          className="thin-scroll fixed inset-x-0 bottom-2 z-40 mx-auto max-h-[58dvh] max-w-xl overflow-y-auto overscroll-contain rounded-t-xl border-t-2 border-amber-400 bg-zinc-900/98 px-3 py-2.5 shadow-[0_-12px_36px_rgba(0,0,0,0.85)] pb-safe"
        >
          <RightContextRail
            view={view}
            inspectedPlayerId={inspectedId}
            canAct={canAct}
            mode="sheet"
            onInspectCard={setLightboxCard}
            onUndo={canUndo ? handleUndo : undefined}
            undoLabel={undoLabel}
            onCommand={handleCommand}
          />
        </div>
      )}

      {/* Phase Modals */}
      {view.phase === 'SETUP_CHOICE' && (
        <SetupModal view={view} onInspectCard={setLightboxCard} onCommand={handleCommand} />
      )}
      {showPreludeModal && (
        <PreludeModal
          view={view}
          onInspectCard={setLightboxCard}
          onPeekBoard={() => setPreludeModalMinimized(true)}
          onUndo={canUndo ? handleUndo : undefined}
          undoLabel={undoLabel}
          onCommand={handleCommand}
        />
      )}
      {hasPlayablePreludeModal && preludeModalMinimized && (
        <button
          type="button"
          data-testid="prelude-reopen-btn"
          onClick={() => setPreludeModalMinimized(false)}
          className="fixed bottom-4 left-1/2 z-30 -translate-x-1/2 rounded-full border border-fuchsia-400/70 bg-fuchsia-950/95 px-4 py-2 font-display text-xs font-black uppercase tracking-wide text-fuchsia-100 shadow-[0_8px_24px_rgba(0,0,0,0.75)] hover:bg-fuchsia-900"
        >
          Play Preludes ({view.viewerPrivate!.preludeHand.length})
        </button>
      )}
      {view.phase === 'RESEARCH_PHASE' && (
        <ResearchModal
          view={view}
          onInspectCard={setLightboxCard}
          onUndo={canUndo ? handleUndo : undefined}
          undoLabel={undoLabel}
          onCommand={handleCommand}
        />
      )}

      {/* Card Action Confirmation Modal */}
      {confirmActionCard && confirmActionCostInfo && (
        <ConfirmDialogModal
          testId="card-action-confirm-modal"
          title={`Use ${confirmActionCard.name}?`}
          confirmTone="sky"
          message={
            confirmActionCostInfo.nonMcCostSummary
              ? `Are you sure you want to spend ${confirmActionCostInfo.nonMcCostSummary} to activate ${confirmActionCard.name}? (${confirmActionCard.description})`
              : `Are you sure you want to activate ${confirmActionCard.name}? (${confirmActionCard.description})`
          }
          onCancel={() => setConfirmDialog(null)}
          onConfirm={() => {
            const cmd = buildCardActionCommand(view, confirmActionCard);
            setConfirmDialog(null);
            setExpandedPlayedGroup(null);
            if (cmd) handleCommand(cmd);
          }}
        />
      )}

      {/* Mat / Pre-Commit Option Action Confirmation Modal */}
      {confirmDialog?.kind === 'cardActionOption' && viewer && (
        <ConfirmDialogModal
          testId="mat-choice-confirm-modal"
          title={`Use ${getCardOrThrow(confirmDialog.cardId).name}?`}
          confirmTone="amber"
          message={confirmDialog.label}
          onCancel={() => setConfirmDialog(null)}
          onConfirm={() => {
            const { cardId, optionIndex } = confirmDialog;
            setConfirmDialog(null);
            setMatChoiceActionCardId(null);
            handleCommand({
              type: 'USE_CARD_ACTION',
              playerId: viewer.id,
              cardId,
              optionIndex,
            });
          }}
        />
      )}

      {confirmDialog?.kind === 'promptOption' && (
        <ConfirmDialogModal
          testId="mat-choice-confirm-modal"
          title={confirmDialog.title}
          confirmTone="amber"
          message={confirmDialog.label}
          onCancel={() => setConfirmDialog(null)}
          onConfirm={() => {
            const { promptId, playerId, optionIndex } = confirmDialog;
            setConfirmDialog(null);
            handleCommand({
              type: 'RESPOND_PROMPT',
              playerId,
              promptId,
              optionIndex,
            });
          }}
        />
      )}

      {/* Root Android-Back Leave Game Confirmation Modal */}
      {confirmDialog?.kind === 'leaveGame' && (
        <ConfirmDialogModal
          testId="leave-game-confirm-modal"
          title="Leave Game?"
          message="Are you sure you want to leave the current game and return to the Launchpad?"
          cancelLabel="Stay"
          confirmLabel="Leave"
          confirmTone="danger"
          onCancel={() => setConfirmDialog(null)}
          onConfirm={handleLeaveToMenu}
        />
      )}

      <CardLightbox
        card={lightboxCard}
        resourceCount={lightboxCard ? inspectedPlayer?.cardResources[lightboxCard.id] ?? 0 : 0}
        effectiveCost={lightboxEffectiveCost}
        actionUsed={Boolean(
          lightboxCard && inspectedPlayer?.usedActionCardIds.includes(lightboxCard.id),
        )}
        playerColor={inspectedPlayer?.color}
        onClose={() => setLightboxCard(null)}
      />
    </div>
  );
}

export default App;
