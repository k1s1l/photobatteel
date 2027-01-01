import type { PrismaClient, User } from '../../generated/prisma/client.js';
import { DomainError } from '../../lib/errors.js';
import { cutText, parsePhotoId } from '../../lib/format.js';
import type { ActivityService } from '../activity/activity.service.js';

export interface TelegramProfile {
  id: number;
  username?: string | undefined;
  first_name: string;
  last_name?: string | undefined;
  language_code?: string | undefined;
  is_bot?: boolean;
}

export interface UserStats {
  user: User;
  /** Entries waiting for the start or still playing. */
  queued: number;
}

const WAITING_PHOTO_STATUSES = ['PENDING_MODERATION', 'ACCEPTED'] as const;
const LAST_ACTIVE_RESOLUTION_MS = 5 * 60_000;

export class UserService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly activity: ActivityService,
  ) {}

  /**
   * Registers a new user or refreshes profile data. Writes only when
   * something changed (or activity timestamp is stale) to keep the hot path cheap.
   */
  /**
   * Registers or refreshes a Telegram user. `privateChat` is true when the update
   * comes from the user's chat with the bot: only then can the bot write to them,
   * so only then is an earlier "can't deliver" mark cleared. Channel button presses
   * register voters too, but the bot cannot message people who never opened it.
   */
  async upsertFromTelegram(profile: TelegramProfile, options: { privateChat?: boolean } = {}): Promise<{ user: User; isNew: boolean }> {
    const privateChat = options.privateChat ?? true;
    if (!Number.isSafeInteger(profile.id) || profile.id <= 0) throw new DomainError('FORBIDDEN', {}, 'Invalid Telegram id');
    const telegramId = BigInt(profile.id);
    const firstName = cutText(profile.first_name || '', 128) || 'Участник';
    const username = (profile.username ? cutText(profile.username, 64) : null);
    const lastName = (profile.last_name ? cutText(profile.last_name, 128) : null);

    const existing = await this.prisma.user.findUnique({ where: { telegramId } });
    if (existing) {
      const changed = existing.username !== username || existing.firstName !== firstName || existing.lastName !== lastName;
      const stale = Date.now() - existing.lastActiveAt.getTime() > LAST_ACTIVE_RESOLUTION_MS;
      const reachable = privateChat && existing.botBlockedAt !== null;
      if (!changed && !stale && !reachable) return { user: existing, isNew: false };
      const user = await this.prisma.user.update({
        where: { id: existing.id },
        data: { username, firstName, lastName, lastActiveAt: new Date(), ...(privateChat ? { botBlockedAt: null } : {}) },
      });
      return { user, isNew: false };
    }

    try {
      const user = await this.prisma.user.create({
        data: {
          telegramId,
          username,
          firstName,
          lastName,
          // The bot speaks the channel's language (DEFAULT_LANGUAGE) until the user picks another with /language.
          languageCode: '',
          // Registered by a channel button press: the bot cannot write to them until they open it.
          ...(privateChat ? {} : { botBlockedAt: new Date() }),
        },
      });
      await this.activity.log({ action: 'USER_REGISTERED', userId: user.id, telegramId });
      return { user, isNew: true };
    } catch (error) {
      // Concurrent first updates from the same user: the other request won.
      const user = await this.prisma.user.findUnique({ where: { telegramId } });
      if (user) return { user, isNew: false };
      throw error;
    }
  }

  async findById(id: number): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }

  findManyByIds(ids: number[]): Promise<User[]> {
    return ids.length === 0 ? Promise.resolve([]) : this.prisma.user.findMany({ where: { id: { in: ids } } });
  }

  async findByTelegramId(telegramId: number): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { telegramId: BigInt(telegramId) } });
  }

  /**
   * Admin search: @username, a t.me link, a Telegram id, a #photo id — or part of
   * a name or username ("Женя"). Up to 10 matches, exact ones first.
   */
  async search(query: string): Promise<User[]> {
    const input = query.trim().replace(/^https?:\/\/t\.me\//i, '').replace(/^t\.me\//i, '').replace(/[\s.,!?]+$/, '');
    const exact = await this.findByQuery(input);
    if (exact) return [exact];
    const text = input.replace(/^@/, '');
    if (text.length < 2) return [];
    return this.prisma.user.findMany({
      where: {
        OR: [
          { username: { contains: text, mode: 'insensitive' } },
          { firstName: { contains: text, mode: 'insensitive' } },
          { lastName: { contains: text, mode: 'insensitive' } },
        ],
      },
      orderBy: { lastActiveAt: 'desc' },
      take: 10,
    });
  }

  /** Accepts a Telegram ID, @username or a photo ID (#0012) and returns its user. */
  async findByQuery(query: string): Promise<User | null> {
    const input = query.trim();
    if (input.startsWith('#')) {
      const photoId = parsePhotoId(input);
      if (!photoId) return null;
      const photo = await this.prisma.photo.findUnique({ where: { id: photoId }, include: { user: true } });
      return photo?.user ?? null;
    }
    if (/^\d{1,15}$/.test(input)) return this.findByTelegramId(Number(input));
    const username = input.replace(/^@/, '');
    if (!/^[A-Za-z0-9_]{3,64}$/.test(username)) return null;
    return this.prisma.user.findFirst({ where: { username: { equals: username, mode: 'insensitive' } } });
  }

  /** Explicit interface language chosen by the user (overrides the Telegram app language). */
  async setLanguage(userId: number, languageCode: string): Promise<User> {
    const user = await this.prisma.user.update({ where: { id: userId }, data: { languageCode } });
    await this.activity.log({ action: 'LANGUAGE_CHANGED', userId, details: { languageCode } });
    return user;
  }

  async giveConsent(userId: number): Promise<User> {
    const user = await this.prisma.user.update({ where: { id: userId }, data: { consentAt: new Date() } });
    await this.activity.log({ action: 'CONSENT_GIVEN', userId });
    return user;
  }

  /**
   * Blocks a user and withdraws their entries that have not started playing.
   * Entries already in duels stay (an admin can delete them). Returns the number withdrawn.
   */
  async block(targetId: number, actorUserId: number, reason: string): Promise<{ user: User; cancelledPhotos: number }> {
    return this.prisma.$transaction(async (tx) => {
      const target = await tx.user.findUnique({ where: { id: targetId } });
      if (!target) throw new DomainError('NOT_FOUND');
      if (target.isBlocked) throw new DomainError('INVALID_STATE');
      const user = await tx.user.update({
        where: { id: targetId },
        data: { isBlocked: true, blockedAt: new Date(), blockedReason: cutText(reason, 200) },
      });
      const pending = await tx.photo.findMany({
        where: { userId: targetId, status: { in: [...WAITING_PHOTO_STATUSES, 'DRAFT'] } },
        select: { id: true },
      });
      const ids = pending.map((photo) => photo.id);
      if (ids.length > 0) {
        await tx.photo.updateMany({
          where: { id: { in: ids } },
          data: { status: 'REJECTED', rejectionReason: cutText(reason, 200), moderatedById: actorUserId, moderatedAt: new Date() },
        });
      }
      await this.activity.log(
        { action: 'USER_BLOCKED', userId: actorUserId, entityType: 'User', entityId: targetId, details: { reason, cancelledPhotos: ids.length } },
        tx,
      );
      return { user, cancelledPhotos: ids.length };
    });
  }

  async unblock(targetId: number, actorUserId: number): Promise<User> {
    const result = await this.prisma.user.updateMany({
      where: { id: targetId, isBlocked: true },
      data: { isBlocked: false, blockedAt: null, blockedReason: null },
    });
    if (result.count === 0) throw new DomainError('INVALID_STATE');
    await this.activity.log({ action: 'USER_UNBLOCKED', userId: actorUserId, entityType: 'User', entityId: targetId });
    return this.prisma.user.findUniqueOrThrow({ where: { id: targetId } });
  }

  async markBotBlocked(telegramId: number): Promise<void> {
    await this.prisma.user.updateMany({ where: { telegramId: BigInt(telegramId) }, data: { botBlockedAt: new Date() } });
  }

  async getStats(userId: number): Promise<UserStats> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const queued = await this.prisma.photo.count({ where: { userId, status: { in: [...WAITING_PHOTO_STATUSES, 'IN_BATTLE'] } } });
    return { user, queued };
  }

  async list(page: number, pageSize: number): Promise<{ items: User[]; total: number }> {
    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({ orderBy: { id: 'desc' }, skip: page * pageSize, take: pageSize }),
      this.prisma.user.count(),
    ]);
    return { items, total };
  }
}
