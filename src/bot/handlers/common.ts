import type { Telegraf } from 'telegraf';
import { allTranslations, getLocale, isSupportedLanguage, SUPPORTED_LANGUAGES } from '../../i18n/index.js';
import type { BotContext } from '../context.js';
import { getState, setState } from '../context.js';
import { answer } from '../helpers.js';
import { button, inline, mainMenu, NOOP } from '../keyboards.js';
import { currentUser } from '../context.js';
import { buyFinalSpot } from './final-spots.js';
import { showDuelSides, showVotesMenu } from './payments.js';
import { showReferrals } from './referrals.js';
import { showGiveaway } from './giveaway.js';
import { formatDate, formatDateTime, formatTime } from '../../lib/format.js';
import { prizeRules } from '../../modules/battles/prize.js';

export async function showMainMenu(ctx: BotContext, text: string): Promise<void> {
  await ctx.reply(text, { parse_mode: 'HTML', link_preview_options: { is_disabled: true }, ...mainMenu(ctx.locale, ctx.isAdmin) });
}

/** Today's prize as the growing-prize settings describe it (null when no prize is set up in the bot). */
async function prizeLabel(ctx: BotContext): Promise<string | null> {
  const rules = prizeRules(await ctx.deps.services.settings.get());
  if (!rules) return null;
  const l = ctx.locale.start;
  const grows = rules.perHundred > 0 || rules.stepStars > 0;
  const lowest = rules.minVotes > 0 ? Math.min(rules.base, rules.reduced) : rules.base;
  const label = grows ? l.prizeGrowing({ stars: lowest }) : lowest < rules.base ? l.prizeUpTo({ stars: rules.base }) : l.prizeFixed({ stars: rules.base });
  return rules.secondPercent ? label + l.prizeSecond({ percent: rules.secondPercent, from: rules.secondFrom ?? 0 }) : label;
}

/** "13:00" today, "24.12, 13:00" on another day. */
function deadline(at: Date, ctx: BotContext): string {
  const { TIMEZONE: tz } = ctx.deps.env;
  const intl = ctx.locale.intl;
  return formatDate(at, tz, intl) === formatDate(new Date(), tz, intl) ? formatTime(at, tz, intl) : formatDateTime(at, tz, intl);
}

/** Under the welcome: why take part (prize, until when photos are accepted) and a button to the channel. */
async function showToday(ctx: BotContext): Promise<void> {
  const { battles } = ctx.deps.services;
  const open = await battles.getOpen();
  const current = open ?? (await battles.getCurrent());
  const channel = ctx.deps.channel.username ? `https://t.me/${ctx.deps.channel.username}` : null;
  const text = ctx.locale.start.today({
    prize: await prizeLabel(ctx),
    until: open ? deadline(open.startsAt, ctx) : null,
    running: current?.status === 'RUNNING',
  });
  await ctx.reply(text, {
    parse_mode: 'HTML',
    link_preview_options: { is_disabled: true },
    ...(channel ? { reply_markup: { inline_keyboard: [[{ text: ctx.locale.start.watchButton, url: channel }]] } } : {}),
  });
}

export function registerCommonHandlers(bot: Telegraf<BotContext>): void {
  bot.start(async (ctx) => {
    setState(ctx, undefined);
    // Invite link t.me/<bot>?start=ref_<id>: only people new to the bot count as friends.
    if (ctx.isNewUser) await ctx.deps.services.referrals.attach(currentUser(ctx), ctx.payload);
    // ?start=voted — opened by Telegram after someone's first vote in the channel (see votes.ts).
    await showMainMenu(ctx, ctx.payload === 'voted' ? ctx.locale.start.afterVote : ctx.locale.start.welcome);
    // A plain start (or one from a friend's invite link): today's prize, deadline and the channel.
    if (!ctx.payload || ctx.payload.startsWith('ref_')) await showToday(ctx);
    // Deep link from the "⭐ +1" button under a duel: t.me/<bot>?start=duel_<id>
    const duel = /^duel_(\d{1,9})$/.exec(ctx.payload ?? '');
    if (duel?.[1]) await showDuelSides(ctx, Number(duel[1]));
    // Links for channel posts: t.me/<bot>?start=final — buy a place in the final; ?start=votes — buy votes.
    if (ctx.payload === 'final') await buyFinalSpot(ctx);
    if (ctx.payload === 'votes') await showVotesMenu(ctx);
    // ?start=friends — the user's own invite link (for a channel post about inviting friends).
    if (ctx.payload === 'friends') await showReferrals(ctx);
    // ?start=gw — the "Take part" button of a giveaway post.
    if (ctx.payload === 'gw') await showGiveaway(ctx);
  });

  bot.command('menu', async (ctx) => {
    setState(ctx, undefined);
    await showMainMenu(ctx, ctx.locale.common.useMenu);
  });

  bot.command('cancel', async (ctx) => {
    const hadState = !!getState(ctx);
    setState(ctx, undefined);
    await showMainMenu(ctx, hadState ? ctx.locale.common.cancelled : ctx.locale.common.useMenu);
  });

  const showRules = async (ctx: BotContext) => {
    const settings = await ctx.deps.services.settings.get();
    await ctx.reply(
      ctx.locale.rules.text({
        maxPerBattle: settings.maxPhotosPerBattle,
        maxSizeMb: ctx.deps.env.MAX_PHOTO_SIZE_MB,
        maxVideoSec: ctx.deps.env.MAX_VIDEO_DURATION_SECONDS,
        moderation: settings.moderationEnabled,
        byeGoal: settings.byeGoal,
        paid: settings.paidVotesEnabled,
        overtime: await ctx.deps.services.payments.overtimeMinutes(),
        prize: await prizeLabel(ctx),
        contact: await ctx.deps.services.notifications.contact(),
      }),
      { parse_mode: 'HTML' },
    );
  };
  bot.command('rules', showRules);
  bot.hears(allTranslations((l) => l.menu.rules), showRules);

  const showHelp = (ctx: BotContext) =>
    ctx.reply(ctx.locale.help.text, { parse_mode: 'HTML', reply_markup: inline([[button(ctx.locale.support.menuButton, 'sup:m')]]) });
  bot.help(showHelp);
  bot.hears(allTranslations((l) => l.menu.help), showHelp);

  const chooseLanguage = (ctx: BotContext) =>
    ctx.reply(ctx.locale.language.choose, {
      reply_markup: inline([SUPPORTED_LANGUAGES.map((code) => button(getLocale(code).languageName, `lang:${code}`))]),
    });
  bot.command('language', chooseLanguage);

  bot.action(/^lang:(\w+)$/, async (ctx) => {
    const code = ctx.match[1];
    if (!isSupportedLanguage(code)) return answer(ctx);
    ctx.user = await ctx.deps.services.users.setLanguage(currentUser(ctx).id, code);
    ctx.locale = getLocale(code);
    await answer(ctx);
    await ctx.editMessageReplyMarkup(undefined).catch(() => undefined);
    await showMainMenu(ctx, ctx.locale.language.changed);
  });

  bot.action(NOOP, (ctx) => answer(ctx));
}

/** Last handler: anything not understood gets a hint and the menu. */
export function registerFallback(bot: Telegraf<BotContext>): void {
  bot.on('message', async (ctx) => {
    const state = getState(ctx);
    if (state?.kind === 'awaiting_photo') {
      await ctx.reply(ctx.locale.submission.notMedia);
      return;
    }
    await showMainMenu(ctx, ctx.locale.common.useMenu);
  });
  bot.on('callback_query', (ctx) => answer(ctx, ctx.locale.common.alreadyProcessed));
}
