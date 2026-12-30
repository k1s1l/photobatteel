import type { Telegraf } from 'telegraf';
import type { InlineKeyboardMarkup } from 'telegraf/types';
import { allTranslations } from '../../i18n/index.js';
import { displayName, escapeHtml, formatCardPrice } from '../../lib/format.js';
import { getState, setState, type BotContext, type SupportTopic, currentUser } from '../context.js';
import { answer, matchInt, respond } from '../helpers.js';
import { button, inline } from '../keyboards.js';

const TOPICS: SupportTopic[] = ['nocode', 'novotes', 'prize', 'battle', 'coop', 'other'];
const ANSWERED: SupportTopic[] = ['nocode', 'novotes', 'prize', 'battle'];
/** One support message per this many ms from a user. */
const FLOOD_MS = 30_000;

const MENU_BUTTONS = new Set(
  (['submit', 'votes', 'battle', 'friends', 'finalSpot', 'rules', 'help', 'admin'] as const).flatMap((key) => allTranslations((l) => l.menu[key])),
);

function isTopic(value: string | undefined): value is SupportTopic {
  return !!value && (TOPICS as string[]).includes(value);
}

/** The 🆘 menu: topics with instant answers, then "write to support". */
export async function showSupport(ctx: BotContext): Promise<void> {
  const l = ctx.locale.support;
  const rows = [];
  for (let i = 0; i < TOPICS.length; i += 2) rows.push(TOPICS.slice(i, i + 2).map((topic) => button(l.topics[topic], `sup:t:${topic}`)));
  await respond(ctx, l.menu, { keyboard: inline(rows) });
}

/** A message the user sends to support: copied to every admin with reply buttons. */
async function forwardToAdmins(ctx: BotContext, topic: SupportTopic): Promise<boolean> {
  const message = ctx.message;
  if (!message || !ctx.chat) return false;
  const user = currentUser(ctx);
  const { notifications } = ctx.deps.services;
  const ids = await notifications.adminChatIds();
  let delivered = 0;
  for (const adminId of ids) {
    const locale = notifications.localeFor({ telegramId: adminId, languageCode: (await ctx.deps.services.users.findByTelegramId(adminId))?.languageCode ?? null });
    const s = locale.support;
    const keyboard: InlineKeyboardMarkup = inline([
      [button(s.replyButton, `sup:r:${user.id}`), button(s.grantButton, `sup:g:${user.id}`)],
      [button(s.profileButton, `a:u:${user.id}`), button(s.paymentsButton, `a:upay:${user.id}`)],
    ]);
    try {
      await ctx.deps.gateway.sendMessage(
        adminId,
        s.toAdmin({ topic: s.topics[topic], name: escapeHtml(displayName(user)), username: user.username, telegramId: String(user.telegramId), balance: user.voteBalance }),
        { parseMode: 'HTML', disablePreview: true },
      );
      await ctx.deps.gateway.copyMessage(adminId, ctx.chat.id, message.message_id, { replyMarkup: keyboard });
      delivered += 1;
    } catch (error) {
      ctx.deps.logger.warn({ err: error, adminId }, 'Failed to pass a support message to an admin');
    }
  }
  return delivered > 0;
}

function hasContent(ctx: BotContext): boolean {
  const message = ctx.message;
  return !!message && ('text' in message || 'photo' in message || 'video' in message || 'document' in message);
}

/** Dialog steps of support (user message, admin reply, admin crediting votes). Runs before media and menu handlers. */
async function supportRouter(ctx: BotContext, next: () => Promise<void>): Promise<void> {
  const state = getState(ctx);
  const message = ctx.message;
  if (!message || !state || (state.kind !== 'support' && state.kind !== 'support_reply' && state.kind !== 'support_grant')) return next();
  const text = 'text' in message ? message.text.trim() : undefined;
  // Menu buttons and commands leave the dialog.
  if (text && (MENU_BUTTONS.has(text) || text.startsWith('/'))) {
    setState(ctx, undefined);
    return next();
  }
  const l = ctx.locale.support;

  if (state.kind === 'support') {
    if (!hasContent(ctx)) {
      await ctx.reply(l.unsupported);
      return;
    }
    const last = ctx.session?.supportAt ?? 0;
    const wait = FLOOD_MS - (Date.now() - last);
    if (wait > 0) {
      await ctx.reply(l.tooFast(Math.ceil(wait / 1000)));
      return;
    }
    if (!(await forwardToAdmins(ctx, state.topic))) {
      await ctx.reply(l.failed);
      return;
    }
    setState(ctx, undefined);
    if (ctx.session) ctx.session.supportAt = Date.now();
    await ctx.reply(l.sent);
    return;
  }

  // Admin-only steps: rights are re-checked on every message.
  if (!ctx.isAdmin) {
    setState(ctx, undefined);
    return next();
  }
  const target = await ctx.deps.services.users.findById(state.userId);
  if (!target) {
    setState(ctx, undefined);
    await ctx.reply(ctx.locale.admin.userNotFound);
    return;
  }

  if (state.kind === 'support_reply') {
    if (!hasContent(ctx) || !ctx.chat) {
      await ctx.reply(l.unsupported);
      return;
    }
    const userLocale = ctx.deps.services.notifications.localeFor(target);
    try {
      await ctx.deps.gateway.sendMessage(Number(target.telegramId), userLocale.support.replyHeader, { parseMode: 'HTML' });
      await ctx.deps.gateway.copyMessage(Number(target.telegramId), ctx.chat.id, message.message_id, {
        replyMarkup: inline([[button(userLocale.support.moreButton, 'sup:m')]]),
      });
    } catch (error) {
      ctx.deps.logger.warn({ err: error, userId: target.id }, 'Failed to deliver a support reply');
      setState(ctx, undefined);
      await ctx.reply(l.replyFailed);
      return;
    }
    setState(ctx, undefined);
    await ctx.reply(l.replySent);
    return;
  }

  // support_grant: "<hryvnias> <votes>"
  const parsed = /^(\d{1,6})\s+(\d{1,6})$/.exec(text ?? '');
  const hryvnias = Number(parsed?.[1]);
  const votes = Number(parsed?.[2]);
  if (!parsed || hryvnias < 1 || votes < 1) {
    await ctx.reply(l.grantBad, { parse_mode: 'HTML' });
    return;
  }
  const currency = ctx.deps.env.CARD_CURRENCY;
  const result = await ctx.deps.services.payments.grantManualTransfer(target.id, hryvnias * 100, votes, currentUser(ctx).id);
  setState(ctx, undefined);
  await ctx.reply(l.grantDone({ votes, amount: formatCardPrice(hryvnias * 100, currency), balance: result.balance }));
  await ctx.deps.services.notifications.notifyUser(target, (locale) => locale.support.grantNotice({ votes, balance: result.balance }));
}

export function registerSupportHandlers(bot: Telegraf<BotContext>): void {
  bot.on('message', supportRouter);

  bot.command('support', async (ctx) => {
    setState(ctx, undefined);
    await showSupport(ctx);
  });
  bot.action('sup:m', async (ctx) => {
    await answer(ctx);
    setState(ctx, undefined);
    await showSupport(ctx);
  });

  bot.action(/^sup:t:(\w+)$/, async (ctx) => {
    const topic = ctx.match[1];
    await answer(ctx);
    if (!isTopic(topic)) return;
    const l = ctx.locale.support;
    if (ANSWERED.includes(topic)) {
      await respond(ctx, l.answers[topic as 'nocode' | 'novotes' | 'prize' | 'battle'], {
        keyboard: inline([[button(l.writeButton, `sup:w:${topic}`)], [button(l.backButton, 'sup:m')]]),
      });
      return;
    }
    setState(ctx, { kind: 'support', topic });
    await respond(ctx, l.ask(l.topics[topic]));
  });

  bot.action(/^sup:w:(\w+)$/, async (ctx) => {
    const topic = ctx.match[1];
    await answer(ctx);
    if (!isTopic(topic)) return;
    setState(ctx, { kind: 'support', topic });
    await ctx.reply(ctx.locale.support.ask(ctx.locale.support.topics[topic]), { parse_mode: 'HTML' });
  });

  // Admin buttons under a support message.
  bot.action(/^sup:(r|g):(\d+)$/, async (ctx) => {
    if (!ctx.isAdmin) return answer(ctx, ctx.locale.admin.accessDenied, true);
    await answer(ctx);
    const userId = matchInt(ctx, 2);
    const target = await ctx.deps.services.users.findById(userId);
    if (!target) return void (await ctx.reply(ctx.locale.admin.userNotFound));
    const name = escapeHtml(displayName(target));
    const reply = ctx.match[1] === 'r';
    setState(ctx, reply ? { kind: 'support_reply', userId } : { kind: 'support_grant', userId });
    await ctx.reply(reply ? ctx.locale.support.replyAsk(name) : ctx.locale.support.grantAsk(name), { parse_mode: 'HTML' });
  });
}
