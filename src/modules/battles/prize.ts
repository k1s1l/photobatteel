import type { BotSettings } from '../../generated/prisma/client.js';

export interface PrizeRules {
  base: number;
  threshold: number;
  /** Stars added per 100 paid votes over the threshold (50 = +0.5 per vote). */
  perHundred: number;
  /** With fewer paid votes than this the prize is `reduced` (0 = no such rule). */
  minVotes: number;
  reduced: number;
  /** Growth in steps: every `stepVotes` paid votes after the threshold add `stepStars` (0 = per vote). */
  stepVotes: number;
  stepStars: number;
  /** Second place gets this percent of the prize (0 = none). */
  secondPercent?: number;
  /** ...but only when the winner's prize is at least this many stars (0 = always). */
  secondFrom?: number;
}

export interface PrizeState {
  /** Prize in whole stars (halves are rounded down). */
  stars: number;
  /** Paid votes still needed: for the full prize while it is reduced, otherwise before it starts growing (0 once it grows). */
  left: number;
  paidVotes: number;
  /** Set while the prize is reduced: the full prize the battle gets at `minVotes` paid votes. */
  full?: number;
  /** With steps: the prize after the next step (reached in `left` paid votes). */
  next?: number;
  /** Second place prize in whole stars (0 = none). */
  second: number;
}

export function prizeRules(
  settings: Pick<
    BotSettings,
    'prizeEnabled' | 'prizeBase' | 'prizeThreshold' | 'prizePerHundred' | 'prizeMinVotes' | 'prizeReduced' | 'prizeStepVotes' | 'prizeStepStars' | 'prizeSecondPercent' | 'prizeSecondFrom'
  >,
): PrizeRules | null {
  return settings.prizeEnabled
    ? {
        base: settings.prizeBase,
        threshold: settings.prizeThreshold,
        perHundred: settings.prizePerHundred,
        minVotes: settings.prizeMinVotes,
        reduced: settings.prizeReduced,
        stepVotes: settings.prizeStepVotes,
        stepStars: settings.prizeStepStars,
        secondPercent: settings.prizeSecondPercent,
        secondFrom: settings.prizeSecondFrom,
      }
    : null;
}

/**
 * 300⭐; after 600 paid votes every vote adds 0.5⭐: 700 votes → 350⭐. No upper limit.
 * With a minimum (e.g. 300 votes), a battle that collects fewer paid votes gets the reduced prize (e.g. 150⭐).
 */
export function prizeFor(paidVotes: number, rules: PrizeRules): PrizeState {
  const state = firstPrize(paidVotes, rules);
  const paysSecond = state.stars >= (rules.secondFrom ?? 0);
  return { ...state, second: paysSecond ? Math.floor((state.stars * (rules.secondPercent ?? 0)) / 100) : 0 };
}

function firstPrize(paidVotes: number, rules: PrizeRules): Omit<PrizeState, 'second'> {
  if (rules.minVotes > 0 && paidVotes < rules.minVotes) {
    return { stars: rules.reduced, left: rules.minVotes - paidVotes, paidVotes, full: prizeFor(rules.minVotes, rules).stars };
  }
  // Steps: 300 votes → 300⭐, 500 → 350⭐, 700 → 400⭐ … ("+50⭐ for every 200 paid votes").
  if (rules.stepVotes > 0) {
    const steps = paidVotes >= rules.threshold ? Math.floor((paidVotes - rules.threshold) / rules.stepVotes) : -1;
    const stars = rules.base + Math.max(0, steps) * rules.stepStars;
    const nextAt = rules.threshold + (steps + 1) * rules.stepVotes;
    return { stars, left: nextAt - paidVotes, paidVotes, next: rules.base + (steps + 1) * rules.stepStars };
  }
  const over = Math.max(0, paidVotes - rules.threshold);
  return { stars: rules.base + Math.floor((over * rules.perHundred) / 100), left: Math.max(0, rules.threshold - paidVotes), paidVotes };
}

/** "0,5" for 50 per hundred. */
export function formatPerVote(perHundred: number): string {
  return String(perHundred / 100).replace('.', ',');
}
