import { TABLETOP_ASSET_URLS } from './tabletopAssets';

export const BOARD_W = 1773;
export const BOARD_H = 1500;
export const ROW_COUNTS = [5, 6, 7, 8, 9, 8, 7, 6, 5];

// Calibrated sub-pixel Mars hex geometry for the 1773x1500 original Tharsis board
export const HEX_DX = 117.83;
export const HEX_DY = 102.16;
export const HEX_RX = HEX_DX / Math.sqrt(3);
export const HEX_RY = HEX_DY / 1.5;
export const MARS_CX = 886.4;
export const MARS_CY = 746.34;

export const TILE_INTRINSICS: Record<
  'ocean' | 'greenery' | 'city' | 'special',
  {
    url: string;
    fetchW: number;
    w: number;
    h: number;
    cx: number;
    cy: number;
    iw: number;
    ih: number;
  }
> = {
  ocean: {
    url: TABLETOP_ASSET_URLS.oceanTile,
    fetchW: 260,
    w: 1073,
    h: 1156,
    cx: 528.5,
    cy: 582.0,
    iw: 798,
    ih: 921,
  },
  greenery: {
    url: TABLETOP_ASSET_URLS.greeneryTile,
    fetchW: 200,
    w: 97,
    h: 111,
    cx: 48.5,
    cy: 55.5,
    iw: 95,
    ih: 111,
  },
  city: {
    url: TABLETOP_ASSET_URLS.cityTile,
    fetchW: 220,
    w: 196,
    h: 219,
    cx: 98.0,
    cy: 109.0,
    iw: 180,
    ih: 206,
  },
  special: {
    url: TABLETOP_ASSET_URLS.specialTile,
    fetchW: 240,
    w: 407,
    h: 446,
    cx: 199.0,
    cy: 224.5,
    iw: 375,
    ih: 428,
  },
};

export const STANDARD_PROJECT_SLOTS: Array<{ id: string; y: number }> = [
  { id: 'sell_patents', y: 855 },
  { id: 'power_plant', y: 915 },
  { id: 'asteroid', y: 975 },
  { id: 'aquifer', y: 1033 },
  { id: 'greenery', y: 1091 },
  { id: 'city', y: 1148 },
];

export const STANDARD_PROJECTS_PANEL_RECT = {
  x: 92,
  y: 800,
  w: 300,
  h: 416,
};

export const MILESTONE_SLOTS: Array<{ id: string; x: number }> = [
  { id: 'terraformer', x: 103 },
  { id: 'mayor', x: 258 },
  { id: 'gardener', x: 413 },
  { id: 'builder', x: 568 },
  { id: 'planner', x: 723 },
];
export const MILESTONES_PANEL_RECT = {
  x: 92,
  y: 1272,
  w: 784,
  h: 162,
};
export const MILESTONE_CLAIM_ORDER_X = [247, 291, 335];
export const MILESTONE_CLAIM_ORDER_Y = 1308;
export const MILESTONE_ICON_OFFSET_X = 71.5;
export const MILESTONE_ICON_Y = 1368;

export const AWARD_SLOTS: Array<{ id: string; x: number }> = [
  { id: 'landlord', x: 908 },
  { id: 'banker', x: 1063 },
  { id: 'scientist', x: 1218 },
  { id: 'thermalist', x: 1373 },
  { id: 'miner', x: 1528 },
];
export const AWARDS_PANEL_RECT = {
  x: 898,
  y: 1272,
  w: 786,
  h: 162,
};
export const AWARD_FUND_ORDER_X = [1086, 1131, 1177];
export const AWARD_FUND_ORDER_Y = 1299;
export const AWARD_ICON_OFFSET_X = 73;
export const AWARD_ICON_Y = 1362;

export interface CameraBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const FULL_CAMERA: CameraBox = { x: 0, y: 0, w: BOARD_W, h: BOARD_H };

export function clampCamera(cam: CameraBox): CameraBox {
  const w = Math.min(BOARD_W, Math.max(480, cam.w));
  if (w >= BOARD_W - 6) return FULL_CAMERA;
  const h = w * (BOARD_H / BOARD_W);
  const x = Math.max(0, Math.min(BOARD_W - w, cam.x));
  const y = Math.max(0, Math.min(BOARD_H - h, cam.y));
  return { x, y, w, h };
}

export const STANDARD_PROJECTS_CAMERA: CameraBox = clampCamera({
  x: 55,
  y: 788,
  w: 520,
  h: 520 * (BOARD_H / BOARD_W),
});

export const MILESTONES_CAMERA: CameraBox = clampCamera({
  x: 44,
  y: BOARD_H - 880 * (BOARD_H / BOARD_W),
  w: 880,
  h: 880 * (BOARD_H / BOARD_W),
});

export const AWARDS_CAMERA: CameraBox = clampCamera({
  x: 851,
  y: BOARD_H - 880 * (BOARD_H / BOARD_W),
  w: 880,
  h: 880 * (BOARD_H / BOARD_W),
});

export function getHexCenter(hex: { id: string; row: number; col: number }): {
  cx: number;
  cy: number;
} {
  if (hex.id === 'c02') return { cx: 289.5, cy: 236 };
  if (hex.id === 'c01') return { cx: 257, cy: 619 };
  const cnt = ROW_COUNTS[hex.row] ?? 5;
  return {
    cx: MARS_CX + (hex.col - (cnt - 1) / 2) * HEX_DX,
    cy: MARS_CY + (hex.row - 4) * HEX_DY,
  };
}

export function getHexNeighborhoodCamera(cx: number, cy: number): CameraBox {
  const w = 480;
  const h = w * (BOARD_H / BOARD_W);
  return clampCamera({
    x: cx - w / 2,
    y: cy - h / 2,
    w,
    h,
  });
}

export function hexPolygonPoints(cx: number, cy: number, rx: number, ry = rx): string {
  const pts: string[] = [];
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 180) * (60 * i - 30);
    pts.push(
      `${(cx + rx * Math.cos(angle)).toFixed(1)},${(cy + ry * Math.sin(angle)).toFixed(1)}`,
    );
  }
  return pts.join(' ');
}

export function getTrTrackPos(n: number): { x: number; y: number } {
  const slot = (((n - 1) % 100) + 100) % 100 + 1;
  if (slot === 100) return { x: 40, y: 1466 };
  if (slot === 25) return { x: 40, y: 35 };
  if (slot === 50) return { x: 1732, y: 35 };
  if (slot === 75) return { x: 1732, y: 1466 };
  if (slot <= 24) {
    return { x: 40, y: 1409 - (slot - 1) * (1317 / 23) };
  }
  if (slot <= 49) {
    return { x: 108 + (slot - 26) * (1556 / 23), y: 35 };
  }
  if (slot <= 74) {
    return { x: 1732, y: 92 + (slot - 51) * (1317.5 / 23) };
  }
  return { x: 1664 - (slot - 76) * (1556 / 23), y: 1466 };
}

export function getOxygenMarkerPos(oxygen: number): {
  x: number;
  y: number;
  angleDeg: number;
  rotationDeg: number;
} {
  const angleDeg = -132.8 + oxygen * (85.2 / 14);
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: 886.4 + 597 * Math.cos(rad),
    y: 771.6 + 597 * Math.sin(rad),
    angleDeg,
    rotationDeg: angleDeg + 90,
  };
}

export function getTemperatureMarkerY(temperature: number): number {
  return temperature <= -30
    ? 1130.5
    : 1063.0 - ((temperature + 28) / 2) * 44.18;
}
