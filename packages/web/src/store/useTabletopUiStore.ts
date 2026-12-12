import { CardDef } from '@maaars/cards';
import { create } from 'zustand';

interface TabletopUiState {
  handOpen: boolean;
  handIndex: number;
  boardZoomed: boolean;
  inspectedPlayerId: string;
  selectedHandCardId: string | null;
  lightboxCard: CardDef | null;
  showLog: boolean;
  setHandOpen: (open: boolean) => void;
  toggleHand: () => void;
  setHandIndex: (index: number) => void;
  setBoardZoomed: (zoomed: boolean) => void;
  setInspectedPlayerId: (id: string) => void;
  setSelectedHandCardId: (id: string | null) => void;
  setLightboxCard: (card: CardDef | null) => void;
  setShowLog: (show: boolean | ((prev: boolean) => boolean)) => void;
  resetUi: () => void;
}

export const useTabletopUiStore = create<TabletopUiState>((set) => ({
  handOpen: false,
  handIndex: 0,
  boardZoomed: false,
  inspectedPlayerId: '',
  selectedHandCardId: null,
  lightboxCard: null,
  showLog: false,
  setHandOpen: (handOpen) =>
    set((s) => ({
      handOpen,
      selectedHandCardId: handOpen ? s.selectedHandCardId : null,
    })),
  toggleHand: () =>
    set((s) => ({
      handOpen: !s.handOpen,
      selectedHandCardId: s.handOpen ? null : s.selectedHandCardId,
    })),
  setHandIndex: (handIndex) => set({ handIndex }),
  setBoardZoomed: (boardZoomed) => set({ boardZoomed }),
  setInspectedPlayerId: (inspectedPlayerId) => set({ inspectedPlayerId }),
  setSelectedHandCardId: (selectedHandCardId) => set({ selectedHandCardId }),
  setLightboxCard: (lightboxCard) => set({ lightboxCard }),
  setShowLog: (show) =>
    set((s) => ({
      showLog: typeof show === 'function' ? show(s.showLog) : show,
    })),
  resetUi: () =>
    set({
      handOpen: false,
      handIndex: 0,
      boardZoomed: false,
      inspectedPlayerId: '',
      selectedHandCardId: null,
      lightboxCard: null,
      showLog: false,
    }),
}));
