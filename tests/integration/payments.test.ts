import { beforeEach, describe, expect, it } from 'vitest';
import type { Duel } from '../../src/generated/prisma/client.js';
import { orderPayload } from '../../src/modules/payments/payment.service.js';
import { createAdmin, createEntry, createTestContext, createUser, expireDuels, openBattle, postPendingDuels, startBattle, type TestContext } from '../helpers/context.js';

let ctx: TestContext;
beforeEach(async () => {
  ctx = await createTestContext();
  await ctx.services.settings.update({ paidVotesEnabled: true }, null);
});

/** A running battle with one active duel. */
async function activeDuel(): Promise<Duel> {
  const battle = await openBattle(ctx);
  await createEntry(ctx, await createUser(ctx));
  await createEntry(ctx, await createUser(ctx));
  await startBattle(ctx, battle.id);
  await postPendingDuels(ctx);
  return ctx.prisma.duel.findFirstOrThrow();
}

async function pay(invoice: { payload: string; currency: string; amount: number }, telegramUserId: number, chargeId = `charge-${invoice.payload}`) {
  return ctx.services.payments.completePayment({
    payload: invoice.payload,
    telegramUserId,
    currency: invoice.currency,
    totalAmount: invoice.amount,
    telegramChargeId: chargeId,
    providerChargeId: '',
  });
}

describe('vote packages', () => {
  it('creates default packages once and lets admins change prices and visibility', async () => {
    const admin = await createAdmin(ctx);
    await ctx.services.payments.ensureDefaultPackages();
    const packs = await ctx.services.payments.listPackages(true);
    expect(packs.map((p) => p.votes)).toEqual([10, 20, 50, 100]);
    await ctx.services.payments.updatePackagePrice(packs[0]!.id, 30, 3500, admin.id);
    expect(await ctx.services.payments.getPackage(packs[0]!.id)).toMatchObject({ priceStars: 30, priceCard: 3500 });
    await ctx.services.payments.togglePackage(packs[0]!.id, admin.id);
    expect(await ctx.services.payments.listPackages(true)).toHaveLength(3);
    await expect(ctx.services.payments.updatePackagePrice(packs[1]!.id, 0, 100, admin.id)).rejects.toThrow(RangeError);
  });
});

describe('buying votes for a duel side', () => {
  it('creates Stars and card invoices and refuses entries that are not being voted on', async () => {
    const duel = await activeDuel();
    const buyer = await createUser(ctx);
    const [pack] = await ctx.services.payments.listPackages(true);
    const stars = await ctx.services.payments.createInvoice(buyer, pack!.id, 'STARS', duel.photoAId);
    expect(stars).toMatchObject({ currency: 'XTR', amount: pack!.priceStars, votes: 10, payload: orderPayload(stars.payment.id) });
    expect(await ctx.services.payments.createInvoice(buyer, pack!.id, 'CARD', null)).toMatchObject({ currency: 'UAH', amount: pack!.priceCard });
    await expireDuels(ctx);
    await expect(ctx.services.payments.createInvoice(buyer, pack!.id, 'STARS', duel.photoAId)).rejects.toMatchObject({ code: 'VOTING_CLOSED' });
  });

  it('validates pre-checkout against the order', async () => {
    const buyer = await createUser(ctx);
    const other = await createUser(ctx);
    const [pack] = await ctx.services.payments.listPackages(true);
    const invoice = await ctx.services.payments.createInvoice(buyer, pack!.id, 'STARS', null);
    const base = { payload: invoice.payload, telegramUserId: Number(buyer.telegramId), currency: 'XTR', totalAmount: invoice.amount };
    expect(await ctx.services.payments.validateCheckout(base)).toBeNull();
    expect(await ctx.services.payments.validateCheckout({ ...base, totalAmount: 1 })).toBe('expired');
    expect(await ctx.services.payments.validateCheckout({ ...base, telegramUserId: Number(other.telegramId) })).toBe('expired');
    await ctx.services.settings.update({ paidVotesEnabled: false }, null);
    expect(await ctx.services.payments.validateCheckout(base)).toBe('disabled');
  });

  it('adds purchased votes to the chosen side of the current duel, exactly once', async () => {
    const duel = await activeDuel();
    const fan = await createUser(ctx);
    const packs = await ctx.services.payments.listPackages(true);
    const invoice = await ctx.services.payments.createInvoice(fan, packs[1]!.id, 'CARD', duel.photoBId);
    const result = await pay(invoice, Number(fan.telegramId));
    expect(result.creditedTo).toBe('photo');
    expect(await ctx.prisma.duel.findUniqueOrThrow({ where: { id: duel.id } })).toMatchObject({ votesA: 0, votesB: 20 });
    expect(await ctx.prisma.photo.findUniqueOrThrow({ where: { id: duel.photoBId! } })).toMatchObject({ votesCount: 20, paidVotes: 20 });
    expect(ctx.scheduler.voteRefreshes).toContain(duel.id);
    expect((await pay(invoice, Number(fan.telegramId))).alreadyProcessed).toBe(true);
    expect((await ctx.prisma.duel.findUniqueOrThrow({ where: { id: duel.id } })).votesB).toBe(20);
  });

  it('puts votes on the balance when the duel ended before the payment completed', async () => {
    const duel = await activeDuel();
    const fan = await createUser(ctx);
    const [pack] = await ctx.services.payments.listPackages(true);
    const invoice = await ctx.services.payments.createInvoice(fan, pack!.id, 'STARS', duel.photoAId);
    await expireDuels(ctx);
    expect(await pay(invoice, Number(fan.telegramId))).toMatchObject({ creditedTo: 'balance', targetUnavailable: true, balance: 10 });
  });

  it('spends balance votes on a side and never goes below zero', async () => {
    const duel = await activeDuel();
    const user = await createUser(ctx);
    await ctx.prisma.user.update({ where: { id: user.id }, data: { voteBalance: 3 } });
    const fresh = await ctx.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    const results = await Promise.allSettled(Array.from({ length: 6 }, () => ctx.services.payments.spendVotes(fresh, duel.photoAId, 1)));
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(3);
    expect((await ctx.prisma.user.findUniqueOrThrow({ where: { id: user.id } })).voteBalance).toBe(0);
    expect((await ctx.prisma.duel.findUniqueOrThrow({ where: { id: duel.id } })).votesA).toBe(3);
    await expect(ctx.services.payments.spendVotes(fresh, duel.photoAId, 1)).rejects.toMatchObject({ code: 'INSUFFICIENT_BALANCE' });
  });
});

describe('overtime', () => {
  it('extends a pair to 5 minutes from now when paid votes come in the last minutes', async () => {
    const duel = await activeDuel();
    const user = await createUser(ctx);
    await ctx.prisma.user.update({ where: { id: user.id }, data: { voteBalance: 5 } });
    const fresh = await ctx.prisma.user.findUniqueOrThrow({ where: { id: user.id } });

    // Plenty of time left: nothing changes.
    await ctx.services.payments.spendVotes(fresh, duel.photoAId, 1);
    expect((await ctx.prisma.duel.findUniqueOrThrow({ where: { id: duel.id } })).endsAt).toEqual(duel.endsAt);

    // One minute left: voting now ends 5 minutes from the paid vote, and a tick is scheduled then.
    await ctx.prisma.duel.update({ where: { id: duel.id }, data: { endsAt: new Date(Date.now() + 60_000) } });
    const before = Date.now();
    await ctx.services.payments.spendVotes(fresh, duel.photoBId!, 1);
    const extended = (await ctx.prisma.duel.findUniqueOrThrow({ where: { id: duel.id } })).endsAt!.getTime();
    expect(extended).toBeGreaterThanOrEqual(before + 5 * 60_000);
    expect(extended).toBeLessThan(before + 5 * 60_000 + 5_000);
    expect(ctx.scheduler.timedTicks.at(-1)!.at.getTime()).toBe(extended);

    // A tick at the old end does not close the pair.
    await ctx.services.battles.tick(new Date(before + 2 * 60_000));
    expect((await ctx.prisma.duel.findUniqueOrThrow({ where: { id: duel.id } })).status).toBe('ACTIVE');
  });
  it('extends an ordinary pair as long as votes come (at most 30 minutes); opening an invoice counts too', async () => {
    // Four entries: round 1 is not the final.
    const battle = await openBattle(ctx);
    for (let i = 0; i < 4; i++) await createEntry(ctx, await createUser(ctx));
    await startBattle(ctx, battle.id);
    await postPendingDuels(ctx);
    const duel = await ctx.prisma.duel.findFirstOrThrow({ where: { status: 'ACTIVE' }, orderBy: { position: 'asc' } });
    const user = await createUser(ctx);
    await ctx.prisma.user.update({ where: { id: user.id }, data: { voteBalance: 10 } });
    const fresh = await ctx.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    const nearEnd = async () => {
      const endsAt = new Date(Date.now() + 60_000);
      await ctx.prisma.duel.update({ where: { id: duel.id }, data: { endsAt } });
      return endsAt;
    };
    const current = async () => ctx.prisma.duel.findUniqueOrThrow({ where: { id: duel.id } });

    // An invoice holds the pair open and counts like a vote: opening invoices cannot keep a pair open for free.
    await nearEnd();
    const [pack] = await ctx.services.payments.listPackages(true);
    await ctx.services.payments.createInvoice(fresh, pack!.id, 'STARS', duel.photoAId);
    expect((await current()).overtimes).toBe(1);

    for (let i = 2; i <= 6; i++) {
      await nearEnd();
      await ctx.services.payments.spendVotes(fresh, duel.photoAId, 1);
      expect((await current()).overtimes).toBe(i);
    }
    // 6 × 5 minutes = 30: the next last-minute vote counts, but the end stays where it was.
    const end = await nearEnd();
    await ctx.services.payments.spendVotes(fresh, duel.photoBId!, 1);
    const after = await current();
    expect(after.endsAt).toEqual(end);
    expect(after.votesB).toBe(1);
    // Neither does an invoice extend it any more.
    await ctx.services.payments.createInvoice(fresh, pack!.id, 'STARS', duel.photoAId);
    expect((await current()).endsAt).toEqual(end);
  });
});

describe('overtime in the final and the admin switch', () => {
  it('the final goes on until nobody pays for 5 minutes, at most 30 minutes more', async () => {
    const duel = await activeDuel(); // two entries: this pair is the final
    const user = await ctx.prisma.user.update({ where: { id: (await createUser(ctx)).id }, data: { voteBalance: 20 } });
    const current = async () => ctx.prisma.duel.findUniqueOrThrow({ where: { id: duel.id } });
    for (let i = 1; i <= 6; i++) {
      await ctx.prisma.duel.update({ where: { id: duel.id }, data: { endsAt: new Date(Date.now() + 30_000) } });
      await ctx.services.payments.spendVotes(user, duel.photoAId, 1);
      expect((await current()).overtimes).toBe(i);
    }
    // 6 × 5 minutes = 30: no more.
    const end = new Date(Date.now() + 30_000);
    await ctx.prisma.duel.update({ where: { id: duel.id }, data: { endsAt: end } });
    await ctx.services.payments.spendVotes(user, duel.photoAId, 1);
    expect((await current()).endsAt).toEqual(end);
  });

  it('the admin turns overtime off: a last-second vote does not move the end', async () => {
    await ctx.services.settings.update({ overtimeMinutes: 0 }, null);
    expect(await ctx.services.payments.overtimeMinutes()).toBe(0);
    const duel = await activeDuel();
    const user = await ctx.prisma.user.update({ where: { id: (await createUser(ctx)).id }, data: { voteBalance: 5 } });
    const end = new Date(Date.now() + 30_000);
    await ctx.prisma.duel.update({ where: { id: duel.id }, data: { endsAt: end } });
    await ctx.services.payments.spendVotes(user, duel.photoAId, 1);
    expect((await ctx.prisma.duel.findUniqueOrThrow({ where: { id: duel.id } })).endsAt).toEqual(end);
  });
});

describe('paying near the end', () => {
  it('opening a Stars invoice for an entry in the last minutes extends its pair to 5 minutes', async () => {
    const duel = await activeDuel();
    await ctx.prisma.duel.update({ where: { id: duel.id }, data: { endsAt: new Date(Date.now() + 60_000) } });
    const [pack] = await ctx.services.payments.listPackages(true);
    await ctx.services.payments.createInvoice(await createUser(ctx), pack!.id, 'STARS', duel.photoAId);
    expect((await ctx.prisma.duel.findUniqueOrThrow({ where: { id: duel.id } })).endsAt!.getTime()).toBeGreaterThan(Date.now() + 4 * 60_000);
    // The new end time is shown under the vote buttons.
    expect(ctx.scheduler.voteRefreshes).toContain(duel.id);
    await ctx.services.battles.refreshButtons(duel.id);
    const markup = ctx.telegram.callsOf('editMessageReplyMarkup').at(-1)!.args[1] as { inline_keyboard: { text: string; callback_data: string }[][] };
    const time = new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Kyiv', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(
      (await ctx.prisma.duel.findUniqueOrThrow({ where: { id: duel.id } })).endsAt!,
    );
    expect(markup.inline_keyboard.flat().at(-1)).toMatchObject({ text: `⏱ Голосование до ${time}`, callback_data: 'dt' });
  });
});

describe('refunds and statistics', () => {
  it('refunds Stars and takes back votes from a duel that is still open', async () => {
    const admin = await createAdmin(ctx);
    const duel = await activeDuel();
    const fan = await createUser(ctx);
    const [pack] = await ctx.services.payments.listPackages(true);
    const invoice = await ctx.services.payments.createInvoice(fan, pack!.id, 'STARS', duel.photoAId);
    await pay(invoice, Number(fan.telegramId), 'tg-charge-1');

    const { reclaimed, payment } = await ctx.services.payments.refundStars(invoice.payment.id, admin.id);
    expect(reclaimed).toBe(10);
    expect(payment.status).toBe('REFUNDED');
    expect(ctx.telegram.callsOf('refundStarPayment')[0]).toMatchObject({ chatId: Number(fan.telegramId), args: ['tg-charge-1'] });
    expect((await ctx.prisma.duel.findUniqueOrThrow({ where: { id: duel.id } })).votesA).toBe(0);
    await expect(ctx.services.payments.refundStars(invoice.payment.id, admin.id)).rejects.toMatchObject({ code: 'INVALID_STATE' });
  });

  it('does not allow a card price below 10 UAH (Monobank minimum)', async () => {
    const admin = await createAdmin(ctx);
    const [pack] = await ctx.services.payments.listPackages(true);
    expect(pack).toMatchObject({ votes: 10, priceCard: 1000 });
    await expect(ctx.services.payments.updatePackagePrice(pack!.id, 5, 900, admin.id)).rejects.toBeInstanceOf(RangeError);
    expect(await ctx.services.payments.updatePackagePrice(pack!.id, 5, 1000, admin.id)).toMatchObject({ priceCard: 1000 });
  });

  it('summarizes revenue by method', async () => {
    const buyer = await createUser(ctx);
    const [small, medium] = await ctx.services.payments.listPackages(true);
    await pay(await ctx.services.payments.createInvoice(buyer, small!.id, 'STARS', null), Number(buyer.telegramId));
    await pay(await ctx.services.payments.createInvoice(buyer, medium!.id, 'CARD', null), Number(buyer.telegramId));
    await ctx.services.payments.createInvoice(buyer, medium!.id, 'CARD', null); // unpaid
    expect(await ctx.services.payments.stats()).toMatchObject({ paid: 2, stars: 10, cardTotal: 2000, votesSold: 30 });
  });
});

describe('growing prize', () => {
  it('counts paid votes of the whole battle: 300⭐, then +0.5⭐ per vote over 600, shown under the buttons', async () => {
    const admin = await createAdmin(ctx);
    await ctx.services.settings.update({ prizeEnabled: true, prizeBase: 300, prizeThreshold: 600, prizePerHundred: 50 }, null);
    const duel = await activeDuel();
    expect(await ctx.services.battles.prizeState(duel.battleId)).toEqual({ stars: 300, left: 600, paidVotes: 0, second: 0 });

    const buyer = await ctx.prisma.user.update({ where: { id: (await createUser(ctx)).id }, data: { voteBalance: 1000 } });
    await ctx.services.payments.spendVotes(buyer, duel.photoAId, 700);
    // Votes an admin adds by hand do not count.
    await ctx.services.battles.adjustVotes(duel.id, 'B', 50, admin.id);
    expect(await ctx.services.battles.prizeState(duel.battleId)).toEqual({ stars: 350, left: 0, paidVotes: 700, second: 0 });

    await ctx.services.battles.refreshButtons(duel.id);
    const markup = JSON.stringify(ctx.telegram.callsOf('editMessageReplyMarkup').at(-1)!.args[1]);
    expect(markup).toContain('Приз 350⭐');

    // The winner is decided: admins are told what to pay.
    await expireDuels(ctx);
    const texts = ctx.telegram.callsOf('sendMessage').map((c) => String(c.args[0]));
    expect(texts.some((t) => t.includes('Приз к выплате') && t.includes('350⭐'))).toBe(true);
  });

  it('second place gets 25% of the prize: shown under the buttons, told in a DM, admins told what to pay', async () => {
    await ctx.services.settings.update({ prizeEnabled: true, prizeBase: 300, prizeThreshold: 600, prizePerHundred: 50, prizeSecondPercent: 25, prizeSecondFrom: 0 }, null);
    const duel = await activeDuel();
    const buyer = await ctx.prisma.user.update({ where: { id: (await createUser(ctx)).id }, data: { voteBalance: 1000 } });
    await ctx.services.payments.spendVotes(buyer, duel.photoAId, 700);
    await ctx.services.payments.spendVotes(buyer, duel.photoBId!, 10);
    expect(await ctx.services.battles.prizeState(duel.battleId)).toMatchObject({ stars: 355, second: 88 });
    await ctx.services.battles.refreshButtons(duel.id);
    expect(JSON.stringify(ctx.telegram.callsOf('editMessageReplyMarkup').at(-1)!.args[1])).toContain('🥈 88⭐');

    await expireDuels(ctx);
    const runnerUp = await ctx.prisma.photo.findUniqueOrThrow({ where: { id: duel.photoBId! }, include: { user: true } });
    const calls = ctx.telegram.callsOf('sendMessage');
    expect(calls.some((c) => c.chatId === Number(runnerUp.user.telegramId) && String(c.args[0]).includes('2 место') && String(c.args[0]).includes('88⭐'))).toBe(true);
    expect(calls.some((c) => String(c.args[0]).includes('🥈 2 место') && String(c.args[0]).includes('к выплате'))).toBe(true);
  });

  it('no second prize while the winner prize is under the limit (e.g. from 1000⭐)', async () => {
    await ctx.services.settings.update({ prizeEnabled: true, prizeBase: 300, prizeThreshold: 600, prizePerHundred: 50, prizeSecondPercent: 20, prizeSecondFrom: 1000 }, null);
    const duel = await activeDuel();
    const buyer = await ctx.prisma.user.update({ where: { id: (await createUser(ctx)).id }, data: { voteBalance: 1000 } });
    await ctx.services.payments.spendVotes(buyer, duel.photoAId, 700);
    expect(await ctx.services.battles.prizeState(duel.battleId)).toMatchObject({ stars: 350, second: 0 });
    await expireDuels(ctx);
    expect(ctx.telegram.callsOf('sendMessage').some((c) => String(c.args[0]).includes('2 место'))).toBe(false);
  });

  it('edits again the pairs whose prize row fell behind (an edit Telegram refused is retried)', async () => {
    await ctx.services.settings.update({ prizeEnabled: true, prizeBase: 100, prizeThreshold: 0, prizePerHundred: 50 }, null);
    const duel = await activeDuel();
    expect((await ctx.prisma.duel.findUniqueOrThrow({ where: { id: duel.id } })).prizeShown).toBe('100:0:::0');
    const buyer = await ctx.prisma.user.update({ where: { id: (await createUser(ctx)).id }, data: { voteBalance: 100 } });
    await ctx.services.payments.spendVotes(buyer, duel.photoAId, 20);

    const t0 = Date.now() + 1000;
    ctx.scheduler.voteRefreshes.length = 0;
    await ctx.services.battles.tick(new Date(t0));
    expect(ctx.scheduler.voteRefreshes).toContain(duel.id);
    // The refresh job failed (Telegram refused): the pair still shows the old prize, so it is scheduled again later.
    ctx.scheduler.voteRefreshes.length = 0;
    await ctx.services.battles.tick(new Date(t0 + 30_000));
    expect(ctx.scheduler.voteRefreshes).not.toContain(duel.id); // not more often than every 2 minutes
    await ctx.services.battles.tick(new Date(t0 + 3 * 60_000));
    expect(ctx.scheduler.voteRefreshes).toContain(duel.id);

    // Once the edit went through, nothing more is scheduled.
    await ctx.services.battles.refreshButtons(duel.id);
    expect((await ctx.prisma.duel.findUniqueOrThrow({ where: { id: duel.id } })).prizeShown).toBe('110:0:::0');
    ctx.scheduler.voteRefreshes.length = 0;
    await ctx.services.battles.tick(new Date(t0 + 6 * 60_000));
    expect(ctx.scheduler.voteRefreshes).not.toContain(duel.id);
  });

  it('redraws the prize row when only the target prize changed (admin set 650 → 300 with no new votes)', async () => {
    await ctx.services.settings.update({ prizeEnabled: true, prizeBase: 650, prizeThreshold: 400, prizePerHundred: 50, prizeMinVotes: 400, prizeReduced: 100 }, null);
    const duel = await activeDuel();
    await ctx.services.settings.update({ prizeBase: 300 }, null);
    ctx.scheduler.voteRefreshes.length = 0;
    await ctx.services.battles.tick(new Date(Date.now() + 1000));
    expect(ctx.scheduler.voteRefreshes).toContain(duel.id);
    await ctx.services.battles.refreshButtons(duel.id);
    expect(JSON.stringify(ctx.telegram.callsOf('editMessageReplyMarkup').at(-1)!.args[1])).toContain('приз 300⭐');
  });

  it('shows nothing when switched off', async () => {
    const duel = await activeDuel();
    expect(await ctx.services.battles.prizeState(duel.battleId)).toBeNull();
    await ctx.services.battles.refreshButtons(duel.id);
    expect(JSON.stringify(ctx.telegram.callsOf('editMessageReplyMarkup').at(-1)!.args[1])).not.toContain('Приз');
  });
});

describe('gift votes, tiebreaks and reminders', () => {
  it('gift votes from the balance count in the pair but not in the prize, and go first', async () => {
    await ctx.services.settings.update({ prizeEnabled: true, prizeBase: 100, prizeThreshold: 0, prizePerHundred: 50 }, null);
    const duel = await activeDuel();
    const user = await ctx.prisma.user.update({ where: { id: (await createUser(ctx)).id }, data: { voteBalance: 10, bonusBalance: 4 } });
    await ctx.services.payments.spendVotes(user, duel.photoAId, 6);
    expect((await ctx.prisma.duel.findUniqueOrThrow({ where: { id: duel.id } })).votesA).toBe(6);
    expect(await ctx.services.battles.prizeState(duel.battleId)).toMatchObject({ paidVotes: 2, stars: 101 });
    expect(await ctx.prisma.user.findUniqueOrThrow({ where: { id: user.id } })).toMatchObject({ voteBalance: 4, bonusBalance: 0 });
  });

  it('votes an admin adds as paid (money outside the bot) grow the prize; plain added votes do not', async () => {
    await ctx.services.settings.update({ prizeEnabled: true, prizeBase: 100, prizeThreshold: 0, prizePerHundred: 50 }, null);
    const admin = await createAdmin(ctx);
    const duel = await activeDuel();
    await ctx.services.battles.adjustVotes(duel.id, 'A', 10, admin.id);
    expect(await ctx.services.battles.prizeState(duel.battleId)).toMatchObject({ paidVotes: 0 });
    await ctx.services.battles.adjustVotes(duel.id, 'B', 22, admin.id, true);
    expect(await ctx.services.battles.prizeState(duel.battleId)).toMatchObject({ paidVotes: 22, stars: 111 });
    expect((await ctx.prisma.duel.findUniqueOrThrow({ where: { id: duel.id } })).votesB).toBe(22);
    await expect(ctx.services.battles.adjustVotes(duel.id, 'B', -5, admin.id, true)).rejects.toThrow(RangeError);
  });

  it('a tie re-votes from zero: bought votes are not returned and stay in the prize', async () => {
    await ctx.services.settings.update({ prizeEnabled: true, prizeBase: 100, prizeThreshold: 0, prizePerHundred: 50 }, null);
    const duel = await activeDuel();
    const a = await ctx.prisma.user.update({ where: { id: (await createUser(ctx)).id }, data: { voteBalance: 5 } });
    const b = await ctx.prisma.user.update({ where: { id: (await createUser(ctx)).id }, data: { voteBalance: 5 } });
    await ctx.services.payments.spendVotes(a, duel.photoAId, 5);
    await ctx.services.payments.spendVotes(b, duel.photoBId!, 5);
    await expireDuels(ctx);
    expect((await ctx.prisma.duel.findUniqueOrThrow({ where: { id: duel.id } })).stage).toBe(1);
    expect((await ctx.prisma.user.findUniqueOrThrow({ where: { id: a.id } })).voteBalance).toBe(0);
    expect(await ctx.services.battles.prizeState(duel.battleId)).toMatchObject({ paidVotes: 10 });
  });
});

describe('pack rules for money and Stars', () => {
  it('sells 10 votes only for money, and paying to the jar gives bonus votes', async () => {
    ctx = await createTestContext({ realPackages: true });
    await ctx.services.settings.update({ paidVotesEnabled: true, transferEnabled: true, transferDetails: 'https://send.monobank.ua/jar/X' }, null);
    const packs = await ctx.services.payments.listPackages(true);
    const ten = packs.find((p) => p.votes === 10)!;
    const fifty = packs.find((p) => p.votes === 50)!;
    expect(ten).toMatchObject({ starsEnabled: false, bonusCard: 1 });
    const buyer = await createUser(ctx);
    await expect(ctx.services.payments.createInvoice(buyer, ten.id, 'STARS', null)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect((await ctx.services.payments.createInvoice(buyer, fifty.id, 'STARS', null)).votes).toBe(50);
    const order = await ctx.services.payments.createTransfer(buyer, fifty.id, null);
    expect(order.payment).toMatchObject({ votes: 60, amount: 5000 });

    const admin = await createAdmin(ctx);
    await ctx.services.payments.setPackageBonus(fifty.id, 15, admin.id);
    expect((await ctx.services.payments.createTransfer(buyer, fifty.id, null)).payment.votes).toBe(65);
    await ctx.services.payments.toggleStars(ten.id, admin.id);
    expect((await ctx.services.payments.createInvoice(buyer, ten.id, 'STARS', null)).votes).toBe(10);
  });
});
