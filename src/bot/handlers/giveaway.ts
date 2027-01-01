import type { Telegraf } from 'telegraf';
import { escapeHtml, formatDateTime } from '../../lib/format.js';
import { maskName, TICKET_FRIENDS_MAX } from '../../modules/giveaways/giveaway.service.js';
import { currentUser, type BotContext } from '../context.js';
import { answer } from '../helpers.js';

/** "🎁 Giveaway": the user's invite link and how many friends already count. */
export async function showGiveaway(ctx: BotContext): Promise<void> {
  const { giveaways, referrals } = ctx.deps.services;
  const l = ctx.locale.giveaway;
  const giveaway = await giveaways.active();
  if (!giveaway) {
    // After the draw the ticket list stays open for checking the winning number.
    const last = await giveaways.latestTickets();
    await ctx.reply(l.none, last?.ticketsListOpen ? { reply_markup: { inline_keyboard: [[{ text: l.ticketsListButton, callback_data: 'gw:tl:1' }]] } } : {});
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
      reply_markup: {
        inline_keyboard: [
          [{ text: ctx.locale.referrals.shareButton, url: share }],
          ...(giveaway.ticketsListOpen ? [[{ text: l.ticketsListButton, callback_data: 'gw:tl:1' }]] : []),
          [{ text: l.checkButton, callback_data: 'gw:show' }],
        ],
      },
    });
    return;
  }
  if (result === 'noPhoto') {
    await ctx.reply(l.simpleNoPhoto({ prize }), { parse_mode: 'HTML', reply_markup: { inline_keyboard: [[{ text: l.checkButton, callback_data: 'gw:show' }]] } });
    return;
  }
  await ctx.reply(result === 'joined' ? l.simpleJoined({ prize, draw }) : l.simpleAlready({ prize, draw }), { parse_mode: 'HTML' });
}

const TICKETS_PAGE = 40;

/** The open ticket list: hidden names with their numbers, the user's own numbers on top. */
async function showTicketsList(ctx: BotContext, page: number): Promise<void> {
  const { giveaways, users } = ctx.deps.services;
  const l = ctx.locale.giveaway;
  const giveaway = await giveaways.latestTickets();
  if (!giveaway?.ticketsListOpen) {
    await answer(ctx, l.ticketsListClosed, true);
    return;
  }
  await answer(ctx);
  const ranges = await giveaways.ticketRanges(giveaway);
  const total = ranges.at(-1)?.to ?? 0;
  const pages = Math.max(1, Math.ceil(ranges.length / TICKETS_PAGE));
  const current = Math.min(page, pages);
  const slice = ranges.slice((current - 1) * TICKETS_PAGE, current * TICKETS_PAGE);
  const names = new Map((await users.findManyByIds(slice.map((r) => r.userId))).map((u) => [u.id, u]));
  const me = currentUser(ctx).id;
  const mine = ranges.find((r) => r.userId === me);
  const won = giveaway.status === 'DRAWN' ? giveaway.winningTicket : null;
  const lines = slice.map((r) => {
    const numbers = r.from === r.to ? `№${r.from}` : `№${r.from}–${r.to}`;
    const user = names.get(r.userId);
    const mark = won && won >= r.from && won <= r.to ? '🏆 ' : r.userId === me ? '👉 ' : '';
    return `${mark}${numbers} · ${escapeHtml(user ? maskName(user) : '***')} (${r.to - r.from + 1})`;
  });
  const text = [
    l.ticketsListTitle({ prize: escapeHtml(giveaway.prize), entrants: ranges.length, tickets: total, page: current, pages }),
    ...(won ? [l.ticketsListWon({ ticket: won })] : []),
    ...(mine ? [l.ticketsListMine(mine)] : []),
    '',
    lines.join('\n'),
    '',
    l.ticketsListHint,
  ].join('\n');
  const nav = [
    ...(current > 1 ? [{ text: '◀️', callback_data: `gw:tl:${current - 1}` }] : []),
    ...(current < pages ? [{ text: '▶️', callback_data: `gw:tl:${current + 1}` }] : []),
  ];
  await ctx.reply(text, { parse_mode: 'HTML', reply_markup: { inline_keyboard: nav.length > 0 ? [nav] : [] } });
}

export function registerGiveawayHandlers(bot: Telegraf<BotContext>): void {
  bot.command('giveaway', showGiveaway);
  bot.action('gw:show', async (ctx) => {
    await answer(ctx);
    await showGiveaway(ctx);
  });
  bot.action(/^gw:tl:(\d+)$/, async (ctx) => {
    const page = Number(ctx.match[1]);
    await showTicketsList(ctx, Number.isSafeInteger(page) && page > 0 ? page : 1);
  });
}
