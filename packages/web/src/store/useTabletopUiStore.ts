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
  wideMode: boolean;
  setHandOpen: (open: boolean) => void;
  toggleHand: () => void;
  setHandIndex: (index: number) => void;
  setBoardZoomed: (zoomed: boolean) => void;
  setInspectedPlayerId: (id: string) => void;
  setSelectedHandCardId: (id: string | null) => void;
  setLightboxCard: (card: CardDef | null) => void;
  setShowLog: (show: boolean | ((prev: boolean) => boolean)) => void;
  toggleWideMode: () => void;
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
  wideMode: false,
  setHandOpen: (handOpen) => set({ handOpen }),
  toggleHand: () => set((s) => ({ handOpen: !s.handOpen })),
  setHandIndex: (handIndex) => set({ handIndex }),
  setBoardZoomed: (boardZoomed) => set({ boardZoomed }),
  setInspectedPlayerId: (inspectedPlayerId) => set({ inspectedPlayerId }),
  setSelectedHandCardId: (selectedHandCardId) => set({ selectedHandCardId }),
  setLightboxCard: (lightboxCard) => set({ lightboxCard }),
  setShowLog: (show) =>
    set((s) => ({
      showLog: typeof show === 'function' ? show(s.showLog) : show,
    })),
  toggleWideMode: () => set((s) => ({ wideMode: !s.wideMode })),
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
