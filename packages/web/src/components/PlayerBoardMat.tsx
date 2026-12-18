import React, { useState } from 'react';
import { CardDef, getCardOrThrow, Resource } from '@maaars/cards';
import {
  getGreeneryPlantCost,
  getValidSpaces,
  PaymentCapabilities,
  PaymentSpec,
  PlayerColor,
  PlayerCommand,
  PlayerView,
} from '@maaars/engine';
import { useTabletopUiStore } from '../store/useTabletopUiStore';
import { PaymentWellKey } from '../utils/paymentHelpers';
import { MAT_PROD_CUBE_PX } from '../utils/physicalProportions';
import { buildWsrvAssetUrl, TABLETOP_ASSET_URLS } from '../utils/tabletopAssets';
import { viewToQueryState } from '../utils/viewHelpers';
import {
  decomposeResourceCubes,
  PlayerCube,
  RESOURCE_CUBE_STYLES,
  ResourceCubeCluster,
} from './BoardCubes';
import { ConfirmDialogModal } from './ConfirmDialogModal';
import { PLAYER_COLOR_HEX, ResourceBadge } from './ResourceIcons';

export { decomposeResourceCubes };

export interface PlayerMatPaymentSession {
  cost: number;
  paidTotal: number;
  payment: PaymentSpec;
  caps: PaymentCapabilities;
  maxAmounts: Record<PaymentWellKey, number>;
  activeWell: PaymentWellKey | null;
  onSelectWell: (well: PaymentWellKey | null) => void;
  onAddCubes: (well: PaymentWellKey, delta: 1 | 5 | 10 | 'all') => void;
  onResetWell: (well: PaymentWellKey) => void;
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

const WELL_RECTS: Record<Resource, { x: number; y: number; w: number; h: number }> = {
  megacredits: { x: 75, y: 75, w: 780, h: 420 },
  steel: { x: 880, y: 75, w: 535, h: 420 },
  titanium: { x: 1445, y: 75, w: 540, h: 420 },
  plants: { x: 75, y: 1075, w: 655, h: 340 },
  energy: { x: 762, y: 1075, w: 568, h: 340 },
  heat: { x: 1360, y: 1075, w: 625, h: 340 },
};

const WELL_LABEL_BY_KEY: Record<PaymentWellKey, string> = {
  megacredits: 'M€',
  steel: 'Steel',
  titanium: 'Titanium',
  heat: 'Heat',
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

function getWellUnitValue(well: PaymentWellKey, caps: PaymentCapabilities): number {
  if (well === 'steel') return caps.steelValue;
  if (well === 'titanium') return caps.titaniumValue;
  return 1;
}

const PaymentCubePickerBar: React.FC<{
  session: PlayerMatPaymentSession;
  well: PaymentWellKey;
  anchorClass?: string;
}> = ({ session, well, anchorClass = '' }) => {
  const maxStock = session.maxAmounts[well];
  const allocated = session.payment[well];
  const remainingStock = Math.max(0, maxStock - allocated);
  const unitValue = getWellUnitValue(well, session.caps);
  const remainingNeed = Math.max(0, session.cost - session.paidTotal);
  const maxUseful =
    remainingNeed <= 0 ? 0 : Math.ceil(remainingNeed / Math.max(1, unitValue));

  const tiers: Array<{
    tier: 'gold' | 'silver' | 'copper';
    delta: 10 | 5 | 1;
    testId: string;
    label: string;
    sizeCls: string;
  }> = [
    { tier: 'gold', delta: 10, testId: 'pay-cube-gold', label: '10', sizeCls: 'h-[14px] w-[14px]' },
    { tier: 'silver', delta: 5, testId: 'pay-cube-silver', label: '5', sizeCls: 'h-[11px] w-[11px]' },
    { tier: 'copper', delta: 1, testId: 'pay-cube-copper', label: '1', sizeCls: 'h-[10px] w-[10px]' },
  ];

  return (
    <div
      data-testid="payment-cube-picker"
      onClick={(e) => e.stopPropagation()}
      className={`flex flex-wrap items-center justify-between gap-1 rounded-xl border border-amber-400/75 bg-zinc-950/95 px-1.5 py-1 shadow-2xl backdrop-blur-md sm:gap-1.5 sm:px-2.5 sm:py-1.5 ${anchorClass}`}
    >
      <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-amber-200">
        <span>
          {WELL_LABEL_BY_KEY[well]}
          {unitValue > 1 ? ` (×${unitValue})` : ''}
        </span>
        <span className="font-mono text-[10px] text-zinc-400">
          {allocated}/{maxStock}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {tiers.map(({ tier, delta, testId, label, sizeCls }) => {
          const styleCfg = RESOURCE_CUBE_STYLES[tier];
          const disabled = remainingStock < delta || maxUseful < 1;
          return (
            <button
              key={tier}
              type="button"
              data-testid={testId}
              disabled={disabled}
              onClick={() => session.onAddCubes(well, delta)}
              className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] font-black text-zinc-100 shadow hover:border-amber-400 disabled:cursor-not-allowed disabled:opacity-35"
            >
              <span
                style={{
                  background: styleCfg.background,
                  boxShadow: `inset 0 0 0 0.5px ${styleCfg.edge}`,
                }}
                className={`inline-block ${sizeCls} shrink-0 rounded-[2px]`}
              />
              <span>{label}</span>
            </button>
          );
        })}

        <button
          type="button"
          data-testid="pay-cube-all"
          disabled={remainingStock < 1 || maxUseful < 1}
          onClick={() => session.onAddCubes(well, 'all')}
          className="rounded-md border border-amber-400/70 bg-amber-500/20 px-2 py-1 text-[11px] font-extrabold text-amber-200 hover:bg-amber-500/35 disabled:cursor-not-allowed disabled:opacity-35"
        >
          Use All
        </button>

        <button
          type="button"
          data-testid="pay-cube-reset"
          disabled={allocated === 0}
          onClick={() => session.onResetWell(well)}
          className="rounded-md border border-zinc-700 bg-zinc-800 px-2 py-1 text-[11px] font-bold text-zinc-200 hover:border-zinc-500 disabled:cursor-not-allowed disabled:opacity-35"
        >
          Reset
        </button>
      </div>
    </div>
  );
};

const FallbackMetalPlayerBoard: React.FC<{
  view: PlayerView;
  inspectedId: string;
  playerColor: PlayerColor;
  canConvertPlants: boolean;
  canConvertHeat: boolean;
  compact: boolean;
  paymentSession?: PlayerMatPaymentSession | null;
  matChoiceSession?: PlayerMatChoiceSession | null;
  onRequestConversion: (kind: 'plants' | 'heat') => void;
}> = ({
  view,
  inspectedId,
  playerColor,
  canConvertPlants,
  canConvertHeat,
  compact,
  paymentSession,
  matChoiceSession,
  onRequestConversion,
}) => {
  const inspected = view.players.find((p) => p.id === inspectedId) ?? view.players[0];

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
          const payEligible = Boolean(paymentSession && isPayWell && maxAvail > 0);
          const isActiveWell = Boolean(
            paymentSession && isPayWell && paymentSession.activeWell === key,
          );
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
                {matChoiceSession?.mode === 'productionTrack' &&
                  (matChoiceSession.eligibleResources.includes(key) ? (
                    <button
                      type="button"
                      data-testid={`mat-choice-prod-${key}`}
                      aria-label={`Increase ${label} production`}
                      onClick={() => matChoiceSession.onPickResource(key)}
                      className="absolute inset-0 z-20 cursor-pointer rounded bg-amber-400/15 ring-2 ring-inset ring-amber-300 transition hover:bg-amber-400/30"
                    />
                  ) : (
                    <div
                      data-testid={`mat-choice-prod-dim-${key}`}
                      className="pointer-events-none absolute inset-0 z-10 rounded bg-black/50"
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
                      aria-label={`Pay with ${label}`}
                      onClick={() =>
                        paymentSession.onSelectWell(isActiveWell ? null : key)
                      }
                      className={`absolute inset-0 z-10 h-full w-full bg-transparent transition ${
                        isActiveWell
                          ? 'ring-2 ring-inset ring-amber-300 bg-amber-400/15'
                          : 'ring-2 ring-inset ring-amber-400/65 hover:bg-amber-400/10'
                      }`}
                    />
                  ) : (
                    <div className="pointer-events-none absolute inset-0 z-10 bg-black/45" />
                  )
                ) : matChoiceSession ? (
                  matChoiceSession.mode === 'stockWell' &&
                  matChoiceSession.eligibleResources.includes(key) ? (
                    <button
                      type="button"
                      data-testid={`mat-choice-well-${key}`}
                      aria-label={`Choose ${label} well`}
                      onClick={() => matChoiceSession.onPickResource(key)}
                      className="absolute inset-0 z-20 h-full w-full cursor-pointer rounded-md bg-amber-400/15 ring-2 ring-inset ring-amber-300 transition hover:bg-amber-400/30"
                    />
                  ) : (
                    <div className="pointer-events-none absolute inset-0 z-10 bg-black/45" />
                  )
                ) : (
                  <>
                    {key === 'plants' && (
                      <button
                        type="button"
                        data-testid="mat-convert-plants"
                        aria-label="Convert Plants to Greenery"
                        onClick={() => {
                          if (canConvertPlants) onRequestConversion('plants');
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
                          if (canConvertHeat) onRequestConversion('heat');
                        }}
                        className={`absolute inset-0 bg-transparent ${
                          canConvertHeat ? 'cursor-pointer' : 'cursor-default'
                        }`}
                      />
                    )}
                  </>
                )}

                {paymentSession && allocated > 0 && isPayWell && (
                  <span
                    data-testid={`payment-well-used-${key}`}
                    className="pointer-events-none absolute right-1 top-1 z-20 rounded bg-amber-500 px-1 py-0.5 font-mono text-[9px] font-black text-zinc-950 shadow"
                  >
                    -{allocated}
                  </span>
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
            </div>
          );
        })}
      </div>

      {paymentSession?.activeWell && (
        <PaymentCubePickerBar
          session={paymentSession}
          well={paymentSession.activeWell}
        />
      )}
    </div>
  );
};

export const PlayerBoardMat: React.FC<{
  view: PlayerView;
  inspectedPlayerId: string;
  canAct?: boolean;
  compact?: boolean;
  bare?: boolean;
  paymentSession?: PlayerMatPaymentSession | null;
  matChoiceSession?: PlayerMatChoiceSession | null;
  onInspectCard?: (card: CardDef) => void;
  onCommand?: (cmd: PlayerCommand) => void;
}> = ({
  view,
  inspectedPlayerId,
  canAct = false,
  compact = false,
  bare = false,
  paymentSession = null,
  matChoiceSession = null,
  onInspectCard,
  onCommand,
}) => {
  const [bgStage, setBgStage] = useState<'wsrv' | 'direct' | 'metal'>('wsrv');

  const confirmDialog = useTabletopUiStore((s) => s.confirmDialog);
  const setConfirmDialog = useTabletopUiStore((s) => s.setConfirmDialog);

  const queryState = viewToQueryState(view);
  const viewer = view.players.find((p) => p.id === view.viewerId);
  const inspected =
    view.players.find((p) => p.id === inspectedPlayerId) ?? viewer ?? view.players[0];

  const corp = inspected.corporationId ? getCardOrThrow(inspected.corporationId) : null;
  const isFirstPlayer = view.players[view.firstPlayerIndex]?.id === inspected.id;
  const palette = PLAYER_COLOR_HEX[inspected.color];
  const colorHex = palette.bg;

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

  const conversionDialogKind =
    confirmDialog?.kind === 'convertPlants' && confirmDialog.playerId === inspected.id
      ? 'plants'
      : confirmDialog?.kind === 'convertHeat' && confirmDialog.playerId === inspected.id
        ? 'heat'
        : null;

  return (
    <section
      data-testid="player-board-mat"
      style={bare ? undefined : { borderTopColor: colorHex }}
      className={
        bare
          ? 'w-full'
          : 'tm-player-board rounded-xl border border-zinc-700/80 border-t-4 p-1.5 sm:p-2'
      }
    >
      {!compact && !bare && (
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-zinc-700/60 pb-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <PlayerCube
              color={inspected.color}
              sizeClass="h-3.5 w-3.5"
              title={`${inspected.name} color`}
            />
            <span className="font-display text-xs font-black uppercase tracking-wider text-zinc-100">
              {inspected.name}
            </span>
            {corp && (
              <button
                type="button"
                onClick={() => onInspectCard?.(corp)}
                className="rounded border border-amber-500/50 bg-amber-950/50 px-2 py-0.5 font-display text-[10px] font-bold uppercase text-amber-200 hover:border-amber-300"
              >
                {corp.name}
              </button>
            )}
            {isFirstPlayer && (
              <span
                title="First Player Token"
                className="rounded border border-amber-300/70 bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] font-black text-amber-300"
              >
                [1] 1st
              </span>
            )}
            <span className="rounded border border-orange-400/50 bg-orange-950/60 px-1.5 py-0.5 font-display text-[10px] font-black text-orange-200">
              TR {inspected.tr}
            </span>
          </div>
          <div className="text-[10px] font-semibold text-zinc-400">
            10 Gold · 5 Silver · 1 Copper
          </div>
        </div>
      )}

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
          onRequestConversion={(kind) =>
            setConfirmDialog({
              kind: kind === 'heat' ? 'convertHeat' : 'convertPlants',
              playerId: inspected.id,
            })
          }
        />
      ) : (
        <div
          style={{ containerType: 'inline-size' }}
          className={
            bare
              ? 'relative aspect-[2062/1500] w-full overflow-hidden'
              : 'relative aspect-[2062/1500] w-full overflow-hidden rounded-lg border border-zinc-700/80 shadow-xl'
          }
        >
          <img
            src={playerBoardUrl}
            alt="Original Terraforming Mars Player Board"
            onError={() => setBgStage((s) => (s === 'wsrv' ? 'direct' : 'metal'))}
            className="block h-full w-full select-none object-cover"
          />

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
            const payEligible = Boolean(paymentSession && isPayWell && maxAvail > 0);
            const isActiveWell = Boolean(
              paymentSession && isPayWell && paymentSession.activeWell === key,
            );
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
                      aria-label={`Pay with ${label}`}
                      onClick={() =>
                        paymentSession.onSelectWell(isActiveWell ? null : key)
                      }
                      className={`absolute inset-0 z-10 h-full w-full cursor-pointer rounded-md bg-transparent transition ${
                        isActiveWell
                          ? 'ring-2 ring-inset ring-amber-300 bg-amber-400/15'
                          : 'ring-2 ring-inset ring-amber-400/70 hover:bg-amber-400/10'
                      }`}
                    />
                  ) : (
                    <div
                      data-testid={`payment-well-dim-${key}`}
                      className="pointer-events-none absolute inset-0 z-10 rounded-md bg-black/45"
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
                      className="absolute inset-0 z-20 h-full w-full cursor-pointer rounded-md bg-amber-400/15 ring-2 ring-inset ring-amber-300 transition hover:bg-amber-400/30"
                    />
                  ) : (
                    <div
                      data-testid={`mat-choice-well-dim-${key}`}
                      className="pointer-events-none absolute inset-0 z-10 rounded-md bg-black/45"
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
                          if (canConvertPlants) {
                            setConfirmDialog({
                              kind: 'convertPlants',
                              playerId: inspected.id,
                            });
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
                          if (canConvertHeat) {
                            setConfirmDialog({
                              kind: 'convertHeat',
                              playerId: inspected.id,
                            });
                          }
                        }}
                        className={`absolute inset-0 z-10 h-full w-full bg-transparent ${
                          canConvertHeat ? 'cursor-pointer' : 'cursor-default'
                        }`}
                      />
                    )}
                  </>
                )}

                {paymentSession && allocated > 0 && isPayWell && (
                  <span
                    data-testid={`payment-well-used-${key}`}
                    className="pointer-events-none absolute right-[3%] top-[4%] z-20 rounded bg-amber-500 px-1.5 py-0.5 font-mono text-[10px] font-black text-zinc-950 shadow"
                  >
                    -{allocated}
                  </span>
                )}

                {key === 'energy' && (
                  <span
                    data-testid="energy-to-heat-arrow"
                    title="Unspent Energy becomes Heat at end of generation"
                    className="pointer-events-none absolute right-[2%] top-[2%] h-3 w-3 rounded-full bg-amber-400/20"
                  />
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
                      className="pointer-events-auto absolute z-20 cursor-pointer rounded-md bg-amber-400/18 ring-2 ring-inset ring-amber-300 shadow-[0_0_16px_rgba(251,191,36,0.55)] transition hover:bg-amber-400/30"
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
                      className="pointer-events-none absolute z-10 rounded-md bg-black/50"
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

          {/* Anchored Gold/Silver/Copper Cube Picker Bar when a Well is Selected */}
          {paymentSession?.activeWell && (
            <PaymentCubePickerBar
              session={paymentSession}
              well={paymentSession.activeWell}
              anchorClass={`absolute inset-x-1.5 z-30 ${
                paymentSession.activeWell === 'heat' ? 'top-1.5' : 'bottom-1.5'
              }`}
            />
          )}
        </div>
      )}

      {/* Confirmation Dialog for Full-Well Plant / Heat Conversion */}
      {conversionDialogKind && (
        <ConfirmDialogModal
          testId="conversion-confirm-modal"
          title={
            conversionDialogKind === 'heat' ? 'Increase Temperature?' : 'Place Greenery?'
          }
          message={
            conversionDialogKind === 'heat'
              ? 'Are you sure you want to spend 8 Heat to raise Temperature (+2°C)?'
              : `Are you sure you want to spend ${plantCost} Plants to place a Greenery tile?`
          }
          onCancel={() => setConfirmDialog(null)}
          onConfirm={() => {
            const cmdType =
              conversionDialogKind === 'heat' ? 'CONVERT_HEAT' : 'CONVERT_PLANTS';
            setConfirmDialog(null);
            onCommand?.({ type: cmdType, playerId: inspected.id });
          }}
        />
      )}
    </section>
  );
};
