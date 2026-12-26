import React from 'react';
import { Resource, THARSIS_BOARD } from '@maaars/cards';
import { GameState, PlayerState } from '@maaars/engine';
import { ChevronLeft, Minus, Plus } from 'lucide-react';
import { useHoldRepeatAction } from '../hooks/useHoldRepeatAction';
import { HEX_RX, HEX_RY } from '../utils/boardGeometry';
import {
  clearBoard,
  DEV_TILES,
  DevDial,
  DevPick,
  DevTile,
  EditTable,
  fillMat,
  findPlayer,
  getDials,
  putTile,
  turnDial,
} from '../utils/devEdits';
import { DEV_MOMENTS, DEV_TEST_TABLES, DevTableId } from '../utils/devTables';
import { PlayerCube } from './BoardCubes';
import { BoardTile } from './BoardTile';
import { ResourceBadge } from './ResourceIcons';

const RESOURCE_NAMES: Record<Resource, string> = {
  megacredits: 'MegaCredits',
  steel: 'Steel',
  titanium: 'Titanium',
  plants: 'Plants',
  energy: 'Energy',
  heat: 'Heat',
};

const DevButton: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement>> = ({
  className = '',
  ...props
}) => (
  <button
    type="button"
    className={`flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 text-[13px] font-semibold leading-tight text-zinc-100 active:bg-zinc-700 aria-pressed:border-emerald-300 aria-pressed:bg-emerald-300/15 ${className}`}
    {...props}
  />
);

/** Picks whose cubes, tiles and cards get changed, the same as swiping to that player's mat. */
export const DevPlayerSwitch: React.FC<{
  players: PlayerState[];
  playerId: string;
  onSelectPlayer: (id: string) => void;
}> = ({ players, playerId, onSelectPlayer }) => (
  <div className="flex shrink-0">
    {players.map((p) => (
      <button
        key={p.id}
        type="button"
        data-testid={`dev-player-${p.id}`}
        aria-label={p.name}
        aria-pressed={p.id === playerId}
        onClick={() => onSelectPlayer(p.id)}
        className="flex h-9 w-9 items-center justify-center rounded-lg border border-transparent opacity-45 aria-pressed:border-emerald-300 aria-pressed:bg-emerald-300/15 aria-pressed:opacity-100"
      >
        <PlayerCube color={p.color} sizeClass="h-4 w-4" />
      </button>
    ))}
  </div>
);

const DialRow: React.FC<{
  dial: DevDial;
  playerId: string;
  state: GameState;
  onEdit: EditTable;
}> = ({ dial, playerId, state, onEdit }) => {
  const value = dial.read(state);
  const toMax = dial.max !== undefined ? dial.max - value : 10;
  const { getHandlers } = useHoldRepeatAction<number>({
    onStep: (amount) =>
      onEdit((draft) => turnDial(draft, dial, amount), `${playerId}-${dial.id}`),
  });

  return (
    <div className="flex items-center gap-1.5">
      <span className="min-w-0 flex-1 text-[13px] font-semibold text-zinc-300">{dial.label}</span>
      <DevButton
        data-testid={`dev-${dial.id}-less`}
        aria-label={`Less ${dial.label}`}
        disabled={value <= dial.min}
        className="w-11 disabled:opacity-35"
        {...getHandlers(-dial.step)}
      >
        <Minus className="h-4 w-4" />
      </DevButton>
      <output
        aria-label={dial.label}
        className="w-14 text-center text-lg font-bold tabular-nums text-white"
      >
        {value}
        {dial.unit && <span className="text-xs text-zinc-400">{dial.unit}</span>}
      </output>
      <DevButton
        data-testid={`dev-${dial.id}-more`}
        aria-label={`More ${dial.label}`}
        disabled={value === dial.max}
        className="w-11 disabled:opacity-35"
        {...getHandlers(dial.step)}
      >
        <Plus className="h-4 w-4" />
      </DevButton>
      <DevButton
        data-testid={`dev-${dial.id}-jump`}
        disabled={toMax === 0}
        className="w-12 disabled:opacity-35"
        onClick={() =>
          onEdit((draft) => turnDial(draft, dial, toMax), `${playerId}-${dial.id}`)
        }
      >
        {dial.max !== undefined ? 'Max' : '+10'}
      </DevButton>
    </div>
  );
};

const TileTray: React.FC<{
  held: DevTile | null;
  onTakeTile: (tile: DevTile) => void;
}> = ({ held, onTakeTile }) => (
  <div className="grid min-h-0 flex-1 grid-cols-7 grid-rows-2 gap-0.5">
    {DEV_TILES.map(({ kind, label }) => (
      <button
        key={kind}
        type="button"
        data-testid={`dev-tile-${kind}`}
        aria-label={label}
        aria-pressed={held === kind}
        onClick={() => onTakeTile(kind)}
        className="min-h-0 rounded-lg border border-transparent aria-pressed:border-emerald-300 aria-pressed:bg-emerald-300/25"
      >
        <svg viewBox="-61 -71 122 142" className="h-full w-full">
          <BoardTile
            id={kind}
            kind={kind}
            cx={0}
            cy={0}
            rx={HEX_RX}
            ry={HEX_RY}
            imageSource="wsrv"
            idPrefix="tray-"
          />
        </svg>
      </button>
    ))}
  </div>
);

function describeTilePick({ tile, spaceId }: Extract<DevPick, { kind: 'tiles' }>): string {
  if (tile === 'none') return 'Tap a tile on the board to take it off';
  if (tile) return `${DEV_TILES.find((t) => t.kind === tile)?.label}: tap the board to place it`;
  return spaceId ? 'Pick a tile for this space' : 'Pick a tile to place';
}

/**
 * Dev mode's controls, between the table and the strip at the bottom edge. The table stays in
 * view above them and is changed by tapping it.
 */
export const DevDock: React.FC<{
  state: GameState;
  pick: DevPick;
  /** Whose mat is showing. Changes go to this player. */
  playerId: string;
  onPick: (pick: DevPick) => void;
  onEdit: EditTable;
  onOpenTable: (id: DevTableId) => void;
  onSelectPlayer: (id: string) => void;
}> = ({ state, pick, playerId, onPick, onEdit, onOpenTable, onSelectPlayer }) => {
  const playerSwitch = (
    <DevPlayerSwitch players={state.players} playerId={playerId} onSelectPlayer={onSelectPlayer} />
  );

  const page = (title: React.ReactNode, actions: React.ReactNode, body: React.ReactNode) => (
    <>
      <div className="flex h-9 shrink-0 items-center gap-1.5">
        <button
          type="button"
          data-testid="dev-back-btn"
          aria-label="Back to all of dev mode"
          onClick={() => onPick({ kind: 'home' })}
          className="-ml-1.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-zinc-300 active:bg-zinc-800"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <h2 className="flex min-w-0 flex-1 items-center gap-1.5 text-sm font-bold leading-tight text-white">
          {title}
        </h2>
        {actions}
      </div>
      {body}
    </>
  );

  const dials = getDials(pick, playerId).map((dial) => (
    <DialRow key={dial.id} dial={dial} playerId={playerId} state={state} onEdit={onEdit} />
  ));

  /** Puts the tile on the space that waits for one, then keeps it in hand for the next. */
  const takeTile = (tile: DevTile) => {
    if (pick.kind !== 'tiles') return;
    const { spaceId } = pick;
    if (spaceId) onEdit((draft) => putTile(draft, spaceId, tile, playerId));
    onPick({ kind: 'tiles', tile, spaceId: null });
  };

  const renderPage = () => {
    switch (pick.kind) {
      case 'mars':
        return page('Mars', null, dials);
      case 'rating':
        return page('Rating and generation', playerSwitch, dials);
      case 'resource':
        return page(
          <>
            <ResourceBadge resource={pick.resource} size={22} />
            {RESOURCE_NAMES[pick.resource]}
          </>,
          <>
            <DevButton
              data-testid="dev-fill-mat-btn"
              onClick={() => onEdit((draft) => fillMat(findPlayer(draft, playerId)))}
            >
              Fill the mat
            </DevButton>
            {playerSwitch}
          </>,
          dials,
        );
      case 'milestone':
      case 'award': {
        const isMilestone = pick.kind === 'milestone';
        const name = (isMilestone ? THARSIS_BOARD.milestones : THARSIS_BOARD.awards).find(
          (m) => m.id === pick.id,
        )?.name;
        const holderId = isMilestone
          ? state.milestones.find((m) => m.id === pick.id)?.claimedBy
          : state.awards.find((a) => a.id === pick.id)?.fundedBy;
        const setHolder = (id: string | null) =>
          onEdit((draft) => {
            for (const m of draft.milestones) if (isMilestone && m.id === pick.id) m.claimedBy = id;
            for (const a of draft.awards) if (!isMilestone && a.id === pick.id) a.fundedBy = id;
          });
        return page(
          `Who ${isMilestone ? 'claimed' : 'funded'} ${name}?`,
          null,
          <div className="grid grid-cols-3 gap-1.5">
            {state.players.map((p) => (
              <DevButton
                key={p.id}
                data-testid={`dev-holder-${p.id}`}
                aria-pressed={holderId === p.id}
                onClick={() => setHolder(p.id)}
              >
                <PlayerCube color={p.color} sizeClass="h-4 w-4" />
                <span className="truncate">{p.name}</span>
              </DevButton>
            ))}
            <DevButton
              data-testid="dev-holder-nobody"
              aria-pressed={!holderId}
              onClick={() => setHolder(null)}
            >
              Nobody
            </DevButton>
          </div>,
        );
      }
      case 'tiles':
        return page(
          describeTilePick(pick),
          <>
            {pick.tile === 'none' ? (
              <DevButton data-testid="dev-clear-board-btn" onClick={() => onEdit(clearBoard)}>
                Take all off
              </DevButton>
            ) : (
              <DevButton data-testid="dev-tile-none" onClick={() => takeTile('none')}>
                Take off
              </DevButton>
            )}
            {playerSwitch}
          </>,
          <TileTray held={pick.tile} onTakeTile={takeTile} />,
        );
      case 'testTables':
        return page(
          'Tables set up for testing',
          null,
          <div className="grid grid-cols-2 gap-1.5">
            {DEV_TEST_TABLES.map(({ id, label }) => (
              <DevButton key={id} data-testid={`dev-open-${id}`} onClick={() => onOpenTable(id)}>
                {label}
              </DevButton>
            ))}
          </div>,
        );
      default:
        return (
          <>
            <p className="text-[13px] font-semibold leading-tight text-zinc-300">
              Jump to a point in the game, or tap anything outlined on the table to change it.
            </p>
            <div className="flex min-h-0 flex-1 divide-x divide-zinc-700 overflow-hidden rounded-lg border border-zinc-700 bg-zinc-900">
              {DEV_MOMENTS.map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  data-testid={`dev-open-${id}`}
                  onClick={() => onOpenTable(id)}
                  className="flex flex-1 basis-0 items-center justify-center text-[13px] font-semibold leading-tight text-zinc-100 active:bg-zinc-700"
                >
                  <span className="w-min">{label}</span>
                </button>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <DevButton
                data-testid="dev-cards-btn"
                onClick={() => onPick({ kind: 'cards', place: 'hand', type: null })}
              >
                Cards
              </DevButton>
              <DevButton
                data-testid="dev-tiles-btn"
                onClick={() => onPick({ kind: 'tiles', tile: null, spaceId: null })}
              >
                Tiles
              </DevButton>
              <DevButton
                data-testid="dev-test-tables-btn"
                onClick={() => onPick({ kind: 'testTables' })}
              >
                Test tables
              </DevButton>
            </div>
          </>
        );
    }
  };

  return (
    <section
      data-testid="dev-dock"
      aria-label="Dev mode"
      className="h-[172px] w-full shrink-0 border-t border-emerald-300/50 bg-zinc-950 p-2"
    >
      <div className="mx-auto flex h-full max-w-lg flex-col gap-1.5">{renderPage()}</div>
    </section>
  );
};
