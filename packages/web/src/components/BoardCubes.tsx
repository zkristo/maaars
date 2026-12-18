import React, { useId } from 'react';
import { PlayerColor } from '@maaars/engine';
import {
  CARD_LANDSCAPE_CUBE_CQW,
  CARD_PORTRAIT_CUBE_CQW,
  MAT_CUBE_CQW,
  PhysicalCubeCqwScale,
} from '../utils/physicalProportions';
import { PLAYER_COLOR_HEX } from './ResourceIcons';

export const BOARD_PLAYER_CUBE_SIZE = 38;

const CUBE_ROTATIONS = [-6, 5, -3, 7, -4, 4];

export const RESOURCE_CUBE_STYLES = {
  gold: {
    background:
      'linear-gradient(135deg, rgba(254,243,148,0.98) 0%, rgba(245,194,17,0.96) 48%, rgba(161,72,7,0.98) 100%)',
    edge: 'rgba(254, 249, 195, 0.92)',
    title: '10 Resource Cube (Gold Crystal)',
  },
  silver: {
    background:
      'linear-gradient(135deg, rgba(255,255,255,0.98) 0%, rgba(216,225,235,0.96) 48%, rgba(92,107,128,0.98) 100%)',
    edge: 'rgba(255, 255, 255, 0.94)',
    title: '5 Resource Cube (Silver Crystal)',
  },
  copper: {
    background:
      'linear-gradient(135deg, rgba(254,215,170,0.98) 0%, rgba(224,82,12,0.96) 48%, rgba(118,41,14,0.98) 100%)',
    edge: 'rgba(254, 215, 170, 0.92)',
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

type CqwScaleKey = 'mat' | 'cardPortrait' | 'cardLandscape';
type ResourceSizeScale = 'normal' | CqwScaleKey | 'card' | 'lg';

const CQW_SCALE_CONFIG: Record<
  CqwScaleKey,
  { spec: PhysicalCubeCqwScale; denseThreshold: number; denseFactor: number; denseGap: number }
> = {
  mat: { spec: MAT_CUBE_CQW, denseThreshold: 24, denseFactor: 0.78, denseGap: 0.45 },
  cardPortrait: { spec: CARD_PORTRAIT_CUBE_CQW, denseThreshold: 12, denseFactor: 0.8, denseGap: 1.8 },
  cardLandscape: { spec: CARD_LANDSCAPE_CUBE_CQW, denseThreshold: 12, denseFactor: 0.8, denseGap: 1.3 },
};

function formatCqw(val: number): string {
  return `${Number(val.toFixed(2))}cqw`;
}

export function getCqwTierSizes(
  sizeScale: CqwScaleKey,
  compact: boolean,
  totalCubes: number,
): { gold: string; silver: string; copper: string; gap: string } {
  const cfg = CQW_SCALE_CONFIG[sizeScale];
  const dense =
    sizeScale === 'mat' ? totalCubes > cfg.denseThreshold : compact || totalCubes > cfg.denseThreshold;
  const factor = dense ? cfg.denseFactor : 1;
  return {
    gold: formatCqw(cfg.spec.gold * factor),
    silver: formatCqw(cfg.spec.silver * factor),
    copper: formatCqw(cfg.spec.copper * factor),
    gap: `${dense ? cfg.denseGap : cfg.spec.gap}cqw`,
  };
}

function getTierSizes(
  sizeScale: 'normal' | 'card' | 'lg',
  compact: boolean,
  totalCubes: number,
): { gold: string; silver: string; copper: string; gap: string } {
  if (sizeScale === 'card') {
    return {
      gold: 'h-[11px] w-[11px]',
      silver: 'h-[9px] w-[9px]',
      copper: 'h-[7px] w-[7px]',
      gap: 'gap-0.5',
    };
  }
  if (sizeScale === 'lg') {
    return {
      gold: 'h-[17px] w-[17px]',
      silver: 'h-[14px] w-[14px]',
      copper: 'h-[11px] w-[11px]',
      gap: 'gap-1',
    };
  }

  const dense = totalCubes > 22;
  const medium = !dense && (totalCubes > 11 || compact);

  if (dense) {
    return {
      gold: 'h-[7px] w-[7px] sm:h-[9px] sm:w-[9px]',
      silver: 'h-[6px] w-[6px] sm:h-[7px] sm:w-[7px]',
      copper: 'h-[5px] w-[5px]',
      gap: 'gap-0.5',
    };
  }
  if (medium) {
    return {
      gold: 'h-[9px] w-[9px] sm:h-[11px] sm:w-[11px]',
      silver: 'h-[7px] w-[7px] sm:h-[9px] sm:w-[9px]',
      copper: 'h-[6px] w-[6px] sm:h-[7px] sm:w-[7px]',
      gap: 'gap-0.5',
    };
  }
  return {
    gold: 'h-[11px] w-[11px] sm:h-[13px] sm:w-[13px]',
    silver: 'h-[9px] w-[9px] sm:h-[11px] sm:w-[11px]',
    copper: 'h-[7px] w-[7px] sm:h-[9px] sm:w-[9px]',
    gap: 'gap-1',
  };
}

export const ResourceCubeCluster: React.FC<{
  amount: number;
  compact?: boolean;
  sizeScale?: ResourceSizeScale;
}> = ({ amount, compact = false, sizeScale = 'normal' }) => {
  const { gold, silver, copper } = decomposeResourceCubes(amount);
  const totalCubes = gold + silver + copper;
  if (amount <= 0) return null;

  const isCqwScale =
    sizeScale === 'mat' || sizeScale === 'cardPortrait' || sizeScale === 'cardLandscape';
  const cqwSizes = isCqwScale ? getCqwTierSizes(sizeScale, compact, totalCubes) : null;
  const classSizes = cqwSizes ? null : getTierSizes(sizeScale as 'normal' | 'card' | 'lg', compact, totalCubes);

  const tiers: Array<{
    tier: 'gold' | 'silver' | 'copper';
    count: number;
    offset: number;
    cls: string;
    dim: string | undefined;
  }> = [
    { tier: 'gold', count: gold, offset: 0, cls: classSizes?.gold ?? '', dim: cqwSizes?.gold },
    { tier: 'silver', count: silver, offset: gold, cls: classSizes?.silver ?? '', dim: cqwSizes?.silver },
    {
      tier: 'copper',
      count: copper,
      offset: gold + silver,
      cls: classSizes?.copper ?? '',
      dim: cqwSizes?.copper,
    },
  ];

  return (
    <div
      data-cube-scale={sizeScale}
      style={cqwSizes ? { gap: cqwSizes.gap } : undefined}
      className={`pointer-events-none flex flex-wrap content-start items-center ${classSizes?.gap ?? ''}`}
    >
      {tiers.map(({ tier, count, offset, cls, dim }) =>
        Array.from({ length: count }).map((_, i) => {
          const styleCfg = RESOURCE_CUBE_STYLES[tier];
          return (
            <span
              key={`${tier}-${i}`}
              data-cube-tier={tier}
              title={styleCfg.title}
              style={{
                ...(dim ? { width: dim, height: dim } : undefined),
                transform: `rotate(${CUBE_ROTATIONS[(offset + i) % CUBE_ROTATIONS.length]}deg)`,
                background: styleCfg.background,
                boxShadow: `inset 0 0 0 0.5px ${styleCfg.edge}, inset 0 0.75px 0.75px rgba(255,255,255,0.72), inset -0.75px -0.75px 0.75px rgba(0,0,0,0.32), 0 1.5px 3.5px rgba(0,0,0,0.72)`,
              }}
              className={`${cls} inline-block shrink-0 rounded-[2px]`}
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
  sizeClass = 'h-[9px] w-[9px] sm:h-[11px] sm:w-[11px]',
  title,
  testId,
  className = '',
  style,
  children,
}) => {
  const gradId = useId();
  const palette = PLAYER_COLOR_HEX[color];
  return (
    <span
      data-testid={testId}
      title={title}
      style={style}
      className={`inline-flex shrink-0 items-center justify-center ${sizeClass} ${className}`}
    >
      <svg viewBox="0 0 40 40" className="block h-full w-full overflow-visible">
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={palette.light} />
            <stop offset="48%" stopColor={palette.glass} />
            <stop offset="100%" stopColor={palette.shadow} />
          </linearGradient>
        </defs>
        <rect x={2.2} y={3.0} width={38} height={38} rx={3.8} fill="rgba(0,0,0,0.72)" />
        <rect
          x={1}
          y={1}
          width={38}
          height={38}
          rx={3.8}
          fill={`url(#${gradId})`}
          stroke={palette.edge}
          strokeWidth={1.52}
        />
        <path
          d="M 2.52 21.9 L 2.52 2.52 L 25.7 2.52"
          fill="none"
          stroke="rgba(255,255,255,0.75)"
          strokeWidth={0.95}
        />
        <path
          d="M 37.48 4.04 L 37.48 37.48 L 4.04 37.48"
          fill="none"
          stroke={palette.shadow}
          strokeWidth={1.14}
        />
      </svg>
      {children}
    </span>
  );
};

export const PlayerCubeGradientDefs: React.FC<{ idPrefix?: string }> = ({ idPrefix = '' }) => (
  <>
    {(Object.keys(PLAYER_COLOR_HEX) as Array<PlayerColor | 'neutral'>).map((clr) => {
      const pal = PLAYER_COLOR_HEX[clr];
      return (
        <linearGradient
          key={clr}
          id={`${idPrefix}player-cube-grad-${clr}`}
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
  idPrefix = '',
) {
  const half = size / 2;
  const x = cx - half;
  const y = cy - half;
  const rx = size * 0.1;
  const strokeWidth = Math.max(1.2, size * 0.04);
  const shadowDx = Math.max(1.2, size * 0.032);
  const shadowDy = Math.max(2, size * 0.053);
  const hiInset = size * 0.04;
  const shadeInset = size * 0.08;
  const palette = PLAYER_COLOR_HEX[color];
  return (
    <g key={key} data-testid={testId} style={{ pointerEvents: 'none' }}>
      {title && <title>{title}</title>}
      <rect
        x={x + shadowDx}
        y={y + shadowDy}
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
        fill={`url(#${idPrefix}player-cube-grad-${color})`}
        stroke={palette.edge}
        strokeWidth={strokeWidth}
      />
      <path
        d={`M ${x + hiInset} ${y + size * 0.55} L ${x + hiInset} ${y + hiInset} L ${x + size * 0.65} ${y + hiInset}`}
        fill="none"
        stroke="rgba(255,255,255,0.75)"
        strokeWidth={Math.max(0.8, size * 0.025)}
      />
      <path
        d={`M ${x + size - hiInset} ${y + shadeInset} L ${x + size - hiInset} ${y + size - hiInset} L ${x + shadeInset} ${y + size - hiInset}`}
        fill="none"
        stroke={palette.shadow}
        strokeWidth={Math.max(0.9, size * 0.03)}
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
