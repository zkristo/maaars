import { CARDS_BY_ID, STANDARD_PROJECTS_BY_ID } from '@maaars/cards';
import { GameState, PlayerCommand } from '@maaars/engine';

export const MAX_LOCAL_UNDO = 40;
export const MAX_ONLINE_UNDO = 15;

export interface UndoEntry {
  state: GameState;
  actorId: string;
  label: string;
}

/**
 * Returns a short human-readable label describing a player command for Undo UI affordances.
 */
export function describeCommandLabel(command: PlayerCommand): string {
  switch (command.type) {
    case 'SUBMIT_SETUP':
      return 'Setup';
    case 'PLAY_PRELUDE':
      return `Prelude ${CARDS_BY_ID[command.cardId]?.name ?? command.cardId}`;
    case 'PLAY_CARD':
      return `Play ${CARDS_BY_ID[command.cardId]?.name ?? command.cardId}`;
    case 'USE_CARD_ACTION':
      return `Use ${CARDS_BY_ID[command.cardId]?.name ?? command.cardId}`;
    case 'STANDARD_PROJECT':
      return `${STANDARD_PROJECTS_BY_ID[command.projectId]?.name ?? 'Standard Project'}`;
    case 'CONVERT_PLANTS':
      return 'Convert Plants';
    case 'CONVERT_HEAT':
      return 'Convert Heat';
    case 'CLAIM_MILESTONE':
      return 'Claim Milestone';
    case 'FUND_AWARD':
      return 'Fund Award';
    case 'RESPOND_PROMPT':
      return 'Prompt Choice';
    case 'SUBMIT_DRAFT':
      return 'Draft Card';
    case 'SUBMIT_RESEARCH_BUY':
      return 'Research Buy';
    case 'END_TURN':
      return 'End Turn';
    case 'PASS_GENERATION':
      return 'Pass Generation';
    case 'FINAL_GREENERY_ACTION':
      return 'Final Greenery';
  }
}

/**
 * Returns true if resolving a command revealed new hidden information (cards drawn,
 * draft round advanced, setup/research transitions, or peek/prelude prompts) so online
 * multiplayer prevents undo-peeking.
 */
export function commandRevealedHiddenInfo(before: GameState, after: GameState): boolean {
  if (before.deck.length !== after.deck.length) return true;
  if (before.preludeDeck.length !== after.preludeDeck.length) return true;
  if (
    before.phase !== after.phase &&
    (after.phase === 'RESEARCH_PHASE' || before.phase === 'SETUP_CHOICE')
  ) {
    return true;
  }
  if (
    before.phase === 'RESEARCH_PHASE' &&
    after.phase === 'RESEARCH_PHASE' &&
    before.draftRound !== after.draftRound
  ) {
    return true;
  }
  if (before.players.some((p, idx) => (after.players[idx]?.hand.length ?? 0) > p.hand.length)) {
    return true;
  }
  if (
    after.pendingPrompt?.kind === 'selectCard' &&
    (after.pendingPrompt.mode === 'lookAndKeep' || after.pendingPrompt.mode === 'playPrelude') &&
    before.pendingPrompt?.id !== after.pendingPrompt.id
  ) {
    return true;
  }
  return false;
}
