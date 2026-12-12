import { CardDef } from '@maaars/cards';
import { create } from 'zustand';

export type DrawerTab = 'none' | 'hand' | 'tableau';

interface TabletopUiState {
  activeDrawer: DrawerTab;
  inspectedPlayerId: string;
  selectedHandCardId: string | null;
  lightboxCard: CardDef | null;
  showLog: boolean;
  wideMode: boolean;
  setActiveDrawer: (tab: DrawerTab) => void;
  toggleDrawer: (tab: 'hand' | 'tableau') => void;
  setInspectedPlayerId: (id: string) => void;
  setSelectedHandCardId: (id: string | null) => void;
  setLightboxCard: (card: CardDef | null) => void;
  setShowLog: (show: boolean | ((prev: boolean) => boolean)) => void;
  toggleWideMode: () => void;
  resetUi: () => void;
}

export const useTabletopUiStore = create<TabletopUiState>((set) => ({
  activeDrawer: 'none',
  inspectedPlayerId: '',
  selectedHandCardId: null,
  lightboxCard: null,
  showLog: false,
  wideMode: false,
  setActiveDrawer: (activeDrawer) => set({ activeDrawer }),
  toggleDrawer: (tab) =>
    set((s) => ({ activeDrawer: s.activeDrawer === tab ? 'none' : tab })),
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
      activeDrawer: 'none',
      inspectedPlayerId: '',
      selectedHandCardId: null,
      lightboxCard: null,
      showLog: false,
    }),
}));
