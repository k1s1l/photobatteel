import type { Telegraf } from 'telegraf';
import { escapeHtml, formatDateTime } from '../../lib/format.js';
import { TICKET_FRIENDS_MAX } from '../../modules/giveaways/giveaway.service.js';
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
  if (giveaway.friendsNeeded === 0) return joinSimple(ctx);
  const link = referrals.link(user.id);
  const [friends, subscribers] = await Promise.all([giveaways.friends(giveaway, user.id), giveaway.subscriberGoal ? giveaways.subscribers() : null]);
  const share = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(l.shareText)}`;
  await ctx.reply(
    l.screen({ prize: escapeHtml(giveaway.prize), need: giveaway.friendsNeeded, friends, link, goal: giveaway.subscriberGoal, subscribers }),
    { parse_mode: 'HTML', link_preview_options: { is_disabled: true }, reply_markup: { inline_keyboard: [[{ text: ctx.locale.referrals.shareButton, url: share }]] } },
  );
}

/** A giveaway without friends: one press, the bot checks the subscription and writes the user in. */
async function joinSimple(ctx: BotContext): Promise<void> {
  const l = ctx.locale.giveaway;
  const { result, giveaway } = await ctx.deps.services.giveaways.join(currentUser(ctx));
  if (!giveaway || result === 'none' || result === 'friends') return showGiveaway(ctx);
  const prize = escapeHtml(giveaway.prize);
  const draw = giveaway.drawAt ? formatDateTime(giveaway.drawAt, ctx.deps.env.TIMEZONE, ctx.locale.intl) : null;
  if (result === 'notSubscribed') {
    const channel = ctx.deps.channel.username ? `https://t.me/${ctx.deps.channel.username}` : null;
    await ctx.reply(l.simpleNotSubscribed({ prize }), {
      parse_mode: 'HTML',
      reply_markup: { inline_keyboard: [...(channel ? [[{ text: l.subscribeButton, url: channel }]] : []), [{ text: l.checkButton, callback_data: 'gw:show' }]] },
    });
    return;
  }
  if (result === 'notInChat') {
    await ctx.reply(l.ticketsNotInChat({ prize }), {
      parse_mode: 'HTML',
      reply_markup: { inline_keyboard: [...(giveaway.chatLink ? [[{ text: l.chatButton, url: giveaway.chatLink }]] : []), [{ text: l.checkButton, callback_data: 'gw:show' }]] },
    });
    return;
  }
  if (giveaway.tickets) {
    const user = currentUser(ctx);
    const tickets = await ctx.deps.services.giveaways.ticketsOf(giveaway, user.id);
    const link = ctx.deps.services.referrals.link(user.id);
    const share = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(l.shareText)}`;
    await ctx.reply(l.ticketsScreen({ prize, joined: result === 'joined', ...tickets, photoCounts: giveaway.ticketPhoto, max: TICKET_FRIENDS_MAX, link, draw }), {
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
      reply_markup: { inline_keyboard: [[{ text: ctx.locale.referrals.shareButton, url: share }], [{ text: l.checkButton, callback_data: 'gw:show' }]] },
    });
    return;
  }
  if (result === 'noPhoto') {
    await ctx.reply(l.simpleNoPhoto({ prize }), { parse_mode: 'HTML', reply_markup: { inline_keyboard: [[{ text: l.checkButton, callback_data: 'gw:show' }]] } });
    return;
  }
  await ctx.reply(result === 'joined' ? l.simpleJoined({ prize, draw }) : l.simpleAlready({ prize, draw }), { parse_mode: 'HTML' });
}

export function registerGiveawayHandlers(bot: Telegraf<BotContext>): void {
  bot.command('giveaway', showGiveaway);
  bot.action('gw:show', async (ctx) => {
    await answer(ctx);
    await showGiveaway(ctx);
  });
}
