const DIZED_TM_BASE =
  'https://assets.dized.app/project/27b566b0-b811-4ade-9587-8567db5199e3/en-US/eb51938ff9a3aaa135a6ae051260d1ab';

export const TABLETOP_ASSET_URLS = {
  tharsisBoard: `${DIZED_TM_BASE}/d7de99ae-36e1-44d5-8ccc-99f3240588d2-d41d8cd98f00b204e9800998ecf8427e.jpg`,
  playerBoard: `${DIZED_TM_BASE}/06971703-4677-4936-8910-1be5b2ec5316-d41d8cd98f00b204e9800998ecf8427e.jpg`,
  oceanTile: `${DIZED_TM_BASE}/b7fe0248-548d-41a7-ae27-1bcd44cb15b2-d41d8cd98f00b204e9800998ecf8427e.png`,
  cityTile: `${DIZED_TM_BASE}/71f8508c-cecc-421a-b972-de6308e63659-d41d8cd98f00b204e9800998ecf8427e.png`,
  greeneryTile: `${DIZED_TM_BASE}/91587e4e-ee7c-4710-a433-79649f493bf2-d41d8cd98f00b204e9800998ecf8427e.png`,
  specialTile: `${DIZED_TM_BASE}/0898a89c-adeb-4231-9878-2c306445deca-d41d8cd98f00b204e9800998ecf8427e.png`,
} as const;

/**
 * Build a WebP resized image URL via wsrv.nl for fast mobile loading.
 */
export function buildWsrvAssetUrl(rawUrl: string, width: number, quality = 88): string {
  const encoded = encodeURIComponent(rawUrl).replace(/'/g, '%27');
  return `https://wsrv.nl/?url=${encoded}&w=${width}&output=webp&q=${quality}`;
}
