import React, { useState } from 'react';
import { THARSIS_BOARD } from '@maaars/cards';
import {
  buildDefaultPayment,
  evaluateAwardValue,
  evaluateMilestoneValue,
  getNeighbors,
  getNextAwardCost,
  getPaymentCapabilities,
  HexState,
  isCityTileKind,
  PlayerCommand,
  PlayerView,
} from '@maaars/engine';
import { viewToQueryState } from '../utils/viewHelpers';
import { PLAYER_COLOR_HEX } from './ResourceIcons';

const ROW_COUNTS = [5, 6, 7, 8, 9, 8, 7, 6, 5];

function hexPolygonPoints(cx: number, cy: number, radius: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 180) * (60 * i - 30);
    pts.push(`${(cx + radius * Math.cos(angle)).toFixed(1)},${(cy + radius * Math.sin(angle)).toFixed(1)}`);
  }
  return pts.join(' ');
}

function bonusText(bonuses: HexState['bonuses']): string {
  return bonuses
    .map((b) =>
      b === 'steel' ? '⚒' : b === 'titanium' ? '★' : b === 'plants' ? '🌿' : '🃏',
    )
    .join('');
}

export const MarsBoardStage: React.FC<{
  view: PlayerView;
  canAct: boolean;
  onCommand: (cmd: PlayerCommand) => void;
}> = ({ view, canAct, onCommand }) => {
  const [hoveredHex, setHoveredHex] = useState<HexState | null>(null);
  const queryState = viewToQueryState(view);
  const viewer = view.players.find((p) => p.id === view.viewerId);

  const selectSpacePrompt =
    view.pendingPrompt?.kind === 'selectSpace' &&
    view.pendingPrompt.playerId === view.viewerId
      ? view.pendingPrompt
      : null;

  const validSet = new Set(selectSpacePrompt?.validSpaceIds ?? []);
  const r = 17.5;
  const dx = Math.sqrt(3) * r;
  const dy = 1.5 * r;

  const marsHexes = view.spaces.filter((s) => s.spaceType !== 'colony');
  const phobos = view.spaces.find((s) => s.id === 'c02');
  const ganymede = view.spaces.find((s) => s.id === 'c01');

  const ownerColor = (ownerId: string) => {
    if (ownerId === 'neutral') return PLAYER_COLOR_HEX.neutral.bg;
    const p = view.players.find((pl) => pl.id === ownerId);
    return p ? PLAYER_COLOR_HEX[p.color].bg : PLAYER_COLOR_HEX.neutral.bg;
  };

  const renderOrbitNode = (hex: HexState | undefined, x: number, y: number, title: string) => {
    if (!hex) return null;
    const isTarget = validSet.has(hex.id);
    return (
      <g
        key={hex.id}
        onClick={() => {
          if (isTarget && selectSpacePrompt && viewer) {
            onCommand({
              type: 'RESPOND_PROMPT',
              playerId: viewer.id,
              promptId: selectSpacePrompt.id,
              spaceId: hex.id,
            });
          } else {
            setHoveredHex((prev) => (prev?.id === hex.id ? null : hex));
          }
        }}
        onMouseEnter={() => setHoveredHex(hex)}
        onMouseLeave={() => setHoveredHex(null)}
        className="cursor-pointer"
      >
        <circle
          cx={x}
          cy={y}
          r={15}
          fill={hex.tile ? '#475569' : '#1e293b'}
          stroke={isTarget ? '#facc15' : hex.tile ? '#f8fafc' : '#64748b'}
          strokeWidth={isTarget ? 2.5 : 1.3}
        />
        {hex.tile && (
          <>
            <path d={`M ${x - 8} ${y + 3} A 8 8 0 0 1 ${x + 8} ${y + 3} Z`} fill="#e2e8f0" />
            <rect
              x={x + 2}
              y={y + 2}
              width={6}
              height={6}
              fill={ownerColor(hex.tile.ownerId)}
              stroke="#fff"
              strokeWidth={0.8}
            />
          </>
        )}
        <text
          x={x}
          y={y + 23}
          textAnchor="middle"
          fontSize="7.5"
          fontWeight="700"
          fill="#cbd5e1"
        >
          {title}
        </text>
      </g>
    );
  };

  const hoveredAdjOceans = hoveredHex
    ? getNeighbors(queryState, hoveredHex).filter((n) => n.tile?.kind === 'ocean').length
    : 0;

  const milestonesClaimed = view.milestones.filter((m) => m.claimedBy !== null).length;
  const awardCost = getNextAwardCost(queryState);

  return (
    <main className="flex min-h-0 flex-1 flex-col justify-between gap-2 overflow-hidden rounded-xl border border-zinc-800 bg-[radial-gradient(circle_at_50%_42%,#241210_0%,#09090b_85%)] p-2.5">
      {/* Board Header & Live Hover Preview */}
      <div className="flex items-center justify-between gap-2 px-1 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-display text-xs font-extrabold uppercase tracking-wider text-amber-200">
            Tharsis Basin
          </span>
          {selectSpacePrompt && (
            <span className="animate-pulse rounded-full border border-amber-400 bg-amber-500/20 px-2.5 py-0.5 text-[11px] font-bold text-amber-200">
              {selectSpacePrompt.title}
            </span>
          )}
        </div>
        <div className="font-mono text-[11px] text-zinc-300">
          {hoveredHex ? (
            <span>
              {hoveredHex.label ?? `Hex (${hoveredHex.row + 1},${hoveredHex.col + 1})`}
              {hoveredHex.bonuses.length > 0 ? ` · Bonus: ${hoveredHex.bonuses.join('+')}` : ''}
              {hoveredAdjOceans > 0 ? ` · +${hoveredAdjOceans * 2} M€ adj. ocean` : ''}
              {hoveredHex.tile ? ` · Tile: ${hoveredHex.tile.kind}` : ''}
            </span>
          ) : (
            <span className="text-zinc-500">Tap or hover hex for bonuses &amp; adjacency</span>
          )}
        </div>
      </div>

      {/* Shaded Mars Planet SVG */}
      <div className="relative flex min-h-0 flex-1 items-center justify-center">
        <svg viewBox="0 0 380 300" className="h-full max-h-full w-full">
          <defs>
            <radialGradient id="marsSphereGrad" cx="42%" cy="38%" r="60%">
              <stop offset="0%" stopColor="#cf6747" />
              <stop offset="56%" stopColor="#9c3f27" />
              <stop offset="88%" stopColor="#662215" />
              <stop offset="100%" stopColor="#3c1109" />
            </radialGradient>
            <linearGradient id="oceanHexGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#38bdf8" />
              <stop offset="100%" stopColor="#0369a1" />
            </linearGradient>
            <linearGradient id="greenHexGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#4ade80" />
              <stop offset="100%" stopColor="#15803d" />
            </linearGradient>
            <linearGradient id="cityHexGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#e2e8f0" />
              <stop offset="100%" stopColor="#64748b" />
            </linearGradient>
          </defs>

          {/* Off-world colony moons */}
          {renderOrbitNode(phobos, 32, 36, 'PHOBOS')}
          {renderOrbitNode(ganymede, 346, 252, 'GANYMEDE')}

          {/* Planet Body */}
          <circle
            cx={190}
            cy={150}
            r={143}
            fill="url(#marsSphereGrad)"
            stroke="#e07a5f"
            strokeWidth={1.6}
          />
          <ellipse
            cx={165}
            cy={155}
            rx={74}
            ry={16}
            fill="rgba(45,10,5,0.28)"
            transform="rotate(-12 165 155)"
          />

          {/* 61 Tharsis Hexes */}
          {marsHexes.map((hex) => {
            const count = ROW_COUNTS[hex.row];
            const cy = 44 + hex.row * dy;
            const cx = 190 - ((count - 1) * dx) / 2 + hex.col * dx;
            const isTarget = validSet.has(hex.id);

            let fill = 'rgba(255, 236, 220, 0.08)';
            let stroke = 'rgba(255, 224, 200, 0.36)';
            let strokeWidth = 1;
            let dash = '';

            if (hex.spaceType === 'ocean') {
              fill = 'rgba(56, 189, 248, 0.16)';
              stroke = '#38bdf8';
              dash = '3 2';
            }
            if (hex.volcanic && !hex.tile) {
              stroke = '#fb923c';
              strokeWidth = 1.4;
            }
            if (hex.noctis && !hex.tile) {
              fill = 'rgba(251, 191, 36, 0.18)';
              stroke = '#fbbf24';
            }
            if (hex.tile) {
              dash = '';
              if (hex.tile.kind === 'ocean') {
                fill = 'url(#oceanHexGrad)';
                stroke = '#bae6fd';
                strokeWidth = 1.4;
              } else if (hex.tile.kind === 'greenery') {
                fill = 'url(#greenHexGrad)';
                stroke = '#bbf7d0';
                strokeWidth = 1.4;
              } else if (isCityTileKind(hex.tile.kind)) {
                fill = 'url(#cityHexGrad)';
                stroke = '#f8fafc';
                strokeWidth = 1.6;
              } else {
                fill = 'rgba(217, 119, 6, 0.65)';
                stroke = '#fde68a';
                strokeWidth = 1.5;
              }
            }
            if (isTarget) {
              fill = 'rgba(250, 204, 21, 0.32)';
              stroke = '#fde047';
              strokeWidth = 2.4;
              dash = '';
            }

            return (
              <g
                key={hex.id}
                onMouseEnter={() => setHoveredHex(hex)}
                onMouseLeave={() => setHoveredHex(null)}
                onClick={() => {
                  if (isTarget && selectSpacePrompt && viewer) {
                    onCommand({
                      type: 'RESPOND_PROMPT',
                      playerId: viewer.id,
                      promptId: selectSpacePrompt.id,
                      spaceId: hex.id,
                    });
                  } else {
                    setHoveredHex((prev) => (prev?.id === hex.id ? null : hex));
                  }
                }}
                className="cursor-pointer"
              >
                <polygon
                  points={hexPolygonPoints(cx, cy, r - 0.8)}
                  fill={fill}
                  stroke={stroke}
                  strokeWidth={strokeWidth}
                  strokeDasharray={dash}
                />

                {/* City dome */}
                {hex.tile && isCityTileKind(hex.tile.kind) && (
                  <path
                    d={`M ${cx - 7} ${cy + 2} A 7 7 0 0 1 ${cx + 7} ${cy + 2} Z`}
                    fill={hex.tile.kind === 'capital' ? '#facc15' : '#0f172a'}
                    opacity={0.78}
                  />
                )}

                {/* Special tile label */}
                {hex.tile &&
                  hex.tile.kind !== 'ocean' &&
                  hex.tile.kind !== 'greenery' &&
                  !isCityTileKind(hex.tile.kind) && (
                    <text
                      x={cx}
                      y={cy - 2}
                      textAnchor="middle"
                      fontSize="6"
                      fontWeight="800"
                      fill="#fff"
                    >
                      {hex.tile.kind.slice(0, 4).toUpperCase()}
                    </text>
                  )}

                {/* Owner cube */}
                {hex.tile && hex.tile.kind !== 'ocean' && (
                  <rect
                    x={cx + 3}
                    y={cy + 3}
                    width={6.5}
                    height={6.5}
                    rx={1}
                    fill={ownerColor(hex.tile.ownerId)}
                    stroke="#ffffff"
                    strokeWidth={0.9}
                  />
                )}

                {/* Land Claim cube */}
                {!hex.tile && hex.claimedBy && (
                  <polygon
                    points={`${cx},${cy - 6} ${cx + 5},${cy + 4} ${cx - 5},${cy + 4}`}
                    fill={ownerColor(hex.claimedBy)}
                    stroke="#ffffff"
                    strokeWidth={0.9}
                  />
                )}

                {/* Printed bonuses when empty */}
                {!hex.tile && (hex.bonuses.length > 0 || hex.noctis) && (
                  <text
                    x={cx}
                    y={cy + 0.5}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={hex.noctis ? '6' : '7.5'}
                    fontWeight="700"
                    fill="#fef3c7"
                    style={{ pointerEvents: 'none' }}
                  >
                    {hex.noctis ? 'NOCT' : bonusText(hex.bonuses)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Milestones & Awards Plaques */}
      {!view.options.soloMode && (
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950/85 px-2 py-1">
            <span className="mr-1 text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
              Milestones ({milestonesClaimed}/3)
            </span>
            {THARSIS_BOARD.milestones.map((m) => {
              const stateEntry = view.milestones.find((ms) => ms.id === m.id)!;
              const evalMe = viewer
                ? evaluateMilestoneValue(queryState, viewer.id, m.id)
                : null;
              const claimable =
                canAct &&
                view.phase === 'ACTION_PHASE' &&
                !stateEntry.claimedBy &&
                milestonesClaimed < 3 &&
                Boolean(evalMe?.eligible) &&
                viewer !== undefined &&
                getPaymentCapabilities(queryState, viewer.id, { cost: 8 }).maxSpendable >= 8;
              return (
                <button
                  key={m.id}
                  type="button"
                  disabled={!claimable}
                  onClick={() =>
                    viewer &&
                    onCommand({
                      type: 'CLAIM_MILESTONE',
                      playerId: viewer.id,
                      milestoneId: m.id,
                      payment: buildDefaultPayment(queryState, viewer.id, { cost: 8 }),
                    })
                  }
                  title={`${m.description}${evalMe ? ` (Yours: ${evalMe.value}/${evalMe.target})` : ''}`}
                  className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-bold transition sm:px-1.5 sm:py-0.5 sm:text-[10px] ${
                    stateEntry.claimedBy
                      ? 'border-amber-500/50 bg-amber-950/50 text-amber-200'
                      : claimable
                        ? 'border-emerald-400 bg-emerald-900/60 text-emerald-100 hover:bg-emerald-800'
                        : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                  }`}
                >
                  <span>{m.name}</span>
                  {stateEntry.claimedBy && (
                    <span
                      className="h-2 w-2 rounded-[1px] border border-white/70"
                      style={{ backgroundColor: ownerColor(stateEntry.claimedBy) }}
                    />
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950/85 px-2 py-1">
            <span className="mr-1 text-[10px] font-extrabold uppercase tracking-wider text-sky-300">
              Awards ({awardCost ? `${awardCost} M€` : '3/3'})
            </span>
            {THARSIS_BOARD.awards.map((a) => {
              const entry = view.awards.find((aw) => aw.id === a.id)!;
              const leader = [...view.players].sort(
                (p1, p2) =>
                  evaluateAwardValue(queryState, p2.id, a.id) -
                  evaluateAwardValue(queryState, p1.id, a.id),
              )[0];
              const canFund =
                canAct &&
                view.phase === 'ACTION_PHASE' &&
                awardCost !== null &&
                !entry.fundedBy &&
                viewer !== undefined &&
                getPaymentCapabilities(queryState, viewer.id, { cost: awardCost }).maxSpendable >=
                  awardCost;
              return (
                <button
                  key={a.id}
                  type="button"
                  disabled={!canFund}
                  onClick={() =>
                    viewer &&
                    awardCost !== null &&
                    onCommand({
                      type: 'FUND_AWARD',
                      playerId: viewer.id,
                      awardId: a.id,
                      payment: buildDefaultPayment(queryState, viewer.id, { cost: awardCost }),
                    })
                  }
                  title={`${a.description} (Leader: ${leader?.name} · ${leader ? evaluateAwardValue(queryState, leader.id, a.id) : 0})`}
                  className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-bold transition sm:px-1.5 sm:py-0.5 sm:text-[10px] ${
                    entry.fundedBy
                      ? 'border-sky-400/50 bg-sky-950/60 text-sky-100'
                      : canFund
                        ? 'border-zinc-600 bg-zinc-800 text-zinc-200 hover:border-amber-400'
                        : 'border-zinc-800 bg-zinc-900 text-zinc-500'
                  }`}
                >
                  <span>{a.name}</span>
                  {entry.fundedBy && (
                    <span
                      className="h-2 w-2 rounded-[1px] border border-white/70"
                      style={{ backgroundColor: ownerColor(entry.fundedBy) }}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </main>
  );
};
