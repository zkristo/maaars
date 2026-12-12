import React from 'react';
import { PlayerColor } from '@maaars/engine';
import { PLAYER_COLOR_HEX } from './ResourceIcons';

export const BOARD_PLAYER_CUBE_SIZE = 38;

const CUBE_ROTATIONS = [-6, 5, -3, 7, -4, 4];

export const RESOURCE_CUBE_STYLES = {
  gold: {
    background:
      'linear-gradient(135deg, rgba(254,243,148,0.98) 0%, rgba(245,194,17,0.96) 48%, rgba(161,72,7,0.98) 100%)',
    borderClass: 'border-yellow-100/95',
    title: '10 Resource Cube (Gold Crystal)',
  },
  silver: {
    background:
      'linear-gradient(135deg, rgba(255,255,255,0.98) 0%, rgba(216,225,235,0.96) 48%, rgba(92,107,128,0.98) 100%)',
    borderClass: 'border-white/95',
    title: '5 Resource Cube (Silver Crystal)',
  },
  copper: {
    background:
      'linear-gradient(135deg, rgba(254,215,170,0.98) 0%, rgba(224,82,12,0.96) 48%, rgba(118,41,14,0.98) 100%)',
    borderClass: 'border-orange-200/95',
    title: '1 Resource Cube (Copper Crystal)',
  },
} as const;

/**
 * Decompose a numeric resource stock into physical Terraforming Mars 10/5/1 cubes.
 */
export function decomposeResourceCubes(amount: number): {
  gold: number;
  silver: number;
  copper: number;
} {
  const safe = Math.max(0, Math.floor(amount));
  const gold = Math.floor(safe / 10);
  const rem = safe % 10;
  const silver = Math.floor(rem / 5);
  const copper = rem % 5;
  return { gold, silver, copper };
}

function getTierSizes(
  sizeScale: 'normal' | 'card' | 'lg',
  compact: boolean,
  totalCubes: number,
): { gold: string; silver: string; copper: string; gap: string } {
  if (sizeScale === 'card') {
    return {
      gold: 'h-[12px] w-[12px]',
      silver: 'h-[10px] w-[10px]',
      copper: 'h-[8px] w-[8px]',
      gap: 'gap-0.5',
    };
  }
  if (sizeScale === 'lg') {
    return {
      gold: 'h-[18px] w-[18px]',
      silver: 'h-[15px] w-[15px]',
      copper: 'h-[12px] w-[12px]',
      gap: 'gap-1',
    };
  }

  const dense = totalCubes > 22;
  const medium = !dense && (totalCubes > 11 || compact);

  if (dense) {
    return {
      gold: 'h-[8px] w-[8px] sm:h-[10px] sm:w-[10px]',
      silver: 'h-[7px] w-[7px] sm:h-[8px] sm:w-[8px]',
      copper: 'h-[6px] w-[6px]',
      gap: 'gap-0.5',
    };
  }
  if (medium) {
    return {
      gold: 'h-[10px] w-[10px] sm:h-[12px] sm:w-[12px]',
      silver: 'h-[8px] w-[8px] sm:h-[10px] sm:w-[10px]',
      copper: 'h-[7px] w-[7px] sm:h-[8px] sm:w-[8px]',
      gap: 'gap-0.5',
    };
  }
  return {
    gold: 'h-[12px] w-[12px] sm:h-[14px] sm:w-[14px]',
    silver: 'h-[10px] w-[10px] sm:h-[12px] sm:w-[12px]',
    copper: 'h-[8px] w-[8px] sm:h-[10px] sm:w-[10px]',
    gap: 'gap-1',
  };
}

export const ResourceCubeCluster: React.FC<{
  amount: number;
  compact?: boolean;
  sizeScale?: 'normal' | 'card' | 'lg';
}> = ({ amount, compact = false, sizeScale = 'normal' }) => {
  const { gold, silver, copper } = decomposeResourceCubes(amount);
  const totalCubes = gold + silver + copper;
  if (amount <= 0) return null;

  const sizes = getTierSizes(sizeScale, compact, totalCubes);
  const tiers: Array<{
    tier: 'gold' | 'silver' | 'copper';
    count: number;
    offset: number;
    cls: string;
  }> = [
    { tier: 'gold', count: gold, offset: 0, cls: sizes.gold },
    { tier: 'silver', count: silver, offset: gold, cls: sizes.silver },
    { tier: 'copper', count: copper, offset: gold + silver, cls: sizes.copper },
  ];

  return (
    <div className={`pointer-events-none flex flex-wrap content-start items-center ${sizes.gap}`}>
      {tiers.map(({ tier, count, offset, cls }) =>
        Array.from({ length: count }).map((_, i) => {
          const styleCfg = RESOURCE_CUBE_STYLES[tier];
          return (
            <span
              key={`${tier}-${i}`}
              data-cube-tier={tier}
              title={styleCfg.title}
              style={{
                transform: `rotate(${CUBE_ROTATIONS[(offset + i) % CUBE_ROTATIONS.length]}deg)`,
                background: styleCfg.background,
              }}
              className={`${cls} ${styleCfg.borderClass} inline-block shrink-0 rounded-[3px] border shadow-[0_2px_5px_rgba(0,0,0,0.8),inset_0_1px_1px_rgba(255,255,255,0.88),inset_-1px_-1px_1px_rgba(0,0,0,0.35)]`}
            />
          );
        }),
      )}
    </div>
  );
};

export const PlayerCube: React.FC<{
  color: PlayerColor | 'neutral';
  sizeClass?: string;
  title?: string;
  testId?: string;
  className?: string;
  style?: React.CSSProperties;
  children?: React.ReactNode;
}> = ({
  color,
  sizeClass = 'h-[10px] w-[10px] sm:h-[12px] sm:w-[12px]',
  title,
  testId,
  className = '',
  style,
  children,
}) => {
  const palette = PLAYER_COLOR_HEX[color];
  return (
    <span
      data-testid={testId}
      title={title}
      style={{
        background: `linear-gradient(135deg, ${palette.light} 0%, ${palette.glass} 48%, ${palette.shadow} 100%)`,
        borderColor: palette.edge,
        ...style,
      }}
      className={`inline-flex shrink-0 items-center justify-center rounded-[3px] border shadow-[0_2px_5px_rgba(0,0,0,0.78),inset_0_1px_1px_rgba(255,255,255,0.85),inset_-1px_-1px_1px_rgba(0,0,0,0.35)] ${sizeClass} ${className}`}
    >
      {children}
    </span>
  );
};

export const PlayerCubeGradientDefs: React.FC = () => (
  <>
    {(Object.keys(PLAYER_COLOR_HEX) as Array<PlayerColor | 'neutral'>).map((clr) => {
      const pal = PLAYER_COLOR_HEX[clr];
      return (
        <linearGradient
          key={clr}
          id={`player-cube-grad-${clr}`}
          x1="0%"
          y1="0%"
          x2="100%"
          y2="100%"
        >
          <stop offset="0%" stopColor={pal.light} />
          <stop offset="48%" stopColor={pal.glass} />
          <stop offset="100%" stopColor={pal.shadow} />
        </linearGradient>
      );
    })}
  </>
);

export function renderPlayerCubeSvg(
  cx: number,
  cy: number,
  size: number,
  color: PlayerColor | 'neutral',
  key: string,
  title?: string,
  testId?: string,
) {
  const half = size / 2;
  const x = cx - half;
  const y = cy - half;
  const rx = 3;
  const palette = PLAYER_COLOR_HEX[color];
  return (
    <g key={key} data-testid={testId} style={{ pointerEvents: 'none' }}>
      {title && <title>{title}</title>}
      <rect
        x={x + 1.5}
        y={y + 2.5}
        width={size}
        height={size}
        rx={rx}
        fill="rgba(0,0,0,0.72)"
      />
      <rect
        x={x}
        y={y}
        width={size}
        height={size}
        rx={rx}
        fill={`url(#player-cube-grad-${color})`}
        stroke={palette.edge}
        strokeWidth={1.1}
      />
      <path
        d={`M ${x + 1.5} ${y + size * 0.55} L ${x + 1.5} ${y + 1.5} L ${x + size * 0.65} ${y + 1.5}`}
        fill="none"
        stroke="rgba(255,255,255,0.75)"
        strokeWidth={0.9}
      />
      <path
        d={`M ${x + size - 1.5} ${y + 3} L ${x + size - 1.5} ${y + size - 1.5} L ${x + 3} ${y + size - 1.5}`}
        fill="none"
        stroke={palette.shadow}
        strokeWidth={1.2}
      />
    </g>
  );
}

export function renderWhiteGlobalCubeSvg(
  cx: number,
  cy: number,
  size: number,
  testId: string,
  title: string,
  rotationDeg?: number,
) {
  const half = size / 2;
  const x = cx - half;
  const y = cy - half;
  return (
    <g
      style={{ pointerEvents: 'none' }}
      data-testid={testId}
      transform={
        rotationDeg !== undefined
          ? `rotate(${rotationDeg.toFixed(2)} ${cx.toFixed(1)} ${cy.toFixed(1)})`
          : undefined
      }
    >
      <title>{title}</title>
      <rect
        x={x + 2}
        y={y + 3}
        width={size}
        height={size}
        rx={5}
        fill="rgba(0,0,0,0.68)"
      />
      <rect
        x={x}
        y={y}
        width={size}
        height={size}
        rx={5}
        fill="rgba(255, 255, 255, 0.72)"
        stroke="#ffffff"
        strokeWidth={1.4}
      />
      <path
        d={`M ${x + size - 2.5} ${y + 3.5} L ${x + size - 2.5} ${y + size - 2.5} L ${x + 3.5} ${y + size - 2.5}`}
        fill="none"
        stroke="rgba(148, 163, 184, 0.75)"
        strokeWidth={1.6}
      />
      <polygon
        points={`${x + 2.5},${y + 2.5} ${x + size - 3.5},${y + 2.5} ${x + 2.5},${y + size * 0.58}`}
        fill="rgba(255, 255, 255, 0.65)"
      />
    </g>
  );
}
