import React from 'react';

export interface HexTileRenderArgs {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  points: string;
}

/**
 * White metallic Capital City hex tile artwork — distinct from standard dark-grey
 * cities while remaining a legal city tile for all triggers and scoring.
 */
export function renderCapitalTileSvg({ cx, cy, rx, ry, points }: HexTileRenderArgs): React.ReactNode {
  const s = Math.min(rx, ry) / 50;
  return (
    <g data-tile-visual="capital" style={{ pointerEvents: 'none' }}>
      <polygon points={points} fill="#e2e8f0" stroke="#ffffff" strokeWidth={2.5} />
      <g transform={`translate(${cx}, ${cy}) scale(${s})`}>
        {/* Outer ivory & silver bevel ring */}
        <polygon
          points="0,-42 36.4,-21 36.4,21 0,42 -36.4,21 -36.4,-21"
          fill="#f8fafc"
          stroke="#94a3b8"
          strokeWidth={2.2}
        />
        {/* Radial boulevard spokes */}
        <g stroke="#cbd5e1" strokeWidth={3.5} strokeLinecap="round">
          <line x1="0" y1="-34" x2="0" y2="34" />
          <line x1="-29" y1="-17" x2="29" y2="17" />
          <line x1="-29" y1="17" x2="29" y2="-17" />
        </g>
        {/* Monumental bright-white Capitol structures */}
        <polygon points="-24,-10 -12,-17 -6,-8 -14,2" fill="#cbd5e1" stroke="#64748b" strokeWidth={1.2} />
        <polygon points="10,-16 25,-9 18,4 7,-5" fill="#f1f5f9" stroke="#64748b" strokeWidth={1.2} />
        <polygon points="-16,12 0,24 17,12 9,2 -9,2" fill="#cbd5e1" stroke="#64748b" strokeWidth={1.2} />
        {/* Central white pearl dome with subtle platinum ring */}
        <circle cx="0" cy="0" r="16.5" fill="#ffffff" stroke="#94a3b8" strokeWidth={2} />
        <circle cx="0" cy="0" r="11.5" fill="#f1f5f9" stroke="#cbd5e1" strokeWidth={1.4} />
        <circle cx="-3.5" cy="-3.5" r="4" fill="#ffffff" opacity={0.9} />
      </g>
    </g>
  );
}

/**
 * Distinct clean-room vector artwork for each brown-rimmed Terraforming Mars special
 * tile so non-nuclear tiles never reuse Nuclear Zone's image.
 */
export function renderSpecialTileSvg(
  kind: string,
  { cx, cy, rx, ry, points }: HexTileRenderArgs,
): React.ReactNode {
  const s = Math.min(rx, ry) / 50;
  return (
    <g data-tile-visual={kind} style={{ pointerEvents: 'none' }}>
      <polygon points={points} fill="#7c2d12" stroke="#f59e0b" strokeOpacity={0.55} strokeWidth={2} />
      <g transform={`translate(${cx}, ${cy}) scale(${s})`}>
        {/* Standard brown special-tile frame bezel */}
        <polygon
          points="0,-42 36.4,-21 36.4,21 0,42 -36.4,21 -36.4,-21"
          fill="#9a3412"
          stroke="#d97706"
          strokeOpacity={0.75}
          strokeWidth={2}
        />

        {kind === 'nuclear_zone' && (
          <g>
            <circle cx="0" cy="0" r="28" fill="#451a03" stroke="#facc15" strokeWidth={2.5} />
            <circle cx="0" cy="0" r="23" fill="#facc15" />
            <path d="M 0,-3 L -11,-20 A 22,22 0 0,1 11,-20 Z" fill="#1c1917" />
            <g transform="rotate(120)">
              <path d="M 0,-3 L -11,-20 A 22,22 0 0,1 11,-20 Z" fill="#1c1917" />
            </g>
            <g transform="rotate(240)">
              <path d="M 0,-3 L -11,-20 A 22,22 0 0,1 11,-20 Z" fill="#1c1917" />
            </g>
            <circle cx="0" cy="0" r="4.5" fill="#1c1917" stroke="#facc15" strokeWidth={1.8} />
          </g>
        )}

        {kind === 'natural_preserve' && (
          <g>
            <circle cx="0" cy="0" r="29" fill="#14532d" stroke="#86efac" strokeWidth={2} />
            {/* Stylized mountain ridge + evergreen forest + leaf */}
            <polygon points="-21,14 -8,-12 5,14" fill="#15803d" />
            <polygon points="-3,14 11,-16 23,14" fill="#22c55e" />
            <path d="M 0,-22 C 12,-14 12,2 0,8 C -12,2 -12,-14 0,-22 Z" fill="#bbf7d0" opacity={0.9} />
            <line x1="0" y1="-16" x2="0" y2="12" stroke="#166534" strokeWidth={2} />
          </g>
        )}

        {kind === 'ecological_zone' && (
          <g>
            <circle cx="0" cy="0" r="28" fill="#166534" stroke="#4ade80" strokeWidth={2.2} />
            {/* Botanical leaf & pawprint emblem */}
            <path d="M -18,12 C -16,-14 6,-22 18,-14 C 14,10 -4,18 -18,12 Z" fill="#4ade80" />
            <path d="M -14,10 Q 0,-2 13,-11" fill="none" stroke="#14532d" strokeWidth={2.2} />
            <circle cx="10" cy="11" r="5" fill="#fef08a" />
            <circle cx="4" cy="4" r="2.2" fill="#fef08a" />
            <circle cx="10" cy="2" r="2.2" fill="#fef08a" />
            <circle cx="16" cy="5" r="2.2" fill="#fef08a" />
          </g>
        )}

        {kind === 'mining_rights' && (
          <g>
            <circle cx="0" cy="0" r="28" fill="#451a03" stroke="#d97706" strokeWidth={2} />
            {/* Crossed pickaxe & steel ore facet */}
            <polygon points="-14,18 0,-18 16,18" fill="#475569" stroke="#cbd5e1" strokeWidth={1.6} />
            <line x1="-18" y1="-12" x2="17" y2="16" stroke="#fde68a" strokeWidth={3.2} strokeLinecap="round" />
            <line x1="18" y1="-12" x2="-17" y2="16" stroke="#e2e8f0" strokeWidth={3.2} strokeLinecap="round" />
            <path d="M -21,-6 Q -14,-19 -2,-17" fill="none" stroke="#cbd5e1" strokeWidth={4} strokeLinecap="round" />
            <polygon points="-6,4 2,-5 10,4 2,13" fill="#38bdf8" stroke="#e0f2fe" strokeWidth={1.4} />
          </g>
        )}

        {kind === 'mining_area' && (
          <g>
            <circle cx="0" cy="0" r="28" fill="#292524" stroke="#a8a29e" strokeWidth={2} />
            {/* Open-pit quarry concentric stepped terraces + bright ore */}
            <polygon points="0,-24 22,-11 22,11 0,24 -22,11 -22,-11" fill="#57534e" />
            <polygon points="0,-16 15,-7 15,7 0,16 -15,7 -15,-7" fill="#78716c" />
            <polygon points="0,-8 8,-4 8,4 0,8 -8,4 -8,-4" fill="#1c1917" />
            <rect x="-5" y="-4" width="10" height="8" rx="1.5" fill="#94a3b8" stroke="#e2e8f0" strokeWidth={1.2} />
            <circle cx="14" cy="-12" r="3" fill="#38bdf8" />
          </g>
        )}

        {kind === 'lava_flows' && (
          <g>
            <circle cx="0" cy="0" r="28" fill="#1c1917" stroke="#f97316" strokeWidth={2} />
            {/* Glowing volcanic magma channels */}
            <path
              d="M -20,-14 Q -4,-4 4,-22 M -22,8 Q -2,0 22,-4 M -6,23 Q 4,6 19,17"
              fill="none"
              stroke="#ea580c"
              strokeWidth={7}
              strokeLinecap="round"
            />
            <path
              d="M -20,-14 Q -4,-4 4,-22 M -22,8 Q -2,0 22,-4 M -6,23 Q 4,6 19,17"
              fill="none"
              stroke="#fef08a"
              strokeWidth={2.8}
              strokeLinecap="round"
            />
            <circle cx="-1" cy="1" r="6" fill="#fb923c" />
          </g>
        )}

        {kind === 'mohole_area' && (
          <g>
            <circle cx="0" cy="0" r="29" fill="#0f172a" stroke="#fb923c" strokeWidth={2.2} />
            {/* Concentric planetary borehole down to molten mantle */}
            <circle cx="0" cy="0" r="22" fill="#334155" />
            <circle cx="0" cy="0" r="15" fill="#1e293b" stroke="#64748b" strokeWidth={1.5} />
            <circle cx="0" cy="0" r="9.5" fill="#ea580c" />
            <circle cx="0" cy="0" r="5" fill="#fef08a" />
            <line x1="-22" y1="0" x2="-10" y2="0" stroke="#94a3b8" strokeWidth={2.4} />
            <line x1="10" y1="0" x2="22" y2="0" stroke="#94a3b8" strokeWidth={2.4} />
          </g>
        )}

        {kind === 'commercial_district' && (
          <g>
            <circle cx="0" cy="0" r="28" fill="#1e293b" stroke="#facc15" strokeWidth={2.2} />
            {/* Twin gold/glass skyline towers */}
            <rect x="-17" y="-8" width="11" height="24" rx="1" fill="#475569" stroke="#e2e8f0" strokeWidth={1.2} />
            <rect x="-5" y="-20" width="12" height="36" rx="1" fill="#eab308" stroke="#fef08a" strokeWidth={1.3} />
            <rect x="8" y="-12" width="10" height="28" rx="1" fill="#64748b" stroke="#e2e8f0" strokeWidth={1.2} />
            <line x1="-2" y1="-15" x2="4" y2="-15" stroke="#fef9c3" strokeWidth={1.6} />
            <line x1="-2" y1="-9" x2="4" y2="-9" stroke="#fef9c3" strokeWidth={1.6} />
            <line x1="-2" y1="-3" x2="4" y2="-3" stroke="#fef9c3" strokeWidth={1.6} />
          </g>
        )}

        {kind === 'industrial_center' && (
          <g>
            <circle cx="0" cy="0" r="28" fill="#334155" stroke="#cbd5e1" strokeWidth={2} />
            {/* Factory silhouette + steel cogwheel */}
            <polygon points="-20,16 -20,-4 -9,3 -9,-4 2,3 2,-4 12,3 12,16" fill="#64748b" stroke="#e2e8f0" strokeWidth={1.3} />
            <rect x="14" y="-17" width="5" height="33" fill="#475569" stroke="#cbd5e1" strokeWidth={1.2} />
            <circle cx="-4" cy="4" r="9.5" fill="#1e293b" stroke="#fbbf24" strokeWidth={3} strokeDasharray="4 2.5" />
            <circle cx="-4" cy="4" r="3.5" fill="#fbbf24" />
          </g>
        )}

        {kind === 'restricted_area' && (
          <g>
            <circle cx="0" cy="0" r="28" fill="#450a0a" stroke="#f87171" strokeWidth={2.2} />
            {/* Red science blockade octagon / barred seal */}
            <polygon
              points="-9,-20 9,-20 20,-9 20,9 9,20 -9,20 -20,9 -20,-9"
              fill="#b91c1c"
              stroke="#fecaca"
              strokeWidth={2}
            />
            <rect x="-13" y="-3.5" width="26" height="7" rx="2" fill="#fef2f2" />
          </g>
        )}

        {kind !== 'nuclear_zone' &&
          kind !== 'natural_preserve' &&
          kind !== 'ecological_zone' &&
          kind !== 'mining_rights' &&
          kind !== 'mining_area' &&
          kind !== 'lava_flows' &&
          kind !== 'mohole_area' &&
          kind !== 'commercial_district' &&
          kind !== 'industrial_center' &&
          kind !== 'restricted_area' && (
            <g>
              <circle cx="0" cy="0" r="26" fill="#78350f" stroke="#fbbf24" strokeWidth={2} />
              <polygon
                points="0,-16 4.5,-5 16,-5 7,2 10.5,14 0,7 -10.5,14 -7,2 -16,-5 -4.5,-5"
                fill="#fef3c7"
              />
            </g>
          )}
      </g>
    </g>
  );
}
