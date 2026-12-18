import type { Composer } from 'telegraf';
import type { BattlePreset } from '../../../generated/prisma/client.js';
import { isDomainError } from '../../../lib/errors.js';
import { escapeHtml } from '../../../lib/format.js';
import { presetData } from '../../../modules/settings/settings.service.js';
import type { BotContext } from '../../context.js';
import { setState } from '../../context.js';
import { answer, matchInt, respond } from '../../helpers.js';
import { button, inline } from '../../keyboards.js';
import { adminUserId } from './shared.js';

const TEMPLATE_KEYS = ['duelTemplate', 'announceTemplate', 'roundTemplate', 'winnerTemplate', 'buttonsTemplate', 'byeTemplate'] as const;

/** "📂 Battle presets": saved sets of prize rules, paid votes and post designs. */
export async function showPresets(ctx: BotContext): Promise<void> {
  const p = ctx.locale.admin.presets;
  const presets = await ctx.deps.services.settings.listPresets();
  await respond(ctx, p.title + (presets.length === 0 ? p.empty : ''), {
    keyboard: inline([
      ...presets.map((preset) => [button(`📂 ${preset.name}`, `a:ps:o:${preset.id}`)]),
      [button(p.saveButton, 'a:ps:new')],
      [button(ctx.locale.common.back, 'a:bt')],
    ]),
  });
}

function presetSummary(ctx: BotContext, preset: BattlePreset): string {
  const p = ctx.locale.admin.presets;
  const data = presetData(preset);
  const base = data.prizeBase ?? 0;
  const prize = !data.prizeEnabled
    ? p.prizeOff
    : (data.prizeMinVotes ?? 0) > 0
      ? p.prizeLadder({ base, min: data.prizeMinVotes ?? 0, reduced: data.prizeReduced ?? 0 })
      : p.prizeFixed(base);
  const designs = TEMPLATE_KEYS.filter((key) => typeof data[key] === 'string').length + Object.keys(data.stageTemplates ?? {}).length;
  return p.screen({ name: escapeHtml(preset.name), prize, paid: data.paidVotesEnabled ?? false, spots: data.finalSpotsEnabled ?? false, designs });
}

async function showPreset(ctx: BotContext, id: number, notice?: string): Promise<void> {
  const preset = await ctx.deps.services.settings.getPreset(id);
  if (!preset) return showPresets(ctx);
  const p = ctx.locale.admin.presets;
  await respond(ctx, (notice ? `${notice}\n\n` : '') + presetSummary(ctx, preset), {
    keyboard: inline([
      [button(p.applyButton, `a:ps:ap:${preset.id}`)],
      [button(p.overwriteButton, `a:ps:ow:${preset.id}`)],
      [button(p.deleteButton, `a:ps:del:${preset.id}`)],
      [button(ctx.locale.common.back, 'a:ps')],
    ]),
  });
}

/** Text answer with the name of a new preset. */
export async function handlePresetNameInput(ctx: BotContext, text: string): Promise<void> {
  const p = ctx.locale.admin.presets;
  let preset: BattlePreset;
  try {
    preset = await ctx.deps.services.settings.savePreset(text, adminUserId(ctx));
  } catch (error) {
    if (error instanceof RangeError) {
      await ctx.reply(p.invalidName, { reply_markup: inline([[button(ctx.locale.common.cancel, 'a:ps')]]) });
      return;
    }
    if (isDomainError(error)) {
      setState(ctx, undefined);
      await ctx.reply(p.tooMany, { reply_markup: inline([[button(ctx.locale.common.back, 'a:ps')]]) });
      return;
    }
    throw error;
  }
  setState(ctx, undefined);
  await showPreset(ctx, preset.id, p.saved(escapeHtml(preset.name)));
}

export function registerPresetHandlers(admin: Composer<BotContext>): void {
  admin.action('a:ps', async (ctx) => {
    setState(ctx, undefined);
    await answer(ctx);
    await showPresets(ctx);
  });

  admin.action(/^a:ps:o:(\d+)$/, async (ctx) => {
    await answer(ctx);
    await showPreset(ctx, matchInt(ctx));
  });

  admin.action('a:ps:new', async (ctx) => {
    await answer(ctx);
    setState(ctx, { kind: 'admin_input', action: 'preset_name' });
    await respond(ctx, ctx.locale.admin.presets.askName, { keyboard: inline([[button(ctx.locale.common.cancel, 'a:ps')]]), forceNew: true });
  });

  admin.action(/^a:ps:ap:(\d+)$/, async (ctx) => {
    const preset = await ctx.deps.services.settings.applyPreset(matchInt(ctx), adminUserId(ctx));
    if (!preset) {
      await answer(ctx, ctx.locale.common.alreadyProcessed);
      return showPresets(ctx);
    }
    const notice = ctx.locale.admin.presets.applied(escapeHtml(preset.name));
    await answer(ctx);
    await showPreset(ctx, preset.id, notice);
  });

  admin.action(/^a:ps:ow:(\d+)$/, async (ctx) => {
    const existing = await ctx.deps.services.settings.getPreset(matchInt(ctx));
    if (!existing) {
      await answer(ctx, ctx.locale.common.alreadyProcessed);
      return showPresets(ctx);
    }
    const preset = await ctx.deps.services.settings.savePreset(existing.name, adminUserId(ctx));
    await answer(ctx);
    await showPreset(ctx, preset.id, ctx.locale.admin.presets.saved(escapeHtml(preset.name)));
  });

  admin.action(/^a:ps:del:(\d+)$/, async (ctx) => {
    await ctx.deps.services.settings.deletePreset(matchInt(ctx), adminUserId(ctx));
    await answer(ctx, ctx.locale.admin.presets.deleted);
    await showPresets(ctx);
  });
}
