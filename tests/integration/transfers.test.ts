import { beforeEach, describe, expect, it } from 'vitest';
import { ru } from '../../src/i18n/locales/ru.js';
import type { User } from '../../src/generated/prisma/client.js';
import type { BankClient, BankStatementItem } from '../../src/modules/payments/monobank.js';
import { ADMIN_TG_ID, createAdmin, createEntry, createTestContext, createUser, openBattle, postPendingDuels, startBattle, type TestContext } from '../helpers/context.js';

class FakeBank implements BankClient {
  items: BankStatementItem[] = [];
  statementCalls = 0;
  async listAccounts() {
    return [{ id: 'jar1', kind: 'jar' as const, label: 'Батли · UAH', currencyCode: 980, sendLink: 'https://send.monobank.ua/jar/X' }];
  }
  async statement() {
    this.statementCalls += 1;
    return this.items;
  }
}

let ctx: TestContext;
let bank: FakeBank;
let buyer: User;

async function enableTransfers(withBank: boolean) {
  await ctx.services.settings.update(
    { paidVotesEnabled: true, transferEnabled: true, transferDetails: '5375 4141 0000 0000', ...(withBank ? { monobankAccountId: 'jar1' } : {}) },
    null,
  );
}

const dmTo = (user: User) => ctx.telegram.callsOf('sendMessage').filter((c) => c.chatId === Number(user.telegramId)).map((c) => String(c.args[0]));
const adminTexts = () => ctx.telegram.callsOf('sendMessage').filter((c) => c.chatId === ADMIN_TG_ID).map((c) => String(c.args[0]));

describe('transfer orders', () => {
  beforeEach(async () => {
    bank = new FakeBank();
    ctx = await createTestContext({ bank });
    buyer = await createUser(ctx);
  });

  it('are offered only when enabled with payment details', async () => {
    const [pack] = await ctx.services.payments.listPackages(true);
    await ctx.services.settings.update({ paidVotesEnabled: true }, null);
    expect(await ctx.services.payments.transferAvailable()).toBe(false);
    await expect(ctx.services.payments.createTransfer(buyer, pack!.id, null)).rejects.toMatchObject({ code: 'PAYMENTS_DISABLED' });
    await enableTransfers(false);
    expect(await ctx.services.payments.transferAvailable()).toBe(true);
    const order = await ctx.services.payments.createTransfer(buyer, pack!.id, null);
    expect(order.payment).toMatchObject({ method: 'TRANSFER', status: 'PENDING', currency: 'UAH', amount: pack!.priceCard, votes: 10 });
    expect(order.payment.code).toMatch(/^PB[A-Z2-9]{5}$/);
    expect(order.details).toBe('5375 4141 0000 0000');
    expect(order.automatic).toBe(false);
  });

  it('without bank verification: claim → admins review → votes credited once', async () => {
    await createAdmin(ctx);
    await enableTransfers(false);
    const [pack] = await ctx.services.payments.listPackages(true);
    const order = await ctx.services.payments.createTransfer(buyer, pack!.id, null);
    expect(await ctx.services.payments.claimTransfer(order.payment.id, buyer)).toEqual({ automatic: false, spot: false });
    expect(adminTexts().some((t) => t.includes('Проверь перевод') && t.includes(order.payment.code!))).toBe(true);
    await expect(ctx.services.payments.claimTransfer(order.payment.id, buyer)).rejects.toMatchObject({ code: 'INVALID_STATE' });

    const admin = await ctx.prisma.user.findFirstOrThrow({ where: { telegramId: BigInt(ADMIN_TG_ID) } });
    const result = await ctx.services.payments.reviewTransfer(order.payment.id, admin.id, true);
    expect(result.kind).toBe('paid');
    expect((await ctx.prisma.user.findUniqueOrThrow({ where: { id: buyer.id } })).voteBalance).toBe(10);
    expect(dmTo(buyer).some((t) => t.includes('На баланс зачислено 10'))).toBe(true);
    await expect(ctx.services.payments.reviewTransfer(order.payment.id, admin.id, true)).rejects.toMatchObject({ code: 'INVALID_STATE' });
    expect((await ctx.prisma.user.findUniqueOrThrow({ where: { id: buyer.id } })).voteBalance).toBe(10);
  });

  it('an admin can reject a transfer', async () => {
    const admin = await createAdmin(ctx);
    await enableTransfers(false);
    const [pack] = await ctx.services.payments.listPackages(true);
    const order = await ctx.services.payments.createTransfer(buyer, pack!.id, null);
    await ctx.services.payments.claimTransfer(order.payment.id, buyer);
    expect((await ctx.services.payments.reviewTransfer(order.payment.id, admin.id, false)).kind).toBe('cancelled');
    expect((await ctx.prisma.payment.findUniqueOrThrow({ where: { id: order.payment.id } })).status).toBe('CANCELLED');
    expect(dmTo(buyer).some((t) => t.includes('не найден'))).toBe(true);
  });

  it('with Monobank: finds the transfer by code and amount and credits the chosen side of the duel', async () => {
    await enableTransfers(true);
    const battle = await openBattle(ctx);
    await createEntry(ctx, await createUser(ctx));
    await createEntry(ctx, await createUser(ctx));
    await startBattle(ctx, battle.id);
    await postPendingDuels(ctx);
    const duel = await ctx.prisma.duel.findFirstOrThrow();
    const packs = await ctx.services.payments.listPackages(true);
    const order = await ctx.services.payments.createTransfer(buyer, packs[1]!.id, duel.photoBId);
    expect(order.automatic).toBe(true);

    const code = order.payment.code!;
    const typed = `${code.slice(0, 2).toLowerCase()}-${code.slice(2)}`; // the buyer typed "pb-XXXXX"
    bank.items = [
      { id: 'other', time: 1, amount: order.payment.amount, currencyCode: 980, description: 'Від: Іван', comment: 'без коду' },
      { id: 'wrong-sum', time: 2, amount: 100, currencyCode: 980, description: 'Від: Петро', comment: code },
      { id: 'tx-1', time: 3, amount: order.payment.amount, currencyCode: 980, description: 'Від: Олена', comment: `оплата ${typed}` },
    ];
    expect(await ctx.services.payments.pollBank()).toBe(1);
    expect(await ctx.prisma.payment.findUniqueOrThrow({ where: { id: order.payment.id } })).toMatchObject({ status: 'PAID', bankTransactionId: 'tx-1' });
    expect((await ctx.prisma.duel.findUniqueOrThrow({ where: { id: duel.id } })).votesB).toBe(20);
    expect(dmTo(buyer).some((t) => t.includes('Работа получила +20'))).toBe(true);
    expect(adminTexts().some((t) => t.includes('подтверждена автоматически'))).toBe(false); // nobody pressed "I paid"

    expect(ctx.scheduler.voteRefreshes).toContain(duel.id);
  });

  it('gives 15 minutes to pay and still accepts a transfer that arrives a bit later', async () => {
    await createAdmin(ctx);
    await enableTransfers(true);
    const [pack] = await ctx.services.payments.listPackages(true);
    const order = await ctx.services.payments.createTransfer(buyer, pack!.id, null);
    expect(order.payment.expiresAt!.getTime() - order.payment.createdAt.getTime()).toBeLessThanOrEqual(15 * 60_000 + 1000);

    await ctx.services.payments.expireTransfers(new Date(Date.now() + 16 * 60_000));
    expect((await ctx.prisma.payment.findUniqueOrThrow({ where: { id: order.payment.id } })).status).toBe('CANCELLED');

    // The money arrives after the order expired: the bank check still finds it.
    bank.items = [{ id: 'late-1', time: 1, amount: order.payment.amount, currencyCode: 980, description: 'Від: Олена', comment: order.payment.code! }];
    expect(await ctx.services.payments.pollBank()).toBe(1);
    expect(await ctx.prisma.payment.findUniqueOrThrow({ where: { id: order.payment.id } })).toMatchObject({ status: 'PAID', bankTransactionId: 'late-1' });
    expect((await ctx.prisma.user.findUniqueOrThrow({ where: { id: buyer.id } })).voteBalance).toBe(10);
  });

  it('lets the buyer press "I paid" after the time ran out, but not after an admin rejected it', async () => {
    await createAdmin(ctx);
    await enableTransfers(false);
    const [pack] = await ctx.services.payments.listPackages(true);
    const order = await ctx.services.payments.createTransfer(buyer, pack!.id, null);
    await ctx.services.payments.expireTransfers(new Date(Date.now() + 16 * 60_000));
    expect(await ctx.services.payments.claimTransfer(order.payment.id, buyer)).toEqual({ automatic: false, spot: false });
    expect(adminTexts().some((t) => t.includes(order.payment.code!))).toBe(true);

    const admin = await ctx.prisma.user.findFirstOrThrow({ where: { telegramId: BigInt(ADMIN_TG_ID) } });
    await ctx.services.payments.reviewTransfer(order.payment.id, admin.id, false);
    await expect(ctx.services.payments.claimTransfer(order.payment.id, buyer)).rejects.toMatchObject({ code: 'INVALID_STATE' });
  });

  it('with the bank check confirms a transfer by itself — admins never have to press anything', async () => {
    await createAdmin(ctx);
    await enableTransfers(true);
    const [pack] = await ctx.services.payments.listPackages(true);
    const order = await ctx.services.payments.createTransfer(buyer, pack!.id, null);
    bank.items = [{ id: 'tx-fast', time: 1, amount: order.payment.amount, currencyCode: 980, description: 'Від: Олена', comment: order.payment.code! }];
    await ctx.services.payments.claimTransfer(order.payment.id, buyer);
    expect((await ctx.prisma.payment.findUniqueOrThrow({ where: { id: order.payment.id } })).status).toBe('PAID');
    // Admins only get the "payment credited" note (with the code and who sent it), no request to confirm.
    expect(adminTexts().some((t) => t.includes(order.payment.code!) && t.includes('Проверь перевод'))).toBe(false);
  });

  it('keeps a pair open while a card transfer for it waits for the admin, so the votes count in the pair', async () => {
    await createAdmin(ctx);
    await enableTransfers(false);
    const battle = await openBattle(ctx);
    await createEntry(ctx, await createUser(ctx));
    await createEntry(ctx, await createUser(ctx));
    await startBattle(ctx, battle.id);
    await postPendingDuels(ctx);
    const duel = await ctx.prisma.duel.findFirstOrThrow();
    const [pack] = await ctx.services.payments.listPackages(true);
    const order = await ctx.services.payments.createTransfer(buyer, pack!.id, duel.photoBId);
    await ctx.services.payments.claimTransfer(order.payment.id, buyer);

    // Time is up, but the transfer is not confirmed yet: the pair stays open and the admins are reminded.
    await ctx.prisma.duel.update({ where: { id: duel.id }, data: { endsAt: new Date(Date.now() - 1000) } });
    await ctx.services.battles.tick();
    const held = await ctx.prisma.duel.findUniqueOrThrow({ where: { id: duel.id } });
    expect(held.status).toBe('ACTIVE');
    expect(held.endsAt!.getTime()).toBeGreaterThan(Date.now() + 4 * 60_000);
    expect(adminTexts().some((t) => t.includes('ждёт подтверждения перевод') && t.includes(order.payment.code!))).toBe(true);

    const admin = await ctx.prisma.user.findFirstOrThrow({ where: { telegramId: BigInt(ADMIN_TG_ID) } });
    await ctx.services.payments.reviewTransfer(order.payment.id, admin.id, true);
    expect((await ctx.prisma.duel.findUniqueOrThrow({ where: { id: duel.id } })).votesB).toBe(pack!.votes);

    // With nothing pending the pair closes as usual.
    await ctx.prisma.duel.update({ where: { id: duel.id }, data: { endsAt: new Date(Date.now() - 1000) } });
    await ctx.services.battles.tick();
    expect((await ctx.prisma.duel.findUniqueOrThrow({ where: { id: duel.id } })).status).toBe('FINISHED');
  });

  it('an order not paid yet holds its pair 5 minutes from the order, once per buyer; the buyer is warned', async () => {
    await createAdmin(ctx);
    await enableTransfers(false);
    const battle = await openBattle(ctx);
    await createEntry(ctx, await createUser(ctx));
    await createEntry(ctx, await createUser(ctx));
    await startBattle(ctx, battle.id);
    await postPendingDuels(ctx);
    const duel = await ctx.prisma.duel.findFirstOrThrow();
    const [pack] = await ctx.services.payments.listPackages(true);
    const first = await ctx.services.payments.createTransfer(buyer, pack!.id, duel.photoAId);
    expect(ru.payments.transferInstructions({ amount: '20 ₴', code: 'PB1', details: '', minutes: 15, automatic: true, link: true })).toContain('5 минут');
    const ordered = Date.now();
    await ctx.prisma.duel.update({ where: { id: duel.id }, data: { endsAt: new Date(ordered - 1000), votesA: 1 } });

    // Time is up 1 s after the order: the pair waits until 5 minutes after the order.
    await ctx.services.battles.tick(new Date(ordered + 1000));
    const held = await ctx.prisma.duel.findUniqueOrThrow({ where: { id: duel.id } });
    expect(held.status).toBe('ACTIVE');
    expect(held.endsAt!.getTime()).toBeLessThanOrEqual(ordered + 5 * 60_000 + 1000);

    // Not paid in 5 minutes; a second order by the same buyer does not hold the pair again.
    await ctx.prisma.payment.update({ where: { id: first.payment.id }, data: { status: 'CANCELLED' } });
    const second = await ctx.services.payments.createTransfer(buyer, pack!.id, duel.photoAId);
    await ctx.prisma.payment.update({ where: { id: second.payment.id }, data: { createdAt: new Date(ordered + 5 * 60_000) } });
    await ctx.services.battles.tick(new Date(ordered + 5 * 60_000 + 2000));
    expect((await ctx.prisma.duel.findUniqueOrThrow({ where: { id: duel.id } })).status).toBe('FINISHED');
  });

  it('an unpaid order gets one reminder after 5 minutes, with "Pay with Stars"', async () => {
    await enableTransfers(true);
    const packs = await ctx.services.payments.listPackages(true);
    const pack = packs.find((p) => p.starsEnabled)!;
    const order = await ctx.services.payments.createTransfer(buyer, pack.id, null);
    await ctx.services.payments.expireTransfers(new Date(Date.now() + 60_000));
    expect(dmTo(buyer).some((t) => t.includes('ещё не оплачен'))).toBe(false);
    await ctx.services.payments.expireTransfers(new Date(Date.now() + 6 * 60_000));
    await ctx.services.payments.expireTransfers(new Date(Date.now() + 7 * 60_000));
    expect(dmTo(buyer).filter((t) => t.includes('ещё не оплачен') && t.includes(order.payment.code!))).toHaveLength(1);
    const call = ctx.telegram.callsOf('sendMessage').find((c) => String(c.args[0]).includes('ещё не оплачен'))!;
    expect(JSON.stringify(call.args[1])).toContain(`pay:s:${pack.id}:0`);
  });

  it('a buyer whose "I paid" was false does not hold pairs any more that day', async () => {
    await createAdmin(ctx);
    await enableTransfers(true);
    const battle = await openBattle(ctx);
    await createEntry(ctx, await createUser(ctx));
    await createEntry(ctx, await createUser(ctx));
    await startBattle(ctx, battle.id);
    await postPendingDuels(ctx);
    const duel = await ctx.prisma.duel.findFirstOrThrow();
    const [pack] = await ctx.services.payments.listPackages(true);
    const fake = await ctx.services.payments.createTransfer(buyer, pack!.id, duel.photoAId);
    await ctx.services.payments.claimTransfer(fake.payment.id, buyer);
    await ctx.prisma.payment.update({ where: { id: fake.payment.id }, data: { claimedAt: new Date(Date.now() - 11 * 60_000) } });
    await ctx.services.payments.expireTransfers();
    expect((await ctx.prisma.payment.findUniqueOrThrow({ where: { id: fake.payment.id } })).status).toBe('CANCELLED');

    const again = await ctx.services.payments.createTransfer(buyer, pack!.id, duel.photoAId);
    await ctx.services.payments.claimTransfer(again.payment.id, buyer);
    await ctx.prisma.duel.update({ where: { id: duel.id }, data: { endsAt: new Date(Date.now() - 1000), votesA: 1 } });
    await ctx.services.battles.tick();
    expect((await ctx.prisma.duel.findUniqueOrThrow({ where: { id: duel.id } })).status).toBe('FINISHED');
  });

  it('keeps holding a pair after "I paid" however long it takes, and closes it once the admin rejects the transfer', async () => {
    await createAdmin(ctx);
    await enableTransfers(false);
    const battle = await openBattle(ctx);
    await createEntry(ctx, await createUser(ctx));
    await createEntry(ctx, await createUser(ctx));
    await startBattle(ctx, battle.id);
    await postPendingDuels(ctx);
    const duel = await ctx.prisma.duel.findFirstOrThrow();
    const [pack] = await ctx.services.payments.listPackages(true);
    const order = await ctx.services.payments.createTransfer(buyer, pack!.id, duel.photoAId);
    await ctx.services.payments.claimTransfer(order.payment.id, buyer);
    await ctx.prisma.payment.update({ where: { id: order.payment.id }, data: { claimedAt: new Date(Date.now() - 31 * 60_000) } });
    await ctx.prisma.duel.update({ where: { id: duel.id }, data: { endsAt: new Date(Date.now() - 1000), votesA: 1 } });
    await ctx.services.battles.tick();
    expect((await ctx.prisma.duel.findUniqueOrThrow({ where: { id: duel.id } })).status).toBe('ACTIVE');

    const admin = await ctx.prisma.user.findFirstOrThrow({ where: { telegramId: BigInt(ADMIN_TG_ID) } });
    await ctx.services.payments.reviewTransfer(order.payment.id, admin.id, false);
    await ctx.prisma.duel.update({ where: { id: duel.id }, data: { endsAt: new Date(Date.now() - 1000) } });
    await ctx.services.battles.tick();
    expect((await ctx.prisma.duel.findUniqueOrThrow({ where: { id: duel.id } })).status).toBe('FINISHED');
  });

  it('accepts a transfer with the code that is bigger than the pack price', async () => {
    await enableTransfers(true);
    const [pack] = await ctx.services.payments.listPackages(true);
    const order = await ctx.services.payments.createTransfer(buyer, pack!.id, null);
    bank.items = [{ id: 'overpaid', time: 1, amount: order.payment.amount + 1000, currencyCode: 980, description: 'Від: Олег', comment: order.payment.code! }];
    expect(await ctx.services.payments.pollBank()).toBe(1);
    expect((await ctx.prisma.payment.findUniqueOrThrow({ where: { id: order.payment.id } })).status).toBe('PAID');
  });

  it('"check the bank" shows what Monobank returned, credits matching orders and reports errors', async () => {
    await enableTransfers(true);
    const [pack] = await ctx.services.payments.listPackages(true);
    const order = await ctx.services.payments.createTransfer(buyer, pack!.id, null);
    bank.items = [
      { id: 'd1', time: Math.floor(Date.now() / 1000), amount: 1000, currencyCode: 980, description: 'Від: Ігор', comment: 'без коду' },
      { id: 'd2', time: Math.floor(Date.now() / 1000), amount: order.payment.amount, currencyCode: 980, description: 'Від: Олена', comment: order.payment.code! },
    ];
    const result = await ctx.services.payments.diagnoseBank();
    expect(result).toMatchObject({ kind: 'ok', total: 2, credited: 1, open: 1 });
    expect(result.kind === 'ok' && result.incoming.map((i) => i.text)).toEqual(['Від: Ігор · без коду', `Від: Олена · ${order.payment.code}`]);
    expect(await ctx.services.payments.diagnoseBank()).toMatchObject({ kind: 'wait' });

    bank.statement = async () => {
      throw new Error('Monobank API responded with HTTP 403');
    };
    expect(await ctx.services.payments.diagnoseBank(new Date(Date.now() + 61_000))).toMatchObject({ kind: 'error', message: 'Monobank API responded with HTTP 403' });
  });

  it('"check the bank" says what is missing in the setup', async () => {
    await enableTransfers(false);
    expect(await ctx.services.payments.diagnoseBank()).toMatchObject({ kind: 'no_account' });
  });

  it('credits an order the moment Monobank sends the transaction to the webhook', async () => {
    await enableTransfers(true);
    const [pack] = await ctx.services.payments.listPackages(true);
    const order = await ctx.services.payments.createTransfer(buyer, pack!.id, null);
    const item = { id: 'hook-1', time: Math.floor(Date.now() / 1000), amount: order.payment.amount, currencyCode: 980, description: 'Від: Олена', comment: order.payment.code! };
    // Another account of the owner without a code: not matched by amount there.
    expect(await ctx.services.payments.handleBankWebhook({ type: 'StatementItem', data: { account: 'card-1', statementItem: { ...item, id: 'card-income', comment: '' } } })).toBe(0);
    expect(await ctx.services.payments.handleBankWebhook({ type: 'StatementItem', data: { account: 'jar1', statementItem: item } })).toBe(1);
    expect(await ctx.prisma.payment.findUniqueOrThrow({ where: { id: order.payment.id } })).toMatchObject({ status: 'PAID', bankTransactionId: 'hook-1' });
    expect(dmTo(buyer).some((t) => t.includes('Оплата прошла') || t.includes('+'))).toBe(true);
    // The same transaction again changes nothing.
    expect(await ctx.services.payments.handleBankWebhook({ type: 'StatementItem', data: { account: 'jar1', statementItem: item } })).toBe(0);
  });

  it('asks the admins at once when the bank check is failing', async () => {
    await createAdmin(ctx);
    await enableTransfers(true);
    bank.statement = async () => {
      throw new Error('Monobank API responded with HTTP 403');
    };
    const [pack] = await ctx.services.payments.listPackages(true);
    const first = await ctx.services.payments.createTransfer(buyer, pack!.id, null);
    await ctx.services.payments.claimTransfer(first.payment.id, buyer);
    expect(adminTexts().some((t) => t.includes(first.payment.code!))).toBe(true);
  });

  it('without a code credits the only open order of exactly that amount', async () => {
    await enableTransfers(true);
    const [pack] = await ctx.services.payments.listPackages(true);
    const order = await ctx.services.payments.createTransfer(buyer, pack!.id, null);
    const item = { id: 'nocode-1', time: Math.floor(Date.now() / 1000), amount: order.payment.amount, currencyCode: 980, description: 'Від: Олена', comment: '' };
    expect(await ctx.services.payments.handleBankWebhook({ type: 'StatementItem', data: { account: 'jar1', statementItem: item } })).toBe(1);
    expect((await ctx.prisma.payment.findUniqueOrThrow({ where: { id: order.payment.id } })).status).toBe('PAID');
  });

  it('without a code and two equal orders: the one who pressed "I paid" gets it, otherwise nobody', async () => {
    await enableTransfers(false);
    const [pack] = await ctx.services.payments.listPackages(true);
    const other = await createUser(ctx);
    const a = await ctx.services.payments.createTransfer(buyer, pack!.id, null);
    const b = await ctx.services.payments.createTransfer(other, pack!.id, null);
    await ctx.services.settings.update({ monobankAccountId: 'jar1' }, null);
    const item = (id: string) => ({ id, time: Math.floor(Date.now() / 1000), amount: pack!.priceCard, currencyCode: 980, description: 'Від: ?', comment: '' });
    // Nobody pressed "I paid": ambiguous, nothing credited.
    expect(await ctx.services.payments.handleBankWebhook({ type: 'StatementItem', data: { account: 'jar1', statementItem: item('amb-1') } })).toBe(0);
    await ctx.prisma.payment.update({ where: { id: b.payment.id }, data: { status: 'CLAIMED', claimedAt: new Date() } });
    expect(await ctx.services.payments.handleBankWebhook({ type: 'StatementItem', data: { account: 'jar1', statementItem: item('amb-2') } })).toBe(1);
    expect((await ctx.prisma.payment.findUniqueOrThrow({ where: { id: b.payment.id } })).status).toBe('PAID');
    expect((await ctx.prisma.payment.findUniqueOrThrow({ where: { id: a.payment.id } })).status).toBe('PENDING');
  });

  it('credits a coded transfer even when Monobank reports it on another account; tells admins when the bank check fails', async () => {
    await createAdmin(ctx);
    await enableTransfers(true);
    const [pack] = await ctx.services.payments.listPackages(true);
    const order = await ctx.services.payments.createTransfer(buyer, pack!.id, null);
    const coded = { id: 'other-acc', time: Math.floor(Date.now() / 1000), amount: order.payment.amount, currencyCode: 980, description: 'Від: Олена', comment: order.payment.code! };
    expect(await ctx.services.payments.handleBankWebhook({ type: 'StatementItem', data: { account: 'card-1', statementItem: coded } })).toBe(1);

    const second = await ctx.services.payments.createTransfer(buyer, pack!.id, null);
    bank.statement = async () => {
      throw new Error('Monobank API responded with HTTP 403');
    };
    await ctx.services.payments.pollBank(new Date(Date.now() + 61_000));
    expect(adminTexts().some((t) => t.includes('не может проверить банку') && t.includes('403'))).toBe(true);
    expect(second.payment.status).toBe('PENDING');
  });

  it('credits a late transfer without a code to the expired order of that amount and tells the admins about every payment', async () => {
    await createAdmin(ctx);
    await enableTransfers(true);
    const [pack] = await ctx.services.payments.listPackages(true);
    const order = await ctx.services.payments.createTransfer(buyer, pack!.id, null);
    await ctx.services.payments.expireTransfers(new Date(Date.now() + 16 * 60_000));
    const late = { id: 'late-nocode', time: Math.floor(Date.now() / 1000) + 60, amount: order.payment.amount, currencyCode: 980, description: 'Від: Олена', comment: '' };
    expect(await ctx.services.payments.handleBankWebhook({ type: 'StatementItem', data: { account: 'jar1', statementItem: late } })).toBe(1);
    expect((await ctx.prisma.payment.findUniqueOrThrow({ where: { id: order.payment.id } })).status).toBe('PAID');
    expect(adminTexts().some((t) => t.includes('💰') && t.includes('Засчитано автоматически'))).toBe(true);
  });

  it('reports a transfer that no order took, with buttons for the recent orders', async () => {
    await createAdmin(ctx);
    await enableTransfers(true);
    const [, pack20] = await ctx.services.payments.listPackages(true);
    const a = await ctx.services.payments.createTransfer(buyer, pack20!.id, null);
    await ctx.services.payments.createTransfer(await createUser(ctx), pack20!.id, null);
    const stray = { id: 'stray-1', time: Math.floor(Date.now() / 1000), amount: pack20!.priceCard, currencyCode: 980, description: 'Від: ?', comment: '' };
    expect(await ctx.services.payments.handleBankWebhook({ type: 'StatementItem', data: { account: 'jar1', statementItem: stray } })).toBe(0);
    const alert = ctx.telegram.callsOf('sendMessage').find((c) => c.chatId === ADMIN_TG_ID && String(c.args[0]).includes('не понял, чей это перевод'));
    expect(alert).toBeDefined();
    expect(JSON.stringify(alert!.args[1])).toContain(`a:tr:ok:${a.payment.id}`);
    // Reported once per transaction.
    await ctx.services.payments.handleBankWebhook({ type: 'StatementItem', data: { account: 'jar1', statementItem: stray } });
    expect(adminTexts().filter((t) => t.includes('не понял, чей это перевод'))).toHaveLength(1);
  });

  it('with auto-confirmation off every transfer goes to the admins and the bank is not used', async () => {
    await createAdmin(ctx);
    await enableTransfers(true);
    await ctx.services.settings.update({ bankAutoConfirm: false }, null);
    const [pack] = await ctx.services.payments.listPackages(true);
    const order = await ctx.services.payments.createTransfer(buyer, pack!.id, null);
    expect(order.automatic).toBe(false);
    const item = { id: 'off-1', time: Math.floor(Date.now() / 1000), amount: order.payment.amount, currencyCode: 980, description: 'Від: Олена', comment: order.payment.code! };
    expect(await ctx.services.payments.handleBankWebhook({ type: 'StatementItem', data: { account: 'jar1', statementItem: item } })).toBe(0);
    expect(await ctx.services.payments.claimTransfer(order.payment.id, buyer)).toEqual({ automatic: false, spot: false });
    expect(adminTexts().some((t) => t.includes('Проверь перевод') && t.includes(order.payment.code!))).toBe(true);
    expect((await ctx.prisma.payment.findUniqueOrThrow({ where: { id: order.payment.id } })).status).toBe('CLAIMED');
  });

  it('never uses one bank transaction twice and respects the Monobank rate limit', async () => {
    await enableTransfers(true);
    const [pack] = await ctx.services.payments.listPackages(true);
    const first = await ctx.services.payments.createTransfer(buyer, pack!.id, null);
    bank.items = [{ id: 'tx-1', time: 1, amount: first.payment.amount, currencyCode: 980, description: '', comment: first.payment.code! }];
    expect(await ctx.services.payments.pollBank(new Date())).toBe(1);

    // A second order with the same amount; the old transaction must not pay for it.
    const second = await ctx.services.payments.createTransfer(buyer, pack!.id, null);
    bank.items = [{ id: 'tx-1', time: 1, amount: second.payment.amount, currencyCode: 980, description: '', comment: `${first.payment.code} ${second.payment.code}` }];
    const callsBefore = bank.statementCalls;
    expect(await ctx.services.payments.pollBank(new Date())).toBe(0); // within 60 s: skipped
    expect(bank.statementCalls).toBe(callsBefore);
    expect(await ctx.services.payments.pollBank(new Date(Date.now() + 61_000))).toBe(0);
    expect((await ctx.prisma.payment.findUniqueOrThrow({ where: { id: second.payment.id } })).status).toBe('PENDING');
    expect((await ctx.prisma.user.findUniqueOrThrow({ where: { id: buyer.id } })).voteBalance).toBe(10);
  });

  it('expires unpaid orders, escalates unmatched claims to admins and cancels unanswered ones', async () => {
    await createAdmin(ctx);
    await enableTransfers(true);
    const [pack] = await ctx.services.payments.listPackages(true);
    const unpaid = await ctx.services.payments.createTransfer(buyer, pack!.id, null);
    const claimed = await ctx.services.payments.createTransfer(buyer, pack!.id, null);
    await ctx.services.payments.claimTransfer(claimed.payment.id, buyer);

    // The bank check works: admins are not bothered while the bot is still looking for the transfer…
    expect(adminTexts().filter((t) => t.includes(claimed.payment.code!))).toHaveLength(0);
    await ctx.prisma.payment.update({ where: { id: claimed.payment.id }, data: { claimedAt: new Date(Date.now() - 3 * 60_000) } });
    await ctx.services.payments.expireTransfers();
    expect(adminTexts().filter((t) => t.includes(claimed.payment.code!))).toHaveLength(0);
    // …and after 10 minutes without it the claim is cancelled by itself: the buyer is told, admins only get a note.
    await ctx.prisma.payment.update({ where: { id: claimed.payment.id }, data: { claimedAt: new Date(Date.now() - 11 * 60_000) } });
    await ctx.services.payments.expireTransfers();
    await ctx.services.payments.expireTransfers();
    expect((await ctx.prisma.payment.findUniqueOrThrow({ where: { id: claimed.payment.id } })).status).toBe('CANCELLED');
    expect(adminTexts().filter((t) => t.includes(claimed.payment.code!) && t.includes('Проверь перевод'))).toHaveLength(0);
    expect(adminTexts().filter((t) => t.includes(claimed.payment.code!) && t.includes('отменён сам'))).toHaveLength(1);
    expect(dmTo(buyer).some((t) => t.includes('в банке нет'))).toBe(true);

    // Money that comes later with the code is still found and credited.
    bank.items = [{ id: 'tx-late', time: 1, amount: claimed.payment.amount, currencyCode: 980, description: 'Від: Олена', comment: claimed.payment.code! }];
    await ctx.services.payments.pollBank(new Date(Date.now() + 2 * 60_000));
    expect((await ctx.prisma.payment.findUniqueOrThrow({ where: { id: claimed.payment.id } })).status).toBe('PAID');

    const in31min = new Date(Date.now() + 31 * 60_000);
    await ctx.services.payments.expireTransfers(in31min);
    expect((await ctx.prisma.payment.findUniqueOrThrow({ where: { id: unpaid.payment.id } })).status).toBe('CANCELLED');
    expect(dmTo(buyer).some((t) => t.includes('Время на оплату'))).toBe(true);
  });
});

describe('finding payments', () => {
  it('finds a transfer by code, buyer nick or the bank sender, and keeps who sent it', async () => {
    bank = new FakeBank();
    ctx = await createTestContext({ bank });
    buyer = await ctx.prisma.user.update({ where: { id: (await createUser(ctx)).id }, data: { username: 'olenka_k' } });
    await enableTransfers(true);
    const [pack] = await ctx.services.payments.listPackages(true);
    const order = await ctx.services.payments.createTransfer(buyer, pack!.id, null);
    bank.items = [{ id: 'tx-find', time: Math.floor(Date.now() / 1000), amount: order.payment.amount, currencyCode: 980, description: 'Від: Олена К.', comment: order.payment.code! }];
    await ctx.services.payments.pollBank(new Date(Date.now() + 2 * 60_000));
    expect((await ctx.prisma.payment.findUniqueOrThrow({ where: { id: order.payment.id } })).bankSender).toContain('Олена К.');
    for (const query of [order.payment.code!, '@olenka_k', 'Олена']) {
      expect((await ctx.services.payments.findPayments(query)).map((p) => p.id)).toContain(order.payment.id);
    }
  });
});
