import type { Composer } from 'telegraf';
import type { Giveaway } from '../../../generated/prisma/client.js';
import { isDomainError } from '../../../lib/errors.js';
import { displayName, escapeHtml, formatDateTime } from '../../../lib/format.js';
import { GIVEAWAY_FRIENDS, GiveawayChatError, MAX_PRIZE_LENGTH, MAX_SUBSCRIBER_GOAL, TICKET_FRIENDS_MAX } from '../../../modules/giveaways/giveaway.service.js';
import { parseStartTime } from '../../../lib/time.js';
import type { BotContext } from '../../context.js';
import { getState, setState } from '../../context.js';
import { answer, matchInt, respond } from '../../helpers.js';
import { button, inline } from '../../keyboards.js';
import { PANEL } from './keyboards.js';
import { adminUserId } from './shared.js';

/** Admin screen: start a giveaway, watch it, draw the winner. */
export async function showGiveawayAdmin(ctx: BotContext, notice?: string): Promise<void> {
  const g = ctx.locale.giveaway.admin;
  const { giveaways } = ctx.deps.services;
  const giveaway = await giveaways.latest();
  const head = notice ? `${notice}\n\n` : '';
  const panel = [button(ctx.locale.admin.buttons.panel, PANEL)];

  if (!giveaway) {
    await respond(ctx, `${head}${g.title}\n\n${g.none}`, { keyboard: inline([[button(g.newButton, 'a:gw:new')], panel]) });
    return;
  }
  if (giveaway.status === 'DRAWN') return showDrawn(ctx, giveaway, notice);

  const stats = await giveaways.stats(giveaway);
  const ticketStats = giveaway.tickets ? await giveaways.ticketStats(giveaway) : null;
  await respond(
    ctx,
    head +
      g.active({
        prize: escapeHtml(giveaway.prize),
        need: giveaway.friendsNeeded,
        goal: giveaway.subscriberGoal,
        subscribers: stats.subscribers,
        entrants: stats.entrants,
        inviters: stats.inviters,
        started: formatDateTime(giveaway.createdAt, ctx.deps.env.TIMEZONE, ctx.locale.intl),
        draw: giveaway.drawAt ? formatDateTime(giveaway.drawAt, ctx.deps.env.TIMEZONE, ctx.locale.intl) : null,
        photo: giveaway.photoRequired,
      }) +
      (ticketStats ? `\n${giveaway.ticketPhoto ? g.modeTicketsPhoto : g.modeTickets}\n${g.ticketsLine(ticketStats)}\n${g.ticketsListState(giveaway.ticketsListOpen)}` : ''),
    {
      keyboard: inline([
        ...(ticketStats ? [[button(g.announceTicketsButton, `a:gw:at:${giveaway.id}`)], [listToggle(ctx, giveaway)]] : []),
        [button(g.drawButton, `a:gw:d:${giveaway.id}`)],
        [button(g.listButton, `a:gw:ls:${giveaway.id}`)],
        [button(g.refreshButton, 'a:gw')],
        [button(g.cancelButton, `a:gw:x:${giveaway.id}`)],
        panel,
      ]),
    },
  );
}

/** Opens or hides the public ticket list. */
function listToggle(ctx: BotContext, giveaway: Giveaway) {
  const g = ctx.locale.giveaway.admin;
  return giveaway.ticketsListOpen ? button(g.ticketsListCloseButton, `a:gw:lo:${giveaway.id}:0`) : button(g.ticketsListOpenButton, `a:gw:lo:${giveaway.id}:1`);
}

async function showDrawn(ctx: BotContext, giveaway: Giveaway, notice?: string): Promise<void> {
  const g = ctx.locale.giveaway.admin;
  const winner = giveaway.winnerId ? await ctx.deps.services.users.findById(giveaway.winnerId) : null;
  const name = winner
    ? `<a href="tg://user?id=${winner.telegramId}">${escapeHtml(displayName(winner))}</a>` + (winner.username ? ` (@${escapeHtml(winner.username)})` : '') + ` · ID ${winner.telegramId}`
    : '—';
  const stats = await ctx.deps.services.giveaways.stats(giveaway);
  const ticketsNote =
    giveaway.tickets && giveaway.winningTicket
      ? `\n\n🎟 ${g.ticketsDrawn({ ticket: giveaway.winningTicket, total: giveaway.ticketsTotal ?? 0, winnerTickets: giveaway.winnerTickets ?? 0 })}\n${g.ticketsListState(giveaway.ticketsListOpen)}`
      : '';
  await respond(ctx, (notice ? `${notice}\n\n` : '') + g.drawn({ prize: escapeHtml(giveaway.prize), winner: name, friends: giveaway.friendsNeeded, entrants: stats.entrants }) + ticketsNote, {
    keyboard: inline([
      [button(g.announceButton, `a:gw:an:${giveaway.id}`)],
      ...(giveaway.tickets ? [[listToggle(ctx, giveaway)]] : []),
      [button(g.listButton, `a:gw:ls:${giveaway.id}`)],
      [button(g.rerollButton, `a:gw:dy:${giveaway.id}`)],
      [button(g.newButton, 'a:gw:new')],
      [button(ctx.locale.admin.buttons.panel, PANEL)],
    ]),
  });
}

export async function handleGiveawayInput(ctx: BotContext, action: 'giveaway_prize' | 'giveaway_goal' | 'giveaway_draw', text: string): Promise<void> {
  const g = ctx.locale.giveaway.admin;
  const cancel = inline([[button(ctx.locale.common.cancel, 'a:gw')]]);
  if (action === 'giveaway_prize') {
    const prize = text.replace(/\s+/g, ' ').trim();
    if (prize.length === 0 || prize.length > MAX_PRIZE_LENGTH) {
      await ctx.reply(g.invalidPrize, { reply_markup: cancel });
      return;
    }
    setState(ctx, { kind: 'giveaway_mode', prize });
    await ctx.reply(g.askMode, {
      reply_markup: inline([[button(g.modeTickets, 'a:gw:m:t')], [button(g.modeTicketsPhoto, 'a:gw:m:tp')], [button(g.modeSimple, 'a:gw:m:s')], [button(g.modePhoto, 'a:gw:m:p')], [button(g.modeFriends, 'a:gw:m:f')], [button(ctx.locale.common.cancel, 'a:gw')]]),
    });
    return;
  }
  const state = getState(ctx);
  const prize = state?.kind === 'admin_input' ? state.prize : undefined;
  if (!prize) {
    setState(ctx, undefined);
    return showGiveawayAdmin(ctx);
  }
  if (action === 'giveaway_draw') {
    const drawAt = parseStartTime(text, ctx.deps.env.TIMEZONE);
    if (!drawAt) {
      await ctx.reply(g.invalidDraw, { reply_markup: cancel });
      return;
    }
    const photo = state?.kind === 'admin_input' && !!state.photo;
    const tickets = state?.kind === 'admin_input' && !!state.tickets;
    setState(ctx, { kind: 'giveaway_confirm', prize, goal: null, friends: 0, drawAt: drawAt.toISOString(), photo, tickets });
    const draw = formatDateTime(drawAt, ctx.deps.env.TIMEZONE, ctx.locale.intl);
    await ctx.reply(tickets ? g.ticketsPreview({ prize: escapeHtml(prize), draw, max: TICKET_FRIENDS_MAX, photo }) : g.preview({ prize: escapeHtml(prize), goal: null, friends: 0, draw, photo }), {
      parse_mode: 'HTML',
      reply_markup: inline([[button(g.launchButton, 'a:gw:go')], [button(ctx.locale.common.cancel, 'a:gw')]]),
    });
    return;
  }
  const value = Number(text.replace(/\s/g, ''));
  if (!Number.isSafeInteger(value) || value < 0 || value > MAX_SUBSCRIBER_GOAL) {
    await ctx.reply(g.invalidGoal, { reply_markup: cancel });
    return;
  }
  const goal = value === 0 ? null : value;
  setState(ctx, { kind: 'giveaway_confirm', prize, goal, friends: GIVEAWAY_FRIENDS, drawAt: null, photo: false });
  await ctx.reply(g.preview({ prize: escapeHtml(prize), goal, friends: GIVEAWAY_FRIENDS, draw: null, photo: false }), {
    parse_mode: 'HTML',
    reply_markup: inline([[button(g.launchButton, 'a:gw:go')], [button(ctx.locale.common.cancel, 'a:gw')]]),
  });
}

export function registerGiveawayAdminHandlers(admin: Composer<BotContext>): void {
  admin.action('a:gw', async (ctx) => {
    setState(ctx, undefined);
    await answer(ctx);
    await showGiveawayAdmin(ctx);
  });

  admin.action('a:gw:new', async (ctx) => {
    if (await ctx.deps.services.giveaways.active()) {
      await answer(ctx, ctx.locale.giveaway.admin.alreadyActive, true);
      return showGiveawayAdmin(ctx);
    }
    await answer(ctx);
    setState(ctx, { kind: 'admin_input', action: 'giveaway_prize' });
    await respond(ctx, ctx.locale.giveaway.admin.askPrize, { keyboard: inline([[button(ctx.locale.common.cancel, 'a:gw')]]), forceNew: true });
  });

  // Condition of the new giveaway: invite friends, or just be subscribed (then the bot draws by itself at a set time).
  admin.action(/^a:gw:m:(s|p|f|t|tp)$/, async (ctx) => {
    const state = getState(ctx);
    if (state?.kind !== 'giveaway_mode') {
      await answer(ctx, ctx.locale.common.alreadyProcessed);
      return showGiveawayAdmin(ctx);
    }
    await answer(ctx);
    const mode = (ctx as BotContext & { match?: RegExpExecArray }).match![1];
    const simple = mode !== 'f';
    const g = ctx.locale.giveaway.admin;
    setState(ctx, { kind: 'admin_input', action: simple ? 'giveaway_draw' : 'giveaway_goal', prize: state.prize, photo: mode === 'p' || mode === 'tp', tickets: mode === 't' || mode === 'tp' });
    await respond(ctx, simple ? g.askDraw : g.askGoal, { keyboard: inline([[button(ctx.locale.common.cancel, 'a:gw')]]), forceNew: true });
  });

  admin.action('a:gw:go', async (ctx) => {
    const state = getState(ctx);
    if (state?.kind !== 'giveaway_confirm') {
      await answer(ctx, ctx.locale.common.alreadyProcessed);
      return showGiveawayAdmin(ctx);
    }
    setState(ctx, undefined);
    try {
      const drawAt = state.drawAt ? new Date(state.drawAt) : null;
      if (drawAt && drawAt.getTime() <= Date.now()) {
        await answer(ctx, ctx.locale.giveaway.admin.invalidDraw, true);
        return showGiveawayAdmin(ctx);
      }
      await ctx.deps.services.giveaways.create(
        {
          prize: state.prize,
          goal: state.goal,
          friends: state.friends,
          drawAt,
          photo: state.photo,
          tickets: !!state.tickets,
          ...(ctx.from ? { checkMember: ctx.from.id } : {}),
          ...(drawAt ? { drawText: formatDateTime(drawAt, ctx.deps.env.TIMEZONE, ctx.deps.services.battles.channelLocale.intl) } : {}),
        },
        adminUserId(ctx),
      );
    } catch (error) {
      if (error instanceof GiveawayChatError) {
        await answer(ctx, error.reason === 'no_chat' ? ctx.locale.giveaway.admin.noChat : ctx.locale.giveaway.admin.botNotInChat, true);
        return showGiveawayAdmin(ctx);
      }
      if (isDomainError(error)) {
        await answer(ctx, ctx.locale.giveaway.admin.alreadyActive, true);
        return showGiveawayAdmin(ctx);
      }
      throw error;
    }
    await answer(ctx);
    await showGiveawayAdmin(ctx);
  });

  admin.action(/^a:gw:d:(\d+)$/, async (ctx) => {
    const giveaway = await ctx.deps.services.giveaways.get(matchInt(ctx));
    if (giveaway?.status !== 'ACTIVE') {
      await answer(ctx, ctx.locale.common.alreadyProcessed);
      return showGiveawayAdmin(ctx);
    }
    const stats = await ctx.deps.services.giveaways.stats(giveaway);
    const goalReached = !giveaway.subscriberGoal || (stats.subscribers !== null && stats.subscribers >= giveaway.subscriberGoal);
    await answer(ctx);
    await respond(ctx, ctx.locale.giveaway.admin.confirmDraw({ entrants: stats.entrants, goalReached }), {
      keyboard: inline([[button(ctx.locale.common.yes, `a:gw:dy:${giveaway.id}`), button(ctx.locale.common.no, 'a:gw')]]),
    });
  });

  admin.action(/^a:gw:dy:(\d+)$/, async (ctx) => {
    let result;
    try {
      result = await ctx.deps.services.giveaways.draw(matchInt(ctx), adminUserId(ctx));
    } catch (error) {
      if (!isDomainError(error)) throw error;
      await answer(ctx, ctx.locale.common.alreadyProcessed);
      return showGiveawayAdmin(ctx);
    }
    if (!result) {
      await answer(ctx, ctx.locale.giveaway.admin.nobody, true);
      return showGiveawayAdmin(ctx);
    }
    await answer(ctx);
    await showDrawn(ctx, result.giveaway);
  });

  // 👥 Who takes part: name, @username and a link to the profile.
  admin.action(/^a:gw:ls:(\d+)$/, async (ctx) => {
    const { giveaways } = ctx.deps.services;
    const giveaway = await giveaways.get(matchInt(ctx));
    if (!giveaway) return answer(ctx, ctx.locale.common.alreadyProcessed);
    await answer(ctx);
    const g = ctx.locale.giveaway.admin;
    if (giveaway.tickets) {
      // Full names with their ticket numbers (the admin's copy of the public list).
      const ranges = await giveaways.ticketRanges(giveaway);
      const shown = ranges.slice(0, 80);
      const people = new Map((await ctx.deps.services.users.findManyByIds(shown.map((r) => r.userId))).map((u) => [u.id, u]));
      const rows = shown.map((r) => {
        const user = people.get(r.userId);
        const name = user ? [user.firstName, user.lastName].filter(Boolean).join(' ').trim() || '👤' : '👤';
        const numbers = r.from === r.to ? `№${r.from}` : `№${r.from}–${r.to}`;
        const link = user ? `<a href="tg://user?id=${user.telegramId}">${escapeHtml(name)}</a>` + (user.username ? ` @${escapeHtml(user.username)}` : '') : name;
        return `${numbers} · ${link} (${r.to - r.from + 1})`;
      });
      const text =
        `${g.ticketsFullTitle({ prize: escapeHtml(giveaway.prize), entrants: ranges.length, tickets: ranges.at(-1)?.to ?? 0 })}\n\n${rows.length > 0 ? rows.join('\n') : g.listEmpty}` +
        (ranges.length > shown.length ? `\n\n${g.listMore(ranges.length - shown.length)}` : '');
      await respond(ctx, text, { keyboard: inline([[button(ctx.locale.common.back, 'a:gw')]]), forceNew: true });
      return;
    }
    const { users, total } = await giveaways.entrants(giveaway);
    const lines = users.map(
      (user, i) => {
        // Profile name as the link, then @username (when both are missing: "👤").
        const name = [user.firstName, user.lastName].filter(Boolean).join(' ').trim() || '👤';
        return `${i + 1}. <a href="tg://user?id=${user.telegramId}">${escapeHtml(name)}</a>` + (user.username ? ` @${escapeHtml(user.username)}` : '');
      },
    );
    const text = `${g.listTitle({ prize: escapeHtml(giveaway.prize), total })}\n\n${lines.length > 0 ? lines.join('\n') : g.listEmpty}` + (total > users.length ? `\n\n${g.listMore(total - users.length)}` : '');
    await respond(ctx, text, { keyboard: inline([[button(ctx.locale.common.back, 'a:gw')]]), forceNew: true });
  });

  admin.action(/^a:gw:lo:(\d+):([01])$/, async (ctx) => {
    const match = (ctx as BotContext & { match?: RegExpExecArray }).match!;
    const updated = await ctx.deps.services.giveaways.setTicketsListOpen(Number(match[1]), match[2] === '1');
    if (!updated) return answer(ctx, ctx.locale.common.alreadyProcessed);
    await answer(ctx, ctx.locale.giveaway.admin.ticketsListState(updated.ticketsListOpen));
    await showGiveawayAdmin(ctx);
  });

  admin.action(/^a:gw:at:(\d+)$/, async (ctx) => {
    const stats = await ctx.deps.services.giveaways.announceTickets(matchInt(ctx));
    await answer(ctx, stats ? ctx.locale.giveaway.admin.ticketsAnnounced(stats) : ctx.locale.common.alreadyProcessed);
  });

  admin.action(/^a:gw:an:(\d+)$/, async (ctx) => {
    const done = await ctx.deps.services.giveaways.announce(matchInt(ctx));
    await answer(ctx, done ? ctx.locale.giveaway.admin.announced : ctx.locale.common.alreadyProcessed);
  });

  admin.action(/^a:gw:x:(\d+)$/, async (ctx) => {
    await answer(ctx);
    await respond(ctx, ctx.locale.giveaway.admin.confirmCancel, {
      keyboard: inline([[button(ctx.locale.common.yes, `a:gw:xy:${matchInt(ctx)}`), button(ctx.locale.common.no, 'a:gw')]]),
    });
  });

  admin.action(/^a:gw:xy:(\d+)$/, async (ctx) => {
    const cancelled = await ctx.deps.services.giveaways.cancel(matchInt(ctx), adminUserId(ctx));
    await answer(ctx, cancelled ? ctx.locale.giveaway.admin.cancelled : ctx.locale.common.alreadyProcessed);
    await showGiveawayAdmin(ctx);
  });
}
