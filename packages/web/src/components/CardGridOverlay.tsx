import React, { useEffect, useRef, useState } from 'react';
import { CardDef, getCardOrThrow } from '@maaars/cards';
import { PlayerCommand, PlayerView } from '@maaars/engine';
import { X } from 'lucide-react';
import { useTabletopUiStore } from '../store/useTabletopUiStore';
import {
  cardActionHasCardChoice,
  isCardMatChoiceAction,
} from '../utils/cardLayoutGeometry';
import {
  canActivateCardAction,
  cardHasRepeatableAction,
  getCardActionCostInfo,
  getPlayedCardGroups,
} from '../utils/viewHelpers';
import { CardView } from './CardView';

const LONG_PRESS_MS = 450;
const MOVE_CANCEL_PX = 10;

export const CardGrid: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className = '' }) => (
  <div
    data-testid="card-grid"
    className={`grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 ${className}`}
  >
    {children}
  </div>
);

export const CardGridModalShell: React.FC<{
  testId?: string;
  title: string;
  subtitle?: string;
  rightSlot?: React.ReactNode;
  footer?: React.ReactNode;
  maxWidthClass?: string;
  borderAccentClass?: string;
  titleColorClass?: string;
  onClose?: () => void;
  children: React.ReactNode;
}> = ({
  testId,
  title,
  subtitle,
  rightSlot,
  footer,
  maxWidthClass = 'max-w-4xl',
  borderAccentClass = 'border-amber-500/40',
  titleColorClass = 'text-amber-300',
  onClose,
  children,
}) => {
  useEffect(() => {
    if (!onClose) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      data-testid={testId}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-2 backdrop-blur-sm sm:p-4"
      onClick={onClose}
    >
      <div
        className={`flex max-h-[94dvh] w-full ${maxWidthClass} flex-col overflow-hidden rounded-2xl border ${borderAccentClass} bg-zinc-900/98 shadow-2xl`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 px-3 py-2.5 sm:px-5 sm:py-3">
          <div className="min-w-0 flex-1">
            <h2
              className={`truncate font-display text-base font-black uppercase tracking-wide sm:text-lg ${titleColorClass}`}
            >
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 text-xs leading-snug text-zinc-400">{subtitle}</p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {rightSlot}
            {onClose && (
              <button
                type="button"
                aria-label="Close"
                onClick={onClose}
                className="rounded-lg border border-zinc-700 bg-zinc-800 p-1.5 text-zinc-300 hover:border-amber-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        <div className="thin-scroll flex-1 overflow-y-auto overscroll-contain p-3 sm:p-5">
          {children}
        </div>

        {footer && (
          <div className="shrink-0 border-t border-zinc-800 bg-zinc-900/95 px-3 py-2.5 backdrop-blur sm:px-5 sm:py-3">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};

interface PressState {
  cardId: string;
  startX: number;
  startY: number;
  timer: number | null;
}

function useCardGridPressHandlers(
  onInspectCard: (card: CardDef) => void,
  resetKey: unknown,
) {
  const pressRef = useRef<PressState | null>(null);
  const longPressTriggeredRef = useRef<string | null>(null);
  const lastTouchTimeRef = useRef<number>(0);

  const clearPress = () => {
    if (pressRef.current?.timer !== null && pressRef.current?.timer !== undefined) {
      window.clearTimeout(pressRef.current.timer);
    }
    pressRef.current = null;
  };

  useEffect(() => clearPress, [resetKey]);

  const startLongPress = (card: CardDef, key: string, clientX: number, clientY: number) => {
    clearPress();
    longPressTriggeredRef.current = null;
    const timer = window.setTimeout(() => {
      pressRef.current = null;
      longPressTriggeredRef.current = key;
      onInspectCard(card);
    }, LONG_PRESS_MS);
    pressRef.current = { cardId: key, startX: clientX, startY: clientY, timer };
  };

  const checkMoveCancel = (clientX: number, clientY: number) => {
    const p = pressRef.current;
    if (!p) return;
    if (Math.hypot(clientX - p.startX, clientY - p.startY) >= MOVE_CANCEL_PX) {
      clearPress();
    }
  };

  const consumeLongPress = (key: string) => {
    if (longPressTriggeredRef.current === key) {
      longPressTriggeredRef.current = null;
      return true;
    }
    return false;
  };

  const makeItemHandlers = (card: CardDef, key: string) => ({
    onTouchStart: (e: React.TouchEvent) => {
      if (e.touches.length !== 1) {
        clearPress();
        return;
      }
      lastTouchTimeRef.current = Date.now();
      startLongPress(card, key, e.touches[0].clientX, e.touches[0].clientY);
    },
    onTouchMove: (e: React.TouchEvent) => {
      if (e.touches.length === 1) {
        checkMoveCancel(e.touches[0].clientX, e.touches[0].clientY);
      }
    },
    onTouchEnd: clearPress,
    onTouchCancel: clearPress,
    onMouseDown: (e: React.MouseEvent) => {
      if (e.button !== 0 || Date.now() - lastTouchTimeRef.current < 500) return;
      startLongPress(card, key, e.clientX, e.clientY);
    },
    onMouseMove: (e: React.MouseEvent) => checkMoveCancel(e.clientX, e.clientY),
    onMouseUp: clearPress,
    onMouseLeave: clearPress,
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault();
      clearPress();
      onInspectCard(card);
    },
  });

  return { consumeLongPress, makeItemHandlers };
}

export const PlayedCardGridOverlay: React.FC<{
  view: PlayerView;
  canAct: boolean;
  onInspectCard: (card: CardDef) => void;
}> = ({ view, canAct, onInspectCard }) => {
  const expandedPlayedGroup = useTabletopUiStore((s) => s.expandedPlayedGroup);
  const setExpandedPlayedGroup = useTabletopUiStore((s) => s.setExpandedPlayedGroup);
  const setPaymentTarget = useTabletopUiStore((s) => s.setPaymentTarget);
  const setActionChoiceCardId = useTabletopUiStore((s) => s.setActionChoiceCardId);
  const setMatChoiceActionCardId = useTabletopUiStore((s) => s.setMatChoiceActionCardId);
  const setConfirmDialog = useTabletopUiStore((s) => s.setConfirmDialog);

  const { consumeLongPress, makeItemHandlers } = useCardGridPressHandlers(
    onInspectCard,
    expandedPlayedGroup,
  );

  if (!expandedPlayedGroup) return null;

  const viewer = view.players.find((p) => p.id === view.viewerId);
  const targetPlayer = view.players.find((p) => p.id === expandedPlayedGroup.playerId);
  if (!targetPlayer) return null;

  const isViewingSelf = viewer?.id === targetPlayer.id;
  const group = getPlayedCardGroups(view, targetPlayer, isViewingSelf).find(
    (g) => g.id === expandedPlayedGroup.groupId,
  );
  if (!group || group.cards.length === 0) return null;

  const handleCardTap = (card: CardDef) => {
    if (consumeLongPress(card.id)) return;

    const usable =
      isViewingSelf &&
      cardHasRepeatableAction(card) &&
      canActivateCardAction(view, card, canAct);

    if (!usable) {
      onInspectCard(card);
      return;
    }

    if (isCardMatChoiceAction(card.id)) {
      setMatChoiceActionCardId(card.id);
      return;
    }
    if (cardActionHasCardChoice(card)) {
      setActionChoiceCardId(card.id);
      return;
    }

    const costInfo = getCardActionCostInfo(card);
    if (costInfo.mcCost > 0) {
      setPaymentTarget({ kind: 'cardAction', cardId: card.id });
    } else {
      setConfirmDialog({ kind: 'cardAction', cardId: card.id });
    }
  };

  const hasUsableActions =
    isViewingSelf &&
    group.cards.some(
      (c) => cardHasRepeatableAction(c) && canActivateCardAction(view, c, canAct),
    );

  return (
    <CardGridModalShell
      testId="played-card-grid-overlay"
      title={`${targetPlayer.name} · ${group.label} (${group.cards.length})`}
      subtitle={
        hasUsableActions
          ? 'Tap an active card to use · Long-press any card to inspect'
          : 'Tap or long-press any card to inspect full scan'
      }
      onClose={() => setExpandedPlayedGroup(null)}
    >
      <CardGrid>
        {group.cards.map((card) => {
          const usable =
            isViewingSelf &&
            cardHasRepeatableAction(card) &&
            canActivateCardAction(view, card, canAct);
          const used =
            cardHasRepeatableAction(card) &&
            targetPlayer.usedActionCardIds.includes(card.id);

          return (
            <div
              key={card.id}
              data-grid-card-id={card.id}
              {...makeItemHandlers(card, card.id)}
            >
              <CardView
                card={card}
                fluid
                size="md"
                resourceCount={targetPlayer.cardResources[card.id] ?? 0}
                actionUsed={used}
                highlightAction={usable}
                playerColor={targetPlayer.color}
                onClick={() => handleCardTap(card)}
              />
            </div>
          );
        })}
      </CardGrid>
    </CardGridModalShell>
  );
};

export const CardSelectPromptOverlay: React.FC<{
  view: PlayerView;
  prompt: Extract<NonNullable<PlayerView['pendingPrompt']>, { kind: 'selectCard' }>;
  onInspectCard: (card: CardDef) => void;
  onCommand: (cmd: PlayerCommand) => void;
}> = ({ view, prompt, onInspectCard, onCommand }) => {
  const [pickedCards, setPickedCards] = useState<string[]>([]);
  const viewer = view.players.find((p) => p.id === view.viewerId);

  useEffect(() => {
    setPickedCards([]);
  }, [prompt.id]);

  const { consumeLongPress, makeItemHandlers } = useCardGridPressHandlers(
    onInspectCard,
    prompt.id,
  );

  if (!viewer) return null;

  const canConfirm =
    pickedCards.length >= prompt.minSelect && pickedCards.length <= prompt.maxSelect;

  const toggleCard = (rawId: string) => {
    if (consumeLongPress(rawId)) return;
    setPickedCards((prev) => {
      if (prev.includes(rawId)) return prev.filter((x) => x !== rawId);
      if (prompt.maxSelect === 1) return [rawId];
      if (prev.length >= prompt.maxSelect) return prev;
      return [...prev, rawId];
    });
  };

  return (
    <CardGridModalShell
      testId="card-select-prompt-overlay"
      title={prompt.title}
      subtitle={`Select ${
        prompt.minSelect === prompt.maxSelect
          ? prompt.minSelect
          : `${prompt.minSelect}–${prompt.maxSelect}`
      }${prompt.buyCost ? ` (${prompt.buyCost} M€ each)` : ''} · Hold card to inspect`}
      footer={
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-zinc-400">
            Selected: {pickedCards.length}/{prompt.maxSelect}
          </span>
          <button
            type="button"
            data-testid="card-select-confirm-btn"
            disabled={!canConfirm}
            onClick={() =>
              onCommand({
                type: 'RESPOND_PROMPT',
                playerId: viewer.id,
                promptId: prompt.id,
                cardIds: pickedCards,
              })
            }
            className="rounded-lg bg-gradient-to-b from-amber-400 to-amber-600 px-5 py-2 font-display text-xs font-black uppercase text-zinc-950 shadow-lg hover:from-amber-300 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Confirm ({pickedCards.length})
          </button>
        </div>
      }
    >
      <CardGrid>
        {prompt.candidateCardIds.map((rawId) => {
          const isOwnedComposite = rawId.includes('::');
          const [ownerId, cardId] = isOwnedComposite ? rawId.split('::') : [null, rawId];
          const card = getCardOrThrow(cardId);
          const owner = ownerId
            ? view.players.find((p) => p.id === ownerId) ?? null
            : viewer;
          const picked = pickedCards.includes(rawId);

          return (
            <div
              key={rawId}
              data-select-card-id={rawId}
              className="relative"
              {...makeItemHandlers(card, rawId)}
            >
              <CardView
                card={card}
                fluid
                size="md"
                selected={picked}
                resourceCount={owner?.cardResources[card.id] ?? 0}
                playerColor={owner?.color ?? 'yellow'}
                onClick={() => toggleCard(rawId)}
              />
              {ownerId && owner && (
                <span className="pointer-events-none absolute left-1.5 top-1.5 z-20 rounded bg-zinc-950/90 px-1.5 py-0.5 text-[10px] font-bold text-amber-200 border border-amber-400/50">
                  {owner.name}
                </span>
              )}
            </div>
          );
        })}
      </CardGrid>
    </CardGridModalShell>
  );
};
