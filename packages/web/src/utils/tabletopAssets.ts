const DIZED_TM_BASE =
  'https://assets.dized.app/project/27b566b0-b811-4ade-9587-8567db5199e3/en-US/eb51938ff9a3aaa135a6ae051260d1ab';

export const TABLETOP_ASSET_URLS = {
  tharsisBoard: `${DIZED_TM_BASE}/d7de99ae-36e1-44d5-8ccc-99f3240588d2-d41d8cd98f00b204e9800998ecf8427e.jpg`,
  playerBoard: `${DIZED_TM_BASE}/06971703-4677-4936-8910-1be5b2ec5316-d41d8cd98f00b204e9800998ecf8427e.jpg`,
  oceanTile: `${DIZED_TM_BASE}/b7fe0248-548d-41a7-ae27-1bcd44cb15b2-d41d8cd98f00b204e9800998ecf8427e.png`,
  cityTile: `${DIZED_TM_BASE}/71f8508c-cecc-421a-b972-de6308e63659-d41d8cd98f00b204e9800998ecf8427e.png`,
  greeneryTile: `${DIZED_TM_BASE}/91587e4e-ee7c-4710-a433-79649f493bf2-d41d8cd98f00b204e9800998ecf8427e.png`,
  specialTile: `${DIZED_TM_BASE}/0898a89c-adeb-4231-9878-2c306445deca-d41d8cd98f00b204e9800998ecf8427e.png`,
  projectCardBack:
    'https://raw.githubusercontent.com/terraforming-mars/terraforming-mars/main/assets/resources/card.png',
} as const;

export interface CardTileCropSpec {
  cardId: string;
  srcW: 1500;
  srcH: 2100;
  cx: number;
  cy: number;
  cw: number;
  ch: number;
}

/**
 * Calibrated pointy-top hex bounding boxes inside the 1500x2100 official card scans
 * so capital and all 10 special tiles crop directly from their printed card tiles.
 */
export const CARD_CROPPED_TILE_SPECS: Readonly<Record<string, CardTileCropSpec>> = {
  capital: { cardId: 'capital', srcW: 1500, srcH: 2100, cx: 665, cy: 1072, cw: 190, ch: 217 },
  nuclear_zone: { cardId: 'nuclear_zone', srcW: 1500, srcH: 2100, cx: 332, cy: 1369, cw: 192, ch: 222 },
  natural_preserve: { cardId: 'natural_preserve', srcW: 1500, srcH: 2100, cx: 208, cy: 1300, cw: 200, ch: 231 },
  mining_rights: { cardId: 'mining_rights', srcW: 1500, srcH: 2100, cx: 174, cy: 1374, cw: 190, ch: 219 },
  mining_area: { cardId: 'mining_area', srcW: 1500, srcH: 2100, cx: 191, cy: 1324, cw: 190, ch: 219 },
  ecological_zone: { cardId: 'ecological_zone', srcW: 1500, srcH: 2100, cx: 104, cy: 1490, cw: 186, ch: 215 },
  lava_flows: { cardId: 'lava_flows', srcW: 1500, srcH: 2100, cx: 872, cy: 1364, cw: 192, ch: 222 },
  mohole_area: { cardId: 'mohole_area', srcW: 1500, srcH: 2100, cx: 500, cy: 1439, cw: 192, ch: 222 },
  commercial_district: { cardId: 'commercial_district', srcW: 1500, srcH: 2100, cx: 191, cy: 1616, cw: 190, ch: 219 },
  industrial_center: { cardId: 'industrial_center', srcW: 1500, srcH: 2100, cx: 222, cy: 1548, cw: 190, ch: 219 },
  restricted_area: { cardId: 'restricted_area', srcW: 1500, srcH: 2100, cx: 332, cy: 1550, cw: 192, ch: 222 },
};

function encodeWsrvSourceUrl(rawUrl: string): string {
  return encodeURIComponent(rawUrl).replace(/'/g, '%27');
}

/**
 * Build a WebP resized image URL via wsrv.nl for fast mobile loading.
 */
export function buildWsrvAssetUrl(rawUrl: string, width: number, quality = 88): string {
  const encoded = encodeWsrvSourceUrl(rawUrl);
  return `https://wsrv.nl/?url=${encoded}&w=${width}&output=webp&q=${quality}`;
}

/**
 * Build a fast WebP URL for the authentic Terraforming Mars project card back artwork.
 */
export function getProjectCardBackUrl(width = 160, quality = 82): string {
  return buildWsrvAssetUrl(TABLETOP_ASSET_URLS.projectCardBack, width, quality);
}

/**
 * Build a server-side cropped WebP URL via wsrv.nl for extracting tile art from card scans.
 * Note: do NOT pass `w` or `h` alongside `cx/cy/cw/ch` — wsrv.nl resizes before cropping,
 * which invalidates source-pixel crop coordinates. Native tile crops are already ~190x220px.
 */
export function buildWsrvCropUrl(
  rawUrl: string,
  cx: number,
  cy: number,
  cw: number,
  ch: number,
  quality = 90,
): string {
  const encoded = encodeWsrvSourceUrl(rawUrl);
  return `https://wsrv.nl/?url=${encoded}&cx=${cx}&cy=${cy}&cw=${cw}&ch=${ch}&output=webp&q=${quality}`;
}
