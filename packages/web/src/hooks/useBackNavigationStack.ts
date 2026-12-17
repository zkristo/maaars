import { useEffect, useRef, useState } from 'react';
import { useTabletopUiStore } from '../store/useTabletopUiStore';

interface MaaarsHistoryState {
  __maaars?: boolean;
  __maaarsDepth?: number;
  [key: string]: unknown;
}

/**
 * Keeps Android / browser Back button strictly inside the app's UI stack in LIFO order:
 * Lightbox -> Confirm dialog -> Payment mode -> Played grid -> Hand -> Board zoom -> Leave confirm.
 */
export function useBackNavigationStack(isPlaying: boolean) {
  const lightboxCard = useTabletopUiStore((s) => s.lightboxCard);
  const confirmDialog = useTabletopUiStore((s) => s.confirmDialog);
  const devDrawerOpen = useTabletopUiStore((s) => s.devDrawerOpen);
  const actionChoiceCardId = useTabletopUiStore((s) => s.actionChoiceCardId);
  const matChoiceActionCardId = useTabletopUiStore((s) => s.matChoiceActionCardId);
  const paymentTarget = useTabletopUiStore((s) => s.paymentTarget);
  const expandedPlayedGroup = useTabletopUiStore((s) => s.expandedPlayedGroup);
  const handOpen = useTabletopUiStore((s) => s.handOpen);
  const boardZoomed = useTabletopUiStore((s) => s.boardZoomed);

  const [popSyncSeq, setPopSyncSeq] = useState(0);
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;

  const activeLayerCount = isPlaying
    ? Number(Boolean(lightboxCard)) +
      Number(Boolean(confirmDialog)) +
      Number(devDrawerOpen) +
      Number(Boolean(actionChoiceCardId)) +
      Number(Boolean(matChoiceActionCardId)) +
      Number(Boolean(paymentTarget)) +
      Number(Boolean(expandedPlayedGroup)) +
      Number(handOpen) +
      Number(boardZoomed)
    : Number(Boolean(lightboxCard));

  const requiredDepth = isPlaying ? activeLayerCount + 1 : activeLayerCount;

  useEffect(() => {
    if (typeof window === 'undefined' || !window.history?.pushState) return;
    const rawState = (window.history.state ?? {}) as MaaarsHistoryState;
    let currentDepth =
      typeof rawState.__maaarsDepth === 'number' ? rawState.__maaarsDepth : 0;

    while (currentDepth < requiredDepth) {
      currentDepth += 1;
      try {
        window.history.pushState(
          { ...rawState, __maaars: true, __maaarsDepth: currentDepth },
          '',
        );
      } catch {
        break;
      }
    }
  }, [requiredDepth, popSyncSeq]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const onPopState = () => {
      const ui = useTabletopUiStore.getState();

      if (!isPlayingRef.current) {
        if (ui.lightboxCard) {
          ui.setLightboxCard(null);
        }
        setPopSyncSeq((n) => n + 1);
        return;
      }

      if (ui.lightboxCard) {
        ui.setLightboxCard(null);
      } else if (ui.confirmDialog) {
        ui.setConfirmDialog(null);
      } else if (ui.devDrawerOpen) {
        ui.setDevDrawerOpen(false);
      } else if (ui.actionChoiceCardId) {
        ui.setActionChoiceCardId(null);
      } else if (ui.matChoiceActionCardId) {
        ui.setMatChoiceActionCardId(null);
      } else if (ui.paymentTarget) {
        ui.setPaymentTarget(null);
      } else if (ui.expandedPlayedGroup) {
        ui.setExpandedPlayedGroup(null);
      } else if (ui.handOpen) {
        ui.setHandOpen(false);
      } else if (ui.boardZoomed) {
        ui.requestBoardZoomReset();
      } else {
        ui.setConfirmDialog({ kind: 'leaveGame' });
      }

      setPopSyncSeq((n) => n + 1);
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
}
