import React, { useEffect, useState } from 'react';
import { CreateGameConfig, PlayerCommand } from '@maaars/engine';
import {
  GameSessionSnapshot,
  LocalTransport,
  PartyTransport,
} from '@maaars/multiplayer';
import { CardLightbox } from './components/CardLightbox';
import { LauncherScreen } from './components/LauncherScreen';
import { MarsBoardStage } from './components/MarsBoardStage';
import { MissionLogDrawer } from './components/MissionLogDrawer';
import { GameOverModal, ResearchModal, SetupModal } from './components/PhaseOverlays';
import { PlayerBoardMat } from './components/PlayerBoardMat';
import { RightContextRail } from './components/RightContextRail';
import { TabletopCardSheet } from './components/TabletopCardSheet';
import { useTabletopUiStore } from './store/useTabletopUiStore';
import { buildCardActionCommand, canActivateCardAction } from './utils/viewHelpers';

export function App() {
  const [localTransport, setLocalTransport] = useState<LocalTransport | null>(null);
  const [partyTransport, setPartyTransport] = useState<PartyTransport | null>(null);
  const [snapshot, setSnapshot] = useState<GameSessionSnapshot | null>(null);

  const {
    inspectedPlayerId,
    selectedHandCardId,
    lightboxCard,
    showLog,
    wideMode,
    setActiveDrawer,
    setInspectedPlayerId,
    setSelectedHandCardId,
    setLightboxCard,
    setShowLog,
    resetUi,
  } = useTabletopUiStore();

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
    setPartyTransport(null);
    setLocalTransport(LocalTransport.startNew(config));
    resetUi();
  };

  const handleResumeLocal = () => {
    const t = LocalTransport.fromSaved();
    if (t) {
      partyTransport?.disconnect();
      setPartyTransport(null);
      setLocalTransport(t);
      resetUi();
    }
  };

  const handleImportLocalJson = (raw: string) => {
    const t = LocalTransport.fromJson(raw);
    partyTransport?.disconnect();
    setPartyTransport(null);
    setLocalTransport(t);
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
    resetUi();
  };

  const handleLeaveToMenu = () => {
    localTransport?.disconnect();
    partyTransport?.disconnect();
    setLocalTransport(null);
    setPartyTransport(null);
    setSnapshot(null);
    resetUi();
  };

  const handleCommand = (cmd: PlayerCommand) => {
    activeTransport?.sendCommand(cmd);
  };

  const view = snapshot?.view ?? null;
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
      setActiveDrawer('none');
      setSelectedHandCardId(null);
    }
  }, [pendingPromptId, pendingPromptKind, pendingPromptPlayer, currentViewerId, setActiveDrawer, setSelectedHandCardId]);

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
          onInspectCard={setLightboxCard}
        />
        <CardLightbox card={lightboxCard} onClose={() => setLightboxCard(null)} />
      </>
    );
  }

  const viewer = view.players.find((p) => p.id === view.viewerId);
  const activePlayer = view.players[view.activePlayerIndex];
  const isViewerTurn = Boolean(viewer && activePlayer?.id === viewer.id);
  const isPromptForViewer = Boolean(
    view.pendingPrompt && viewer && view.pendingPrompt.playerId === viewer.id,
  );
  const canAct = Boolean(viewer && (isViewerTurn || isPromptForViewer));
  const inspectedId = inspectedPlayerId || viewer?.id || view.players[0].id;

  const hasValidSelectedCard = Boolean(
    selectedHandCardId && view.viewerPrivate?.hand.includes(selectedHandCardId),
  );

  const showContextualSheet = Boolean(
    viewer &&
      ((isPromptForViewer && view.pendingPrompt?.kind !== 'selectSpace') ||
        (!isPromptForViewer && hasValidSelectedCard) ||
        (!isPromptForViewer &&
          canAct &&
          view.phase === 'PRELUDE_PHASE' &&
          (view.viewerPrivate?.preludeHand.length ?? 0) > 0) ||
        (!isPromptForViewer && canAct && view.phase === 'FINAL_GREENERY_PHASE')),
  );

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-zinc-950 text-zinc-100 select-none">
      {/* Locked Tabletop Stage: Original Tharsis Board at Top + Player Mat Directly Below */}
      <div
        className={`flex min-h-0 flex-1 justify-center bg-zinc-950 ${
          wideMode
            ? 'thin-scroll items-start overflow-y-auto overscroll-contain'
            : 'tabletop-stage-fit items-start overflow-hidden'
        }`}
      >
        <div
          className={`flex flex-col ${
            wideMode ? 'w-full max-w-5xl' : 'tabletop-column-fit'
          }`}
        >
          <div className="aspect-[1773/1500] w-full shrink-0">
            <MarsBoardStage view={view} canAct={canAct} onCommand={handleCommand} />
          </div>
          <div className="aspect-[2062/1500] w-full shrink-0">
            <PlayerBoardMat
              view={view}
              inspectedPlayerId={inspectedId}
              canAct={canAct}
              bare
              onInspectCard={setLightboxCard}
              onCommand={handleCommand}
            />
          </div>
        </div>
      </div>

      {/* Reserved dock height so the locked tabletop fits above peeking hand cards */}
      <div aria-hidden="true" className="h-[118px] shrink-0 pb-safe sm:h-[128px]" />

      {/* Floating Error Toast (anchored near bottom, never above the map) */}
      {snapshot?.error && (
        <div className="fixed bottom-32 left-1/2 z-50 flex w-[92vw] max-w-md -translate-x-1/2 items-center justify-between gap-3 rounded-lg border border-red-500/60 bg-red-950/95 px-3 py-2 text-xs font-semibold text-red-100 shadow-2xl">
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

      {/* Contextual Prompt / Card Payment / Prelude Sheet */}
      {showContextualSheet && (
        <div className="thin-scroll fixed inset-x-0 bottom-2 z-40 mx-auto max-h-[58dvh] max-w-xl overflow-y-auto overscroll-contain rounded-t-xl border-t-2 border-amber-400 bg-zinc-900/98 px-3 py-2.5 shadow-[0_-12px_36px_rgba(0,0,0,0.85)] pb-safe">
          <RightContextRail
            view={view}
            inspectedPlayerId={inspectedId}
            selectedHandCardId={selectedHandCardId}
            canAct={canAct}
            mode="sheet"
            onClearSelectedCard={() => setSelectedHandCardId(null)}
            onInspectCard={setLightboxCard}
            onCommand={handleCommand}
          />
        </div>
      )}

      {/* Bottom Follow-Your-Finger Swipe-Up Hand & Played Card Sheet */}
      <TabletopCardSheet
        view={view}
        canAct={canAct}
        isPassAndPlay={snapshot?.isPassAndPlay}
        localTransport={localTransport}
        onInspectCard={setLightboxCard}
        onCommand={handleCommand}
        onLeaveToMenu={handleLeaveToMenu}
      />

      {/* Phase Modals */}
      {view.phase === 'SETUP_CHOICE' && (
        <SetupModal view={view} onInspectCard={setLightboxCard} onCommand={handleCommand} />
      )}
      {view.phase === 'RESEARCH_PHASE' && (
        <ResearchModal view={view} onInspectCard={setLightboxCard} onCommand={handleCommand} />
      )}
      {view.phase === 'GAME_OVER' && (
        <GameOverModal view={view} onLeaveToMenu={handleLeaveToMenu} />
      )}

      <MissionLogDrawer
        open={showLog}
        log={view.log}
        onClose={() => setShowLog(false)}
      />

      <CardLightbox
        card={lightboxCard}
        resourceCount={lightboxCard ? viewer?.cardResources[lightboxCard.id] ?? 0 : 0}
        canUseAction={Boolean(
          lightboxCard && viewer && canActivateCardAction(view, lightboxCard, canAct),
        )}
        onUseAction={() => {
          if (!lightboxCard) return;
          const cmd = buildCardActionCommand(view, lightboxCard);
          if (cmd) handleCommand(cmd);
        }}
        onClose={() => setLightboxCard(null)}
      />
    </div>
  );
}

export default App;
