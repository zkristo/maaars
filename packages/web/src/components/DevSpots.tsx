import React from 'react';
import { THARSIS_BOARD } from '@maaars/cards';
import { PlayerView } from '@maaars/engine';
import {
  AWARD_SLOTS,
  AWARDS_PANEL_RECT,
  BOARD_H,
  BOARD_W,
  getHexCenter,
  HEX_RX,
  HEX_RY,
  hexPolygonPoints,
  MILESTONE_SLOTS,
  MILESTONES_PANEL_RECT,
} from '../utils/boardGeometry';
import { DevPick } from '../utils/devEdits';

const THERMOMETER_PATH =
  'M 1534 1063 V 259 A 45 45 0 0 1 1624 259 V 1064 A 82 82 0 1 1 1534 1063 Z';

const RATING_TRACK_PATH = `M 0 0 H ${BOARD_W} V ${BOARD_H} H 0 Z M 72 70 V 1434 H 1700 V 70 Z`;

const OXYGEN_PATH = (() => {
  const at = (radius: number, degrees: number) => {
    const rad = (degrees * Math.PI) / 180;
    return `${(886.4 + radius * Math.cos(rad)).toFixed(1)} ${(771.6 + radius * Math.sin(rad)).toFixed(1)}`;
  };
  return [
    `M ${at(566, -138)} L ${at(638, -138)}`,
    `A 638 638 0 0 1 ${at(638, -42)} L ${at(566, -42)}`,
    `A 566 566 0 0 0 ${at(566, -138)} Z`,
  ].join(' ');
})();

/** Outlines something outside the board that dev mode can change. */
export const DevSpotButton: React.FC<{
  spot: string;
  label: string;
  picked: boolean;
  onClick: () => void;
  style?: React.CSSProperties;
  className?: string;
}> = ({ spot, label, picked, onClick, style, className = '' }) => (
  <button
    type="button"
    data-dev-spot={spot}
    aria-label={`Change ${label}`}
    aria-pressed={picked}
    onClick={onClick}
    style={style}
    className={`absolute z-30 rounded-md border ${
      picked ? 'border-2 border-emerald-300 bg-emerald-300/15' : 'border-emerald-300/55'
    } ${className}`}
  />
);

/** Outlines everything on the board that dev mode can change, on top of what the board itself does. */
export const DevBoardSpots: React.FC<{
  view: PlayerView;
  pick: DevPick;
  onTap: (pick: DevPick) => void;
}> = ({ view, pick, onTap }) => {
  const spotProps = (spot: string, label: string, target: DevPick, picked: boolean) => ({
    role: 'button',
    'data-dev-spot': spot,
    'aria-label': `Change ${label}`,
    'aria-pressed': picked,
    onClick: () => onTap(target),
    className: 'cursor-pointer',
    fill: picked ? 'rgba(110, 231, 183, 0.2)' : 'transparent',
    stroke: '#6ee7b7',
    strokeOpacity: picked ? 1 : 0.6,
    strokeWidth: picked ? 2.5 : 1.25,
    strokeLinejoin: 'round' as const,
  });
  const thin = { vectorEffect: 'non-scaling-stroke' } as const;

  // While tiles are being placed only the spaces react, so a near miss can't open something else
  const placingTiles = pick.kind === 'tiles';

  const panelSpots = (
    kind: 'milestone' | 'award',
    slots: Array<{ id: string; x: number }>,
    panel: { y: number; h: number },
    names: Array<{ id: string; name: string }>,
  ) =>
    slots.map(({ id, x }) => (
      <g
        key={id}
        {...spotProps(
          `${kind}-${id}`,
          names.find((n) => n.id === id)?.name ?? id,
          { kind, id },
          pick.kind === kind && pick.id === id,
        )}
      >
        <rect x={x - 5} y={panel.y} width={154} height={panel.h} fill="transparent" stroke="none" />
        <rect x={x} y={1340} width={144} height={84} rx={8} {...thin} />
      </g>
    ));

  return (
    <g data-testid="dev-board-spots">
      <rect x={0} y={0} width={BOARD_W} height={BOARD_H} fill="transparent" />

      {!placingTiles && (
        <>
          <g {...spotProps('rating', 'ratings and generation', { kind: 'rating' }, pick.kind === 'rating')}>
            <path d={RATING_TRACK_PATH} fillRule="evenodd" {...thin} />
          </g>
          <g {...spotProps('mars', 'temperature, oxygen and oceans', { kind: 'mars' }, pick.kind === 'mars')}>
            <path d={THERMOMETER_PATH} {...thin} />
            <path d={OXYGEN_PATH} {...thin} />
            <polygon points={hexPolygonPoints(1414, 198, 80)} {...thin} />
          </g>
          {!view.options.soloMode && (
            <>
              {panelSpots('milestone', MILESTONE_SLOTS, MILESTONES_PANEL_RECT, THARSIS_BOARD.milestones)}
              {panelSpots('award', AWARD_SLOTS, AWARDS_PANEL_RECT, THARSIS_BOARD.awards)}
            </>
          )}
        </>
      )}

      {view.spaces.map((space) => {
        const { cx, cy } = getHexCenter(space);
        const [rx, ry] =
          space.spaceType === 'colony' ? [68, 68] : [HEX_RX - 4, HEX_RY - 4];
        return (
          <g
            key={space.id}
            {...spotProps(
              `space-${space.id}`,
              `space ${space.label ?? space.id}`,
              { kind: 'tiles', tile: null, spaceId: space.id },
              placingTiles && pick.spaceId === space.id,
            )}
          >
            <polygon points={hexPolygonPoints(cx, cy, rx, ry)} {...thin} />
          </g>
        );
      })}
    </g>
  );
};
