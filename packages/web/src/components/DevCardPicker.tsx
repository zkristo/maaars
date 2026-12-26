import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ALL_CARDS, CardDef, PROJECT_CARDS } from '@maaars/cards';
import { GameState, PlayerColor } from '@maaars/engine';
import { Minus, Plus } from 'lucide-react';
import {
  DevCardPlace,
  DevPick,
  EditTable,
  findPlayer,
  getCardIdsAt,
  toggleCard,
} from '../utils/devEdits';
import { CardGrid, CardGridModalShell, useCardGridPressHandlers } from './CardGridOverlay';
import { CardView } from './CardView';
import { DevPlayerSwitch } from './DevDock';
import { ResourceBadge } from './ResourceIcons';

const CARD_TYPES: Array<{ type: CardDef['type']; label: string; textClass: string }> = [
  { type: 'active', label: 'Blue', textClass: 'text-sky-300' },
  { type: 'automated', label: 'Green', textClass: 'text-emerald-300' },
  { type: 'event', label: 'Red', textClass: 'text-red-300' },
  { type: 'prelude', label: 'Preludes', textClass: 'text-fuchsia-300' },
  { type: 'corporation', label: 'Corporations', textClass: 'text-amber-300' },
];

function matchesSearch(card: CardDef, words: string[]): boolean {
  const text = [card.name, ...card.tags, card.description].join(' ').toLowerCase();
  return words.every((word) => text.includes(word));
}

const PickerCard = React.memo<{
  card: CardDef;
  picked: boolean;
  resourceCount: number;
  actionUsed: boolean;
  playerColor: PlayerColor;
  onToggle: (cardId: string) => void;
  onChangeResources: (cardId: string, amount: number) => void;
  onInspectCard: (card: CardDef) => void;
}>(
  ({
    card,
    picked,
    resourceCount,
    actionUsed,
    playerColor,
    onToggle,
    onChangeResources,
    onInspectCard,
  }) => {
    const { consumeLongPress, makeItemHandlers } = useCardGridPressHandlers(onInspectCard, card.id);
    return (
      <div data-picker-card-id={card.id} data-picked={picked}>
        <div {...makeItemHandlers(card, card.id)}>
          <CardView
            card={card}
            fluid
            size="md"
            selected={picked}
            resourceCount={resourceCount}
            actionUsed={actionUsed}
            playerColor={playerColor}
            onClick={() => {
              if (!consumeLongPress(card.id)) onToggle(card.id);
            }}
          />
        </div>
        {picked && card.resourceType && (
          <div className="mt-1 flex items-center justify-between text-zinc-200">
            <button
              type="button"
              aria-label={`Take a cube off ${card.name}`}
              disabled={resourceCount === 0}
              onClick={() => onChangeResources(card.id, -1)}
              className="flex h-9 w-11 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900 active:bg-zinc-700 disabled:opacity-35"
            >
              <Minus className="h-4 w-4" />
            </button>
            <span className="flex items-center gap-1.5 text-base font-bold tabular-nums">
              {resourceCount}
              <ResourceBadge resource={card.resourceType} size={18} />
            </span>
            <button
              type="button"
              aria-label={`Put a cube on ${card.name}`}
              onClick={() => onChangeResources(card.id, 1)}
              className="flex h-9 w-11 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900 active:bg-zinc-700"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
    );
  },
);

/** Every card in the box: a tap moves it into a player's hand or onto their table, or back out. */
export const DevCardPicker: React.FC<{
  state: GameState;
  pick: Extract<DevPick, { kind: 'cards' }>;
  /** Whose mat is showing. Cards go to this player. */
  playerId: string;
  onPick: (pick: DevPick) => void;
  onEdit: EditTable;
  onSelectPlayer: (id: string) => void;
  onInspectCard: (card: CardDef) => void;
}> = ({ state, pick, playerId, onPick, onEdit, onSelectPlayer, onInspectCard }) => {
  const { place, type } = pick;
  const player = findPlayer(state, playerId);
  const [search, setSearch] = useState('');

  const pickedIds = new Set(getCardIdsAt(player, place));

  // The player's own cards come first, and stay where they are while cards are being tapped
  const cards = useMemo(() => {
    const own = new Set(getCardIdsAt(player, place));
    const all = place === 'hand' ? PROJECT_CARDS : ALL_CARDS;
    return [...all.filter((c) => own.has(c.id)), ...all.filter((c) => !own.has(c.id))];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [place, playerId]);

  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = cards.filter((c) => (!type || c.type === type) && matchesSearch(c, words));

  const onEditRef = useRef(onEdit);
  onEditRef.current = onEdit;
  const handleToggle = useCallback(
    (cardId: string) =>
      onEditRef.current((draft) => toggleCard(draft, playerId, cardId, place)),
    [playerId, place],
  );
  const handleChangeResources = useCallback(
    (cardId: string, amount: number) =>
      onEditRef.current((draft) => {
        const { cardResources } = findPlayer(draft, playerId);
        cardResources[cardId] = Math.max(0, (cardResources[cardId] ?? 0) + amount);
      }, `${playerId}-cubes-${cardId}`),
    [playerId],
  );

  const placeTab = (value: DevCardPlace, label: string) => (
    <button
      type="button"
      data-testid={`dev-cards-${value}`}
      aria-pressed={place === value}
      onClick={() => onPick({ kind: 'cards', place: value, type: null })}
      className="h-9 flex-1 text-[13px] font-semibold text-zinc-300 aria-pressed:bg-emerald-300/20 aria-pressed:text-white"
    >
      {label} ({getCardIdsAt(player, value).length})
    </button>
  );

  return (
    <CardGridModalShell
      testId="dev-card-picker"
      title={`${player.name}'s cards`}
      titleColorClass="text-emerald-300"
      borderAccentClass="border-emerald-500/40"
      maxWidthClass="h-full max-w-4xl"
      rightSlot={
        <DevPlayerSwitch
          players={state.players}
          playerId={playerId}
          onSelectPlayer={onSelectPlayer}
        />
      }
      onClose={() => onPick({ kind: 'home' })}
    >
      <div className="sticky -top-3 z-30 -mx-3 -mt-3 mb-3 space-y-2 border-b border-zinc-800 bg-zinc-900 p-3 sm:-top-5 sm:-mx-5 sm:-mt-5 sm:px-5">
        <div className="flex divide-x divide-zinc-700 overflow-hidden rounded-lg border border-zinc-700">
          {placeTab('hand', 'In hand')}
          {placeTab('table', 'On the table')}
        </div>
        <input
          type="search"
          data-testid="dev-card-search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name, tag or text"
          className="h-10 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-base text-white outline-none focus:border-emerald-300"
        />
        <div className="thin-scroll -mx-3 flex gap-1.5 overflow-x-auto px-3">
          {CARD_TYPES.filter(
            (t) => place === 'table' || (t.type !== 'prelude' && t.type !== 'corporation'),
          ).map((t) => (
            <button
              key={t.type}
              type="button"
              data-testid={`dev-cards-type-${t.type}`}
              aria-pressed={type === t.type}
              onClick={() => onPick({ ...pick, type: type === t.type ? null : t.type })}
              className={`h-9 shrink-0 rounded-lg border border-zinc-700 px-2.5 text-[13px] font-semibold aria-pressed:border-emerald-300 aria-pressed:bg-emerald-300/15 ${t.textClass}`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {place === 'table' && player.usedActionCardIds.length > 0 && (
        <button
          type="button"
          data-testid="dev-ready-actions-btn"
          onClick={() =>
            onEdit((draft) => {
              findPlayer(draft, playerId).usedActionCardIds = [];
            })
          }
          className="mb-3 h-9 w-full rounded-lg border border-zinc-700 text-[13px] font-semibold text-zinc-200 active:bg-zinc-700"
        >
          Make used actions ready again ({player.usedActionCardIds.length})
        </button>
      )}

      {shown.length === 0 ? (
        <p className="py-8 text-center text-sm text-zinc-400">
          No card matches. Try fewer words or another colour.
        </p>
      ) : (
        <CardGrid>
          {shown.map((card) => (
            <PickerCard
              key={card.id}
              card={card}
              picked={pickedIds.has(card.id)}
              resourceCount={player.cardResources[card.id] ?? 0}
              actionUsed={player.usedActionCardIds.includes(card.id)}
              playerColor={player.color}
              onToggle={handleToggle}
              onChangeResources={handleChangeResources}
              onInspectCard={onInspectCard}
            />
          ))}
        </CardGrid>
      )}
    </CardGridModalShell>
  );
};
