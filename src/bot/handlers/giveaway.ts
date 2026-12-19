import type { Telegraf } from 'telegraf';
import { escapeHtml } from '../../lib/format.js';
import { currentUser, type BotContext } from '../context.js';
import { answer } from '../helpers.js';

/** "🎁 Giveaway": the user's invite link and how many friends already count. */
export async function showGiveaway(ctx: BotContext): Promise<void> {
  const { giveaways, referrals } = ctx.deps.services;
  const l = ctx.locale.giveaway;
  const giveaway = await giveaways.active();
  if (!giveaway) {
    await ctx.reply(l.none);
    return;
  }
  const user = currentUser(ctx);
  const link = referrals.link(user.id);
  const [friends, subscribers] = await Promise.all([giveaways.friends(giveaway, user.id), giveaway.subscriberGoal ? giveaways.subscribers() : null]);
  const share = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(l.shareText)}`;
  await ctx.reply(
    l.screen({ prize: escapeHtml(giveaway.prize), need: giveaway.friendsNeeded, friends, link, goal: giveaway.subscriberGoal, subscribers }),
    { parse_mode: 'HTML', link_preview_options: { is_disabled: true }, reply_markup: { inline_keyboard: [[{ text: ctx.locale.referrals.shareButton, url: share }]] } },
  );
}

export function registerGiveawayHandlers(bot: Telegraf<BotContext>): void {
  bot.command('giveaway', showGiveaway);
  bot.action('gw:show', async (ctx) => {
    await answer(ctx);
    await showGiveaway(ctx);
  });
}
