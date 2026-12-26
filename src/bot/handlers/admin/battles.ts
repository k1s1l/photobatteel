import type { Message } from 'telegraf/types';
import { extractMedia, prepareDraft, type MediaMessage } from '../submission.js';
import { MAX_FINAL_SIZE } from '../../../modules/duels/sides.js';
import type { Composer } from 'telegraf';
import { cutText, escapeHtml, formatDateTime } from '../../../lib/format.js';
import { isDomainError } from '../../../lib/errors.js';
import { parseStartTime } from '../../../lib/time.js';
import type { BotContext } from '../../context.js';
import { currentUser, getState, setState } from '../../context.js';
import { answer, matchInt, matchString, respond } from '../../helpers.js';
import { sideFromLetter, sideNumber, voteList } from '../../../modules/duels/sides.js';
import { button, inline } from '../../keyboards.js';
import { battleStatusLabel } from '../profile.js';
import { backToPanel, PANEL } from './keyboards.js';
import { adminUserId } from './shared.js';

const ROUND_MINUTES = [15, 30, 60, 120, 180, 360, 720, 1440] as const;
const FINAL_SIZES = [2, 3, 4, 5, 6, 7, 8] as const;
/** "+30 min / +1 h / +2 h" for collecting photos longer. */
const EXTEND_MINUTES = [30, 60, 120] as const;
const RECENT_BATTLES = 5;

async function showBattles(ctx: BotContext): Promise<void> {
  const { battles } = ctx.deps.services;
  const list = await battles.list(RECENT_BATTLES);
  const current = list.find((battle) => battle.status === 'SCHEDULED' || battle.status === 'RUNNING');
  const lines = [ctx.locale.admin.battlesTitle, ''];
  if (list.length === 0) lines.push(ctx.locale.admin.battlesEmpty);
  for (const battle of list) {
    const progress = battle.status === 'RUNNING' && battle.currentRound > 0 ? await battles.roundProgress(battle.id, battle.currentRound) : null;
    lines.push(
      ctx.locale.admin.battleInfo({
        title: escapeHtml(battle.title),
        status: battleStatusLabel(ctx.locale, battle),
        start: formatDateTime(battle.startsAt, ctx.deps.env.TIMEZONE, ctx.locale.intl),
        roundMinutes: battle.roundMinutes,
        finalMinutes: battle.finalMinutes ?? battle.roundMinutes,
        tiebreakMinutes: battle.tiebreakMinutes,
        entries: await battles.entriesCount(battle.id),
        round: battle.currentRound,
        progress: progress ? ctx.locale.admin.progress(progress) : null,
      }),
      '',
    );
  }
  const a = ctx.locale.admin;
  const rows = [];
  if (current?.status === 'RUNNING' && current.currentRound > 0) {
    rows.push([button(a.roundEndButton, `a:bt:end:${current.id}`)]);
    rows.push([button(a.finishNowButton, `a:bt:fin:${current.id}`)]);
    rows.push([button(a.votesButton, `a:bt:votes:${current.id}`), button(a.challengeButton, `a:bt:ch:${current.id}`)]);
    rows.push([button(a.voters.button, `a:bt:who:${current.id}`)]);
    if (await battles.currentFinal(current.id)) rows.push([button(a.replaceFinalButton, `a:bt:rf:${current.id}`)]);
    const closed = await battles.reopenable(current.id);
    for (let i = 0; i < closed.length; i += 2) rows.push(closed.slice(i, i + 2).map((duel) => button(a.reopenButton(duel.position), `a:bt:ro:${duel.id}`)));
    const duels = await battles.republishable(current.id, current.currentRound);
    for (let i = 0; i < duels.length; i += 2) rows.push(duels.slice(i, i + 2).map((duel) => button(a.republishButton(duel.position), `a:bt:rp:${duel.id}`)));
  }
  if (current?.status === 'SCHEDULED') {
    rows.push(EXTEND_MINUTES.map((m) => button(a.extendButton(m), `a:bt:ext:${current.id}:${m}`)));
    rows.push([button(a.startTimeButton, `a:bt:st:${current.id}`)]);
  }
  if (current) rows.push([button(a.finalSizeButton(current.finalSize), `a:bt:fs:${current.id}`)]);
  rows.push([button(a.presets.button, 'a:ps')]);
  rows.push([button(a.prize.button, 'a:pz')]);
  const reminders = await ctx.deps.services.settings.get();
  rows.push([button(a.endReminderButton(reminders.endReminderMinutes, reminders.earlyReminderMinutes), 'a:bt:rem')]);
  rows.push([button(a.boostVotesButton(reminders.boostVotes), 'a:bt:boost')]);
  rows.push([button(a.overtimeButton(await ctx.deps.services.payments.overtimeMinutes()), 'a:bt:ot')]);
  rows.push([button(a.byeGoalButton((await ctx.deps.services.settings.get()).byeGoal), 'a:bt:bg')]);
  if (current) rows.push([button(a.battleCancel, `a:bt:cancel:${current.id}`)]);
  else rows.push([button(a.battleCreate, 'a:bt:new')]);
  rows.push([button(a.buttons.panel, PANEL)]);
  await respond(ctx, lines.join('\n'), { keyboard: inline(rows) });
}

function startExample(ctx: BotContext): string {
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const date = new Intl.DateTimeFormat('ru-RU', { timeZone: ctx.deps.env.TIMEZONE, day: '2-digit', month: '2-digit' }).format(tomorrow);
  return `${date} 14:00`;
}

/** The admin typed when the current round should end. */
export async function handleRoundEndText(ctx: BotContext, battleId: number, text: string): Promise<void> {
  const at = parseStartTime(text, ctx.deps.env.TIMEZONE);
  if (!at) {
    await ctx.reply(ctx.locale.admin.battleStartInvalid, { parse_mode: 'HTML', reply_markup: inline([[button(ctx.locale.common.cancel, 'a:cancel')]]) });
    return;
  }
  setState(ctx, undefined);
  try {
    const { battle, changed } = await ctx.deps.services.battles.setRoundEnd(battleId, at, adminUserId(ctx));
    await ctx.reply(ctx.locale.admin.roundEndSet({ round: battle.currentRound, end: formatDateTime(at, ctx.deps.env.TIMEZONE, ctx.locale.intl), changed }), {
      parse_mode: 'HTML',
      reply_markup: inline([[button(ctx.locale.common.back, 'a:bt')]]),
    });
  } catch (error) {
    if (!isDomainError(error)) throw error;
    await ctx.reply(ctx.locale.common.alreadyProcessed, { reply_markup: inline([[button(ctx.locale.common.back, 'a:bt')]]) });
  }
}

async function moveStart(ctx: BotContext, battleId: number, startsAt: Date): Promise<void> {
  try {
    const battle = await ctx.deps.services.battles.reschedule(battleId, startsAt, adminUserId(ctx));
    await ctx.reply(ctx.locale.admin.startMoved(formatDateTime(battle.startsAt, ctx.deps.env.TIMEZONE, ctx.locale.intl)), {
      parse_mode: 'HTML',
      reply_markup: inline([[button(ctx.locale.common.back, 'a:bt')]]),
    });
  } catch (error) {
    if (!isDomainError(error) && !(error instanceof RangeError)) throw error;
    await ctx.reply(ctx.locale.common.alreadyProcessed, { reply_markup: inline([[button(ctx.locale.common.back, 'a:bt')]]) });
  }
}

/** The admin typed a new start time for a scheduled battle. */
export async function handleStartTimeText(ctx: BotContext, battleId: number, text: string): Promise<void> {
  const at = parseStartTime(text, ctx.deps.env.TIMEZONE);
  if (!at) {
    await ctx.reply(ctx.locale.admin.battleStartInvalid, { parse_mode: 'HTML', reply_markup: inline([[button(ctx.locale.common.cancel, 'a:cancel')]]) });
    return;
  }
  setState(ctx, undefined);
  await moveStart(ctx, battleId, at);
}

/** Telegram allows 4096 characters in a message; long voter lists are cut. */
const MAX_FREE_NAMES = 40;

function voterName(user: { firstName: string; username: string | null }): string {
  return escapeHtml(user.username ? `${user.firstName} @${user.username}` : user.firstName);
}

/** "Who votes" for one pair: buyers with their amounts and free voters, per entry. */
async function showVoters(ctx: BotContext, duelId: number): Promise<void> {
  const result = await ctx.deps.services.battles.voters(duelId);
  const v = ctx.locale.admin.voters;
  if (!result) {
    await respond(ctx, ctx.locale.common.notFound, { keyboard: inline([[button(ctx.locale.common.back, 'a:bt')]]) });
    return;
  }
  const { duel, sides } = result;
  const blocks = sides.map(({ side, votes, paid, free }) => {
    const lines = [v.entry({ n: sideNumber(side), votes })];
    lines.push(paid.length > 0 ? v.paid(paid.map((p) => `${voterName(p.user)} — ${p.amount}`).join('\n')) : v.noPaid);
    if (free.length > 0) {
      const names = free.slice(0, MAX_FREE_NAMES).map(voterName).join(', ');
      lines.push(v.free({ count: free.length, names: names + (free.length > MAX_FREE_NAMES ? v.more(free.length - MAX_FREE_NAMES) : '') }));
    } else {
      lines.push(v.noFree);
    }
    return lines.join('\n');
  });
  let text = `${v.title({ round: duel.round, duel: duel.position, stage: duel.stage })}\n\n${blocks.join('\n\n')}\n\n${v.hint}`;
  if (text.length > 4000) text = `${cutText(text, 3990)}…`;
  await respond(ctx, text, {
    keyboard: inline([[button(v.refresh, `a:bt:wv:${duel.id}`)], [button(ctx.locale.common.back, `a:bt:who:${duel.battleId}`)]]),
  });
}

const VOTE_STEPS = [-5, -1, 1, 5, 10] as const;

/** One pair: votes of every entry and buttons to add or remove votes. */
async function showDuelVotes(ctx: BotContext, duelId: number): Promise<void> {
  const duel = await ctx.deps.services.battles.getDuel(duelId);
  const a = ctx.locale.admin;
  if (!duel || duel.status === 'FINISHED') {
    await respond(ctx, ctx.locale.common.alreadyProcessed, { keyboard: inline([[button(ctx.locale.common.back, 'a:bt')]]) });
    return;
  }
  const entries = voteList(duel);
  const rows = entries.flatMap(({ side }) => [
    VOTE_STEPS.map((step) => button(`${sideNumber(side)}: ${step > 0 ? '+' : ''}${step}`, `a:bt:va:${duel.id}:${side.toLowerCase()}:${step}`)),
    [button(a.votesCustom(sideNumber(side)), `a:bt:vi:${duel.id}:${side.toLowerCase()}`), button(a.votesPaidButton(sideNumber(side)), `a:bt:vp:${duel.id}:${side.toLowerCase()}`)],
  ]);
  const bothRow = entries.length === 2 ? [[button(a.bothAdvanceButton, `a:bt:both:${duel.id}`)]] : [];
  await respond(ctx, a.votesScreen({ duel: duel.position, lines: entries.map(({ side, votes }) => a.votesLine(sideNumber(side), votes)).join('\n') }), {
    keyboard: inline([...rows, ...bothRow, [button(ctx.locale.common.back, `a:bt:votes:${duel.battleId}`)]]),
  });
}

async function applyVotes(ctx: BotContext, duelId: number, letter: string, delta: number, paid = false): Promise<boolean> {
  const side = sideFromLetter(letter);
  if (!side) return false;
  try {
    await ctx.deps.services.battles.adjustVotes(duelId, side, delta, adminUserId(ctx), paid);
    return true;
  } catch (error) {
    if ((isDomainError(error) && error.code === 'INVALID_STATE') || error instanceof RangeError) return false;
    throw error;
  }
}

/** Text answer to "how many votes": e.g. 20 or -3. */
export async function handleVotesInput(ctx: BotContext, duelId: number, letter: string, text: string, paid = false): Promise<void> {
  const delta = Number(text.trim().replace('+', ''));
  if (!Number.isInteger(delta) || delta === 0 || (paid && delta < 0)) {
    await ctx.reply(ctx.locale.admin.votesInvalid, { reply_markup: inline([[button(ctx.locale.common.cancel, `a:bt:v:${duelId}`)]]) });
    return;
  }
  setState(ctx, undefined);
  const ok = await applyVotes(ctx, duelId, letter, delta, paid);
  if (ok && paid) await ctx.reply(ctx.locale.admin.votesPaidSaved(delta));
  if (!ok) await ctx.reply(ctx.locale.common.alreadyProcessed);
  await showDuelVotes(ctx, duelId);
}

const CHALLENGE_GOALS = [10, 20, 30, 50] as const;

/** The admin's photo/video for a challenge ("goes on with N votes"); a @username in the caption names the author. */
export async function handleChallengeMedia(ctx: BotContext, message: Message, battleId: number, goal: number): Promise<void> {
  const media = 'photo' in message || 'video' in message || 'document' in message ? extractMedia(message as MediaMessage) : null;
  if (!media) {
    await ctx.reply(ctx.locale.admin.challengeNeedMedia, { reply_markup: inline([[button(ctx.locale.common.cancel, 'a:bt')]]) });
    return;
  }
  const { input, upload } = await prepareDraft(ctx, media);
  if (upload) {
    const sent = await ctx.replyWithPhoto({ source: upload, filename: 'challenge.jpg' });
    input.fileId = sent.photo.at(-1)?.file_id ?? input.fileId;
  }
  const caption = 'caption' in message ? (message.caption ?? '') : '';
  const mention = /@\w{3,}/.exec(caption)?.[0];
  const author = (mention ? await ctx.deps.services.users.findByQuery(mention) : null) ?? currentUser(ctx);
  setState(ctx, undefined);
  try {
    await ctx.deps.services.battles.createChallenge({ battleId, ownerUserId: author.id, media: input, goal, actorUserId: adminUserId(ctx) });
  } catch (error) {
    if (!isDomainError(error) && !(error instanceof RangeError)) throw error;
    await ctx.reply(ctx.locale.common.alreadyProcessed, { reply_markup: inline([[button(ctx.locale.common.back, 'a:bt')]]) });
    return;
  }
  const auto = (await ctx.deps.services.settings.get()).autoPublish;
  await ctx.reply(ctx.locale.admin.challengeCreated({ goal, auto }), { reply_markup: inline([[button(ctx.locale.common.back, 'a:bt')]]) });
}

/** Text steps of the battle wizard; called by the admin input router. */
export async function handleBattleWizardText(ctx: BotContext, text: string): Promise<void> {
  const state = getState(ctx);
  if (state?.kind !== 'battle_create') return;
  const cancel = inline([[button(ctx.locale.common.cancel, 'a:cancel')]]);
  if (state.step === 'start') {
    const startsAt = parseStartTime(text, ctx.deps.env.TIMEZONE);
    if (!startsAt) {
      await ctx.reply(ctx.locale.admin.battleStartInvalid, { parse_mode: 'HTML', reply_markup: cancel });
      return;
    }
    setState(ctx, { ...state, step: 'round', startsAt: startsAt.toISOString() });
    const options = ROUND_MINUTES.map((m) => button(ctx.locale.admin.minutes(m), `a:bt:round:${m}`));
    await ctx.reply(ctx.locale.admin.battleAskRound, {
      reply_markup: inline([options.slice(0, 4), options.slice(4), [button(ctx.locale.common.cancel, 'a:cancel')]]),
    });
  }
}

export function registerBattleHandlers(admin: Composer<BotContext>): void {
  admin.action('a:bt', async (ctx) => {
    await answer(ctx);
    await showBattles(ctx);
  });

  // The battle is named automatically ("Фотобатл #N"); the wizard starts with the start time.
  admin.action('a:bt:new', async (ctx) => {
    setState(ctx, { kind: 'battle_create', step: 'start' });
    await answer(ctx);
    await respond(ctx, ctx.locale.admin.battleAskStart({ timeZone: ctx.deps.env.TIMEZONE, example: startExample(ctx) }), {
      keyboard: inline([[button(ctx.locale.common.cancel, 'a:cancel')]]),
    });
  });

  admin.action(/^a:bt:round:(\d+)$/, async (ctx) => {
    const state = getState(ctx);
    const minutes = matchInt(ctx);
    if (state?.kind !== 'battle_create' || state.step !== 'round' || !state.startsAt) return answer(ctx, ctx.locale.common.alreadyProcessed);
    if (!(ROUND_MINUTES as readonly number[]).includes(minutes)) return answer(ctx);
    setState(ctx, { ...state, step: 'final', roundMinutes: minutes });
    await answer(ctx);
    const options = ROUND_MINUTES.map((m) => button(ctx.locale.admin.minutes(m), `a:bt:final:${m}`));
    await respond(ctx, ctx.locale.admin.battleAskFinal, {
      keyboard: inline([[button(ctx.locale.admin.battleFinalSame, 'a:bt:final:0')], options.slice(0, 4), options.slice(4), [button(ctx.locale.common.cancel, 'a:cancel')]]),
    });
  });

  admin.action(/^a:bt:final:(\d+)$/, async (ctx) => {
    const state = getState(ctx);
    const finalMinutes = matchInt(ctx);
    if (state?.kind !== 'battle_create' || state.step !== 'final' || !state.startsAt || !state.roundMinutes) {
      return answer(ctx, ctx.locale.common.alreadyProcessed);
    }
    if (finalMinutes !== 0 && !(ROUND_MINUTES as readonly number[]).includes(finalMinutes)) return answer(ctx);
    setState(ctx, { ...state, step: 'size', finalMinutes });
    await answer(ctx);
    await respond(ctx, ctx.locale.admin.battleAskFinalSize, {
      keyboard: inline([
        FINAL_SIZES.slice(0, 4).map((size) => button(ctx.locale.admin.finalSizeOption(size), `a:bt:size:${size}`)),
        FINAL_SIZES.slice(4).map((size) => button(ctx.locale.admin.finalSizeOption(size), `a:bt:size:${size}`)),
        [button(ctx.locale.common.cancel, 'a:cancel')],
      ]),
    });
  });

  admin.action(/^a:bt:size:(\d+)$/, async (ctx) => {
    const state = getState(ctx);
    const finalSize = matchInt(ctx);
    if (state?.kind !== 'battle_create' || state.step !== 'size' || !state.startsAt || !state.roundMinutes || state.finalMinutes === undefined) {
      return answer(ctx, ctx.locale.common.alreadyProcessed);
    }
    if (!(FINAL_SIZES as readonly number[]).includes(finalSize)) return answer(ctx);
    const finalMinutes = state.finalMinutes;
    const minutes = state.roundMinutes;
    const startsAt = new Date(state.startsAt);
    if (startsAt <= new Date()) {
      setState(ctx, { kind: 'battle_create', step: 'start' });
      await answer(ctx);
      await ctx.reply(ctx.locale.admin.battleStartInvalid, { parse_mode: 'HTML' });
      return;
    }
    setState(ctx, undefined);
    const battle = await ctx.deps.services.battles.schedule({
      startsAt,
      roundMinutes: minutes,
      finalMinutes: finalMinutes || null,
      finalSize,
      tiebreakMinutes: ctx.deps.env.TIEBREAK_MINUTES,
      createdById: adminUserId(ctx),
    });
    await answer(ctx);
    await respond(ctx, ctx.locale.admin.battleCreated({ title: escapeHtml(battle.title), start: formatDateTime(battle.startsAt, ctx.deps.env.TIMEZONE, ctx.locale.intl) }), {
      keyboard: backToPanel(ctx.locale),
    });
  });

  // 2 → 3 → … → 6 → 2 entries in the final; locked once the final has started.
  // 🎯 An entry without a pair: advances by itself (0) or has to collect 10 / 20 / 30 / 50 votes.
  admin.action('a:bt:bg', async (ctx) => {
    const { settings } = ctx.deps.services;
    const steps = [0, 10, 20, 30, 50];
    const current = (await settings.get()).byeGoal;
    const next = steps[(steps.indexOf(current) + 1) % steps.length] ?? 20;
    await settings.update({ byeGoal: next }, adminUserId(ctx));
    await answer(ctx, ctx.locale.admin.byeGoalSaved(next), true);
    await showBattles(ctx);
  });

  // ⏰ Participants are told the score before the end: off → 10 → 15 → 30+10 → 30+15 → 60+10 minutes.
  admin.action('a:bt:rem', async (ctx) => {
    const { settings } = ctx.deps.services;
    const steps: [number, number][] = [[0, 0], [0, 10], [0, 15], [30, 10], [30, 15], [60, 10]];
    const current = await settings.get();
    const at = steps.findIndex(([early, main]) => early === current.earlyReminderMinutes && main === current.endReminderMinutes);
    const [early, main] = steps[(at + 1) % steps.length] ?? [30, 10];
    await settings.update({ earlyReminderMinutes: early, endReminderMinutes: main }, adminUserId(ctx));
    await answer(ctx, ctx.locale.admin.endReminderSaved(main, early), true);
    await showBattles(ctx);
  });

  // ⏱ Overtime: off → 3 → 5 minutes.
  admin.action('a:bt:ot', async (ctx) => {
    const steps = [0, 3, 5];
    const current = await ctx.deps.services.payments.overtimeMinutes();
    const next = steps[(steps.indexOf(current) + 1) % steps.length] ?? 3;
    await ctx.deps.services.settings.update({ overtimeMinutes: next }, adminUserId(ctx));
    await answer(ctx, ctx.locale.admin.overtimeSaved(next), true);
    await showBattles(ctx);
  });

  // 🚀 Votes per channel boost: off → 3 → 5 → 10.
  admin.action('a:bt:boost', async (ctx) => {
    const { settings } = ctx.deps.services;
    const steps = [0, 3, 5, 10];
    const current = (await settings.get()).boostVotes;
    const next = steps[(steps.indexOf(current) + 1) % steps.length] ?? 5;
    await settings.update({ boostVotes: next }, adminUserId(ctx));
    await answer(ctx, ctx.locale.admin.boostVotesSaved(next), true);
    await showBattles(ctx);
  });

  admin.action(/^a:bt:fs:(\d+)$/, async (ctx) => {
    const battle = await ctx.deps.services.battles.findById(matchInt(ctx));
    if (!battle) return answer(ctx);
    const next = battle.finalSize >= MAX_FINAL_SIZE ? 2 : battle.finalSize + 1;
    try {
      await ctx.deps.services.battles.setFinalSize(battle.id, next, adminUserId(ctx));
    } catch (error) {
      if (!isDomainError(error)) throw error;
      return answer(ctx, error.code === 'VOTING_STARTED' ? ctx.locale.admin.finalSizeVoting : ctx.locale.admin.finalSizeLocked, true);
    }
    await answer(ctx, ctx.locale.admin.finalSizeSet(next));
    await showBattles(ctx);
  });

  // More time to collect photos: the start moves later by 30 min / 1 h / 2 h.
  admin.action(/^a:bt:ext:(\d+):(\d+)$/, async (ctx) => {
    const battle = await ctx.deps.services.battles.findById(matchInt(ctx, 1));
    const minutes = matchInt(ctx, 2);
    await answer(ctx);
    if (battle?.status !== 'SCHEDULED' || !(EXTEND_MINUTES as readonly number[]).includes(minutes)) return;
    await moveStart(ctx, battle.id, new Date(battle.startsAt.getTime() + minutes * 60_000));
  });

  admin.action(/^a:bt:st:(\d+)$/, async (ctx) => {
    const battle = await ctx.deps.services.battles.findById(matchInt(ctx));
    await answer(ctx);
    if (battle?.status !== 'SCHEDULED') return;
    setState(ctx, { kind: 'battle_start_change', battleId: battle.id });
    await respond(ctx, ctx.locale.admin.startTimeAsk({ current: formatDateTime(battle.startsAt, ctx.deps.env.TIMEZONE, ctx.locale.intl), example: startExample(ctx) }), {
      keyboard: inline([[button(ctx.locale.common.cancel, 'a:cancel')]]),
      forceNew: true,
    });
  });

  admin.action(/^a:bt:who:(\d+)$/, async (ctx) => {
    await answer(ctx);
    const duels = await ctx.deps.services.battles.roundDuels(matchInt(ctx));
    const v = ctx.locale.admin.voters;
    const rows = [];
    const label = (duel: { round: number; position: number }) => (duel.round === 0 ? v.challengeLabel(duel.position) : ctx.locale.admin.votesPair(duel.position));
    for (let i = 0; i < duels.length; i += 2) rows.push(duels.slice(i, i + 2).map((duel) => button(label(duel), `a:bt:wv:${duel.id}`)));
    await respond(ctx, duels.length > 0 ? v.choose : ctx.locale.admin.votesNoPairs, { keyboard: inline([...rows, [button(ctx.locale.common.back, 'a:bt')]]) });
  });

  admin.action(/^a:bt:wv:(\d+)$/, async (ctx) => {
    await answer(ctx);
    await showVoters(ctx, matchInt(ctx));
  });

  admin.action(/^a:bt:votes:(\d+)$/, async (ctx) => {
    await answer(ctx);
    const duels = await ctx.deps.services.battles.openDuels(matchInt(ctx));
    const a = ctx.locale.admin;
    const rows = [];
    for (let i = 0; i < duels.length; i += 2) rows.push(duels.slice(i, i + 2).map((duel) => button(a.votesPair(duel.position), `a:bt:v:${duel.id}`)));
    await respond(ctx, duels.length > 0 ? a.votesChoosePair : a.votesNoPairs, { keyboard: inline([...rows, [button(ctx.locale.common.back, 'a:bt')]]) });
  });

  admin.action(/^a:bt:v:(\d+)$/, async (ctx) => {
    setState(ctx, undefined);
    await answer(ctx);
    await showDuelVotes(ctx, matchInt(ctx));
  });

  admin.action(/^a:bt:va:(\d+):([a-h]):(-?\d+)$/, async (ctx) => {
    const duelId = matchInt(ctx, 1);
    const delta = Number(matchString(ctx, 3));
    const ok = (VOTE_STEPS as readonly number[]).includes(delta) && (await applyVotes(ctx, duelId, matchString(ctx, 2), delta));
    await answer(ctx, ok ? ctx.locale.admin.votesSaved : ctx.locale.common.alreadyProcessed, !ok);
    await showDuelVotes(ctx, duelId);
  });

  admin.action(/^a:bt:vi:(\d+):([a-h])$/, async (ctx) => {
    await answer(ctx);
    const duelId = matchInt(ctx, 1);
    const letter = matchString(ctx, 2);
    setState(ctx, { kind: 'admin_votes', duelId, side: letter });
    await respond(ctx, ctx.locale.admin.votesAsk(sideNumber(sideFromLetter(letter)!)), {
      keyboard: inline([[button(ctx.locale.common.cancel, `a:bt:v:${duelId}`)]]),
      forceNew: true,
    });
  });

  // 💳 Votes paid outside the bot (a transfer without the code): they count in the prize too.
  admin.action(/^a:bt:vp:(\d+):([a-h])$/, async (ctx) => {
    await answer(ctx);
    const duelId = matchInt(ctx, 1);
    const letter = matchString(ctx, 2);
    setState(ctx, { kind: 'admin_votes', duelId, side: letter, paid: true });
    await respond(ctx, ctx.locale.admin.votesPaidAsk(sideNumber(sideFromLetter(letter)!)), {
      keyboard: inline([[button(ctx.locale.common.cancel, `a:bt:v:${duelId}`)]]),
      forceNew: true,
    });
  });

  admin.action(/^a:bt:ch:(\d+)$/, async (ctx) => {
    await answer(ctx);
    const battleId = matchInt(ctx);
    await respond(ctx, ctx.locale.admin.challengeChooseGoal, {
      keyboard: inline([CHALLENGE_GOALS.map((goal) => button(String(goal), `a:bt:chg:${battleId}:${goal}`)), [button(ctx.locale.common.cancel, 'a:bt')]]),
    });
  });

  admin.action(/^a:bt:chg:(\d+):(\d+)$/, async (ctx) => {
    await answer(ctx);
    const goal = matchInt(ctx, 2);
    if (!(CHALLENGE_GOALS as readonly number[]).includes(goal)) return;
    setState(ctx, { kind: 'admin_challenge', battleId: matchInt(ctx, 1), goal });
    await respond(ctx, ctx.locale.admin.challengeAskPhoto(goal), { keyboard: inline([[button(ctx.locale.common.cancel, 'a:bt')]]), forceNew: true });
  });

  // Replace an entry of the final: 1) which entry goes out, 2) which photo comes in.
  admin.action(/^a:bt:rf:(\d+)$/, async (ctx) => {
    await answer(ctx);
    const final = await ctx.deps.services.battles.currentFinal(matchInt(ctx));
    if (!final) return;
    const buttons = voteList(final).map(({ side, votes }) => button(ctx.locale.admin.replaceFinalEntry(sideNumber(side), votes), `a:bt:rfo:${final.id}:${side.toLowerCase()}`));
    const rows = [];
    for (let i = 0; i < buttons.length; i += 2) rows.push(buttons.slice(i, i + 2));
    await respond(ctx, ctx.locale.admin.replaceFinalWhich, { keyboard: inline([...rows, [button(ctx.locale.common.back, 'a:bt')]]) });
  });

  admin.action(/^a:bt:rfo:(\d+):([a-h])$/, async (ctx) => {
    await answer(ctx);
    const duel = await ctx.deps.services.battles.getDuel(matchInt(ctx, 1));
    if (!duel) return;
    const candidates = await ctx.deps.services.battles.finalReplacements(duel.battleId);
    const letter = matchString(ctx, 2);
    const rows = candidates.map((c) => [button(ctx.locale.admin.replaceFinalCandidate(c.label, c.votes), `a:bt:rfn:${duel.id}:${letter}:${c.photoId}`)]);
    await respond(ctx, candidates.length > 0 ? ctx.locale.admin.replaceFinalWith(sideNumber(sideFromLetter(letter)!)) : ctx.locale.admin.replaceFinalNone, {
      keyboard: inline([...rows, [button(ctx.locale.common.back, `a:bt:rf:${duel.battleId}`)]]),
    });
  });

  admin.action(/^a:bt:rfn:(\d+):([a-h]):(\d+)$/, async (ctx) => {
    const side = sideFromLetter(matchString(ctx, 2));
    const done = side ? await ctx.deps.services.battles.replaceFinalEntry(matchInt(ctx, 1), side, matchInt(ctx, 3), adminUserId(ctx)) : false;
    await answer(ctx, done ? undefined : ctx.locale.common.alreadyProcessed, !done);
    if (done) {
      const auto = (await ctx.deps.services.settings.get()).autoPublish;
      await respond(ctx, ctx.locale.admin.replaceFinalDone(auto), { keyboard: inline([[button(ctx.locale.common.back, 'a:bt')]]) });
    }
  });

  admin.action(/^a:bt:ro:(\d+)$/, async (ctx) => {
    await answer(ctx);
    const duel = await ctx.deps.services.battles.getDuel(matchInt(ctx));
    if (!duel) return;
    await respond(ctx, ctx.locale.admin.reopenConfirm(duel.position), {
      keyboard: inline([[button(ctx.locale.common.yes, `a:bt:roy:${duel.id}`), button(ctx.locale.common.no, 'a:bt')]]),
    });
  });

  admin.action(/^a:bt:roy:(\d+)$/, async (ctx) => {
    const done = await ctx.deps.services.battles.reopenDuel(matchInt(ctx), adminUserId(ctx));
    await answer(ctx, done ? undefined : ctx.locale.common.alreadyProcessed, !done);
    if (done) {
      const auto = (await ctx.deps.services.settings.get()).autoPublish;
      await respond(ctx, ctx.locale.admin.reopenDone(auto), { keyboard: inline([[button(ctx.locale.common.back, 'a:bt')]]) });
    }
  });

  admin.action(/^a:bt:both:(\d+)$/, async (ctx) => {
    await answer(ctx);
    const duelId = matchInt(ctx);
    await respond(ctx, ctx.locale.admin.bothAdvanceConfirm, {
      keyboard: inline([[button(ctx.locale.common.yes, `a:bt:bothy:${duelId}`), button(ctx.locale.common.no, `a:bt:v:${duelId}`)]]),
    });
  });

  admin.action(/^a:bt:bothy:(\d+)$/, async (ctx) => {
    const duelId = matchInt(ctx);
    const done = await ctx.deps.services.battles.advanceBoth(duelId, adminUserId(ctx));
    await answer(ctx, done ? undefined : ctx.locale.admin.bothAdvanceNotPossible, !done);
    if (done) await respond(ctx, ctx.locale.admin.bothAdvanceDone, { keyboard: inline([[button(ctx.locale.common.back, 'a:bt')]]) });
  });

  admin.action(/^a:bt:fin:(\d+)$/, async (ctx) => {
    const battle = await ctx.deps.services.battles.findById(matchInt(ctx));
    await answer(ctx);
    if (battle?.status !== 'RUNNING') return;
    await respond(ctx, ctx.locale.admin.finishNowConfirm(battle.currentRound), {
      keyboard: inline([[button(ctx.locale.common.yes, `a:bt:finy:${battle.id}`), button(ctx.locale.common.no, 'a:bt')]]),
    });
  });

  admin.action(/^a:bt:finy:(\d+)$/, async (ctx) => {
    const battleId = matchInt(ctx);
    const done = await ctx.deps.locks.withLock(`battle:${battleId}`, 60_000, async () => {
      try {
        return await ctx.deps.services.battles.finishRoundNow(battleId, adminUserId(ctx));
      } catch (error) {
        if (isDomainError(error) && error.code === 'INVALID_STATE') return null;
        throw error;
      }
    });
    if (done === undefined) return answer(ctx, ctx.locale.common.busy);
    if (done === null) return answer(ctx, ctx.locale.common.alreadyProcessed, true);
    await answer(ctx);
    await respond(ctx, done.battle.status === 'FINISHED' ? ctx.locale.admin.finishNowDoneBattle : ctx.locale.admin.finishNowDoneRound, {
      keyboard: inline([[button(ctx.locale.common.back, 'a:bt')]]),
    });
  });

  admin.action(/^a:bt:end:(\d+)$/, async (ctx) => {
    const battle = await ctx.deps.services.battles.findById(matchInt(ctx));
    await answer(ctx);
    if (battle?.status !== 'RUNNING') return;
    setState(ctx, { kind: 'battle_round_end', battleId: battle.id });
    const current = battle.roundEndsAt ? formatDateTime(battle.roundEndsAt, ctx.deps.env.TIMEZONE, ctx.locale.intl) : null;
    await respond(ctx, ctx.locale.admin.roundEndAsk({ round: battle.currentRound, current, example: startExample(ctx) }), {
      keyboard: inline([[button(ctx.locale.common.cancel, 'a:cancel')]]),
      forceNew: true,
    });
  });

  admin.action(/^a:bt:rp:(\d+)$/, async (ctx) => {
    const duel = await ctx.deps.services.battles.getDuel(matchInt(ctx));
    await answer(ctx);
    if (!duel) return;
    await respond(ctx, ctx.locale.admin.republishConfirm(duel.position), {
      keyboard: inline([[button(ctx.locale.common.yes, `a:bt:rpy:${duel.id}`), button(ctx.locale.common.no, 'a:bt')]]),
    });
  });

  admin.action(/^a:bt:rpy:(\d+)$/, async (ctx) => {
    const duelId = matchInt(ctx);
    const done = await ctx.deps.locks.withLock(`duel:${duelId}`, 30_000, () => ctx.deps.services.battles.republish(duelId, adminUserId(ctx)));
    if (done === undefined) return answer(ctx, ctx.locale.common.busy);
    if (!done) return answer(ctx, ctx.locale.common.alreadyProcessed, true);
    await answer(ctx);
    await respond(ctx, ctx.locale.admin.republishDone((await ctx.deps.services.settings.get()).autoPublish), { keyboard: inline([[button(ctx.locale.common.back, 'a:bt')]]) });
  });

  admin.action(/^a:bt:cancel:(\d+)$/, async (ctx) => {
    const battle = await ctx.deps.services.battles.findById(matchInt(ctx));
    await answer(ctx);
    if (!battle) return;
    await respond(ctx, ctx.locale.admin.battleCancelConfirm(escapeHtml(battle.title)), {
      keyboard: inline([[button(ctx.locale.common.yes, `a:bt:cancely:${battle.id}`), button(ctx.locale.common.no, 'a:bt')]]),
    });
  });

  admin.action(/^a:bt:cancely:(\d+)$/, async (ctx) => {
    const battleId = matchInt(ctx);
    const done = await ctx.deps.locks.withLock(`battle:${battleId}`, 30_000, async () => {
      try {
        return await ctx.deps.services.battles.cancel(battleId, adminUserId(ctx));
      } catch (error) {
        if (isDomainError(error) && error.code === 'INVALID_STATE') return null;
        throw error;
      }
    });
    if (done === undefined) return answer(ctx, ctx.locale.common.busy);
    if (done === null) return answer(ctx, ctx.locale.common.alreadyProcessed, true);
    await answer(ctx);
    await respond(ctx, ctx.locale.admin.battleCancelled(escapeHtml(done.title)), { keyboard: backToPanel(ctx.locale) });
  });
}
