import type { Telegraf } from 'telegraf';
import { allTranslations } from '../../i18n/index.js';
import { BONUS_VOTES, FRIENDS_PER_BONUS } from '../../modules/referrals/referral.service.js';
import { currentUser, type BotContext } from '../context.js';
import { answer } from '../helpers.js';

function shareUrl(url: string, text: string): string {
  return `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
}

/**
 * "👥 Call friends": the user's pairs that are open in the channel (each with a
 * button to send it to friends), their invite link for bonus votes, and votes for
 * boosting the channel.
 */
export async function showReferrals(ctx: BotContext): Promise<void> {
  const user = currentUser(ctx);
  const { referrals, battles, boosts, giveaways } = ctx.deps.services;
  const l = ctx.locale;
  const entries = await battles.openEntries(user.id);
  const progress = await referrals.progress(user);
  const perBoost = await boosts.votesPerBoost();
  const parts = [
    l.friends.entries({ count: entries.length }),
    l.referrals.screen({ link: progress.link, counted: progress.counted % FRIENDS_PER_BONUS, need: FRIENDS_PER_BONUS, votes: BONUS_VOTES, bonuses: progress.bonuses }),
    ...(perBoost > 0 ? [l.friends.boost({ votes: perBoost })] : []),
  ];
  await ctx.reply(parts.join('\n\n'), {
    parse_mode: 'HTML',
    link_preview_options: { is_disabled: true },
    reply_markup: {
      inline_keyboard: [
        ...entries.map((entry) => [{ text: l.friends.entryButton(entry), url: shareUrl(entry.link, l.battle.shareText) }]),
        [{ text: l.referrals.shareButton, url: shareUrl(progress.link, l.referrals.shareText) }],
        ...(perBoost > 0 ? [[{ text: l.friends.boostButton, url: boosts.link() }], [{ text: l.friends.claimButton, callback_data: 'boost:claim' }]] : []),
        ...((await giveaways.active()) ? [[{ text: l.giveaway.menuButton, callback_data: 'gw:show' }]] : []),
      ],
    },
  });
}

/** "✅ Claim votes for the boost": Telegram says which boosts the user gave; new ones are rewarded once. */
async function claimBoost(ctx: BotContext): Promise<void> {
  const l = ctx.locale.friends;
  const result = await ctx.deps.services.boosts.claim(currentUser(ctx));
  switch (result.status) {
    case 'rewarded':
      await answer(ctx);
      await ctx.reply(l.claimed(result));
      return;
    case 'off':
      return answer(ctx, l.claimOff, true);
    case 'error':
      return answer(ctx, l.claimError, true);
    case 'none':
      return answer(ctx, l.claimNone, true);
    case 'already':
      return answer(ctx, l.claimAlready, true);
  }
}

export function registerReferralHandlers(bot: Telegraf<BotContext>): void {
  bot.command('invite', showReferrals);
  bot.hears(allTranslations((l) => l.menu.friends), showReferrals);
  bot.action('ref:show', async (ctx) => {
    await answer(ctx);
    await showReferrals(ctx);
  });
  bot.action('boost:claim', claimBoost);
}
