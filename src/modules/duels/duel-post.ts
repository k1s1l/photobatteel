import type { InlineKeyboardButton, InlineKeyboardMarkup } from 'telegraf/types';
import type { DuelSide } from '../../generated/prisma/client.js';
import type { Locale } from '../../i18n/index.js';
import { sideNumber } from './sides.js';

export const DUEL_VOTE_PREFIX = 'd:';
export const DUEL_PAID_PREFIX = 'dp:';
export const DUEL_CLOSED = 'dx';
/** The "⏱ voting until 18:35" row: tapping it only shows the time. */
export const DUEL_TIME = 'dt';
/** The "💰 prize" row: tapping it explains how the prize grows. */
export const DUEL_PRIZE = 'dz';

export interface DuelKeyboardData {
  id: number;
  stage: number;
  /** Vote counts of the entries in order (2 for a pair, 3–4 in a group final). */
  votes: { side: DuelSide; votes: number }[];
  /** One button per row: used when the text above is short and the message narrow. */
  stacked?: boolean;
  /** "18:35" — shown under the buttons and updated when the pair is extended. */
  endsAt?: string;
  /** A challenge photo: one button "Support · 5 / 20". */
  goal?: number | null;
  /** The growing prize of the battle: stars now and paid votes left until it starts growing. */
  prize?: { stars: number; left: number; full?: number; next?: number } | null;
}

/** Two buttons per row ("1 · 2", then "3 · 4" in a group final), or one per row when stacked. */
function rowsOf(buttons: InlineKeyboardButton[], stacked = false): InlineKeyboardButton[][] {
  const perRow = stacked ? 1 : 2;
  const rows: InlineKeyboardButton[][] = [];
  for (let i = 0; i < buttons.length; i += perRow) rows.push(buttons.slice(i, i + perRow));
  return rows;
}

/** Open voting: "Support 1 · N", "Support 2 · M", … and "⭐ +1" (buy or spend paid votes in the bot). */
export function activeDuelKeyboard(locale: Locale, duel: DuelKeyboardData, paidVotes: boolean): InlineKeyboardMarkup {
  const rows = rowsOf(
    duel.votes.map(({ side, votes }) => ({
      text: duel.goal ? locale.duel.challengeButton({ votes, goal: duel.goal }) : locale.duel.voteButton({ side: sideNumber(side), votes }),
      callback_data: `${DUEL_VOTE_PREFIX}${duel.id}:${duel.stage}:${side.toLowerCase()}`,
    })),
    duel.stacked,
  );
  if (paidVotes) rows.push([{ text: locale.duel.paidButton, callback_data: `${DUEL_PAID_PREFIX}${duel.id}` }]);
  if (duel.prize) rows.push([{ text: locale.duel.prizeButton(duel.prize), callback_data: DUEL_PRIZE }]);
  if (duel.endsAt) rows.push([{ text: locale.duel.endsAtButton(duel.endsAt), callback_data: DUEL_TIME }]);
  return { inline_keyboard: rows };
}

/** Final state: counts stay visible, the winner is marked, buttons no longer vote. */
export function closedDuelKeyboard(locale: Locale, duel: DuelKeyboardData, winner: DuelSide | 'tie'): InlineKeyboardMarkup {
  const rows = rowsOf(
    duel.votes.map(({ side, votes }) => ({
      text: duel.goal
        ? `${winner === side ? '✅ ' : '❌ '}${locale.duel.challengeButton({ votes, goal: duel.goal })}`
        : `${winner === side ? '🏆 ' : ''}${locale.duel.voteButton({ side: sideNumber(side), votes })}`,
      callback_data: DUEL_CLOSED,
    })),
    duel.stacked,
  );
  rows.push([{ text: winner === 'tie' && !duel.goal ? locale.duel.tieButton : locale.duel.closedButton, callback_data: DUEL_CLOSED }]);
  return { inline_keyboard: rows };
}
