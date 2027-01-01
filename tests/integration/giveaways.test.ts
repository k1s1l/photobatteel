import { beforeEach, describe, expect, it } from 'vitest';
import type { User } from '../../src/generated/prisma/client.js';
import { maskName } from '../../src/modules/giveaways/giveaway.service.js';
import { referralPayload } from '../../src/modules/referrals/referral.service.js';
import { CHANNEL, createAdmin, createEntry, createTestContext, createUser, openBattle, postPendingDuels, startBattle, type TestContext } from '../helpers/context.js';

let ctx: TestContext;
beforeEach(async () => {
  ctx = await createTestContext();
});

async function runningDuelId(): Promise<number> {
  const battle = await openBattle(ctx);
  await createEntry(ctx, await createUser(ctx));
  await createEntry(ctx, await createUser(ctx));
  await startBattle(ctx, battle.id);
  await postPendingDuels(ctx);
  return (await ctx.prisma.duel.findFirstOrThrow()).id;
}

/** `count` new friends join through the inviter's link and vote in the channel. */
async function bringFriends(inviter: User, count: number, duelId: number): Promise<User[]> {
  const friends: User[] = [];
  for (let i = 0; i < count; i += 1) {
    const friend = await createUser(ctx);
    await ctx.services.referrals.attach(friend, referralPayload(inviter.id));
    const fresh = await ctx.prisma.user.findUniqueOrThrow({ where: { id: friend.id } });
    await ctx.services.duelVotes.vote(duelId, 0, 'A', fresh);
    await ctx.services.referrals.countVote(fresh.id);
    friends.push(fresh);
  }
  return friends;
}

const sentTo = (telegramId: bigint) => ctx.telegram.callsOf('sendMessage').filter((c) => c.chatId === Number(telegramId)).map((c) => String(c.args[0]));

describe('giveaway for inviting friends', () => {
  it('posts in the channel, counts only friends brought after the start and draws a subscribed winner', async () => {
    const duelId = await runningDuelId();
    const early = await createUser(ctx);
    await bringFriends(early, 5, duelId); // before the giveaway: does not count

    const giveaway = await ctx.services.giveaways.create({ prize: 'NFT <Pepe>', goal: 1000 }, null);
    const post = ctx.telegram.callsOf('sendMessage').filter((c) => c.chatId === CHANNEL.id).at(-1)!;
    expect(String(post.args[0])).toContain('NFT &lt;Pepe&gt;');
    expect(giveaway.postMessageId).not.toBeNull();
    await expect(ctx.services.giveaways.create({ prize: 'Second', goal: null }, null)).rejects.toThrow();

    const alice = await createUser(ctx);
    const bob = await createUser(ctx);
    const aliceFriends = await bringFriends(alice, 5, duelId);
    await bringFriends(bob, 4, duelId); // one short
    expect(sentTo(alice.telegramId).some((t) => t.includes('Ты участвуешь в розыгрыше'))).toBe(true);
    expect(await ctx.services.giveaways.stats(giveaway)).toMatchObject({ entrants: 1, inviters: 2 });

    // One of Alice's friends left the channel: she no longer qualifies.
    ctx.telegram.nonMembers.add(Number(aliceFriends[0]!.telegramId));
    expect(await ctx.services.giveaways.draw(giveaway.id, null)).toBeNull();

    ctx.telegram.nonMembers.clear();
    const result = (await ctx.services.giveaways.draw(giveaway.id, null))!;
    expect(result.winner.id).toBe(alice.id);
    expect(result.giveaway.status).toBe('DRAWN');
    expect(sentTo(alice.telegramId).some((t) => t.includes('Ты выиграл'))).toBe(true);
    // The "Take part" button is removed from the post.
    expect(ctx.telegram.callsOf('editMessageReplyMarkup').at(-1)!.args).toEqual([giveaway.postMessageId, undefined]);

    // Re-draw excludes the previous winner: nobody else qualifies.
    expect(await ctx.services.giveaways.draw(giveaway.id, null)).toBeNull();

    expect(await ctx.services.giveaways.announce(giveaway.id)).toBe(true);
    expect(String(ctx.telegram.callsOf('sendMessage').at(-1)!.args[0])).toContain('Участников: 1');
  });

  it('skips a winner who unsubscribed', async () => {
    const duelId = await runningDuelId();
    const giveaway = await ctx.services.giveaways.create({ prize: 'Gift', goal: null }, null);
    const quitter = await createUser(ctx);
    const loyal = await createUser(ctx);
    await bringFriends(quitter, 5, duelId);
    await bringFriends(loyal, 6, duelId);
    ctx.telegram.nonMembers.add(Number(quitter.telegramId));
    const result = (await ctx.services.giveaways.draw(giveaway.id, null))!;
    expect(result.winner.id).toBe(loyal.id);
    expect(result.entrants).toBe(2);
  });

  it('tells admins once when the subscriber goal is reached', async () => {
    const admin = await createAdmin(ctx);
    await ctx.services.giveaways.create({ prize: 'Gift', goal: 1000 }, null);
    ctx.telegram.members = 999;
    expect(await ctx.services.giveaways.checkGoal(Date.now() + 3_600_000)).toBe(false);
    ctx.telegram.members = 1000;
    expect(await ctx.services.giveaways.checkGoal(Date.now() + 7_200_000)).toBe(true);
    expect(sentTo(admin.telegramId).some((t) => t.includes('цель 1000 достигнута'))).toBe(true);
    expect(await ctx.services.giveaways.checkGoal(Date.now() + 10_800_000)).toBe(false);
  });

  it('cancels and removes the button', async () => {
    const giveaway = await ctx.services.giveaways.create({ prize: 'Gift', goal: null }, null);
    expect(await ctx.services.giveaways.cancel(giveaway.id, null)).toBe(true);
    expect(await ctx.services.giveaways.active()).toBeNull();
    expect(ctx.telegram.callsOf('editMessageReplyMarkup')).toHaveLength(1);
    expect(await ctx.services.giveaways.cancel(giveaway.id, null)).toBe(false);
  });

  it('rejects bad input', async () => {
    await expect(ctx.services.giveaways.create({ prize: '  ', goal: null }, null)).rejects.toThrow(RangeError);
    await expect(ctx.services.giveaways.create({ prize: 'Gift', goal: 0 }, null)).rejects.toThrow(RangeError);
  });
});

describe('ticket giveaway', () => {
  const CHAT = -100555;

  it('needs the channel discussion chat, and the bot must see its members', async () => {
    await expect(ctx.services.giveaways.create({ prize: 'NFT', goal: null, tickets: true, drawAt: new Date(Date.now() + 3_600_000) }, null)).rejects.toThrow('no_chat');
    ctx.telegram.linked = { id: CHAT, link: 'https://t.me/clash_chat' };
    ctx.telegram.failNext('isChatMember', new Error('Bad Request: member list is inaccessible'));
    await expect(ctx.services.giveaways.create({ prize: 'NFT', goal: null, tickets: true, drawAt: new Date(Date.now() + 3_600_000), checkMember: 1 }, null)).rejects.toThrow('bot_not_in_chat');
    expect(await ctx.prisma.giveaway.count()).toBe(0);
  });

  it('joins only members of the channel and the chat, counts tickets for a photo and up to 3 friends, and draws by ticket', async () => {
    const duelId = await runningDuelId();
    ctx.telegram.linked = { id: CHAT, link: 'https://t.me/clash_chat' };
    const giveaway = await ctx.services.giveaways.create({ prize: 'NFT Pepe', goal: null, tickets: true, photo: true, drawAt: new Date(Date.now() + 3_600_000), drawText: 'завтра', checkMember: 1 }, null);
    expect(giveaway).toMatchObject({ tickets: true, ticketPhoto: true, chatId: BigInt(CHAT), chatLink: 'https://t.me/clash_chat', friendsNeeded: 0 });
    const post = String(ctx.telegram.callsOf('sendMessage').filter((c) => c.chatId === CHANNEL.id).at(-1)!.args[0]);
    expect(post).toContain('билет');

    // Alice already has a photo in the running battle.
    const alice = await ctx.prisma.user.findFirstOrThrow({ where: { photos: { some: { status: 'IN_BATTLE' } } } });
    const bob = await createUser(ctx);
    const carol = await createUser(ctx);

    // Bob is not in the chat yet.
    ctx.telegram.chatNonMembers.set(CHAT, new Set([Number(bob.telegramId)]));
    expect((await ctx.services.giveaways.join(bob)).result).toBe('notInChat');
    ctx.telegram.chatNonMembers.clear();

    for (const user of [alice, bob, carol]) expect((await ctx.services.giveaways.join(user)).result).toBe('joined');
    expect((await ctx.services.giveaways.join(alice)).result).toBe('already');

    // Alice: a photo since the start + 6 friends (only 5 count) = 7 tickets; Bob 1 friend = 2; Carol 1.
    await bringFriends(alice, 6, duelId);
    await bringFriends(bob, 1, duelId);
    expect(sentTo(bob.telegramId).some((t) => t.includes('+1 билет'))).toBe(true);

    const fresh = (await ctx.services.giveaways.get(giveaway.id))!;
    expect(await ctx.services.giveaways.ticketsOf(fresh, alice.id)).toEqual({ photo: true, friends: 5, total: 7 });
    expect(await ctx.services.giveaways.ticketsOf(fresh, bob.id)).toEqual({ photo: false, friends: 1, total: 2 });
    expect(await ctx.services.giveaways.ticketStats(fresh)).toEqual({ entrants: 3, tickets: 10 });
    expect(await ctx.services.giveaways.ticketRanges(fresh)).toEqual([
      { userId: alice.id, from: 1, to: 7 },
      { userId: bob.id, from: 8, to: 9 },
      { userId: carol.id, from: 10, to: 10 },
    ]);

    expect(await ctx.services.giveaways.announceTickets(giveaway.id)).toEqual({ entrants: 3, tickets: 10 });
    expect(String(ctx.telegram.callsOf('sendMessage').filter((c) => c.chatId === CHANNEL.id).at(-1)!.args[0])).toContain('Всего билетов: <b>10</b>');

    // Alice and Carol left the chat: only Bob can win. Numbers stay as announced:
    // Alice 1–7, Bob 8–9, Carol 10 (in the order they joined).
    ctx.telegram.chatNonMembers.set(CHAT, new Set([Number(alice.telegramId), Number(carol.telegramId)]));
    const result = (await ctx.services.giveaways.draw(giveaway.id, null))!;
    expect(result.winner.id).toBe(bob.id);
    expect(result.giveaway).toMatchObject({ status: 'DRAWN', ticketsTotal: 10, winnerTickets: 2 });
    expect([8, 9]).toContain(result.giveaway.winningTicket);

    // A friend counted after the draw does not move the published numbers.
    await bringFriends(carol, 1, duelId);
    const drawn = (await ctx.services.giveaways.get(giveaway.id))!;
    expect((await ctx.services.giveaways.ticketRanges(drawn)).at(-1)).toEqual({ userId: carol.id, from: 10, to: 10 });

    await ctx.services.giveaways.announce(giveaway.id);
    const announced = String(ctx.telegram.callsOf('sendMessage').filter((c) => c.chatId === CHANNEL.id).at(-1)!.args[0]);
    expect(announced).toContain(`№${result.giveaway.winningTicket}`);
  });

  it('gives a person with more tickets proportionally more wins', async () => {
    ctx.telegram.linked = { id: CHAT, link: null };
    const duelId = await runningDuelId();
    const giveaway = await ctx.services.giveaways.create({ prize: 'NFT', goal: null, tickets: true, drawAt: new Date(Date.now() + 3_600_000) }, null);
    const rich = await createUser(ctx);
    const poor = await createUser(ctx);
    await ctx.services.giveaways.join(rich);
    await ctx.services.giveaways.join(poor);
    await bringFriends(rich, 3, duelId); // 4 tickets vs 1

    let richWins = 0;
    const rounds = 200;
    for (let i = 0; i < rounds; i += 1) {
      await ctx.prisma.giveaway.update({ where: { id: giveaway.id }, data: { status: 'ACTIVE', winnerId: null, skippedIds: [] } });
      const result = (await ctx.services.giveaways.draw(giveaway.id, null))!;
      if (result.winner.id === rich.id) richWins += 1;
    }
    // Expected 80%; a wide band keeps the test stable.
    expect(richWins / rounds).toBeGreaterThan(0.65);
    expect(richWins / rounds).toBeLessThan(0.93);
  });

  it('gives no ticket for a photo when the giveaway is without the photo bonus', async () => {
    await runningDuelId();
    ctx.telegram.linked = { id: CHAT, link: null };
    const giveaway = await ctx.services.giveaways.create({ prize: 'NFT', goal: null, tickets: true, drawAt: new Date(Date.now() + 3_600_000) }, null);
    expect(giveaway.ticketPhoto).toBe(false);
    const post = String(ctx.telegram.callsOf('sendMessage').filter((c) => c.chatId === CHANNEL.id).at(-1)!.args[0]);
    expect(post).not.toContain('фото на батл');
    const withPhoto = await ctx.prisma.user.findFirstOrThrow({ where: { photos: { some: { status: 'IN_BATTLE' } } } });
    expect((await ctx.services.giveaways.join(withPhoto)).result).toBe('joined');
    expect(await ctx.services.giveaways.ticketsOf(giveaway, withPhoto.id)).toEqual({ photo: false, friends: 0, total: 1 });
  });

  it('hides names in the public list', () => {
    expect(maskName({ username: 'nikita_k', firstName: 'Никита' })).toBe('ni***k');
    expect(maskName({ username: null, firstName: 'Оля' })).toBe('О***');
    expect(maskName({ username: null, firstName: '' })).toBe('***');
  });
});
