import type { PrismaClient, User } from '../../generated/prisma/client.js';
import type { ChannelInfo, TelegramGateway } from '../contracts.js';
import type { SettingsService } from '../settings/settings.service.js';

export type BoostClaim =
  | { status: 'off' }
  /** Telegram did not answer (e.g. the bot is not an admin of the channel). */
  | { status: 'error' }
  /** The user has no active boost of the channel. */
  | { status: 'none' }
  /** Every active boost of the user was rewarded before. */
  | { status: 'already'; boosts: number }
  | { status: 'rewarded'; boosts: number; votes: number; balance: number };

/**
 * Votes for boosting the channel: a boost (Telegram Premium users have them) is
 * rewarded once with `boostVotes` votes on the balance. Telegram tells the bot
 * which boosts a user gave, so nothing has to be checked by hand.
 */
export class BoostService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly telegram: TelegramGateway,
    private readonly channel: ChannelInfo,
    private readonly settings: SettingsService,
  ) {}

  /** Telegram's page where a user boosts the channel. */
  link(): string {
    if (this.channel.username) return `https://t.me/boost/${this.channel.username}`;
    return `https://t.me/boost?c=${String(this.channel.id).replace(/^-100/, '')}`;
  }

  async votesPerBoost(): Promise<number> {
    return (await this.settings.get()).boostVotes;
  }

  async claim(user: User, now: Date = new Date()): Promise<BoostClaim> {
    const perBoost = await this.votesPerBoost();
    if (perBoost <= 0) return { status: 'off' };
    let boosts: { id: string; expiresAt: Date }[];
    try {
      boosts = await this.telegram.userBoosts(this.channel.id, Number(user.telegramId));
    } catch {
      return { status: 'error' };
    }
    const active = boosts.filter((boost) => boost.expiresAt > now);
    if (active.length === 0) return { status: 'none' };
    return this.prisma.$transaction(async (tx) => {
      // A boost id is the primary key, so each boost is rewarded once even if the user presses twice at the same moment.
      const created = await tx.boostReward.createMany({
        data: active.map((boost) => ({ boostId: boost.id, userId: user.id, votes: perBoost })),
        skipDuplicates: true,
      });
      if (created.count === 0) return { status: 'already' as const, boosts: active.length };
      const votes = created.count * perBoost;
      const updated = await tx.user.update({ where: { id: user.id }, data: { voteBalance: { increment: votes }, bonusBalance: { increment: votes } } });
      return { status: 'rewarded' as const, boosts: created.count, votes, balance: updated.voteBalance };
    });
  }
}
