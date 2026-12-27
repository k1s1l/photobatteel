import type { Composer } from 'telegraf';
import { escapeHtml } from '../../../lib/format.js';
import { formatPerVote } from '../../../modules/battles/prize.js';
import type { BotContext } from '../../context.js';
import { setState } from '../../context.js';
import { answer, respond } from '../../helpers.js';
import { button, inline } from '../../keyboards.js';
import { adminUserId } from './shared.js';

const SECOND_OPTIONS = [0, 20, 25, 30, 50] as const;

type PrizeInput = 'prize_base' | 'prize_threshold' | 'prize_rate' | 'prize_min' | 'prize_reduced' | 'prize_step_votes' | 'prize_step_stars' | 'prize_second_from';

/** "💰 Prize fund": the growing prize rules and where the current battle stands. */
export async function showPrize(ctx: BotContext): Promise<void> {
  const settings = await ctx.deps.services.settings.get();
  const p = ctx.locale.admin.prize;
  const current = await ctx.deps.services.battles.getCurrent();
  const battle = current?.status === 'RUNNING' ? current : null;
  const state = battle && settings.prizeEnabled ? await ctx.deps.services.battles.prizeState(battle.id) : null;
  const perVote = formatPerVote(settings.prizePerHundred);
  const text = p.screen({
    enabled: settings.prizeEnabled,
    base: settings.prizeBase,
    threshold: settings.prizeThreshold,
    perVote,
    current: battle && state ? p.current({ battle: escapeHtml(battle.title), paid: state.paidVotes, stars: state.stars, left: state.left, second: state.second, ...(state.full !== undefined ? { full: state.full } : {}), ...(state.next !== undefined ? { next: state.next } : {}) }) : null,
    steps: settings.prizeStepVotes > 0,
    extra:
      (settings.prizeStepVotes > 0 ? p.stepRule({ threshold: settings.prizeThreshold, votes: settings.prizeStepVotes, stars: settings.prizeStepStars }) : '') +
      (settings.prizeMinVotes > 0 ? p.minRule({ minVotes: settings.prizeMinVotes, reduced: settings.prizeReduced }) : '') +
      (settings.prizeSecondPercent > 0 ? p.secondRule({ percent: settings.prizeSecondPercent, from: settings.prizeSecondFrom }) : ''),
  });
  await respond(ctx, text, {
    keyboard: inline([
      [button(settings.prizeEnabled ? p.disable : p.enable, 'a:pz:tog')],
      [button(p.baseButton(settings.prizeBase), 'a:pz:in:prize_base')],
      [button(p.thresholdButton(settings.prizeThreshold), 'a:pz:in:prize_threshold')],
      [button(p.stepButton({ votes: settings.prizeStepVotes, stars: settings.prizeStepStars }), 'a:pz:in:prize_step_votes')],
      ...(settings.prizeStepVotes > 0
        ? [[button(p.stepStarsButton(settings.prizeStepStars), 'a:pz:in:prize_step_stars')]]
        : [[button(p.rateButton(perVote), 'a:pz:in:prize_rate')]]),
      [button(p.minVotesButton(settings.prizeMinVotes), 'a:pz:in:prize_min')],
      ...(settings.prizeMinVotes > 0 ? [[button(p.reducedButton(settings.prizeReduced), 'a:pz:in:prize_reduced')]] : []),
      [button(p.secondButton(settings.prizeSecondPercent), 'a:pz:second')],
      ...(settings.prizeSecondPercent > 0 ? [[button(p.secondFromButton(settings.prizeSecondFrom), 'a:pz:in:prize_second_from')]] : []),
      [button(ctx.locale.common.back, 'a:bt')],
    ]),
  });
}

/** Text answer for one of the prize numbers. */
export async function handlePrizeInput(ctx: BotContext, action: PrizeInput, text: string): Promise<void> {
  const p = ctx.locale.admin.prize;
  const value = Number(text.trim().replace(',', '.').replace(/\s*(⭐|звёзд|звезд|зірок)$/i, ''));
  const patch =
    action === 'prize_base'
      ? { prizeBase: value }
      : action === 'prize_threshold'
        ? { prizeThreshold: value }
        : action === 'prize_min'
          ? { prizeMinVotes: value }
          : action === 'prize_reduced'
            ? { prizeReduced: value }
            : action === 'prize_step_votes'
              ? { prizeStepVotes: value }
              : action === 'prize_step_stars'
                ? { prizeStepStars: value }
                : action === 'prize_second_from'
                  ? { prizeSecondFrom: value }
                : { prizePerHundred: Math.round(value * 100) };
  try {
    if (!Number.isFinite(value) || value < 0) throw new RangeError('Invalid prize value');
    await ctx.deps.services.settings.update(patch, adminUserId(ctx));
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    await ctx.reply(p.invalid);
    return;
  }
  setState(ctx, undefined);
  await ctx.reply(p.saved);
  await showPrize(ctx);
}

export function registerPrizeHandlers(admin: Composer<BotContext>): void {
  admin.action('a:pz', async (ctx) => {
    setState(ctx, undefined);
    await answer(ctx);
    await showPrize(ctx);
  });

  // 🥈 Second place: a share of the winner's prize (off → 20% → 25% → 30% → 50%).
  admin.action('a:pz:second', async (ctx) => {
    const { settings } = ctx.deps.services;
    const current = (await settings.get()).prizeSecondPercent;
    const next = SECOND_OPTIONS[(SECOND_OPTIONS.indexOf(current as (typeof SECOND_OPTIONS)[number]) + 1) % SECOND_OPTIONS.length]!;
    await settings.update({ prizeSecondPercent: next }, adminUserId(ctx));
    await answer(ctx, ctx.locale.admin.prize.saved);
    await showPrize(ctx);
  });

  admin.action('a:pz:tog', async (ctx) => {
    const { settings } = ctx.deps.services;
    const current = await settings.get();
    await settings.update({ prizeEnabled: !current.prizeEnabled }, adminUserId(ctx));
    await answer(ctx, ctx.locale.admin.prize.saved);
    await showPrize(ctx);
  });

  admin.action(/^a:pz:in:(prize_base|prize_threshold|prize_rate|prize_min|prize_reduced|prize_step_votes|prize_step_stars|prize_second_from)$/, async (ctx) => {
    const action = (ctx as BotContext & { match?: RegExpExecArray }).match![1] as PrizeInput;
    const p = ctx.locale.admin.prize;
    setState(ctx, { kind: 'admin_input', action });
    await answer(ctx);
    const asks: Record<PrizeInput, string> = { prize_base: p.askBase, prize_threshold: p.askThreshold, prize_rate: p.askRate, prize_min: p.askMinVotes, prize_reduced: p.askReduced, prize_step_votes: p.askStepVotes, prize_step_stars: p.askStepStars, prize_second_from: p.askSecondFrom };
    const ask = asks[action];
    await respond(ctx, ask, { keyboard: inline([[button(ctx.locale.common.cancel, 'a:pz')]]), forceNew: true });
  });
}
