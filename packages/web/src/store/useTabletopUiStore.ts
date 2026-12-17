import { CardDef } from '@maaars/cards';
import { create } from 'zustand';

export type PlayedCardGroupId =
  | 'corp'
  | 'tap'
  | 'trigger'
  | 'continuous'
  | 'automated'
  | 'events';

export type PaymentTarget =
  | { kind: 'projectCard'; cardId: string }
  | { kind: 'standardProject'; projectId: string }
  | { kind: 'cardAction'; cardId: string };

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
  handOpen: boolean;
  handIndex: number;
  boardZoomed: boolean;
  boardZoomResetSeq: number;
  boardLoupeActive: boolean;
  inspectedPlayerId: string;
  expandedPlayedGroup: { playerId: string; groupId: PlayedCardGroupId } | null;
  actionChoiceCardId: string | null;
  matChoiceActionCardId: string | null;
  devDrawerOpen: boolean;
  paymentTarget: PaymentTarget | null;
  confirmDialog: ConfirmDialogState | null;
  lightboxCard: CardDef | null;
  setHandOpen: (open: boolean) => void;
  toggleHand: () => void;
  setHandIndex: (index: number) => void;
  setBoardZoomed: (zoomed: boolean) => void;
  requestBoardZoomReset: () => void;
  setBoardLoupeActive: (active: boolean) => void;
  setInspectedPlayerId: (id: string) => void;
  setExpandedPlayedGroup: (
    group: { playerId: string; groupId: PlayedCardGroupId } | null,
  ) => void;
  setActionChoiceCardId: (cardId: string | null) => void;
  setMatChoiceActionCardId: (cardId: string | null) => void;
  setDevDrawerOpen: (open: boolean) => void;
  setPaymentTarget: (target: PaymentTarget | null) => void;
  setConfirmDialog: (dialog: ConfirmDialogState | null) => void;
  setLightboxCard: (card: CardDef | null) => void;
  resetUi: () => void;
}

export const useTabletopUiStore = create<TabletopUiState>((set) => ({
  handOpen: false,
  handIndex: 0,
  boardZoomed: false,
  boardZoomResetSeq: 0,
  boardLoupeActive: false,
  inspectedPlayerId: '',
  expandedPlayedGroup: null,
  actionChoiceCardId: null,
  matChoiceActionCardId: null,
  devDrawerOpen: false,
  paymentTarget: null,
  confirmDialog: null,
  lightboxCard: null,
  setHandOpen: (handOpen) => set({ handOpen }),
  toggleHand: () => set((s) => ({ handOpen: !s.handOpen })),
  setHandIndex: (handIndex) => set({ handIndex }),
  setBoardZoomed: (boardZoomed) => set({ boardZoomed }),
  requestBoardZoomReset: () =>
    set((s) => ({ boardZoomResetSeq: s.boardZoomResetSeq + 1 })),
  setBoardLoupeActive: (boardLoupeActive) => set({ boardLoupeActive }),
  setInspectedPlayerId: (inspectedPlayerId) => set({ inspectedPlayerId }),
  setExpandedPlayedGroup: (expandedPlayedGroup) => set({ expandedPlayedGroup }),
  setActionChoiceCardId: (actionChoiceCardId) =>
    set((s) => ({
      actionChoiceCardId,
      expandedPlayedGroup: actionChoiceCardId ? null : s.expandedPlayedGroup,
    })),
  setMatChoiceActionCardId: (matChoiceActionCardId) =>
    set((s) => ({
      matChoiceActionCardId,
      handOpen: matChoiceActionCardId ? false : s.handOpen,
      expandedPlayedGroup: matChoiceActionCardId ? null : s.expandedPlayedGroup,
    })),
  setDevDrawerOpen: (devDrawerOpen) => set({ devDrawerOpen }),
  setPaymentTarget: (paymentTarget) =>
    set((s) => ({
      paymentTarget,
      actionChoiceCardId: paymentTarget ? null : s.actionChoiceCardId,
      matChoiceActionCardId: paymentTarget ? null : s.matChoiceActionCardId,
      handOpen: paymentTarget ? false : s.handOpen,
      expandedPlayedGroup: paymentTarget ? null : s.expandedPlayedGroup,
    })),
  setConfirmDialog: (confirmDialog) => set({ confirmDialog }),
  setLightboxCard: (lightboxCard) => set({ lightboxCard }),
  resetUi: () =>
    set({
      handOpen: false,
      handIndex: 0,
      boardZoomed: false,
      boardZoomResetSeq: 0,
      boardLoupeActive: false,
      inspectedPlayerId: '',
      expandedPlayedGroup: null,
      actionChoiceCardId: null,
      matChoiceActionCardId: null,
      devDrawerOpen: false,
      paymentTarget: null,
      confirmDialog: null,
      lightboxCard: null,
    }),
}));
