import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CardDef, getCardOrThrow, Resource } from '@maaars/cards';
import {
  canPlayProjectCard,
  CreateGameConfig,
  PaymentSpec,
  PlayerCommand,
  PlayerView,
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
import { DevCardPicker } from './components/DevCardPicker';
import { DevDock } from './components/DevDock';
import { HandCarouselOverlay } from './components/HandCarouselOverlay';
import { LauncherScreen } from './components/LauncherScreen';
import { MarsBoardStage } from './components/MarsBoardStage';
import {
  PreludeModal,
  ResearchModal,
  SetupModal,
} from './components/PhaseOverlays';
import { PlayerMatChoiceSession, PlayerMatPaymentSession } from './components/PlayerBoardMat';
import { ProjectCardBackFace } from './components/PlayedCardsArea';
import { PlayerMatPager } from './components/PlayerMatPager';
import { RightContextRail } from './components/RightContextRail';
import { FinalTotals, TableRail } from './components/TableRail';
import { TabletopActivityLayer } from './components/TabletopActivityLayer';
import { useBackNavigationStack } from './hooks/useBackNavigationStack';
import { usePreloadActiveCardScans } from './hooks/usePreloadActiveCardScans';
import { useTabletopUiStore } from './store/useTabletopUiStore';
import {
  appendThrownCubes,
  buildInstantMcPayment,
  computeNextWellAllocation,
  computePaidTotal,
  PaymentWellKey,
  removeWellUnitsFromThrownCubes,
  resolvePaymentContext,
  shouldInstantPayWithMc,
  ThrownPaymentCube,
  trimPaymentExcess,
  ZERO_PAYMENT,
} from './utils/paymentHelpers';
import {
  DevPick,
  DevSession,
  EditTable,
  playAs,
  putTile,
  refreshFinalScores,
} from './utils/devEdits';
import { isDevSite } from './utils/devSite';
import {
  buildDevTable,
  DEFAULT_DEV_TABLE,
  DevTableId,
  parseDevParam,
} from './utils/devTables';
import {
  getCardChoiceHotzones,
  getPreCommitActionOptions,
} from './utils/cardLayoutGeometry';
import {
  canActivateCardAction,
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
  const [offerHidden, setOfferHidden] = useState(false);
  const prevPhaseRef = useRef<string | undefined>(undefined);

  const {
    handOpen,
    inspectedPlayerId,
    expandedPlayedGroup,
    actionChoiceCardId,
    matChoiceActionCardId,
    devPick,
    paymentTarget,
    confirmDialog,
    lightboxCard,
    setHandOpen,
    toggleHand,
    setInspectedPlayerId,
    setExpandedPlayedGroup,
    setActionChoiceCardId,
    setMatChoiceActionCardId,
    setDevPick,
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
  const lastPaymentCommitAtRef = useRef(0);
  const isConversionSuppressed = () => Date.now() - lastPaymentCommitAtRef.current < 400;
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
    resetUi();
  };

  const handleResumeLocal = () => {
    const t = LocalTransport.fromSaved();
    if (t) {
      partyTransport?.disconnect();
      localTransport?.disconnect();
      setPartyTransport(null);
      setLocalTransport(t);
      setDevMode(false);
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
    resetUi();
  };

  const handleLeaveToMenu = () => {
    localTransport?.disconnect();
    partyTransport?.disconnect();
    setLocalTransport(null);
    setPartyTransport(null);
    setSnapshot(null);
    setDevMode(false);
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

  /** Dev tables are never saved, so the player's own saved game stays as it is. */
  const startDevTable = (id: DevTableId) => {
    const t = LocalTransport.fromSandboxState(buildDevTable(id));
    partyTransport?.disconnect();
    localTransport?.disconnect();
    setPartyTransport(null);
    setLocalTransport(t);
    resetUi();
    setDevMode(true);
    return t;
  };

  const handleStartDevMode = () => {
    startDevTable(DEFAULT_DEV_TABLE);
    setDevPick({ kind: 'home' });
  };

  useEffect(() => {
    if (!isDevSite()) return;
    const tableId = parseDevParam(new URLSearchParams(window.location.search).get('dev'));
    if (!tableId) return;
    const t = startDevTable(tableId);
    return () => t.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCommand = (cmd: PlayerCommand) => {
    activeTransport?.sendCommand(cmd);
  };

  const canUndo = Boolean(snapshot?.canUndo && !snapshot?.isSpectator);
  const undoLabel = snapshot?.undoLabel ?? null;

  const clearTable = () => {
    setPaymentTarget(null);
    setActionChoiceCardId(null);
    setMatChoiceActionCardId(null);
    setConfirmDialog(null);
    setExpandedPlayedGroup(null);
    setLightboxCard(null);
    setHandOpen(false);
  };

  const handleUndo = () => {
    if (!activeTransport || !canUndo) return;
    clearTable();
    activeTransport.undo();
    const restoredViewerId = activeTransport.getSnapshot().view?.viewerId;
    if (restoredViewerId && !isDevOpen) {
      setInspectedPlayerId(restoredViewerId);
    }
  };

  const toggleDevMode = () => {
    clearTable();
    setDevPick(devPick ? null : { kind: 'home' });
  };

  const shortcutsRef = useRef({ canUndo, handleUndo, toggleDevMode });
  shortcutsRef.current = { canUndo, handleUndo, toggleDevMode };

  const isDevOpen = devPick !== null;
  // While dev mode is open the table lies still: no cards on offer and nothing to answer
  const view = useMemo<PlayerView | null>(() => {
    const live = snapshot?.view ?? null;
    if (!live || !isDevOpen) return live;
    return {
      ...live,
      pendingPrompt: null,
      phase: live.phase === 'GAME_OVER' ? 'GAME_OVER' : 'ACTION_PHASE',
    };
  }, [snapshot, isDevOpen]);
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
  const canAct = Boolean(!isDevOpen && viewer && (isViewerTurn || isPromptForViewer));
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

  // A new set of cards on offer is always shown face up first
  const offerKey = [
    view?.viewerId,
    view?.phase,
    view?.generation,
    view?.pendingPrompt?.id,
    view?.viewerPrivate?.draftHand.join(','),
    view?.viewerPrivate?.researchOffer.join(','),
    view?.viewerPrivate?.preludeHand.length,
  ].join('|');
  useEffect(() => {
    setOfferHidden(false);
  }, [offerKey]);

  const hasPlayablePreludeModal = Boolean(
    view &&
      view.phase === 'PRELUDE_PHASE' &&
      !view.pendingPrompt &&
      canAct &&
      viewer &&
      (view.viewerPrivate?.preludeHand.length ?? 0) > 0,
  );
  const hasCardOffer = Boolean(
    hasPlayablePreludeModal ||
      promptSelectCardOverlay ||
      view?.phase === 'SETUP_CHOICE' ||
      view?.phase === 'RESEARCH_PHASE',
  );
  const cardOfferOpen = hasCardOffer && !offerHidden;
  useBackNavigationStack({
    isPlaying,
    viewerId: viewer?.id,
    hasMandatoryPrompt: Boolean(isPromptForViewer && view?.pendingPrompt),
    onRestoreOffer: hasCardOffer && offerHidden ? () => setOfferHidden(false) : undefined,
  });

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
      devPick ||
      actionChoiceCard ||
      preCommitMatChoiceCard ||
      promptMatChoice ||
      promptCardChoice ||
      cardOfferOpen ||
      paymentTarget ||
      expandedPlayedGroup ||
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
          '[data-testid="contextual-sheet"], [data-testid="table-rail"] button, [data-testid="offer-reopen-btn"], [role="dialog"], input, select, textarea',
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

  // Desktop keyboard shortcuts: Ctrl/Cmd+Z undoes last action; 'h' toggles Hand carousel; Shift+D toggles dev mode on the dev site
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
        if (shortcutsRef.current.canUndo) {
          e.preventDefault();
          shortcutsRef.current.handleUndo();
        }
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (localTransport && isDevSite() && e.shiftKey && (e.key === 'd' || e.key === 'D')) {
        e.preventDefault();
        setDevMode(true);
        shortcutsRef.current.toggleDevMode();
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
  }, [isPlaying, localTransport, toggleHand]);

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
          onStartDevMode={isDevSite() ? handleStartDevMode : undefined}
        />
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
    if (!playable) {
      setLightboxCard(card);
      return;
    }
    if (view) {
      const target = { kind: 'projectCard' as const, cardId: card.id };
      const ctx = resolvePaymentContext(view, target);
      if (ctx && shouldInstantPayWithMc(ctx)) {
        setHandOpen(false);
        handleCommand(ctx.buildCommand(buildInstantMcPayment(ctx)));
        return;
      }
    }
    setPaymentTarget({ kind: 'projectCard', cardId: card.id });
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

    const nextPaid = computePaidTotal(trimmed, resolvedPayment.caps);
    if (nextPaid >= resolvedPayment.cost) {
      lastPaymentCommitAtRef.current = Date.now();
      const cmd = resolvedPayment.buildCommand(trimmed);
      paymentDraftRef.current = ZERO_PAYMENT;
      thrownCubesRef.current = [];
      setPaymentTarget(null);
      handleCommand(cmd);
      return false;
    }

    setPaymentDraft(trimmed);
    setThrownCubes(nextCubes);

    const nextRemainingStock = resolvedPayment.maxAmounts[well] - trimmed[well];
    return nextRemainingStock > 0;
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

    let nextCubes = appendThrownCubes(curCubes, 'microbes', 1);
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

    const nextPaid = computePaidTotal(trimmed, resolvedPayment.caps);
    if (nextPaid >= resolvedPayment.cost) {
      lastPaymentCommitAtRef.current = Date.now();
      const cmd = resolvedPayment.buildCommand(trimmed);
      paymentDraftRef.current = ZERO_PAYMENT;
      thrownCubesRef.current = [];
      setPaymentTarget(null);
      handleCommand(cmd);
      return false;
    }

    thrownCubesRef.current = nextCubes;
    setThrownCubes(nextCubes);
    paymentDraftRef.current = trimmed;
    setPaymentDraft(trimmed);

    return trimmed.microbes < resolvedPayment.caps.availableMicrobes;
  };

  const returnOneCube = (preferredCubeId?: string, isHoldTick = false): boolean => {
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

    if (!isHoldTick) {
      setPaymentTarget(null, { restoreReturn: true });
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

  let matChoiceSession: PlayerMatChoiceSession | null = null;
  let matChoiceOverlay: {
    card: CardDef;
    title: string;
    onCancel?: () => void;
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
      };
      matChoiceSession = {
        mode: 'productionTrack',
        eligibleResources,
        onPickResource: (res) => {
          const idx = idxByRes.get(res);
          if (idx === undefined) return;
          handleCommand({
            type: 'RESPOND_PROMPT',
            playerId: viewer.id,
            promptId: promptMatChoice.id,
            optionIndex: idx,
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
      };
      matChoiceSession = {
        mode: 'stockWell',
        eligibleResources,
        onPickResource: (res) => {
          const idx = idxByRes.get(res);
          if (idx === undefined) return;
          handleCommand({
            type: 'RESPOND_PROMPT',
            playerId: viewer.id,
            promptId: promptMatChoice.id,
            optionIndex: idx,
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
      onCancel: () => setMatChoiceActionCardId(null, { restoreReturn: true }),
    };
    matChoiceSession = {
      mode: 'stockWell',
      eligibleResources: Array.from(optByRes.keys()),
      onPickResource: (res) => {
        const chosen = optByRes.get(res);
        if (!chosen) return;
        setMatChoiceActionCardId(null);
        handleCommand({
          type: 'USE_CARD_ACTION',
          playerId: viewer.id,
          cardId: preCommitMatChoiceCard.id,
          optionIndex: chosen.sourceOptionIndex,
        });
      },
    };
  }

  let cardChoiceOverlayProps: {
    card: CardDef;
    title: string;
    options: Array<{
      sourceOptionIndex: number;
      label: string;
      available: boolean;
      onSelect: () => void;
    }>;
    onCancel?: () => void;
  } | null = null;

  if (viewer && promptCardChoice && promptCardChoice.sourceCardId) {
    const choiceCard = getCardOrThrow(promptCardChoice.sourceCardId);
    cardChoiceOverlayProps = {
      card: choiceCard,
      title: choiceCard.name,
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

  const handleDevEdit: EditTable = (change, mergeKey) =>
    localTransport?.mutateState(
      (draft) => {
        change(draft);
        refreshFinalScores(draft);
      },
      { mergeKey },
    );

  const handleDevTap = (tapped: DevPick) => {
    if (devPick?.kind === 'tiles' && tapped.kind === 'tiles' && devPick.tile && tapped.spaceId) {
      const { tile } = devPick;
      const { spaceId } = tapped;
      handleDevEdit((draft) => putTile(draft, spaceId, tile, inspectedId));
    } else {
      setDevPick(tapped);
    }
  };

  const handleOpenDevTable = (id: DevTableId) => {
    if (!localTransport?.sandbox) {
      // Opened with Shift+D from a real game, which has to stay saved as it is
      startDevTable(id);
      return;
    }
    localTransport.replaceState(buildDevTable(id), { undoable: true });
    setDevPick(null);
    setInspectedPlayerId('p1');
  };

  const devSession: DevSession | null = devPick ? { pick: devPick, onTap: handleDevTap } : null;
  const liveView = snapshot.view;
  const canPlayAsInspected =
    isDevOpen &&
    liveView?.phase === 'ACTION_PHASE' &&
    liveView.players[liveView.activePlayerIndex].id !== inspectedId;

  const lightboxEffectiveCost =
    lightboxCard && viewer && view.viewerPrivate?.hand.includes(lightboxCard.id)
      ? canPlayProjectCard(viewToQueryState(view), viewer.id, lightboxCard).effectiveCost
      : undefined;

  const isGameOver = view.phase === 'GAME_OVER';
  const tableIsClear =
    !handOpen &&
    !resolvedPayment &&
    !expandedPlayedGroup &&
    !actionChoiceCard &&
    !preCommitMatChoiceCard &&
    !promptMatChoice &&
    !promptCardChoice;
  const hasUncommittedChoice = Boolean(
    resolvedPayment || actionChoiceCard || preCommitMatChoiceCard,
  );

  // Undo first takes back a payment or choice that isn't committed yet, then the last move
  const handleRailUndo = () => {
    if (resolvedPayment) setPaymentTarget(null, { restoreReturn: true });
    else if (actionChoiceCard) setActionChoiceCardId(null, { restoreReturn: true });
    else if (preCommitMatChoiceCard) setMatChoiceActionCardId(null, { restoreReturn: true });
    else handleUndo();
  };

  return (
    <div
      ref={tabletopRootRef}
      data-testid="tabletop-root"
      className="flex h-full w-full flex-col overflow-hidden bg-zinc-950 text-zinc-100 select-none"
    >
      {/* The transform makes fixed overlays fill this area only, so they never cover the rail below */}
      <div
        style={{ transform: 'translateZ(0)', containerType: isDevOpen ? 'size' : undefined }}
        className="relative flex min-h-0 w-full flex-1 flex-col overflow-hidden"
      >
        {/* Full-Width Tabletop Stage: Tharsis Board + Player Mat (No Page Scroll). Dev mode shrinks
            it where needed, so that the whole board and mat (1.384 times their width) stay in view */}
        <div
          data-testid="tabletop-stage"
          style={isDevOpen ? { width: 'min(100%, 72.2cqh + 4px)' } : undefined}
          className="mx-auto flex min-h-0 flex-1 w-full flex-col overflow-hidden overscroll-none bg-zinc-950"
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
                devSession={devSession}
                onCommand={handleCommand}
              />
              {matChoiceOverlay && viewer && (
                <CardMatChoiceMapOverlay
                  card={matChoiceOverlay.card}
                  title={matChoiceOverlay.title}
                  resourceCount={viewer.cardResources[matChoiceOverlay.card.id] ?? 0}
                  actionUsed={viewer.usedActionCardIds.includes(matChoiceOverlay.card.id)}
                  playerColor={viewer.color}
                  onCancel={matChoiceOverlay.onCancel}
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

          <PlayerMatPager
            view={view}
            inspectedPlayerId={inspectedId}
            canAct={canAct}
            handOpen={handOpen}
            paymentSession={playerMatPaymentSession}
            matChoiceSession={matChoiceSession}
            dimAll={Boolean(activePromptForViewer?.kind === 'selectSpace')}
            isConversionSuppressed={isConversionSuppressed}
            disableSwipe={Boolean(
              expandedPlayedGroup ||
                confirmDialog ||
                actionChoiceCard ||
                promptCardChoice ||
                cardOfferOpen,
            )}
            devSession={devSession}
            onChangeInspectedPlayerId={setInspectedPlayerId}
            onCommand={handleCommand}
          />
        </div>

        {localTransport && devPick?.kind === 'cards' && (
          <DevCardPicker
            state={localTransport.getRawState()}
            pick={devPick}
            playerId={inspectedId}
            onPick={setDevPick}
            onEdit={handleDevEdit}
            onSelectPlayer={setInspectedPlayerId}
            onInspectCard={setLightboxCard}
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
          activePaymentCardId={
            resolvedPayment?.target.kind === 'projectCard'
              ? resolvedPayment.target.cardId
              : null
          }
          onClose={() => setHandOpen(false)}
          onActivateHandCard={handleActivateHandCard}
        />

        {/* In-Place Zero-Menu Card Payment Overlay (Tap/Hold Wells & Card; Auto-Commits on Full Payment; Swipe/Tap Outside to Cancel) */}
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
          />
        )}

        {/* Reusable 2-Up Scrollable Grid for Played Card Groups */}
        <PlayedCardGridOverlay
          view={view}
          canAct={canAct}
          onInspectCard={setLightboxCard}
          onCommand={handleCommand}
        />

        {/* Diegetic 2-Up Scrollable Grid for `selectCard` Prompts */}
        {promptSelectCardOverlay && (
          <CardSelectPromptOverlay
            view={view}
            prompt={promptSelectCardOverlay}
            hidden={offerHidden}
            onHide={() => setOfferHidden(true)}
            onInspectCard={setLightboxCard}
            onCommand={handleCommand}
          />
        )}

        {/* Diegetic Fullscreen Card-Choice Overlay (`chooseOne` Hotzones) */}
        {cardChoiceOverlayProps && viewer && (
          <CardChoiceOverlay
            card={cardChoiceOverlayProps.card}
            title={cardChoiceOverlayProps.title}
            options={cardChoiceOverlayProps.options}
            resourceCount={viewer.cardResources[cardChoiceOverlayProps.card.id] ?? 0}
            actionUsed={viewer.usedActionCardIds.includes(cardChoiceOverlayProps.card.id)}
            playerColor={viewer.color}
            onCancel={cardChoiceOverlayProps.onCancel}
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
            className="thin-scroll fixed inset-x-0 bottom-2 z-40 mx-auto max-h-[58dvh] max-w-xl overflow-y-auto overscroll-contain rounded-t-xl border-t-2 border-amber-400 bg-zinc-900/98 px-3 py-2.5 shadow-[0_-12px_36px_rgba(0,0,0,0.85)]"
          >
            <RightContextRail
              view={view}
              canAct={canAct}
              onCommand={handleCommand}
            />
          </div>
        )}

        {/* Phase Modals */}
        {view.phase === 'SETUP_CHOICE' && (
          <SetupModal
            view={view}
            hidden={offerHidden}
            onHide={() => setOfferHidden(true)}
            onInspectCard={setLightboxCard}
            onCommand={handleCommand}
          />
        )}
        {hasPlayablePreludeModal && (
          <PreludeModal
            view={view}
            onInspectCard={setLightboxCard}
            hidden={offerHidden}
            onHide={() => setOfferHidden(true)}
            onCommand={handleCommand}
          />
        )}
        {hasCardOffer && offerHidden && !handOpen && (
          <button
            type="button"
            data-testid="offer-reopen-btn"
            aria-label="Pick the offered cards back up"
            onClick={() => setOfferHidden(false)}
            className="fixed bottom-3 left-1/2 z-30 h-[92px] w-[110px] -translate-x-1/2"
          >
            {[-1, 0, 1].map((n) => (
              <span
                key={n}
                style={{ transform: `translateX(${n * 20}px) rotate(${n * 9}deg)` }}
                className="absolute left-[23px] top-0 h-[90px] w-[64px] overflow-hidden rounded-[6px] border border-zinc-600 bg-[#050608] shadow-[0_8px_20px_rgba(0,0,0,0.85)]"
              >
                <ProjectCardBackFace />
              </span>
            ))}
          </button>
        )}
        {view.phase === 'RESEARCH_PHASE' && (
          <ResearchModal
            view={view}
            hidden={offerHidden}
            onHide={() => setOfferHidden(true)}
            onInspectCard={setLightboxCard}
            onCommand={handleCommand}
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

      {localTransport && devPick && devPick.kind !== 'cards' && (
        <DevDock
          state={localTransport.getRawState()}
          pick={devPick}
          playerId={inspectedId}
          onPick={setDevPick}
          onEdit={handleDevEdit}
          onOpenTable={handleOpenDevTable}
          onSelectPlayer={setInspectedPlayerId}
        />
      )}

      <TableRail
        canUndo={canUndo || hasUncommittedChoice}
        undoLabel={hasUncommittedChoice ? null : undoLabel}
        onUndo={handleRailUndo}
      >
        {devMode && localTransport && (
          <>
            {canPlayAsInspected && inspectedPlayer && (
              <button
                type="button"
                data-testid="dev-play-as-btn"
                onClick={() => {
                  handleDevEdit((draft) => playAs(draft, inspectedPlayer.id));
                  setDevPick(null);
                }}
                className="h-9 min-w-0 truncate rounded-lg px-3 text-[13px] font-semibold text-emerald-200 hover:bg-zinc-800"
              >
                Play as {inspectedPlayer.name}
              </button>
            )}
            <button
              type="button"
              data-testid="dev-mode-btn"
              aria-expanded={isDevOpen}
              onClick={toggleDevMode}
              className={`h-9 shrink-0 rounded-lg px-3 font-display text-xs font-black uppercase tracking-wide ${
                isDevOpen
                  ? 'bg-emerald-300 text-zinc-950'
                  : 'text-emerald-300 hover:bg-zinc-800 max-[400px]:px-1.5'
              }`}
            >
              {isDevOpen ? 'Done' : 'Dev'}
            </button>
          </>
        )}
        {isGameOver && !isDevOpen && (
          <>
            <FinalTotals
              view={view}
              inspectedPlayerId={inspectedId}
              onSelectPlayer={setInspectedPlayerId}
            />
            <button
              type="button"
              data-testid="leave-table-btn"
              onClick={handleLeaveToMenu}
              className="h-9 shrink-0 rounded-lg px-3 font-display text-xs font-black uppercase tracking-wide text-zinc-100 hover:bg-zinc-800 max-[400px]:px-1.5"
            >
              Leave
            </button>
          </>
        )}
        {tableIsClear && !promptSelectCard && (canEndTurn || canPassGen) && viewer && (
          <button
            type="button"
            data-testid="turn-action-btn"
            onClick={() =>
              handleCommand(
                canEndTurn
                  ? { type: 'END_TURN', playerId: viewer.id }
                  : { type: 'PASS_GENERATION', playerId: viewer.id },
              )
            }
            className={`h-9 shrink-0 rounded-lg px-4 font-display text-xs font-black uppercase tracking-wide transition ${
              canEndTurn
                ? 'bg-sky-600 text-white hover:bg-sky-500'
                : 'text-amber-200 hover:bg-zinc-800'
            }`}
          >
            {canEndTurn ? 'Next' : 'Pass'}
          </button>
        )}
      </TableRail>
    </div>
  );
}

export default App;
