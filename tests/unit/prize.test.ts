import { describe, expect, it } from 'vitest';
import { formatPerVote, prizeFor } from '../../src/modules/battles/prize.js';

describe('growing prize', () => {
  const rules = { base: 300, threshold: 600, perHundred: 50, minVotes: 0, reduced: 150, stepVotes: 0, stepStars: 50 };
  it('stays at the base until the threshold, then adds half a star per vote (rounded down), without a ceiling', () => {
    expect(prizeFor(0, rules)).toEqual({ stars: 300, left: 600, paidVotes: 0, second: 0 });
    expect(prizeFor(556, rules)).toMatchObject({ stars: 300, left: 44 });
    expect(prizeFor(600, rules)).toMatchObject({ stars: 300, left: 0 });
    expect(prizeFor(601, rules)).toMatchObject({ stars: 300 });
    expect(prizeFor(700, rules)).toMatchObject({ stars: 350 });
    expect(prizeFor(30_600, rules)).toMatchObject({ stars: 15_300 });
    expect(formatPerVote(50)).toBe('0,5');
    expect(formatPerVote(100)).toBe('1');
  });
});

describe('reduced prize when few paid votes', () => {
  const rules = { base: 300, threshold: 800, perHundred: 50, minVotes: 300, reduced: 150, stepVotes: 0, stepStars: 50 };
  it('gives the reduced prize below the minimum and the full one from it, growing after the threshold', () => {
    expect(prizeFor(120, rules)).toEqual({ stars: 150, left: 180, paidVotes: 120, full: 300, second: 0 });
    expect(prizeFor(300, rules)).toEqual({ stars: 300, left: 500, paidVotes: 300, second: 0 });
    expect(prizeFor(1000, rules)).toMatchObject({ stars: 400, left: 0 });
    expect(prizeFor(50, { ...rules, minVotes: 0 })).toMatchObject({ stars: 300 });
  });
});

describe('prize steps', () => {
  const rules = { base: 300, threshold: 300, perHundred: 50, minVotes: 300, reduced: 150, stepVotes: 200, stepStars: 50 };
  it('150 below 300 votes, 300 from 300, then +50 for every 200 votes', () => {
    expect(prizeFor(220, rules)).toEqual({ stars: 150, left: 80, paidVotes: 220, full: 300, second: 0 });
    expect(prizeFor(300, rules)).toEqual({ stars: 300, left: 200, paidVotes: 300, next: 350, second: 0 });
    expect(prizeFor(477, rules)).toEqual({ stars: 300, left: 23, paidVotes: 477, next: 350, second: 0 });
    expect(prizeFor(500, rules)).toMatchObject({ stars: 350, left: 200, next: 400 });
    expect(prizeFor(1100, rules)).toMatchObject({ stars: 500, next: 550 });
  });
});

describe('second place prize', () => {
  it('gets a share of the winner prize, rounded down', async () => {
    const { prizeFor } = await import('../../src/modules/battles/prize.js');
    const rules = { base: 300, threshold: 500, perHundred: 50, minVotes: 500, reduced: 150, stepVotes: 0, stepStars: 0, secondPercent: 25 };
    expect(prizeFor(100, rules)).toMatchObject({ stars: 150, second: 37 });
    expect(prizeFor(500, rules)).toMatchObject({ stars: 300, second: 75 });
    expect(prizeFor(2900, rules)).toMatchObject({ stars: 1500, second: 375 });
    expect(prizeFor(900, { ...rules, secondPercent: 0 })).toMatchObject({ stars: 500, second: 0 });
    // Only from a big prize: 20% when the winner gets 1000⭐ or more.
    const big = { ...rules, secondPercent: 20, secondFrom: 1000 };
    expect(prizeFor(1900, big)).toMatchObject({ stars: 1000, second: 200 });
    expect(prizeFor(1898, big)).toMatchObject({ stars: 999, second: 0 });
  });
});
