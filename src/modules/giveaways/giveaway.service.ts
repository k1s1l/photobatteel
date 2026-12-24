import { randomInt } from 'node:crypto';
import type { Giveaway, Prisma, PrismaClient, User } from '../../generated/prisma/client.js';
import type { Locale } from '../../i18n/index.js';
import { DomainError } from '../../lib/errors.js';
import { escapeHtml } from '../../lib/format.js';
import type { Logger } from '../../lib/logger.js';
import type { ActivityService } from '../activity/activity.service.js';
import type { BotIdentity, ChannelInfo, TelegramGateway } from '../contracts.js';
import type { NotificationService } from '../notifications/notification.service.js';

export const GIVEAWAY_FRIENDS = 5;
export const MAX_PRIZE_LENGTH = 100;
export const MAX_SUBSCRIBER_GOAL = 10_000_000;
/** How often the background tick asks Telegram for the subscriber count. */
const GOAL_CHECK_EVERY_MS = 10 * 60_000;
const MEMBER_COUNT_CACHE_MS = 60_000;

export interface GiveawayStats {
  /** People who brought enough friends — they take part in the draw. */
  entrants: number;
  /** People who brought at least one friend. */
  inviters: number;
  subscribers: number | null;
}

export type JoinResult = 'none' | 'friends' | 'notSubscribed' | 'noPhoto' | 'joined' | 'already';

/** Entries that count as "sent a photo to the battle" (not drafts, not rejected or withdrawn). */
const SUBMITTED = ['PENDING_MODERATION', 'ACCEPTED', 'IN_BATTLE', 'ELIMINATED', 'WINNER'] as const;

export interface DrawResult {
  giveaway: Giveaway;
  winner: User;
  friends: number;
  entrants: number;
}

/**
 * "Invite 5 friends — take part in the draw." A friend counts once they first
 * open the bot through the inviter's link and vote in the channel (only
 * subscribers can vote), after the giveaway started. At the draw the winner and
 * enough of their friends must still be subscribed, so bought or quitting
 * accounts do not win.
 */
export class GiveawayService {
  private memberCache: { at: number; count: number } | null = null;
  private lastGoalCheck = 0;

  constructor(
    private readonly prisma: PrismaClient,
    private readonly telegram: TelegramGateway,
    private readonly channel: ChannelInfo,
    private readonly bot: BotIdentity,
    private readonly notifications: NotificationService,
    private readonly activity: ActivityService,
    private readonly locale: Locale,
    private readonly logger: Logger,
  ) {}

  /** The giveaway people can join now. */
  active(): Promise<Giveaway | null> {
    return this.prisma.giveaway.findFirst({ where: { status: 'ACTIVE' }, orderBy: { id: 'desc' } });
  }

  /** What the admin screen shows: the running giveaway, or the last drawn one. */
  latest(): Promise<Giveaway | null> {
    return this.prisma.giveaway.findFirst({ where: { status: { in: ['ACTIVE', 'DRAWN'] } }, orderBy: { id: 'desc' } });
  }

  get(id: number): Promise<Giveaway | null> {
    return this.prisma.giveaway.findUnique({ where: { id } });
  }

  joinLink(): string {
    return `https://t.me/${this.bot.username}?start=gw`;
  }

  async subscribers(now = Date.now()): Promise<number | null> {
    if (this.memberCache && now - this.memberCache.at < MEMBER_COUNT_CACHE_MS) return this.memberCache.count;
    try {
      const count = await this.telegram.memberCount(this.channel.id);
      this.memberCache = { at: now, count };
      return count;
    } catch (error) {
      this.logger.warn({ err: error }, 'Could not read the channel subscriber count');
      return this.memberCache?.count ?? null;
    }
  }

  /** Friends of `userId` counted since the giveaway started. */
  friends(giveaway: Giveaway, userId: number): Promise<number> {
    return this.prisma.user.count({ where: { referredById: userId, referralCountedAt: { gte: giveaway.createdAt } } });
  }

  /**
   * Entries that meet the photo condition: sent after the start, or in a battle that
   * was still open or running when the giveaway started (sent before it too).
   */
  private photoFilter(giveaway: Giveaway): Prisma.PhotoWhereInput {
    return {
      status: { in: [...SUBMITTED] },
      OR: [
        { createdAt: { gte: giveaway.createdAt } },
        { battle: { status: { in: ['SCHEDULED', 'RUNNING'] } } },
        { battle: { finishedAt: { gte: giveaway.createdAt } } },
      ],
    };
  }

  private async entrantIds(giveaway: Giveaway): Promise<number[]> {
    if (giveaway.friendsNeeded === 0) {
      const entries = await this.prisma.giveawayEntry.findMany({ where: { giveawayId: giveaway.id }, select: { userId: true } });
      const ids = new Set(entries.map((entry) => entry.userId));
      // With the photo condition everyone who sent a photo takes part, pressed "Take part" or not (subscription is checked at the draw).
      if (giveaway.photoRequired) {
        const authors = await this.prisma.photo.findMany({ where: this.photoFilter(giveaway), select: { userId: true }, distinct: ['userId'] });
        for (const { userId } of authors) ids.add(userId);
      }
      return [...ids];
    }
    const groups = await this.prisma.user.groupBy({
      by: ['referredById'],
      where: { referredById: { not: null }, referralCountedAt: { gte: giveaway.createdAt } },
      _count: { _all: true },
    });
    return groups.filter((g) => g.referredById !== null && g._count._all >= giveaway.friendsNeeded).map((g) => g.referredById!);
  }

  /** Who takes part (for the admin), the first `limit` by id, and how many in all. */
  async entrants(giveaway: Giveaway, limit = 100): Promise<{ users: User[]; total: number }> {
    const ids = await this.entrantIds(giveaway);
    const users = await this.prisma.user.findMany({ where: { id: { in: ids } }, orderBy: { id: 'asc' }, take: limit });
    return { users, total: ids.length };
  }

  async stats(giveaway: Giveaway): Promise<GiveawayStats> {
    if (giveaway.friendsNeeded === 0) {
      return { entrants: (await this.entrantIds(giveaway)).length, inviters: 0, subscribers: await this.subscribers() };
    }
    const groups = await this.prisma.user.groupBy({
      by: ['referredById'],
      where: { referredById: { not: null }, referralCountedAt: { gte: giveaway.createdAt } },
      _count: { _all: true },
    });
    return {
      entrants: groups.filter((g) => g._count._all >= giveaway.friendsNeeded).length,
      inviters: groups.length,
      subscribers: await this.subscribers(),
    };
  }

  /**
   * Starts a giveaway and posts it in the channel with a "Take part" button.
   * `friends` 0 is a simple giveaway: subscribers take part with one press and
   * the bot draws by itself at `drawAt` (`drawText` is that time for the post).
   */
  async create(
    input: { prize: string; goal: number | null; friends?: number; drawAt?: Date | null; drawText?: string; photo?: boolean },
    actorUserId: number | null,
  ): Promise<Giveaway> {
    const friendsNeeded = input.friends ?? GIVEAWAY_FRIENDS;
    const drawAt = friendsNeeded === 0 ? (input.drawAt ?? null) : null;
    const photoRequired = friendsNeeded === 0 && !!input.photo;
    const prize = input.prize.replace(/\s+/g, ' ').trim();
    if (prize.length === 0 || prize.length > MAX_PRIZE_LENGTH) throw new RangeError('Invalid prize');
    if (input.goal !== null && (!Number.isSafeInteger(input.goal) || input.goal < 1 || input.goal > MAX_SUBSCRIBER_GOAL)) throw new RangeError('Invalid goal');
    if (await this.active()) throw new DomainError('INVALID_STATE');

    const giveaway = await this.prisma.giveaway.create({ data: { prize, subscriberGoal: friendsNeeded === 0 ? null : input.goal, friendsNeeded, drawAt, photoRequired, createdById: actorUserId } });
    const text =
      friendsNeeded === 0
        ? this.locale.giveaway.channelPostSimple({ prize: escapeHtml(prize), draw: drawAt ? (input.drawText ?? null) : null, photo: photoRequired, bot: this.bot.username })
        : this.locale.giveaway.channelPost({ prize: escapeHtml(prize), need: giveaway.friendsNeeded, goal: input.goal });
    try {
      const post = await this.telegram.sendMessage(this.channel.id, text, {
        parseMode: 'HTML',
        disablePreview: true,
        replyMarkup: { inline_keyboard: [[{ text: this.locale.giveaway.joinButton, url: this.joinLink() }]] },
      });
      await this.activity.log({ action: 'SETTINGS_UPDATED', userId: actorUserId, entityType: 'Giveaway', entityId: String(giveaway.id), details: { giveaway: 'created', prize, goal: input.goal } });
      return await this.prisma.giveaway.update({ where: { id: giveaway.id }, data: { postMessageId: post.message_id } });
    } catch (error) {
      await this.prisma.giveaway.delete({ where: { id: giveaway.id } });
      throw error;
    }
  }

  async cancel(id: number, actorUserId: number | null): Promise<boolean> {
    const updated = await this.prisma.giveaway.updateMany({ where: { id, status: 'ACTIVE' }, data: { status: 'CANCELLED' } });
    if (updated.count === 0) return false;
    const giveaway = await this.prisma.giveaway.findUniqueOrThrow({ where: { id } });
    await this.removeJoinButton(giveaway);
    await this.activity.log({ action: 'SETTINGS_UPDATED', userId: actorUserId, entityType: 'Giveaway', entityId: String(id), details: { giveaway: 'cancelled' } });
    return true;
  }

  /**
   * Picks a random winner among people with enough friends. Called again on a
   * drawn giveaway, it replaces the current winner (who is then excluded).
   * Returns null when nobody qualifies.
   */
  async draw(id: number, actorUserId: number | null): Promise<DrawResult | null> {
    const giveaway = await this.prisma.giveaway.findUnique({ where: { id } });
    if (!giveaway || giveaway.status === 'CANCELLED') throw new DomainError('INVALID_STATE');
    const skipped = new Set([...giveaway.skippedIds, ...(giveaway.status === 'DRAWN' && giveaway.winnerId ? [giveaway.winnerId] : [])]);
    const allEntrants = await this.entrantIds(giveaway);
    const pool = allEntrants.filter((userId) => !skipped.has(userId));

    // Random order; the first candidate who passes the checks wins.
    for (let i = pool.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [pool[i], pool[j]] = [pool[j]!, pool[i]!];
    }
    for (const candidateId of pool) {
      const candidate = await this.prisma.user.findUnique({ where: { id: candidateId } });
      if (!candidate || candidate.isBlocked || !(await this.isSubscribed(candidate))) {
        skipped.add(candidateId);
        continue;
      }
      const friends = await this.subscribedFriends(giveaway, candidateId);
      if (friends < giveaway.friendsNeeded) {
        skipped.add(candidateId);
        continue;
      }
      const updated = await this.prisma.giveaway.updateMany({
        where: { id, status: giveaway.status, winnerId: giveaway.winnerId },
        data: { status: 'DRAWN', winnerId: candidateId, drawnAt: new Date(), skippedIds: [...skipped] },
      });
      if (updated.count === 0) throw new DomainError('INVALID_STATE'); // another admin drew at the same moment
      const drawn = await this.prisma.giveaway.findUniqueOrThrow({ where: { id } });
      if (giveaway.status === 'ACTIVE') await this.removeJoinButton(drawn);
      await this.activity.log({ action: 'SETTINGS_UPDATED', userId: actorUserId, entityType: 'Giveaway', entityId: String(id), details: { giveaway: 'drawn', winnerId: candidateId, entrants: allEntrants.length } });
      await this.notifications.notifyUser(candidate, (l) => l.giveaway.youWon(escapeHtml(drawn.prize)));
      return { giveaway: drawn, winner: candidate, friends, entrants: allEntrants.length };
    }
    return null;
  }

  /** "Take part" in a simple giveaway: only subscribers of the channel get in. */
  async join(user: User): Promise<{ result: JoinResult; giveaway: Giveaway | null }> {
    const giveaway = await this.active();
    if (!giveaway) return { result: 'none', giveaway: null };
    if (giveaway.friendsNeeded > 0) return { result: 'friends', giveaway };
    if (!(await this.isSubscribed(user))) return { result: 'notSubscribed', giveaway };
    if (giveaway.photoRequired) {
      const sent = await this.prisma.photo.count({ where: { userId: user.id, ...this.photoFilter(giveaway) } });
      if (sent === 0) return { result: 'noPhoto', giveaway };
    }
    const created = await this.prisma.giveawayEntry.createMany({ data: [{ giveawayId: giveaway.id, userId: user.id }], skipDuplicates: true });
    return { result: created.count > 0 ? 'joined' : 'already', giveaway };
  }

  /**
   * Background tick: a simple giveaway whose time has come is drawn and announced
   * by the bot; admins get the winner to send the prize. With nobody to draw, the
   * admins are told and the giveaway waits for them.
   */
  async drawDue(now: Date = new Date()): Promise<DrawResult | null> {
    const giveaway = await this.prisma.giveaway.findFirst({ where: { status: 'ACTIVE', drawAt: { lte: now } } });
    if (!giveaway) return null;
    // Taken off the schedule first, so a slow draw is not started twice by the next tick.
    const claimed = await this.prisma.giveaway.updateMany({ where: { id: giveaway.id, status: 'ACTIVE', drawAt: giveaway.drawAt }, data: { drawAt: null } });
    if (claimed.count === 0) return null;
    const result = await this.draw(giveaway.id, null);
    if (!result) {
      await this.notifications.notifyAdmins((l) => l.giveaway.admin.autoNobody(escapeHtml(giveaway.prize)));
      return null;
    }
    await this.announce(giveaway.id);
    const { winner } = result;
    const name = `<a href="tg://user?id=${winner.telegramId}">${escapeHtml([winner.firstName, winner.lastName].filter(Boolean).join(' ') || 'ID ' + winner.telegramId)}</a>` + (winner.username ? ` (@${escapeHtml(winner.username)})` : '');
    await this.notifications.notifyAdmins((l) => l.giveaway.admin.autoDrawn({ prize: escapeHtml(giveaway.prize), winner: name, entrants: result.entrants }), { parseMode: 'HTML' });
    return result;
  }

  /** Posts the result in the channel (the winner is not named: they get a private message). */
  async announce(id: number): Promise<boolean> {
    const giveaway = await this.prisma.giveaway.findUnique({ where: { id } });
    if (giveaway?.status !== 'DRAWN') return false;
    const entrants = (await this.entrantIds(giveaway)).length;
    await this.telegram.sendMessage(this.channel.id, this.locale.giveaway.channelResult({ prize: escapeHtml(giveaway.prize), entrants, simple: giveaway.friendsNeeded === 0 }), {
      parseMode: 'HTML',
      ...(giveaway.postMessageId ? { replyToMessageId: giveaway.postMessageId } : {}),
    });
    return true;
  }

  /** After a friend is counted: tell the inviter the moment they get into the draw. */
  async friendCounted(inviter: User): Promise<void> {
    const giveaway = await this.active();
    if (!giveaway) return;
    const friends = await this.friends(giveaway, inviter.id);
    // Progress itself is already reported by the referral note; only the moment of joining is news.
    if (friends === giveaway.friendsNeeded) await this.notifications.notifyUser(inviter, (l) => l.giveaway.joined(escapeHtml(giveaway.prize)));
  }

  /** Background tick: tells admins once when the channel reaches the subscriber goal. */
  async checkGoal(now = Date.now()): Promise<boolean> {
    if (now - this.lastGoalCheck < GOAL_CHECK_EVERY_MS) return false;
    this.lastGoalCheck = now;
    const giveaway = await this.active();
    if (!giveaway?.subscriberGoal || giveaway.goalReachedAt) return false;
    const subscribers = await this.subscribers(now);
    if (subscribers === null || subscribers < giveaway.subscriberGoal) return false;
    const marked = await this.prisma.giveaway.updateMany({ where: { id: giveaway.id, goalReachedAt: null }, data: { goalReachedAt: new Date() } });
    if (marked.count === 0) return false;
    const entrants = (await this.entrantIds(giveaway)).length;
    await this.notifications.notifyAdmins((l) => l.giveaway.admin.goalReached({ goal: giveaway.subscriberGoal!, subscribers, entrants }));
    return true;
  }

  private async isSubscribed(user: User): Promise<boolean> {
    try {
      return await this.telegram.isChatMember(this.channel.id, Number(user.telegramId));
    } catch {
      return false; // deleted account, never joined…
    }
  }

  /** Counted friends who are still subscribed (stops as soon as enough are found). */
  private async subscribedFriends(giveaway: Giveaway, userId: number): Promise<number> {
    const friends = await this.prisma.user.findMany({
      where: { referredById: userId, referralCountedAt: { gte: giveaway.createdAt }, isBlocked: false },
      orderBy: { referralCountedAt: 'asc' },
    });
    let subscribed = 0;
    for (const friend of friends) {
      if (await this.isSubscribed(friend)) subscribed++;
      if (subscribed >= giveaway.friendsNeeded) break;
    }
    return subscribed;
  }

  private async removeJoinButton(giveaway: Giveaway): Promise<void> {
    if (!giveaway.postMessageId) return;
    try {
      await this.telegram.editMessageReplyMarkup(this.channel.id, giveaway.postMessageId, undefined);
    } catch (error) {
      this.logger.warn({ err: error, giveawayId: giveaway.id }, 'Could not remove the giveaway button');
    }
  }
}
