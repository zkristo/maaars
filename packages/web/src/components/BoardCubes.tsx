import React from 'react';
import { PlayerColor } from '@maaars/engine';
import { PLAYER_COLOR_HEX } from './ResourceIcons';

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
) {
  const half = size / 2;
  const x = cx - half;
  const y = cy - half;
  const rx = 3;
  const palette = PLAYER_COLOR_HEX[color];
  return (
    <g key={key} style={{ pointerEvents: 'none' }}>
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
