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
/** Ticket giveaways: friends beyond this many bring no more tickets. */
export const TICKET_FRIENDS_MAX = 5;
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

export type JoinResult = 'none' | 'friends' | 'notSubscribed' | 'notInChat' | 'noPhoto' | 'joined' | 'already';

/** Tickets of one person in a ticket giveaway: 1 for the subscriptions, +1 for a photo (if the giveaway gives it), +1 per friend (up to TICKET_FRIENDS_MAX). */
export interface Tickets {
  photo: boolean;
  friends: number;
  total: number;
}

/** The channel has no discussion chat, or the bot cannot see who is in it. */
export class GiveawayChatError extends Error {
  constructor(readonly reason: 'no_chat' | 'bot_not_in_chat') {
    super(reason);
  }
}

/** Entries that count as "sent a photo to the battle" (not drafts, not rejected or withdrawn). */
const SUBMITTED = ['PENDING_MODERATION', 'ACCEPTED', 'IN_BATTLE', 'ELIMINATED', 'WINNER'] as const;

export interface DrawResult {
  giveaway: Giveaway;
  winner: User;
  friends: number;
  entrants: number;
}

/** One person's ticket numbers, in the order people joined (numbers never move). */
export interface TicketRange {
  userId: number;
  from: number;
  to: number;
}

/** A name that shows who it might be without giving the account away: "Ni***a". */
export function maskName(user: Pick<User, 'username' | 'firstName'>): string {
  const base = Array.from((user.username || user.firstName || '').trim());
  if (base.length === 0) return '***';
  if (base.length < 4) return `${base[0]}***`;
  return `${base.slice(0, 2).join('')}***${base.at(-1)}`;
}

export interface TicketStats {
  entrants: number;
  tickets: number;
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
      if (giveaway.photoRequired && !giveaway.tickets) {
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
   * Tickets of each of `userIds` (ticket giveaways): 1 each, +1 for a photo sent to
   * the battle since the start, +1 per friend counted since the start (up to 3).
   */
  async ticketCounts(giveaway: Giveaway, userIds: number[]): Promise<Map<number, Tickets>> {
    const result = new Map<number, Tickets>();
    if (userIds.length === 0) return result;
    const authors = giveaway.ticketPhoto
      ? await this.prisma.photo.findMany({
          where: { userId: { in: userIds }, ...this.photoFilter(giveaway), ...(giveaway.drawnAt ? { createdAt: { lte: giveaway.drawnAt } } : {}) },
          select: { userId: true },
          distinct: ['userId'],
        })
      : [];
    const withPhoto = new Set(authors.map((a) => a.userId));
    const groups = await this.prisma.user.groupBy({
      by: ['referredById'],
      // Counted until the draw: the published numbers must not move afterwards.
      where: { referredById: { in: userIds }, referralCountedAt: { gte: giveaway.createdAt, ...(giveaway.drawnAt ? { lte: giveaway.drawnAt } : {}) } },
      _count: { _all: true },
    });
    const friends = new Map(groups.map((g) => [g.referredById!, Math.min(g._count._all, TICKET_FRIENDS_MAX)]));
    for (const id of userIds) {
      const photo = withPhoto.has(id);
      const f = friends.get(id) ?? 0;
      result.set(id, { photo, friends: f, total: 1 + (photo ? 1 : 0) + f });
    }
    return result;
  }

  /** Everybody's ticket numbers: 1..total in the order people pressed "Take part". */
  async ticketRanges(giveaway: Giveaway): Promise<TicketRange[]> {
    const joined = await this.prisma.giveawayEntry.findMany({ where: { giveawayId: giveaway.id }, orderBy: [{ createdAt: 'asc' }, { userId: 'asc' }], select: { userId: true } });
    const order = joined.map((entry) => entry.userId);
    const counts = await this.ticketCounts(giveaway, order);
    let next = 1;
    return order.map((userId) => {
      const from = next;
      next += counts.get(userId)!.total;
      return { userId, from, to: next - 1 };
    });
  }

  /** The ticket giveaway people can look at: the running one, or the last drawn one. */
  latestTickets(): Promise<Giveaway | null> {
    return this.prisma.giveaway.findFirst({ where: { tickets: true, status: { in: ['ACTIVE', 'DRAWN'] } }, orderBy: { createdAt: 'desc' } });
  }

  /** Opens or closes the public ticket list. */
  async setTicketsListOpen(id: number, open: boolean): Promise<Giveaway | null> {
    const updated = await this.prisma.giveaway.updateMany({ where: { id, tickets: true }, data: { ticketsListOpen: open } });
    return updated.count === 0 ? null : this.prisma.giveaway.findUnique({ where: { id } });
  }

  /** One person's tickets (shown to them in the bot). */
  async ticketsOf(giveaway: Giveaway, userId: number): Promise<Tickets> {
    return (await this.ticketCounts(giveaway, [userId])).get(userId)!;
  }

  /** Who is in and how many tickets there are in all (posted before the draw). */
  async ticketStats(giveaway: Giveaway): Promise<TicketStats> {
    const ids = await this.entrantIds(giveaway);
    const counts = await this.ticketCounts(giveaway, ids);
    let tickets = 0;
    for (const t of counts.values()) tickets += t.total;
    return { entrants: ids.length, tickets };
  }

  /** Posts in the channel how many people and tickets take part (before the draw, for trust). */
  async announceTickets(id: number): Promise<TicketStats | null> {
    const giveaway = await this.prisma.giveaway.findUnique({ where: { id } });
    if (!giveaway?.tickets || giveaway.status !== 'ACTIVE') return null;
    const stats = await this.ticketStats(giveaway);
    await this.telegram.sendMessage(this.channel.id, this.locale.giveaway.channelTicketStats({ prize: escapeHtml(giveaway.prize), ...stats }), {
      parseMode: 'HTML',
      ...(giveaway.postMessageId ? { replyToMessageId: giveaway.postMessageId } : {}),
    });
    return stats;
  }

  /**
   * Starts a giveaway and posts it in the channel with a "Take part" button.
   * `friends` 0 is a simple giveaway: subscribers take part with one press and
   * the bot draws by itself at `drawAt` (`drawText` is that time for the post).
   */
  async create(
    input: { prize: string; goal: number | null; friends?: number; drawAt?: Date | null; drawText?: string; photo?: boolean; tickets?: boolean; checkMember?: number },
    actorUserId: number | null,
  ): Promise<Giveaway> {
    const tickets = !!input.tickets;
    const friendsNeeded = tickets ? 0 : (input.friends ?? GIVEAWAY_FRIENDS);
    const drawAt = friendsNeeded === 0 ? (input.drawAt ?? null) : null;
    const photoRequired = friendsNeeded === 0 && !tickets && !!input.photo;
    const prize = input.prize.replace(/\s+/g, ' ').trim();
    if (prize.length === 0 || prize.length > MAX_PRIZE_LENGTH) throw new RangeError('Invalid prize');
    if (input.goal !== null && (!Number.isSafeInteger(input.goal) || input.goal < 1 || input.goal > MAX_SUBSCRIBER_GOAL)) throw new RangeError('Invalid goal');
    if (await this.active()) throw new DomainError('INVALID_STATE');
    // Ticket giveaways need the channel's discussion chat, and the bot must be able to see its members.
    const chat = tickets ? await this.telegram.linkedChat(this.channel.id) : null;
    if (tickets && !chat) throw new GiveawayChatError('no_chat');
    if (chat && input.checkMember) {
      try {
        await this.telegram.isChatMember(chat.id, input.checkMember);
      } catch {
        throw new GiveawayChatError('bot_not_in_chat');
      }
    }

    const giveaway = await this.prisma.giveaway.create({
      data: { prize, subscriberGoal: friendsNeeded === 0 ? null : input.goal, friendsNeeded, drawAt, photoRequired, tickets, ticketPhoto: tickets && !!input.photo, chatId: chat ? BigInt(chat.id) : null, chatLink: chat?.link ?? null, createdById: actorUserId },
    });
    const text = tickets
      ? this.locale.giveaway.channelPostTickets({ prize: escapeHtml(prize), draw: drawAt ? (input.drawText ?? null) : null, max: TICKET_FRIENDS_MAX, bot: this.bot.username, photo: giveaway.ticketPhoto })
      : friendsNeeded === 0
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
    if (giveaway.tickets) return this.drawTickets(giveaway, pool, skipped, allEntrants.length, actorUserId);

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

  /**
   * Ticket draw: every ticket is a number (people in the order they joined, each
   * taking as many numbers as they have tickets); a random number wins. Whoever
   * left the channel or the chat drops out with their tickets and the draw repeats.
   */
  private async drawTickets(giveaway: Giveaway, pool: number[], skipped: Set<number>, entrants: number, actorUserId: number | null): Promise<DrawResult | null> {
    // Ticket numbers are fixed once: 1..total in the order people joined. People who
    // dropped out keep their numbers, those numbers just cannot win.
    const ranges = await this.ticketRanges(giveaway);
    const total = ranges.at(-1)?.to ?? 0;
    // Skipped people (and the previous winner on a re-draw) keep their numbers but cannot win.
    const inPool = new Set(pool);
    let alive = ranges.filter((r) => inPool.has(r.userId));
    while (alive.length > 0) {
      const aliveTotal = alive.reduce((sum, r) => sum + (r.to - r.from + 1), 0);
      let pick = randomInt(aliveTotal) + 1;
      let index = 0;
      for (; index < alive.length; index++) {
        const size = alive[index]!.to - alive[index]!.from + 1;
        if (pick <= size) break;
        pick -= size;
      }
      const range = alive[index]!;
      const ticket = range.from + pick - 1;
      const candidateId = range.userId;
      const candidate = await this.prisma.user.findUnique({ where: { id: candidateId } });
      if (!candidate || candidate.isBlocked || !(await this.isSubscribed(candidate)) || !(await this.inChat(giveaway, candidate))) {
        skipped.add(candidateId);
        alive = alive.filter((r) => r.userId !== candidateId);
        continue;
      }
      const mine = await this.ticketsOf(giveaway, candidateId);
      const updated = await this.prisma.giveaway.updateMany({
        where: { id: giveaway.id, status: giveaway.status, winnerId: giveaway.winnerId },
        data: { status: 'DRAWN', winnerId: candidateId, drawnAt: new Date(), skippedIds: [...skipped], ticketsTotal: total, winningTicket: ticket, winnerTickets: mine.total },
      });
      if (updated.count === 0) throw new DomainError('INVALID_STATE');
      const drawn = await this.prisma.giveaway.findUniqueOrThrow({ where: { id: giveaway.id } });
      if (giveaway.status === 'ACTIVE') await this.removeJoinButton(drawn);
      await this.activity.log({
        action: 'SETTINGS_UPDATED',
        userId: actorUserId,
        entityType: 'Giveaway',
        entityId: String(giveaway.id),
        details: { giveaway: 'drawn', winnerId: candidateId, entrants, tickets: total, ticket, winnerTickets: mine.total },
      });
      await this.notifications.notifyUser(candidate, (l) => l.giveaway.youWon(escapeHtml(drawn.prize)));
      return { giveaway: drawn, winner: candidate, friends: mine.friends, entrants };
    }
    return null;
  }

  /** "Take part" in a simple giveaway: only subscribers of the channel get in. */
  async join(user: User): Promise<{ result: JoinResult; giveaway: Giveaway | null }> {
    const giveaway = await this.active();
    if (!giveaway) return { result: 'none', giveaway: null };
    if (giveaway.friendsNeeded > 0) return { result: 'friends', giveaway };
    if (!(await this.isSubscribed(user))) return { result: 'notSubscribed', giveaway };
    if (giveaway.tickets && !(await this.inChat(giveaway, user))) return { result: 'notInChat', giveaway };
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
    const text = giveaway.tickets
      ? this.locale.giveaway.channelResultTickets({ prize: escapeHtml(giveaway.prize), entrants, tickets: giveaway.ticketsTotal ?? 0, ticket: giveaway.winningTicket ?? 0, winnerTickets: giveaway.winnerTickets ?? 0, list: giveaway.ticketsListOpen, bot: this.bot.username })
      : this.locale.giveaway.channelResult({ prize: escapeHtml(giveaway.prize), entrants, simple: giveaway.friendsNeeded === 0 });
    await this.telegram.sendMessage(this.channel.id, text, {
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
    if (giveaway.tickets) {
      const entered = await this.prisma.giveawayEntry.findUnique({ where: { giveawayId_userId: { giveawayId: giveaway.id, userId: inviter.id } } });
      if (entered && friends <= TICKET_FRIENDS_MAX) {
        const tickets = await this.ticketsOf(giveaway, inviter.id);
        await this.notifications.notifyUser(inviter, (l) => l.giveaway.ticketAdded({ prize: escapeHtml(giveaway.prize), friends, max: TICKET_FRIENDS_MAX, total: tickets.total }));
      }
      return;
    }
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

  /** Member of the giveaway's discussion chat (always true when the giveaway has none). */
  private async inChat(giveaway: Giveaway, user: User): Promise<boolean> {
    if (!giveaway.chatId) return true;
    try {
      return await this.telegram.isChatMember(Number(giveaway.chatId), Number(user.telegramId));
    } catch {
      return false;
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
