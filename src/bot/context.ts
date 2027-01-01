import type { Context } from 'telegraf';
import type { User } from '../generated/prisma/client.js';
import type { Locale } from '../i18n/index.js';
import type { LockService } from '../lib/locks.js';
import type { Logger } from '../lib/logger.js';
import type { ChannelInfo, TelegramGateway } from '../modules/contracts.js';
import type { Services } from '../services.js';
import type { Env } from '../config/env.js';
import type { StageVariant, TemplateKey } from '../modules/duels/templates.js';

/** Topics of the 🆘 support menu. */
export type SupportTopic = 'nocode' | 'novotes' | 'prize' | 'battle' | 'coop' | 'other';

export type AdminInputAction = 'delete' | 'block' | 'unblock' | 'find' | 'package_price' | 'transfer_details' | 'final_spot_price' | 'final_spot_price_card' | 'final_spot_grant' | 'admin_add' | 'package_bonus' | 'payment_find' | 'prize_base' | 'prize_threshold' | 'prize_rate' | 'prize_min' | 'prize_reduced' | 'prize_step_votes' | 'prize_step_stars' | 'prize_second_from' | 'preset_name' | 'giveaway_prize' | 'giveaway_goal' | 'giveaway_draw';

/** What the bot expects from the user next. */
export type ConversationState =
  | { kind: 'awaiting_photo' }
  | { kind: 'support'; topic: SupportTopic }
  | { kind: 'support_reply'; userId: number }
  | { kind: 'support_grant'; userId: number }
  | { kind: 'admin_input'; action: AdminInputAction; packageId?: number; prize?: string; photo?: boolean; tickets?: boolean }
  | { kind: 'giveaway_mode'; prize: string }
  | { kind: 'giveaway_confirm'; prize: string; goal: number | null; friends: number; drawAt: string | null; photo: boolean; tickets?: boolean }
  | { kind: 'admin_broadcast' }
  | { kind: 'admin_template'; key: TemplateKey; variant?: StageVariant }
  | { kind: 'monobank_pick'; accounts: { id: string; label: string; sendLink?: string }[] }
  | { kind: 'battle_round_end'; battleId: number }
  | { kind: 'battle_start_change'; battleId: number }
  | { kind: 'admin_votes'; duelId: number; side: string; paid?: boolean }
  | { kind: 'admin_challenge'; battleId: number; goal: number }
  | { kind: 'admin_final_ad' }
  | { kind: 'admin_final_ad_template' }
  | { kind: 'admin_spot_photo'; spotId: number }
  | { kind: 'battle_create'; step: 'start' | 'round' | 'final' | 'size'; startsAt?: string; roundMinutes?: number; finalMinutes?: number };

export interface SessionData {
  state?: ConversationState;
  /** When the user last wrote to support (ms), to stop floods. */
  supportAt?: number;
}

export interface AppContextDeps {
  services: Services;
  locks: LockService;
  gateway: TelegramGateway;
  channel: ChannelInfo;
  logger: Logger;
  env: Env;
}

export interface BotContext extends Context {
  session?: SessionData;
  deps: AppContextDeps;
  /** Registered profile of the sender; set by the user middleware for every update with a sender. */
  user?: User;
  isAdmin: boolean;
  /** The sender wrote to the bot for the first time with this update. */
  isNewUser?: boolean;
  locale: Locale;
}

/** Profile of the sender. Handlers run after the user middleware, so this is always present for them. */
export function currentUser(ctx: BotContext): User {
  if (!ctx.user) throw new Error('User middleware did not run for this update');
  return ctx.user;
}

export function setState(ctx: BotContext, state: ConversationState | undefined): void {
  if (!ctx.session) return;
  if (state) ctx.session.state = state;
  else delete ctx.session.state;
}

export function getState(ctx: BotContext): ConversationState | undefined {
  return ctx.session?.state;
}
