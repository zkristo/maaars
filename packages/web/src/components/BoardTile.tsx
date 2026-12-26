import React from 'react';
import { CARDS_BY_ID } from '@maaars/cards';
import { isCityTileKind, PlayerColor } from '@maaars/engine';
import { hexPolygonPoints, TILE_INTRINSICS } from '../utils/boardGeometry';
import {
  buildWsrvAssetUrl,
  buildWsrvCropUrl,
  CARD_CROPPED_TILE_SPECS,
} from '../utils/tabletopAssets';
import { BOARD_PLAYER_CUBE_SIZE, renderPlayerCubeSvg } from './BoardCubes';
import { renderCapitalTileSvg, renderSpecialTileSvg } from './SpecialBoardTiles';

/** Where tile pictures come from; `vector` draws them without any picture. */
export type TileImageSource = 'wsrv' | 'direct' | 'vector';

interface TileArtProps {
  kind: string;
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  imageSource: TileImageSource;
}

const TileImage: React.FC<TileArtProps & { kind: 'ocean' | 'greenery' | 'city' }> = ({
  kind,
  cx,
  cy,
  rx,
  ry,
  imageSource,
}) => {
  if (imageSource === 'vector') return null;
  const spec = TILE_INTRINSICS[kind];
  const targetW = Math.sqrt(3) * rx;
  const targetH = 2 * ry;
  const imgW = targetW * (spec.w / spec.iw);
  const imgH = targetH * (spec.h / spec.ih);
  const imgX = cx - (spec.cx / spec.w) * imgW;
  const imgY = cy - (spec.cy / spec.h) * imgH;
  return (
    <image
      href={imageSource === 'wsrv' ? buildWsrvAssetUrl(spec.url, spec.fetchW, 88) : spec.url}
      x={imgX}
      y={imgY}
      width={imgW}
      height={imgH}
      preserveAspectRatio="none"
    />
  );
};

const CardCroppedTileImage: React.FC<TileArtProps> = ({ kind, cx, cy, rx, ry, imageSource }) => {
  const spec = CARD_CROPPED_TILE_SPECS[kind];
  const card = spec ? CARDS_BY_ID[spec.cardId] : undefined;
  if (!spec || !card || imageSource === 'vector') {
    return null;
  }
  // Slight overscan excludes white card paper while preserving the printed tile bevel inside the clip.
  const overscan = 1.015;
  const targetW = Math.sqrt(3) * rx * overscan;
  const targetH = 2 * ry * overscan;

  if (imageSource === 'wsrv') {
    return (
      <image
        data-tile-art={kind}
        href={buildWsrvCropUrl(card.image.fullUrl, spec.cx, spec.cy, spec.cw, spec.ch, 90)}
        x={cx - targetW / 2}
        y={cy - targetH / 2}
        width={targetW}
        height={targetH}
        preserveAspectRatio="none"
      />
    );
  }

  const imgW = targetW * (spec.srcW / spec.cw);
  const imgH = targetH * (spec.srcH / spec.ch);
  const imgX = cx - ((spec.cx + spec.cw / 2) / spec.srcW) * imgW;
  const imgY = cy - ((spec.cy + spec.ch / 2) / spec.srcH) * imgH;
  return (
    <image
      data-tile-art={kind}
      href={encodeURI(card.image.fullUrl)}
      x={imgX}
      y={imgY}
      width={imgW}
      height={imgH}
      preserveAspectRatio="none"
    />
  );
};

const CustomTileEdge: React.FC<Omit<TileArtProps, 'imageSource'>> = ({ kind, cx, cy, rx, ry }) => {
  const rbx = rx - 4.4;
  const rby = ry - 4.4;
  const verts = Array.from({ length: 6 }, (_, i) => {
    const angle = (Math.PI / 180) * (60 * i - 30);
    return `${(cx + rbx * Math.cos(angle)).toFixed(1)},${(cy + rby * Math.sin(angle)).toFixed(1)}`;
  });
  const isCapital = kind === 'capital';
  return (
    <g data-tile-edge={kind} style={{ pointerEvents: 'none' }}>
      <polygon
        points={hexPolygonPoints(cx, cy, rx - 1.6, ry - 1.6)}
        fill="none"
        stroke={isCapital ? '#3a2414' : '#3a1c08'}
        strokeWidth={5.0}
        strokeLinejoin="round"
      />
      <polyline
        points={`${verts[3]} ${verts[4]} ${verts[5]} ${verts[0]}`}
        fill="none"
        stroke={isCapital ? '#ffffff' : '#e8b26a'}
        strokeOpacity={isCapital ? 0.65 : 0.5}
        strokeWidth={2.0}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <polyline
        points={`${verts[0]} ${verts[1]} ${verts[2]} ${verts[3]}`}
        fill="none"
        stroke={isCapital ? '#2b190d' : '#240f04'}
        strokeOpacity={isCapital ? 0.68 : 0.82}
        strokeWidth={2.4}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <polygon
        points={hexPolygonPoints(cx, cy, rx - 0.8, ry - 0.8)}
        fill="none"
        stroke="#1e0d04"
        strokeWidth={2.2}
        strokeLinejoin="round"
      />
    </g>
  );
};

/** One tile, drawn in the units of the SVG it sits in. */
export const BoardTile: React.FC<
  TileArtProps & {
    /** Tells this tile's clip path apart from the others with the same `idPrefix`. */
    id: string;
    /** Colour of the owner's cube on top. Left out for a tile that nobody has placed yet. */
    color?: PlayerColor | 'neutral';
    /** Also the prefix of the `PlayerCubeGradientDefs` that colour the owner's cube. */
    idPrefix: string;
  }
> = ({ id, kind, color, cx, cy, rx, ry, imageSource, idPrefix }) => {
  const clipId = `${idPrefix}hex-clip-${id}`;
  const points = hexPolygonPoints(cx, cy, rx - 0.8, ry - 0.8);
  const art = { cx, cy, rx, ry, imageSource };
  const ownerCube =
    color &&
    renderPlayerCubeSvg(
      cx,
      cy,
      BOARD_PLAYER_CUBE_SIZE,
      color,
      `${idPrefix}own-${id}`,
      undefined,
      undefined,
      idPrefix,
    );

  return (
    <>
      <defs>
        <clipPath id={clipId}>
          <polygon points={points} />
        </clipPath>
      </defs>

      {kind === 'ocean' ? (
        <g clipPath={`url(#${clipId})`} style={{ pointerEvents: 'none' }}>
          <polygon points={points} fill="#0369a1" />
          <TileImage kind="ocean" {...art} />
        </g>
      ) : kind === 'greenery' ? (
        <g style={{ pointerEvents: 'none' }}>
          <g clipPath={`url(#${clipId})`}>
            <polygon points={points} fill="#15803d" />
            <TileImage kind="greenery" {...art} />
          </g>
          {ownerCube}
        </g>
      ) : isCityTileKind(kind) ? (
        <g style={{ pointerEvents: 'none' }} data-tile-kind={kind}>
          <g clipPath={`url(#${clipId})`}>
            {kind === 'capital' ? (
              <>
                {renderCapitalTileSvg({ cx, cy, rx, ry, points })}
                <CardCroppedTileImage kind="capital" {...art} />
              </>
            ) : (
              <>
                <polygon points={points} fill="#475569" />
                <TileImage kind="city" {...art} />
              </>
            )}
          </g>
          {kind === 'capital' && <CustomTileEdge kind="capital" cx={cx} cy={cy} rx={rx} ry={ry} />}
          {ownerCube}
        </g>
      ) : (
        <g style={{ pointerEvents: 'none' }} data-tile-kind={kind}>
          <g clipPath={`url(#${clipId})`}>
            {renderSpecialTileSvg(kind, { cx, cy, rx, ry, points })}
            <CardCroppedTileImage kind={kind} {...art} />
          </g>
          <CustomTileEdge kind={kind} cx={cx} cy={cy} rx={rx} ry={ry} />
          {ownerCube}
        </g>
      )}
    </>
  );
};
