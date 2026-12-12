import { CardDef } from '@maaars/cards';
import { create } from 'zustand';

interface TabletopUiState {
  handOpen: boolean;
  handIndex: number;
  boardZoomed: boolean;
  boardLoupeActive: boolean;
  inspectedPlayerId: string;
  selectedHandCardId: string | null;
  lightboxCard: CardDef | null;
  setHandOpen: (open: boolean) => void;
  toggleHand: () => void;
  setHandIndex: (index: number) => void;
  setBoardZoomed: (zoomed: boolean) => void;
  setBoardLoupeActive: (active: boolean) => void;
  setInspectedPlayerId: (id: string) => void;
  setSelectedHandCardId: (id: string | null) => void;
  setLightboxCard: (card: CardDef | null) => void;
  resetUi: () => void;
}

export const useTabletopUiStore = create<TabletopUiState>((set) => ({
  handOpen: false,
  handIndex: 0,
  boardZoomed: false,
  boardLoupeActive: false,
  inspectedPlayerId: '',
  selectedHandCardId: null,
  lightboxCard: null,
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
  setBoardLoupeActive: (boardLoupeActive) => set({ boardLoupeActive }),
  setInspectedPlayerId: (inspectedPlayerId) => set({ inspectedPlayerId }),
  setSelectedHandCardId: (selectedHandCardId) => set({ selectedHandCardId }),
  setLightboxCard: (lightboxCard) => set({ lightboxCard }),
  resetUi: () =>
    set({
      handOpen: false,
      handIndex: 0,
      boardZoomed: false,
      boardLoupeActive: false,
      inspectedPlayerId: '',
      selectedHandCardId: null,
      lightboxCard: null,
    }),
}));
