import React, { useEffect, useRef } from 'react';
import { CardDef } from '@maaars/cards';
import { PlayerView } from '@maaars/engine';
import { X } from 'lucide-react';
import { useTabletopUiStore } from '../store/useTabletopUiStore';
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

export const PlayedCardGridOverlay: React.FC<{
  view: PlayerView;
  canAct: boolean;
  onInspectCard: (card: CardDef) => void;
}> = ({ view, canAct, onInspectCard }) => {
  const expandedPlayedGroup = useTabletopUiStore((s) => s.expandedPlayedGroup);
  const setExpandedPlayedGroup = useTabletopUiStore((s) => s.setExpandedPlayedGroup);
  const setPaymentTarget = useTabletopUiStore((s) => s.setPaymentTarget);
  const setConfirmDialog = useTabletopUiStore((s) => s.setConfirmDialog);

  const pressRef = useRef<PressState | null>(null);
  const longPressTriggeredRef = useRef<string | null>(null);
  const lastTouchTimeRef = useRef<number>(0);

  const clearPress = () => {
    if (pressRef.current?.timer !== null && pressRef.current?.timer !== undefined) {
      window.clearTimeout(pressRef.current.timer);
    }
    pressRef.current = null;
  };

  useEffect(() => clearPress, [expandedPlayedGroup]);

  if (!expandedPlayedGroup) return null;

  const viewer = view.players.find((p) => p.id === view.viewerId);
  const targetPlayer = view.players.find((p) => p.id === expandedPlayedGroup.playerId);
  if (!targetPlayer) return null;

  const isViewingSelf = viewer?.id === targetPlayer.id;
  const group = getPlayedCardGroups(view, targetPlayer, isViewingSelf).find(
    (g) => g.id === expandedPlayedGroup.groupId,
  );
  if (!group || group.cards.length === 0) return null;

  const startLongPress = (card: CardDef, clientX: number, clientY: number) => {
    clearPress();
    longPressTriggeredRef.current = null;
    const timer = window.setTimeout(() => {
      pressRef.current = null;
      longPressTriggeredRef.current = card.id;
      onInspectCard(card);
    }, LONG_PRESS_MS);
    pressRef.current = { cardId: card.id, startX: clientX, startY: clientY, timer };
  };

  const checkMoveCancel = (clientX: number, clientY: number) => {
    const p = pressRef.current;
    if (!p) return;
    if (Math.hypot(clientX - p.startX, clientY - p.startY) >= MOVE_CANCEL_PX) {
      clearPress();
    }
  };

  const handleCardTap = (card: CardDef) => {
    if (longPressTriggeredRef.current === card.id) {
      longPressTriggeredRef.current = null;
      return;
    }

    const usable =
      isViewingSelf &&
      cardHasRepeatableAction(card) &&
      canActivateCardAction(view, card, canAct);

    if (!usable) {
      onInspectCard(card);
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
              onTouchStart={(e) => {
                if (e.touches.length !== 1) {
                  clearPress();
                  return;
                }
                lastTouchTimeRef.current = Date.now();
                startLongPress(card, e.touches[0].clientX, e.touches[0].clientY);
              }}
              onTouchMove={(e) => {
                if (e.touches.length === 1) {
                  checkMoveCancel(e.touches[0].clientX, e.touches[0].clientY);
                }
              }}
              onTouchEnd={clearPress}
              onTouchCancel={clearPress}
              onMouseDown={(e) => {
                if (e.button !== 0 || Date.now() - lastTouchTimeRef.current < 500) return;
                startLongPress(card, e.clientX, e.clientY);
              }}
              onMouseMove={(e) => checkMoveCancel(e.clientX, e.clientY)}
              onMouseUp={clearPress}
              onMouseLeave={clearPress}
              onContextMenu={(e) => {
                e.preventDefault();
                clearPress();
                onInspectCard(card);
              }}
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
