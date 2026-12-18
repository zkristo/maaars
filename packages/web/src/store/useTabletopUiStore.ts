import { CardDef } from '@maaars/cards';
import { create } from 'zustand';
import type { CameraBox } from '../utils/boardGeometry';
import type { DevTileBrush } from '../utils/devScenarios';
import type { PaymentWellKey } from '../utils/paymentHelpers';

export type LauncherSection = 'local' | 'online' | 'explorer';

export type PlayedCardGroupId =
  | 'corp'
  | 'tap'
  | 'trigger'
  | 'continuous'
  | 'automated'
  | 'events';

export type ReturnTarget =
  | { kind: 'hand' }
  | { kind: 'playedGroup'; group: { playerId: string; groupId: PlayedCardGroupId } }
  | { kind: 'boardZoom'; camera: CameraBox }
  | null;

export type PaymentTarget =
  | { kind: 'projectCard'; cardId: string }
  | { kind: 'standardProject'; projectId: string }
  | { kind: 'cardAction'; cardId: string }
  | { kind: 'milestone'; milestoneId: string }
  | { kind: 'award'; awardId: string }
  | { kind: 'promptCardPlay'; promptId: string; cardId: string };

export type ConfirmDialogState =
  | { kind: 'convertPlants'; playerId: string }
  | { kind: 'convertHeat'; playerId: string }
  | { kind: 'genAction'; action: 'pass' | 'end'; playerId: string }
  | { kind: 'sellPatents'; playerId: string }
  | { kind: 'cardAction'; cardId: string }
  | { kind: 'cardActionOption'; cardId: string; optionIndex: number; label: string }
  | {
      kind: 'promptOption';
      promptId: string;
      playerId: string;
      cardId: string;
      optionIndex: number;
      title: string;
      label: string;
    }
  | { kind: 'leaveGame' };

interface TabletopUiState {
  launcherSection: LauncherSection;
  handOpen: boolean;
  handIndex: number;
  boardZoomed: boolean;
  boardZoomResetSeq: number;
  boardZoomTarget: { camera: CameraBox; seq: number } | null;
  boardLoupeActive: boolean;
  inspectedPlayerId: string;
  expandedPlayedGroup: { playerId: string; groupId: PlayedCardGroupId } | null;
  actionChoiceCardId: string | null;
  actionChoiceReturnTo: ReturnTarget;
  matChoiceActionCardId: string | null;
  matChoiceReturnTo: ReturnTarget;
  devDrawerOpen: boolean;
  devBrush: DevTileBrush | null;
  devBrushReturnToDrawer: boolean;
  paymentTarget: PaymentTarget | null;
  paymentReturnTo: ReturnTarget;
  activePaymentWell: PaymentWellKey | null;
  confirmDialog: ConfirmDialogState | null;
  lightboxCard: CardDef | null;
  setLauncherSection: (section: LauncherSection) => void;
  setHandOpen: (open: boolean) => void;
  toggleHand: () => void;
  setHandIndex: (index: number) => void;
  setBoardZoomed: (zoomed: boolean) => void;
  requestBoardZoomReset: () => void;
  requestBoardZoomTo: (camera: CameraBox) => void;
  setBoardLoupeActive: (active: boolean) => void;
  setInspectedPlayerId: (id: string) => void;
  setExpandedPlayedGroup: (
    group: { playerId: string; groupId: PlayedCardGroupId } | null,
  ) => void;
  setActionChoiceCardId: (cardId: string | null, opts?: { restoreReturn?: boolean }) => void;
  setMatChoiceActionCardId: (cardId: string | null, opts?: { restoreReturn?: boolean }) => void;
  setDevDrawerOpen: (open: boolean) => void;
  setDevBrush: (brush: DevTileBrush | null, opts?: { returnToDrawer?: boolean }) => void;
  cancelDevBrush: () => void;
  setPaymentTarget: (
    target: PaymentTarget | null,
    opts?: { returnTo?: ReturnTarget; restoreReturn?: boolean },
  ) => void;
  setActivePaymentWell: (well: PaymentWellKey | null) => void;
  setConfirmDialog: (dialog: ConfirmDialogState | null) => void;
  setLightboxCard: (card: CardDef | null) => void;
  resetUi: () => void;
}

function applyReturnTarget(
  s: TabletopUiState,
  target: ReturnTarget,
): Partial<TabletopUiState> {
  if (!target) return {};
  if (target.kind === 'hand') {
    return { handOpen: true };
  }
  if (target.kind === 'playedGroup') {
    return { expandedPlayedGroup: target.group };
  }
  return {
    boardZoomTarget: {
      camera: target.camera,
      seq: (s.boardZoomTarget?.seq ?? 0) + 1,
    },
  };
}

export const useTabletopUiStore = create<TabletopUiState>((set) => ({
  launcherSection: 'local',
  handOpen: false,
  handIndex: 0,
  boardZoomed: false,
  boardZoomResetSeq: 0,
  boardZoomTarget: null,
  boardLoupeActive: false,
  inspectedPlayerId: '',
  expandedPlayedGroup: null,
  actionChoiceCardId: null,
  actionChoiceReturnTo: null,
  matChoiceActionCardId: null,
  matChoiceReturnTo: null,
  devDrawerOpen: false,
  devBrush: null,
  devBrushReturnToDrawer: false,
  paymentTarget: null,
  paymentReturnTo: null,
  activePaymentWell: null,
  confirmDialog: null,
  lightboxCard: null,
  setLauncherSection: (launcherSection) => set({ launcherSection }),
  setHandOpen: (handOpen) => set({ handOpen }),
  toggleHand: () => set((s) => ({ handOpen: !s.handOpen })),
  setHandIndex: (handIndex) => set({ handIndex }),
  setBoardZoomed: (boardZoomed) => set({ boardZoomed }),
  requestBoardZoomReset: () =>
    set((s) => ({ boardZoomResetSeq: s.boardZoomResetSeq + 1 })),
  requestBoardZoomTo: (camera) =>
    set((s) => ({
      boardZoomTarget: { camera, seq: (s.boardZoomTarget?.seq ?? 0) + 1 },
    })),
  setBoardLoupeActive: (boardLoupeActive) => set({ boardLoupeActive }),
  setInspectedPlayerId: (inspectedPlayerId) => set({ inspectedPlayerId }),
  setExpandedPlayedGroup: (expandedPlayedGroup) => set({ expandedPlayedGroup }),
  setActionChoiceCardId: (actionChoiceCardId, opts) =>
    set((s) => {
      if (actionChoiceCardId !== null) {
        return {
          actionChoiceCardId,
          actionChoiceReturnTo: s.expandedPlayedGroup
            ? { kind: 'playedGroup', group: s.expandedPlayedGroup }
            : null,
          expandedPlayedGroup: null,
        };
      }
      return {
        actionChoiceCardId: null,
        actionChoiceReturnTo: null,
        ...(opts?.restoreReturn ? applyReturnTarget(s, s.actionChoiceReturnTo) : {}),
      };
    }),
  setMatChoiceActionCardId: (matChoiceActionCardId, opts) =>
    set((s) => {
      if (matChoiceActionCardId !== null) {
        return {
          matChoiceActionCardId,
          matChoiceReturnTo: s.expandedPlayedGroup
            ? { kind: 'playedGroup', group: s.expandedPlayedGroup }
            : null,
          handOpen: false,
          expandedPlayedGroup: null,
        };
      }
      return {
        matChoiceActionCardId: null,
        matChoiceReturnTo: null,
        ...(opts?.restoreReturn ? applyReturnTarget(s, s.matChoiceReturnTo) : {}),
      };
    }),
  setDevDrawerOpen: (devDrawerOpen) => set({ devDrawerOpen }),
  setDevBrush: (devBrush, opts) =>
    set(() =>
      devBrush !== null
        ? {
            devBrush,
            devBrushReturnToDrawer: Boolean(opts?.returnToDrawer),
            devDrawerOpen: false,
          }
        : {
            devBrush: null,
            devBrushReturnToDrawer: false,
          },
    ),
  cancelDevBrush: () =>
    set((s) => ({
      devBrush: null,
      devBrushReturnToDrawer: false,
      devDrawerOpen: s.devBrushReturnToDrawer ? true : s.devDrawerOpen,
    })),
  setPaymentTarget: (paymentTarget, opts) =>
    set((s) => {
      if (paymentTarget !== null) {
        const returnTo: ReturnTarget =
          opts?.returnTo !== undefined
            ? opts.returnTo
            : s.handOpen
              ? { kind: 'hand' }
              : s.expandedPlayedGroup
                ? { kind: 'playedGroup', group: s.expandedPlayedGroup }
                : null;
        return {
          paymentTarget,
          paymentReturnTo: returnTo,
          activePaymentWell: null,
          actionChoiceCardId: null,
          actionChoiceReturnTo: null,
          matChoiceActionCardId: null,
          matChoiceReturnTo: null,
          handOpen: false,
          expandedPlayedGroup: null,
        };
      }
      return {
        paymentTarget: null,
        paymentReturnTo: null,
        activePaymentWell: null,
        ...(opts?.restoreReturn ? applyReturnTarget(s, s.paymentReturnTo) : {}),
      };
    }),
  setActivePaymentWell: (activePaymentWell) => set({ activePaymentWell }),
  setConfirmDialog: (confirmDialog) => set({ confirmDialog }),
  setLightboxCard: (lightboxCard) => set({ lightboxCard }),
  resetUi: () =>
    set({
      launcherSection: 'local',
      handOpen: false,
      handIndex: 0,
      boardZoomed: false,
      boardZoomResetSeq: 0,
      boardZoomTarget: null,
      boardLoupeActive: false,
      inspectedPlayerId: '',
      expandedPlayedGroup: null,
      actionChoiceCardId: null,
      actionChoiceReturnTo: null,
      matChoiceActionCardId: null,
      matChoiceReturnTo: null,
      devDrawerOpen: false,
      devBrush: null,
      devBrushReturnToDrawer: false,
      paymentTarget: null,
      paymentReturnTo: null,
      activePaymentWell: null,
      confirmDialog: null,
      lightboxCard: null,
    }),
}));
