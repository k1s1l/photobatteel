import { beforeEach, describe, expect, it } from 'vitest';
import type { User } from '../../src/generated/prisma/client.js';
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
