import React, { useState } from 'react';
import { Resource } from '@maaars/cards';
import {
  getGreeneryPlantCost,
  getValidSpaces,
  PaymentCapabilities,
  PaymentSpec,
  PlayerColor,
  PlayerCommand,
  PlayerView,
} from '@maaars/engine';
import { useHoldRepeatAction } from '../hooks/useHoldRepeatAction';
import { DevSession } from '../utils/devEdits';
import { PaymentWellKey } from '../utils/paymentHelpers';
import { MAT_PROD_CUBE_PX } from '../utils/physicalProportions';
import { buildWsrvAssetUrl, TABLETOP_ASSET_URLS } from '../utils/tabletopAssets';
import { viewToQueryState } from '../utils/viewHelpers';
import {
  decomposeResourceCubes,
  PlayerCube,
  ResourceCubeCluster,
} from './BoardCubes';
import { DevSpotButton } from './DevSpots';
import { ResourceBadge } from './ResourceIcons';

export { decomposeResourceCubes };

export interface PlayerMatPaymentSession {
  cost: number;
  paidTotal: number;
  payment: PaymentSpec;
  caps: PaymentCapabilities;
  maxAmounts: Record<PaymentWellKey, number>;
  onAddOneCube: (well: PaymentWellKey) => boolean;
}

export interface PlayerMatChoiceSession {
  mode: 'stockWell' | 'productionTrack';
  eligibleResources: Resource[];
  onPickResource: (resource: Resource) => void;
}

const PLAYER_BOARD_W = 2062;
const PLAYER_BOARD_H = 1500;
const PROD_CUBE_SIZE = MAT_PROD_CUBE_PX;

const PROD_TRACK_RECTS: Record<Resource, { x: number; y: number; w: number; h: number }> = {
  megacredits: { x: 318, y: 528, w: 492, h: 258 },
  steel: { x: 890, y: 530, w: 488, h: 175 },
  titanium: { x: 1452, y: 530, w: 488, h: 175 },
  plants: { x: 148, y: 855, w: 490, h: 175 },
  energy: { x: 792, y: 855, w: 490, h: 175 },
  heat: { x: 1412, y: 855, w: 490, h: 175 },
};

const COMPARTMENT_ORDER: Array<{ key: Resource; label: string }> = [
  { key: 'megacredits', label: 'M€' },
  { key: 'steel', label: 'Steel' },
  { key: 'titanium', label: 'Titanium' },
  { key: 'plants', label: 'Plants' },
  { key: 'energy', label: 'Energy' },
  { key: 'heat', label: 'Heat' },
];

/** The whole printed box of a resource: its cubes and its production track. */
const COMPARTMENT_RECTS: Record<Resource, { x: number; y: number; w: number; h: number }> = {
  megacredits: { x: 74, y: 74, w: 784, h: 724 },
  steel: { x: 876, y: 74, w: 548, h: 652 },
  titanium: { x: 1444, y: 74, w: 542, h: 652 },
  plants: { x: 74, y: 836, w: 664, h: 586 },
  energy: { x: 762, y: 836, w: 574, h: 586 },
  heat: { x: 1352, y: 836, w: 634, h: 586 },
};

const WELL_RECTS: Record<Resource, { x: number; y: number; w: number; h: number }> = {
  megacredits: { x: 75, y: 75, w: 780, h: 420 },
  steel: { x: 880, y: 75, w: 535, h: 420 },
  titanium: { x: 1445, y: 75, w: 540, h: 420 },
  plants: { x: 75, y: 1075, w: 655, h: 340 },
  energy: { x: 762, y: 1075, w: 568, h: 340 },
  heat: { x: 1360, y: 1075, w: 625, h: 340 },
};

function getProdSlotCenter(resource: Resource, slot: number): { cx: number; cy: number } {
  switch (resource) {
    case 'megacredits':
      if (slot <= -1) return { cx: 443.5 + (slot + 5) * 79.25, cy: 573.5 };
      if (slot <= 5) return { cx: 364.0 + slot * 79.3, cy: 656.5 };
      return { cx: 443.0 + (slot - 6) * 79.5, cy: 739.5 };
    case 'steel':
      return slot <= 5
        ? { cx: 935.0 + slot * 79.4, cy: 575.5 }
        : { cx: 1014.5 + (slot - 6) * 79.6, cy: 658.5 };
    case 'titanium':
      return slot <= 5
        ? { cx: 1498.0 + slot * 79.3, cy: 575.5 }
        : { cx: 1577.0 + (slot - 6) * 79.6, cy: 658.5 };
    case 'plants':
      return slot <= 5
        ? { cx: 195.0 + slot * 79.2, cy: 900.5 }
        : { cx: 274.0 + (slot - 6) * 79.5, cy: 983.5 };
    case 'energy':
      return slot <= 5
        ? { cx: 840.0 + slot * 79.4, cy: 900.5 }
        : { cx: 920.0 + (slot - 6) * 79.5, cy: 983.5 };
    case 'heat':
      return slot <= 5
        ? { cx: 1458.5 + slot * 79.3, cy: 900.5 }
        : { cx: 1538.0 + (slot - 6) * 79.5, cy: 983.5 };
  }
}

const DevResourceSpot: React.FC<{
  resource: Resource;
  label: string;
  session: DevSession;
  style: React.CSSProperties;
}> = ({ resource, label, session: { pick, onTap }, style }) => (
  <DevSpotButton
    spot={resource}
    label={label}
    picked={pick.kind === 'resource' && pick.resource === resource}
    onClick={() => onTap({ kind: 'resource', resource })}
    style={style}
  />
);

const FallbackMetalPlayerBoard: React.FC<{
  view: PlayerView;
  inspectedId: string;
  playerColor: PlayerColor;
  canConvertPlants: boolean;
  canConvertHeat: boolean;
  compact: boolean;
  paymentSession?: PlayerMatPaymentSession | null;
  matChoiceSession?: PlayerMatChoiceSession | null;
  isConversionSuppressed?: () => boolean;
  onRequestConversion: (kind: 'plants' | 'heat') => void;
  devSession: DevSession | null;
}> = ({
  view,
  inspectedId,
  playerColor,
  canConvertPlants,
  canConvertHeat,
  compact,
  paymentSession,
  matChoiceSession,
  isConversionSuppressed,
  onRequestConversion,
  devSession,
}) => {
  const inspected = view.players.find((p) => p.id === inspectedId) ?? view.players[0];
  const { getHandlers: getWellHoldHandlers } = useHoldRepeatAction<PaymentWellKey>({
    onStep: (well) => paymentSession?.onAddOneCube(well) ?? false,
    resetKey: Boolean(paymentSession),
  });

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {COMPARTMENT_ORDER.map(({ key, label }) => {
          const stock = inspected.stock[key];
          const prod = inspected.production[key];
          const isEnergy = key === 'energy';
          const isPayWell =
            key === 'megacredits' ||
            key === 'steel' ||
            key === 'titanium' ||
            key === 'heat';
          const allocated =
            paymentSession && isPayWell ? paymentSession.payment[key] : 0;
          const maxAvail =
            paymentSession && isPayWell ? paymentSession.maxAmounts[key] : 0;
          const remainingNeed = paymentSession
            ? Math.max(0, paymentSession.cost - paymentSession.paidTotal)
            : 0;
          const remainingStock = Math.max(0, maxAvail - allocated);
          const payEligible = Boolean(paymentSession && isPayWell && maxAvail > 0);
          const displayStock = Math.max(0, stock - allocated);

          const slots =
            key === 'megacredits' && prod < 0
              ? [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5]
              : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
          const onesSlot = prod < 0 ? prod : prod <= 10 ? prod : prod % 10;
          const tensBonus = prod > 10 ? Math.floor(prod / 10) * 10 : 0;

          return (
            <div
              key={key}
              className={`relative flex flex-col gap-1.5 rounded-lg border border-zinc-700/70 bg-zinc-900/65 p-1.5 shadow-inner ${
                isEnergy ? 'z-10' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <div className="flex min-w-0 items-center gap-1.5">
                  <ResourceBadge resource={key} size={20} />
                  <span className="truncate font-display text-[11px] font-extrabold uppercase tracking-wide text-zinc-200">
                    {label}
                  </span>
                </div>
                {key === 'megacredits' && (
                  <span className="text-[10px] font-mono text-zinc-400">min -5</span>
                )}
              </div>

              <div
                data-testid={`prod-track-${key}`}
                className="tm-prod-box relative flex items-center justify-between gap-1 rounded px-1 py-0.5"
              >
                <div className="grid min-w-0 flex-1 grid-cols-11 items-center gap-[1px]">
                  {slots.map((n) => (
                    <div key={n} className="flex items-center justify-center">
                      {n === onesSlot ? (
                        <PlayerCube
                          color={playerColor}
                          testId={`prod-marker-${key}`}
                          sizeClass="h-[9px] w-[9px] sm:h-[11px] sm:w-[11px]"
                        >
                          <span className="sr-only">{n}</span>
                        </PlayerCube>
                      ) : tensBonus > 0 && n === 10 ? (
                        <PlayerCube
                          color={playerColor}
                          sizeClass="h-[9px] w-[9px] sm:h-[11px] sm:w-[11px]"
                        >
                          <span className="sr-only">+{tensBonus}</span>
                        </PlayerCube>
                      ) : (
                        <span className="font-mono text-[8px] text-amber-100/55">{n}</span>
                      )}
                    </div>
                  ))}
                </div>
                {(paymentSession || matChoiceSession?.mode === 'stockWell') && (
                  <div className="pointer-events-none absolute inset-0 z-10 rounded bg-black/65" />
                )}
                {matChoiceSession?.mode === 'productionTrack' &&
                  (matChoiceSession.eligibleResources.includes(key) ? (
                    <button
                      type="button"
                      data-testid={`mat-choice-prod-${key}`}
                      aria-label={`Increase ${label} production`}
                      onClick={() => matChoiceSession.onPickResource(key)}
                      className="absolute inset-0 z-20 cursor-pointer rounded bg-transparent transition hover:bg-white/5 active:bg-white/10"
                    />
                  ) : (
                    <div
                      data-testid={`mat-choice-prod-dim-${key}`}
                      className="pointer-events-none absolute inset-0 z-10 rounded bg-black/68"
                    />
                  ))}
              </div>

              <div
                data-testid={`cube-well-${key}`}
                className={`tm-cube-well relative flex items-start justify-start overflow-hidden rounded-md border border-zinc-800/90 px-2 py-1 ${
                  compact ? 'min-h-[42px]' : 'min-h-[54px]'
                }`}
              >
                <ResourceCubeCluster amount={displayStock} compact={compact} sizeScale="mat" />

                {paymentSession ? (
                  payEligible && isPayWell ? (
                    <button
                      type="button"
                      data-testid={`payment-well-${key}`}
                      aria-label={`Pay 1 ${label}`}
                      {...getWellHoldHandlers(key)}
                      className={`absolute inset-0 z-10 h-full w-full cursor-pointer rounded-md transition ${
                        remainingStock > 0 && remainingNeed > 0
                          ? 'bg-transparent hover:bg-white/5 active:bg-white/10'
                          : 'bg-black/65'
                      }`}
                    />
                  ) : (
                    <div
                      data-testid={`payment-well-dim-${key}`}
                      className="pointer-events-none absolute inset-0 z-10 rounded-md bg-black/68"
                    />
                  )
                ) : matChoiceSession ? (
                  matChoiceSession.mode === 'stockWell' &&
                  matChoiceSession.eligibleResources.includes(key) ? (
                    <button
                      type="button"
                      data-testid={`mat-choice-well-${key}`}
                      aria-label={`Choose ${label} well`}
                      onClick={() => matChoiceSession.onPickResource(key)}
                      className="absolute inset-0 z-20 h-full w-full cursor-pointer rounded-md bg-transparent transition hover:bg-white/5 active:bg-white/10"
                    />
                  ) : (
                    <div className="pointer-events-none absolute inset-0 z-10 rounded-md bg-black/68" />
                  )
                ) : (
                  <>
                    {key === 'plants' && (
                      <button
                        type="button"
                        data-testid="mat-convert-plants"
                        aria-label="Convert Plants to Greenery"
                        onClick={() => {
                          if (canConvertPlants && !isConversionSuppressed?.()) {
                            onRequestConversion('plants');
                          }
                        }}
                        className={`absolute inset-0 bg-transparent ${
                          canConvertPlants ? 'cursor-pointer' : 'cursor-default'
                        }`}
                      />
                    )}
                    {key === 'heat' && (
                      <button
                        type="button"
                        data-testid="mat-convert-heat"
                        aria-label="Convert 8 Heat to raise Temperature"
                        onClick={() => {
                          if (canConvertHeat && !isConversionSuppressed?.()) {
                            onRequestConversion('heat');
                          }
                        }}
                        className={`absolute inset-0 bg-transparent ${
                          canConvertHeat ? 'cursor-pointer' : 'cursor-default'
                        }`}
                      />
                    )}
                  </>
                )}
              </div>

              {isEnergy && (
                <div
                  data-testid="energy-to-heat-arrow"
                  className="pointer-events-none absolute -right-3 top-1/2 z-20 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full border border-amber-200/80 bg-gradient-to-r from-purple-700 via-red-600 to-orange-500 text-[10px] font-black text-white"
                >
                  →
                </div>
              )}
              {devSession && (
                <DevResourceSpot
                  resource={key}
                  label={label}
                  session={devSession}
                  style={{ inset: 0 }}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const PlayerBoardMat: React.FC<{
  view: PlayerView;
  inspectedPlayerId: string;
  canAct?: boolean;
  compact?: boolean;
  paymentSession?: PlayerMatPaymentSession | null;
  matChoiceSession?: PlayerMatChoiceSession | null;
  isConversionSuppressed?: () => boolean;
  devSession?: DevSession | null;
  onCommand?: (cmd: PlayerCommand) => void;
}> = ({
  view,
  inspectedPlayerId,
  canAct = false,
  compact = false,
  paymentSession = null,
  matChoiceSession = null,
  isConversionSuppressed,
  devSession = null,
  onCommand,
}) => {
  const [bgStage, setBgStage] = useState<'wsrv' | 'direct' | 'metal'>('wsrv');

  const { getHandlers: getWellHoldHandlers } = useHoldRepeatAction<PaymentWellKey>({
    onStep: (well) => paymentSession?.onAddOneCube(well) ?? false,
    resetKey: Boolean(paymentSession),
  });

  const queryState = viewToQueryState(view);
  const viewer = view.players.find((p) => p.id === view.viewerId);
  const inspected =
    view.players.find((p) => p.id === inspectedPlayerId) ?? viewer ?? view.players[0];

  const plantCost = getGreeneryPlantCost(queryState, inspected.id);
  const isViewingSelf = viewer?.id === inspected.id;

  const canConvertPlants = Boolean(
    !paymentSession &&
      !matChoiceSession &&
      isViewingSelf &&
      canAct &&
      !view.pendingPrompt &&
      view.phase === 'ACTION_PHASE' &&
      inspected.stock.plants >= plantCost &&
      getValidSpaces(queryState, inspected.id, 'greenery', 'greenery').length > 0 &&
      onCommand,
  );

  const canConvertHeat = Boolean(
    !paymentSession &&
      !matChoiceSession &&
      isViewingSelf &&
      canAct &&
      !view.pendingPrompt &&
      view.phase === 'ACTION_PHASE' &&
      inspected.stock.heat >= 8 &&
      view.globals.temperature < 8 &&
      onCommand,
  );

  const playerBoardUrl =
    bgStage === 'wsrv'
      ? buildWsrvAssetUrl(TABLETOP_ASSET_URLS.playerBoard, 1400, 88)
      : TABLETOP_ASSET_URLS.playerBoard;

  return (
    <section
      data-testid="player-board-mat"
      className="w-full"
    >
      {bgStage === 'metal' ? (
        <FallbackMetalPlayerBoard
          view={view}
          inspectedId={inspected.id}
          playerColor={inspected.color}
          canConvertPlants={canConvertPlants}
          canConvertHeat={canConvertHeat}
          compact={compact}
          paymentSession={paymentSession}
          matChoiceSession={matChoiceSession}
          isConversionSuppressed={isConversionSuppressed}
          onRequestConversion={(kind) =>
            onCommand?.({
              type: kind === 'heat' ? 'CONVERT_HEAT' : 'CONVERT_PLANTS',
              playerId: inspected.id,
            })
          }
          devSession={devSession}
        />
      ) : (
        <div
          style={{ containerType: 'inline-size' }}
          className="relative aspect-[2062/1500] w-full overflow-hidden"
        >
          <img
            src={playerBoardUrl}
            alt="Original Terraforming Mars Player Board"
            onError={() => setBgStage((s) => (s === 'wsrv' ? 'direct' : 'metal'))}
            className="block h-full w-full select-none object-cover"
          />

          {/* Darken non-payable middle production tracks while paying or picking stock wells */}
          {(paymentSession || matChoiceSession?.mode === 'stockWell') && (
            <div
              data-testid="payment-mat-prod-scrim"
              style={{ left: '0%', top: '34%', width: '100%', height: '37%' }}
              className="pointer-events-none absolute z-10 bg-black/65"
            />
          )}

          {/* 6 Physical Resource Cube Wells */}
          {COMPARTMENT_ORDER.map(({ key, label }) => {
            const rect = WELL_RECTS[key];
            const stock = inspected.stock[key];
            const isPayWell =
              key === 'megacredits' ||
              key === 'steel' ||
              key === 'titanium' ||
              key === 'heat';
            const allocated =
              paymentSession && isPayWell ? paymentSession.payment[key] : 0;
            const maxAvail =
              paymentSession && isPayWell ? paymentSession.maxAmounts[key] : 0;
            const remainingNeed = paymentSession
              ? Math.max(0, paymentSession.cost - paymentSession.paidTotal)
              : 0;
            const remainingStock = Math.max(0, maxAvail - allocated);
            const payEligible = Boolean(paymentSession && isPayWell && maxAvail > 0);
            const displayStock = Math.max(0, stock - allocated);

            return (
              <div
                key={`well-${key}`}
                data-testid={`cube-well-${key}`}
                style={{
                  left: `${(rect.x / PLAYER_BOARD_W) * 100}%`,
                  top: `${(rect.y / PLAYER_BOARD_H) * 100}%`,
                  width: `${(rect.w / PLAYER_BOARD_W) * 100}%`,
                  height: `${(rect.h / PLAYER_BOARD_H) * 100}%`,
                }}
                className="absolute overflow-hidden p-[1.5%]"
              >
                <ResourceCubeCluster amount={displayStock} compact={compact} sizeScale="mat" />

                {paymentSession ? (
                  payEligible && isPayWell ? (
                    <button
                      type="button"
                      data-testid={`payment-well-${key}`}
                      aria-label={`Pay 1 ${label}`}
                      {...getWellHoldHandlers(key)}
                      className={`absolute inset-0 z-10 h-full w-full cursor-pointer rounded-md transition ${
                        remainingStock > 0 && remainingNeed > 0
                          ? 'bg-transparent hover:bg-white/5 active:bg-white/10'
                          : 'bg-black/65'
                      }`}
                    />
                  ) : (
                    <div
                      data-testid={`payment-well-dim-${key}`}
                      className="pointer-events-none absolute inset-0 z-10 rounded-md bg-black/68"
                    />
                  )
                ) : matChoiceSession ? (
                  matChoiceSession.mode === 'stockWell' &&
                  matChoiceSession.eligibleResources.includes(key) ? (
                    <button
                      type="button"
                      data-testid={`mat-choice-well-${key}`}
                      aria-label={`Choose ${label} well`}
                      onClick={() => matChoiceSession.onPickResource(key)}
                      className="absolute inset-0 z-20 h-full w-full cursor-pointer rounded-md bg-transparent transition hover:bg-white/5 active:bg-white/10"
                    />
                  ) : (
                    <div
                      data-testid={`mat-choice-well-dim-${key}`}
                      className="pointer-events-none absolute inset-0 z-10 rounded-md bg-black/68"
                    />
                  )
                ) : (
                  <>
                    {key === 'plants' && (
                      <button
                        type="button"
                        data-testid="mat-convert-plants"
                        aria-label={`Convert ${plantCost} Plants to Greenery`}
                        title={
                          canConvertPlants
                            ? `Tap to spend ${plantCost} Plants for a Greenery`
                            : `${plantCost} Plants → Greenery`
                        }
                        onClick={() => {
                          if (canConvertPlants && !isConversionSuppressed?.()) {
                            onCommand?.({ type: 'CONVERT_PLANTS', playerId: inspected.id });
                          }
                        }}
                        className={`absolute inset-0 z-10 h-full w-full bg-transparent ${
                          canConvertPlants ? 'cursor-pointer' : 'cursor-default'
                        }`}
                      />
                    )}

                    {key === 'heat' && (
                      <button
                        type="button"
                        data-testid="mat-convert-heat"
                        aria-label="Convert 8 Heat to raise Temperature"
                        title={
                          canConvertHeat
                            ? 'Tap to spend 8 Heat to raise Temperature (+2°C)'
                            : '8 Heat → +2°C Temperature'
                        }
                        onClick={() => {
                          if (canConvertHeat && !isConversionSuppressed?.()) {
                            onCommand?.({ type: 'CONVERT_HEAT', playerId: inspected.id });
                          }
                        }}
                        className={`absolute inset-0 z-10 h-full w-full bg-transparent ${
                          canConvertHeat ? 'cursor-pointer' : 'cursor-default'
                        }`}
                      />
                    )}
                  </>
                )}

              </div>
            );
          })}

          {/* 6 Physical Brown Production Track Overlays */}
          {COMPARTMENT_ORDER.map(({ key, label }) => {
            const prod = inspected.production[key];
            const clampedSlot = Math.min(10, Math.max(-5, prod));
            const onesSlot = prod < 0 ? clampedSlot : prod <= 10 ? prod : prod % 10;
            const tensCount = prod > 10 ? Math.floor(prod / 10) : 0;
            const tensBonus = tensCount * 10;
            const markerCenter = getProdSlotCenter(key, onesSlot);
            const tenCenter = tensCount > 0 ? getProdSlotCenter(key, 10) : null;
            const stackShown = Math.min(3, tensCount);
            const trackRect = PROD_TRACK_RECTS[key];
            const prodEligible = Boolean(
              matChoiceSession?.mode === 'productionTrack' &&
                matChoiceSession.eligibleResources.includes(key),
            );

            return (
              <div
                key={`prod-${key}`}
                data-testid={`prod-track-${key}`}
                className="pointer-events-none absolute inset-0"
              >
                {matChoiceSession?.mode === 'productionTrack' && (
                  prodEligible ? (
                    <button
                      type="button"
                      data-testid={`mat-choice-prod-${key}`}
                      aria-label={`Increase ${label} production`}
                      onClick={() => matChoiceSession.onPickResource(key)}
                      style={{
                        left: `${(trackRect.x / PLAYER_BOARD_W) * 100}%`,
                        top: `${(trackRect.y / PLAYER_BOARD_H) * 100}%`,
                        width: `${(trackRect.w / PLAYER_BOARD_W) * 100}%`,
                        height: `${(trackRect.h / PLAYER_BOARD_H) * 100}%`,
                      }}
                      className="pointer-events-auto absolute z-20 cursor-pointer rounded-md bg-transparent transition hover:bg-white/5 active:bg-white/10"
                    />
                  ) : (
                    <div
                      data-testid={`mat-choice-prod-dim-${key}`}
                      style={{
                        left: `${(trackRect.x / PLAYER_BOARD_W) * 100}%`,
                        top: `${(trackRect.y / PLAYER_BOARD_H) * 100}%`,
                        width: `${(trackRect.w / PLAYER_BOARD_W) * 100}%`,
                        height: `${(trackRect.h / PLAYER_BOARD_H) * 100}%`,
                      }}
                      className="pointer-events-none absolute z-10 rounded-md bg-black/68"
                    />
                  )
                )}
                <PlayerCube
                  color={inspected.color}
                  testId={`prod-marker-${key}`}
                  sizeClass=""
                  className="absolute"
                  style={{
                    left: `${((markerCenter.cx - PROD_CUBE_SIZE / 2) / PLAYER_BOARD_W) * 100}%`,
                    top: `${((markerCenter.cy - PROD_CUBE_SIZE / 2) / PLAYER_BOARD_H) * 100}%`,
                    width: `${(PROD_CUBE_SIZE / PLAYER_BOARD_W) * 100}%`,
                    height: `${(PROD_CUBE_SIZE / PLAYER_BOARD_H) * 100}%`,
                  }}
                  title={`${key} production: ${prod}`}
                >
                  <span className="sr-only">{onesSlot}</span>
                </PlayerCube>

                {tenCenter &&
                  Array.from({ length: stackShown }).map((_, idx) => (
                    <PlayerCube
                      key={`ten-${idx}`}
                      color={inspected.color}
                      sizeClass=""
                      className="absolute"
                      style={{
                        left: `${
                          ((tenCenter.cx - PROD_CUBE_SIZE / 2 + idx * 8) / PLAYER_BOARD_W) *
                          100
                        }%`,
                        top: `${
                          ((tenCenter.cy - PROD_CUBE_SIZE / 2 - idx * 6) / PLAYER_BOARD_H) *
                          100
                        }%`,
                        width: `${(PROD_CUBE_SIZE / PLAYER_BOARD_W) * 100}%`,
                        height: `${(PROD_CUBE_SIZE / PLAYER_BOARD_H) * 100}%`,
                      }}
                      title={`+${tensBonus} production tier`}
                    >
                      {idx === 0 && <span className="sr-only">+{tensBonus}</span>}
                    </PlayerCube>
                  ))}
              </div>
            );
          })}

          {devSession &&
            COMPARTMENT_ORDER.map(({ key, label }) => {
              const rect = COMPARTMENT_RECTS[key];
              return (
                <DevResourceSpot
                  key={`dev-${key}`}
                  resource={key}
                  label={label}
                  session={devSession}
                  style={{
                    left: `${(rect.x / PLAYER_BOARD_W) * 100}%`,
                    top: `${(rect.y / PLAYER_BOARD_H) * 100}%`,
                    width: `${(rect.w / PLAYER_BOARD_W) * 100}%`,
                    height: `${(rect.h / PLAYER_BOARD_H) * 100}%`,
                  }}
                />
              );
            })}
        </div>
      )}
    </section>
  );
};
