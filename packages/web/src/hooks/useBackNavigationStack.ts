import { useEffect, useRef } from 'react';
import { useTabletopUiStore } from '../store/useTabletopUiStore';

interface MaaarsHistoryState {
  __maaars?: boolean;
  __maaarsDepth?: number;
  [key: string]: unknown;
}

export interface BackNavOptions {
  isPlaying: boolean;
  viewerId?: string;
  /** Set while the cards on offer are put down: Back picks them up again. */
  onRestoreOffer?: () => void;
  hasMandatoryPrompt?: boolean;
}

function getHistoryDepth(): number {
  if (typeof window === 'undefined') return 0;
  const raw = window.history?.state as MaaarsHistoryState | null | undefined;
  return typeof raw?.__maaarsDepth === 'number' ? raw.__maaarsDepth : 0;
}

/**
 * Pop the topmost active UI screen or overlay and restore its exact return target
 * (e.g., Card Payment -> Hand or Played Cards Grid or Zoomed Standard Projects).
 */
export function popTopNavigationLayer(options: BackNavOptions): void {
  const ui = useTabletopUiStore.getState();

  if (!options.isPlaying) {
    if (ui.lightboxCard) {
      ui.setLightboxCard(null);
      return;
    }
    if (ui.launcherSection !== 'local') {
      ui.setLauncherSection('local');
      return;
    }
    return;
  }

  if (ui.lightboxCard) {
    ui.setLightboxCard(null);
  } else if (ui.confirmDialog) {
    ui.setConfirmDialog(null);
  } else if (ui.devDrawerOpen) {
    ui.setDevDrawerOpen(false);
  } else if (ui.devBrush) {
    ui.cancelDevBrush();
  } else if (ui.actionChoiceCardId) {
    ui.setActionChoiceCardId(null, { restoreReturn: true });
  } else if (ui.matChoiceActionCardId) {
    ui.setMatChoiceActionCardId(null, { restoreReturn: true });
  } else if (ui.paymentTarget) {
    ui.setPaymentTarget(null, { restoreReturn: true });
  } else if (ui.expandedPlayedGroup) {
    ui.setExpandedPlayedGroup(null);
  } else if (ui.handOpen) {
    ui.setHandOpen(false);
  } else if (ui.boardZoomed) {
    ui.requestBoardZoomReset();
  } else if (options.onRestoreOffer) {
    options.onRestoreOffer();
  } else if (options.hasMandatoryPrompt) {
    // Stay on mandatory engine prompts rather than offering to leave mid-resolution
    return;
  } else if (
    options.viewerId &&
    ui.inspectedPlayerId &&
    ui.inspectedPlayerId !== options.viewerId
  ) {
    ui.setInspectedPlayerId(options.viewerId);
  } else {
    ui.setConfirmDialog({ kind: 'leaveGame' });
  }
}

/**
 * Keeps Android / browser Back button strictly inside the app's navigation stack in
 * exact previous-screen LIFO order, and ensures `history.pushState` only runs under
 * genuine user activation on modern browsers (avoiding Chrome's skippable-history
 * intervention).
 */
export function useBackNavigationStack(options: BackNavOptions) {
  const { isPlaying, viewerId, hasMandatoryPrompt = false } = options;

  const launcherSection = useTabletopUiStore((s) => s.launcherSection);
  const lightboxCard = useTabletopUiStore((s) => s.lightboxCard);
  const confirmDialog = useTabletopUiStore((s) => s.confirmDialog);
  const devDrawerOpen = useTabletopUiStore((s) => s.devDrawerOpen);
  const devBrush = useTabletopUiStore((s) => s.devBrush);
  const devBrushReturnToDrawer = useTabletopUiStore((s) => s.devBrushReturnToDrawer);
  const actionChoiceCardId = useTabletopUiStore((s) => s.actionChoiceCardId);
  const actionChoiceReturnTo = useTabletopUiStore((s) => s.actionChoiceReturnTo);
  const matChoiceActionCardId = useTabletopUiStore((s) => s.matChoiceActionCardId);
  const matChoiceReturnTo = useTabletopUiStore((s) => s.matChoiceReturnTo);
  const paymentTarget = useTabletopUiStore((s) => s.paymentTarget);
  const paymentReturnTo = useTabletopUiStore((s) => s.paymentReturnTo);
  const expandedPlayedGroup = useTabletopUiStore((s) => s.expandedPlayedGroup);
  const handOpen = useTabletopUiStore((s) => s.handOpen);
  const boardZoomed = useTabletopUiStore((s) => s.boardZoomed);
  const inspectedPlayerId = useTabletopUiStore((s) => s.inspectedPlayerId);

  const inspectingOtherPlayer = Boolean(
    isPlaying && viewerId && inspectedPlayerId && inspectedPlayerId !== viewerId,
  );

  const activeLayerCount = isPlaying
    ? Number(Boolean(lightboxCard)) +
      Number(Boolean(confirmDialog)) +
      Number(devDrawerOpen) +
      Number(Boolean(devBrush)) +
      Number(Boolean(devBrush && devBrushReturnToDrawer)) +
      Number(Boolean(actionChoiceCardId)) +
      Number(Boolean(actionChoiceCardId && actionChoiceReturnTo)) +
      Number(Boolean(matChoiceActionCardId)) +
      Number(Boolean(matChoiceActionCardId && matChoiceReturnTo)) +
      Number(Boolean(paymentTarget)) +
      Number(
        Boolean(
          paymentTarget &&
            paymentReturnTo &&
            !(paymentReturnTo.kind === 'hand' && handOpen),
        ),
      ) +
      Number(Boolean(expandedPlayedGroup)) +
      Number(handOpen) +
      Number(boardZoomed) +
      Number(hasMandatoryPrompt) +
      Number(Boolean(options.onRestoreOffer)) +
      Number(inspectingOtherPlayer)
    : Number(Boolean(lightboxCard)) + Number(launcherSection !== 'local');

  const requiredDepth = isPlaying ? activeLayerCount + 1 : activeLayerCount;

  const optionsRef = useRef(options);
  optionsRef.current = options;
  const requiredDepthRef = useRef(requiredDepth);
  requiredDepthRef.current = requiredDepth;

  const gestureSeqRef = useRef(0);
  const lastPushedGestureSeqRef = useRef(-1);
  const lastKnownDepthRef = useRef(getHistoryDepth());

  const pushOneIfNeeded = (respectActivation: boolean) => {
    if (typeof window === 'undefined' || !window.history?.pushState) return;
    const cur = getHistoryDepth();
    if (cur >= requiredDepthRef.current) return;

    const hasActivationApi =
      typeof navigator !== 'undefined' && 'userActivation' in navigator;

    if (respectActivation && hasActivationApi) {
      const ua = (navigator as Navigator & { userActivation?: { isActive: boolean } })
        .userActivation;
      if (!ua?.isActive || gestureSeqRef.current === lastPushedGestureSeqRef.current) {
        return;
      }
    }

    const pushCount = hasActivationApi ? 1 : requiredDepthRef.current - cur;
    let nextDepth = cur;
    for (let i = 0; i < pushCount; i++) {
      nextDepth += 1;
      try {
        window.history.pushState(
          { __maaars: true, __maaarsDepth: nextDepth },
          '',
        );
        lastKnownDepthRef.current = nextDepth;
        lastPushedGestureSeqRef.current = gestureSeqRef.current;
      } catch {
        break;
      }
    }
  };

  // Tag initial history entry with __maaarsDepth: 0 on mount without losing URL
  useEffect(() => {
    if (typeof window === 'undefined' || !window.history?.replaceState) return;
    const raw = (window.history.state ?? {}) as MaaarsHistoryState;
    if (typeof raw.__maaarsDepth !== 'number') {
      try {
        window.history.replaceState({ ...raw, __maaars: true, __maaarsDepth: 0 }, '');
        lastKnownDepthRef.current = 0;
      } catch {
        // Ignore history restrictions
      }
    } else {
      lastKnownDepthRef.current = raw.__maaarsDepth;
    }
  }, []);

  // Arm a Chrome user-activated history entry immediately inside real gestures
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const onUserGesture = () => {
      gestureSeqRef.current += 1;
      pushOneIfNeeded(false);
    };

    window.addEventListener('pointerdown', onUserGesture, { capture: true, passive: true });
    window.addEventListener('keydown', onUserGesture, { capture: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', onUserGesture, { capture: true });
      window.removeEventListener('keydown', onUserGesture, { capture: true });
    };
  }, []);

  useEffect(() => {
    pushOneIfNeeded(true);
  }, [requiredDepth]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const onPopState = (event: PopStateEvent) => {
      const state = event.state as MaaarsHistoryState | null | undefined;
      const poppedDepth =
        typeof state?.__maaarsDepth === 'number' ? state.__maaarsDepth : null;

      // Ignore browser Forward button moves
      if (poppedDepth !== null && poppedDepth > lastKnownDepthRef.current) {
        lastKnownDepthRef.current = poppedDepth;
        return;
      }

      lastKnownDepthRef.current =
        poppedDepth ?? Math.max(0, lastKnownDepthRef.current - 1);

      popTopNavigationLayer(optionsRef.current);

      // Keep at least 1 entry above depth 0 while in-game so rapid Back cannot exit
      if (optionsRef.current.isPlaying && poppedDepth === 0 && window.history?.pushState) {
        try {
          window.history.pushState({ __maaars: true, __maaarsDepth: 1 }, '');
          lastKnownDepthRef.current = 1;
        } catch {
          // Ignore
        }
      }
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
}
