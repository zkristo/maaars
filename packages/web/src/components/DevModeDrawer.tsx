import React, { useEffect, useMemo, useState } from 'react';
import { ALL_CARDS, getCardOrThrow, Resource } from '@maaars/cards';
import { GameState } from '@maaars/engine';
import { LocalTransport } from '@maaars/multiplayer';
import { FlaskConical, Paintbrush, RotateCcw, X } from 'lucide-react';
import {
  buildDevScenarioState,
  DEV_SCENARIOS,
  DEV_TILE_BRUSHES,
  DevScenarioId,
  DevTileBrush,
  DevTileBrushKind,
  stampAllShowcaseTiles,
} from '../utils/devScenarios';

type DevTab = 'presets' | 'cards' | 'resources' | 'board';

const RESOURCE_KEYS: ReadonlyArray<{ key: Resource; label: string }> = [
  { key: 'megacredits', label: 'M€' },
  { key: 'steel', label: 'Steel' },
  { key: 'titanium', label: 'Titanium' },
  { key: 'plants', label: 'Plants' },
  { key: 'energy', label: 'Energy' },
  { key: 'heat', label: 'Heat' },
];

export const DevModeDrawer: React.FC<{
  transport: LocalTransport;
  state: GameState;
  activeBrush: DevTileBrush | null;
  onSetBrush: (brush: DevTileBrush | null, opts?: { returnToDrawer?: boolean }) => void;
  onInspectPlayerChange: (playerId: string) => void;
  onClose: () => void;
}> = ({
  transport,
  state,
  activeBrush,
  onSetBrush,
  onInspectPlayerChange,
  onClose,
}) => {
  const [tab, setTab] = useState<DevTab>('presets');
  const [targetPlayerId, setTargetPlayerId] = useState<string>(state.players[0]?.id ?? 'p1');
  const [cardSearch, setCardSearch] = useState('');
  const [selectedBrushKind, setSelectedBrushKind] = useState<DevTileBrushKind>(
    activeBrush?.kind ?? 'capital',
  );
  const [brushOwnerId, setBrushOwnerId] = useState<string>(
    activeBrush?.ownerId ?? state.players[0]?.id ?? 'p1',
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const targetPlayer =
    state.players.find((p) => p.id === targetPlayerId) ?? state.players[0];

  const matchingCards = useMemo(() => {
    const q = cardSearch.trim().toLowerCase();
    const list = q
      ? ALL_CARDS.filter(
          (c) =>
            c.name.toLowerCase().includes(q) ||
            c.id.toLowerCase().includes(q) ||
            c.tags.some((t) => t.toLowerCase().includes(q)),
        )
      : ALL_CARDS;
    return list.slice(0, 24);
  }, [cardSearch]);

  const applyScenario = (id: DevScenarioId) => {
    onSetBrush(null);
    transport.replaceState(buildDevScenarioState(id));
    onInspectPlayerChange('p1');
    onClose();
  };

  const mutate = (fn: (draft: GameState) => void) => {
    transport.mutateState(fn);
  };

  const resourceBearingCards = targetPlayer
    ? targetPlayer.tableau
        .map((cid) => getCardOrThrow(cid))
        .filter((c) => Boolean(c.resourceType || c.action))
    : [];

  return (
    <div
      data-testid="dev-mode-drawer"
      role="dialog"
      aria-modal="true"
      aria-label="Dev Sandbox Controls"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 backdrop-blur-sm sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-emerald-400/50 bg-zinc-950/98 text-zinc-100 shadow-2xl"
      >
        <div className="flex items-center justify-between gap-2 border-b border-zinc-800 px-4 py-3">
          <div className="flex items-center gap-2">
            <FlaskConical className="h-4 w-4 text-emerald-400" />
            <h2 className="font-display text-sm font-black uppercase tracking-wider text-emerald-300 sm:text-base">
              Dev Sandbox · Gen {state.generation}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close Dev Drawer"
            onClick={onClose}
            className="rounded-lg border border-zinc-700 bg-zinc-900 p-1.5 text-zinc-300 hover:border-emerald-400 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="grid grid-cols-4 gap-1 border-b border-zinc-800 bg-zinc-900/70 p-1.5">
          {(
            [
              { id: 'presets', label: 'Presets' },
              { id: 'cards', label: 'Cards' },
              { id: 'resources', label: 'Resources' },
              { id: 'board', label: 'Board' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              data-testid={`dev-tab-${t.id}`}
              onClick={() => setTab(t.id)}
              className={`rounded-lg py-1.5 text-xs font-extrabold uppercase tracking-wide transition ${
                tab === t.id
                  ? 'bg-emerald-500 text-zinc-950 shadow'
                  : 'text-zinc-300 hover:bg-zinc-800'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="thin-scroll flex-1 space-y-4 overflow-y-auto overscroll-contain p-3 sm:p-4">
          {tab === 'presets' && (
            <>
              <div>
                <div className="mb-1.5 text-[10px] font-bold uppercase tracking-widest text-zinc-400">
                  Turn &amp; Action Helpers
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <button
                    type="button"
                    data-testid="dev-alice-turn-btn"
                    onClick={() => {
                      mutate((d) => {
                        d.phase = 'ACTION_PHASE';
                        d.activePlayerIndex = 0;
                        d.actionsTakenThisTurn = 0;
                        d.pendingPrompt = null;
                        if (d.players[0]) d.players[0].passedThisGen = false;
                      });
                      onInspectPlayerChange('p1');
                    }}
                    className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-2 text-xs font-bold text-amber-200 hover:border-amber-400"
                  >
                    Alice&apos;s Turn
                  </button>
                  <button
                    type="button"
                    data-testid="dev-switch-seat-btn"
                    onClick={() => {
                      const nextIdx = (state.activePlayerIndex + 1) % state.players.length;
                      const nextId = state.players[nextIdx]?.id ?? 'p1';
                      mutate((d) => {
                        d.activePlayerIndex = nextIdx;
                        d.actionsTakenThisTurn = 0;
                        if (d.players[nextIdx]) d.players[nextIdx].passedThisGen = false;
                      });
                      transport.setViewerSeat(nextId);
                      onInspectPlayerChange(nextId);
                    }}
                    className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-2 text-xs font-bold text-sky-200 hover:border-sky-400"
                  >
                    Switch Seat
                  </button>
                  <button
                    type="button"
                    data-testid="dev-untap-all-btn"
                    onClick={() =>
                      mutate((d) => {
                        for (const p of d.players) p.usedActionCardIds = [];
                      })
                    }
                    className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-2 text-xs font-bold text-emerald-200 hover:border-emerald-400"
                  >
                    Un-tap Actions
                  </button>
                  <button
                    type="button"
                    data-testid="dev-clear-prompt-btn"
                    onClick={() =>
                      mutate((d) => {
                        d.pendingPrompt = null;
                        d.effectStack = [];
                        d.reactionQueue = [];
                      })
                    }
                    className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-2 text-xs font-bold text-zinc-200 hover:border-zinc-500"
                  >
                    Clear Prompt
                  </button>
                </div>
              </div>

              <div>
                <div className="mb-1.5 text-[10px] font-bold uppercase tracking-widest text-zinc-400">
                  Instant Test Scenarios
                </div>
                <div className="space-y-2">
                  {DEV_SCENARIOS.map((sc) => (
                    <button
                      key={sc.id}
                      type="button"
                      data-testid={`dev-scenario-${sc.id}`}
                      onClick={() => applyScenario(sc.id)}
                      className="flex w-full items-start justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-900/90 p-3 text-left transition hover:border-emerald-400/70 hover:bg-zinc-900"
                    >
                      <div>
                        <div className="font-display text-xs font-black uppercase text-emerald-300">
                          {sc.label}
                        </div>
                        <p className="mt-0.5 text-[11px] leading-snug text-zinc-300">
                          {sc.summary}
                        </p>
                      </div>
                      <RotateCcw className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {tab === 'cards' && targetPlayer && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex gap-1.5">
                  {state.players.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setTargetPlayerId(p.id)}
                      className={`rounded-lg border px-3 py-1 text-xs font-bold ${
                        targetPlayer.id === p.id
                          ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                          : 'border-zinc-700 bg-zinc-900 text-zinc-300'
                      }`}
                    >
                      {p.name}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  data-testid="dev-card-search"
                  value={cardSearch}
                  onChange={(e) => setCardSearch(e.target.value)}
                  placeholder="Search card name, id, tag..."
                  className="min-w-[200px] flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs text-white outline-none focus:border-emerald-400"
                />
              </div>

              <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
                {matchingCards.map((card) => (
                  <div
                    key={card.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-900/80 px-2.5 py-1.5 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <span className="font-bold text-zinc-100">{card.name}</span>{' '}
                      <span className="font-mono text-[10px] text-zinc-400">
                        ({card.type} · {card.cost ?? '—'})
                      </span>
                    </div>
                    <div className="flex shrink-0 gap-1">
                      {card.type === 'corporation' ? (
                        <button
                          type="button"
                          data-testid={`dev-set-corp-${card.id}`}
                          onClick={() =>
                            mutate((d) => {
                              const p = d.players.find((pl) => pl.id === targetPlayer.id);
                              if (p) p.corporationId = card.id;
                            })
                          }
                          className="rounded border border-amber-400/60 bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-200 hover:bg-amber-500/35"
                        >
                          Set Corp
                        </button>
                      ) : card.type === 'event' ? (
                        <>
                          <button
                            type="button"
                            data-testid={`dev-add-hand-${card.id}`}
                            onClick={() =>
                              mutate((d) => {
                                const p = d.players.find((pl) => pl.id === targetPlayer.id);
                                if (p && !p.hand.includes(card.id)) p.hand.push(card.id);
                              })
                            }
                            className="rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[10px] font-bold text-zinc-100 hover:border-emerald-400"
                          >
                            + Hand
                          </button>
                          <button
                            type="button"
                            data-testid={`dev-add-event-${card.id}`}
                            onClick={() =>
                              mutate((d) => {
                                const p = d.players.find((pl) => pl.id === targetPlayer.id);
                                if (p) p.playedEvents.push(card.id);
                              })
                            }
                            className="rounded border border-red-400/60 bg-red-500/20 px-2 py-0.5 text-[10px] font-bold text-red-200 hover:bg-red-500/35"
                          >
                            + Event
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            data-testid={`dev-add-hand-${card.id}`}
                            onClick={() =>
                              mutate((d) => {
                                const p = d.players.find((pl) => pl.id === targetPlayer.id);
                                if (p && !p.hand.includes(card.id)) p.hand.push(card.id);
                              })
                            }
                            className="rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[10px] font-bold text-zinc-100 hover:border-emerald-400"
                          >
                            + Hand
                          </button>
                          <button
                            type="button"
                            data-testid={`dev-add-play-${card.id}`}
                            onClick={() =>
                              mutate((d) => {
                                const p = d.players.find((pl) => pl.id === targetPlayer.id);
                                if (p && !p.tableau.includes(card.id)) p.tableau.push(card.id);
                              })
                            }
                            className="rounded border border-sky-400/60 bg-sky-500/20 px-2 py-0.5 text-[10px] font-bold text-sky-200 hover:bg-sky-500/35"
                          >
                            + Play
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {resourceBearingCards.length > 0 && (
                <div>
                  <div className="mb-1.5 text-[10px] font-bold uppercase tracking-widest text-zinc-400">
                    Active &amp; Resource Cards ({targetPlayer.name})
                  </div>
                  <div className="space-y-1">
                    {resourceBearingCards.map((c) => {
                      const count = targetPlayer.cardResources[c.id] ?? 0;
                      const used = targetPlayer.usedActionCardIds.includes(c.id);
                      return (
                        <div
                          key={c.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-900/60 px-2.5 py-1 text-xs"
                        >
                          <span className="truncate font-semibold text-zinc-200">{c.name}</span>
                          <div className="flex items-center gap-1.5">
                            {c.resourceType && (
                              <button
                                type="button"
                                onClick={() =>
                                  mutate((d) => {
                                    const p = d.players.find((pl) => pl.id === targetPlayer.id);
                                    if (p) {
                                      p.cardResources[c.id] = (p.cardResources[c.id] ?? 0) + 1;
                                    }
                                  })
                                }
                                className="rounded border border-emerald-500/50 bg-emerald-950/60 px-2 py-0.5 text-[10px] font-bold text-emerald-200"
                              >
                                +1 Res ({count})
                              </button>
                            )}
                            {c.action && (
                              <button
                                type="button"
                                onClick={() =>
                                  mutate((d) => {
                                    const p = d.players.find((pl) => pl.id === targetPlayer.id);
                                    if (!p) return;
                                    p.usedActionCardIds = p.usedActionCardIds.includes(c.id)
                                      ? p.usedActionCardIds.filter((x) => x !== c.id)
                                      : [...p.usedActionCardIds, c.id];
                                  })
                                }
                                className={`rounded border px-2 py-0.5 text-[10px] font-bold ${
                                  used
                                    ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                                    : 'border-zinc-700 bg-zinc-800 text-zinc-300'
                                }`}
                              >
                                {used ? 'Used' : 'Ready'}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}

          {tab === 'resources' && targetPlayer && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex gap-1.5">
                  {state.players.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setTargetPlayerId(p.id)}
                      className={`rounded-lg border px-3 py-1 text-xs font-bold ${
                        targetPlayer.id === p.id
                          ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                          : 'border-zinc-700 bg-zinc-900 text-zinc-300'
                      }`}
                    >
                      {p.name}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  data-testid="dev-fill-resources-btn"
                  onClick={() =>
                    mutate((d) => {
                      const p = d.players.find((pl) => pl.id === targetPlayer.id);
                      if (!p) return;
                      p.stock.megacredits += 30;
                      p.stock.steel += 8;
                      p.stock.titanium += 8;
                      p.stock.plants += 8;
                      p.stock.energy += 8;
                      p.stock.heat += 8;
                    })
                  }
                  className="rounded-lg border border-amber-400/60 bg-amber-500/20 px-2.5 py-1 text-xs font-bold text-amber-200 hover:bg-amber-500/35"
                >
                  +30 M€ &amp; +8 All
                </button>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {RESOURCE_KEYS.map(({ key, label }) => {
                  const minProd = key === 'megacredits' ? -5 : 0;
                  return (
                    <div
                      key={key}
                      className="flex flex-col gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900/75 p-2.5"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-zinc-200">{label}</span>
                        <span className="font-mono text-zinc-400">
                          Stock {targetPlayer.stock[key]} · Prod {targetPlayer.production[key]}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {[10, 5, 1].map((amt) => (
                          <button
                            key={amt}
                            type="button"
                            data-testid={`dev-stock-add-${key}-${amt}`}
                            onClick={() =>
                              mutate((d) => {
                                const p = d.players.find((pl) => pl.id === targetPlayer.id);
                                if (p) p.stock[key] += amt;
                              })
                            }
                            className="rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[10px] font-bold text-zinc-100 hover:border-emerald-400"
                          >
                            +{amt}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() =>
                            mutate((d) => {
                              const p = d.players.find((pl) => pl.id === targetPlayer.id);
                              if (p) p.stock[key] = 0;
                            })
                          }
                          className="rounded border border-zinc-700 bg-zinc-950 px-2 py-0.5 text-[10px] font-bold text-zinc-400 hover:text-white"
                        >
                          0
                        </button>
                        <span className="mx-1 self-center text-zinc-700">|</span>
                        <button
                          type="button"
                          onClick={() =>
                            mutate((d) => {
                              const p = d.players.find((pl) => pl.id === targetPlayer.id);
                              if (p) p.production[key] = Math.max(minProd, p.production[key] - 1);
                            })
                          }
                          className="rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[10px] font-bold text-zinc-200"
                        >
                          Prod -1
                        </button>
                        <button
                          type="button"
                          data-testid={`dev-prod-inc-${key}`}
                          onClick={() =>
                            mutate((d) => {
                              const p = d.players.find((pl) => pl.id === targetPlayer.id);
                              if (p) p.production[key] += 1;
                            })
                          }
                          className="rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[10px] font-bold text-zinc-200 hover:border-emerald-400"
                        >
                          Prod +1
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="rounded-xl border border-zinc-800 bg-zinc-900/75 p-2.5 text-xs">
                <div className="mb-2 text-[10px] font-bold uppercase tracking-widest text-zinc-400">
                  Global Parameters &amp; TR
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      mutate((d) => {
                        d.globals.temperature = Math.max(-30, d.globals.temperature - 2);
                      })
                    }
                    className="rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-[11px] font-bold"
                  >
                    Temp -2°C ({state.globals.temperature})
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      mutate((d) => {
                        d.globals.temperature = Math.min(8, d.globals.temperature + 2);
                      })
                    }
                    className="rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-[11px] font-bold"
                  >
                    Temp +2°C
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      mutate((d) => {
                        d.globals.oxygen = Math.max(0, d.globals.oxygen - 1);
                      })
                    }
                    className="rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-[11px] font-bold"
                  >
                    O₂ -1% ({state.globals.oxygen}%)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      mutate((d) => {
                        d.globals.oxygen = Math.min(14, d.globals.oxygen + 1);
                      })
                    }
                    className="rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-[11px] font-bold"
                  >
                    O₂ +1%
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      mutate((d) => {
                        d.globals.oceansPlaced = Math.max(0, d.globals.oceansPlaced - 1);
                      })
                    }
                    className="rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-[11px] font-bold"
                  >
                    Oceans -1 ({state.globals.oceansPlaced}/9)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      mutate((d) => {
                        d.globals.oceansPlaced = Math.min(9, d.globals.oceansPlaced + 1);
                      })
                    }
                    className="rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-[11px] font-bold"
                  >
                    Oceans +1
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      mutate((d) => {
                        d.globals.oceansPlaced = 9;
                      })
                    }
                    className="rounded border border-sky-400/60 bg-sky-500/20 px-2 py-1 text-[11px] font-bold text-sky-200"
                  >
                    Set 9 Oceans
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      mutate((d) => {
                        const p = d.players.find((pl) => pl.id === targetPlayer.id);
                        if (p) p.tr += 1;
                      })
                    }
                    className="rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-[11px] font-bold"
                  >
                    TR +1 ({targetPlayer.tr})
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      mutate((d) => {
                        const p = d.players.find((pl) => pl.id === targetPlayer.id);
                        if (p) p.tr += 5;
                      })
                    }
                    className="rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-[11px] font-bold"
                  >
                    TR +5
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      mutate((d) => {
                        d.generation += 1;
                      })
                    }
                    className="rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-[11px] font-bold"
                  >
                    Gen +1
                  </button>
                </div>
              </div>
            </>
          )}

          {tab === 'board' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="font-bold text-zinc-400">Owner:</span>
                  {[...state.players.map((p) => ({ id: p.id, name: p.name })), { id: 'neutral', name: 'Neutral' }].map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => setBrushOwnerId(o.id)}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-bold ${
                        brushOwnerId === o.id
                          ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                          : 'border-zinc-700 bg-zinc-900 text-zinc-300'
                      }`}
                    >
                      {o.name}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  data-testid="dev-start-paint-btn"
                  onClick={() => {
                    onSetBrush(
                      { kind: selectedBrushKind, ownerId: brushOwnerId },
                      { returnToDrawer: true },
                    );
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-black uppercase text-zinc-950 hover:bg-emerald-400"
                >
                  <Paintbrush className="h-3.5 w-3.5" /> Paint on Map
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                {DEV_TILE_BRUSHES.map((b) => (
                  <button
                    key={b.kind}
                    type="button"
                    data-testid={`dev-brush-${b.kind}`}
                    onClick={() => setSelectedBrushKind(b.kind)}
                    className={`rounded-lg border px-2.5 py-1.5 text-left text-xs font-bold transition ${
                      selectedBrushKind === b.kind
                        ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                        : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-600'
                    }`}
                  >
                    {b.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap gap-2 border-t border-zinc-800 pt-3">
                <button
                  type="button"
                  data-testid="dev-stamp-all-tiles-btn"
                  onClick={() =>
                    mutate((d) => {
                      stampAllShowcaseTiles(d);
                    })
                  }
                  className="rounded-lg border border-amber-400/60 bg-amber-500/20 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/35"
                >
                  Stamp All 11 Special/Capital Tiles
                </button>
                <button
                  type="button"
                  onClick={() =>
                    mutate((d) => {
                      for (const sp of d.spaces) {
                        if (sp.volcanic) sp.tile = { kind: 'special', ownerId: 'p2' };
                      }
                    })
                  }
                  className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-bold text-zinc-200 hover:border-zinc-500"
                >
                  Fill All 4 Volcanoes
                </button>
                <button
                  type="button"
                  onClick={() =>
                    mutate((d) => {
                      for (const sp of d.spaces) sp.tile = null;
                      d.globals.oceansPlaced = 0;
                    })
                  }
                  className="rounded-lg border border-red-500/50 bg-red-950/50 px-3 py-1.5 text-xs font-bold text-red-200 hover:bg-red-900/50"
                >
                  Clear All Tiles
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
