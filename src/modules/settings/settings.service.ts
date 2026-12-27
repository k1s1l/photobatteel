import type { BattlePreset, BotSettings, PrismaClient } from '../../generated/prisma/client.js';
import { DomainError } from '../../lib/errors.js';
import type { ActivityService } from '../activity/activity.service.js';
import { stageTemplateId, stageTemplates, type StagedKey, type StageVariant } from '../duels/templates.js';

export type SettingsPatch = Partial<
  Pick<
    BotSettings,
    | 'moderationEnabled'
    | 'subscribersOnly'
    | 'autoPublish'
    | 'paidVotesEnabled'
    | 'maxPhotosPerBattle'
    | 'duelTemplate'
    | 'announceTemplate'
    | 'roundTemplate'
    | 'winnerTemplate'
    | 'buttonsTemplate'
    | 'byeTemplate'
    | 'transferEnabled'
    | 'transferDetails'
    | 'monobankAccountId'
    | 'bankAutoConfirm'
    | 'finalSpotsEnabled'
    | 'finalSpotCount'
    | 'finalSpotPrice'
    | 'finalSpotPriceCard'
    | 'finalSpotAdTemplate'
    | 'finalSpotAdMediaType'
    | 'finalSpotAdMediaId'
    | 'finalSpotAdMediaUid'
    | 'prizeEnabled'
    | 'buttonsOnPost'
    | 'premiumEmoji'
    | 'endReminderMinutes'
    | 'earlyReminderMinutes'
    | 'boostVotes'
    | 'overtimeMinutes'
    | 'byeGoal'
    | 'prizeBase'
    | 'prizeThreshold'
    | 'prizePerHundred'
    | 'prizeMinVotes'
    | 'prizeReduced'
    | 'prizeStepVotes'
    | 'prizeStepStars'
    | 'prizeSecondPercent'
    | 'prizeSecondFrom'
  >
>;

export const LIMIT_OPTIONS = [0, 1, 2, 3, 5] as const;
/** Telegram caption limit is 1024 visible characters; the template leaves room for placeholders. */
export const MAX_TEMPLATE_LENGTH = 4000;

/** What a battle preset remembers: prize rules, paid votes and the post designs. */
const PRESET_BOOLEAN_KEYS = ['paidVotesEnabled', 'finalSpotsEnabled', 'prizeEnabled', 'buttonsOnPost'] as const;
const PRESET_NUMBER_KEYS = ['prizeBase', 'prizeThreshold', 'prizePerHundred', 'prizeMinVotes', 'prizeReduced', 'prizeStepVotes', 'prizeStepStars', 'prizeSecondPercent', 'prizeSecondFrom', 'endReminderMinutes', 'earlyReminderMinutes', 'byeGoal'] as const;
const PRESET_TEXT_KEYS = ['duelTemplate', 'announceTemplate', 'roundTemplate', 'winnerTemplate', 'buttonsTemplate', 'byeTemplate'] as const;
export const MAX_PRESETS = 10;
export const MAX_PRESET_NAME = 40;

/** The settings a preset holds, as saved in BattlePreset.data. */
export type PresetData = SettingsPatch & { stageTemplates?: Record<string, string> };

/** Reads a stored preset defensively: unknown or malformed values are skipped. */
export function presetData(preset: Pick<BattlePreset, 'data'>): PresetData {
  const raw = (preset.data ?? {}) as Record<string, unknown>;
  const data: Record<string, unknown> = {};
  for (const key of PRESET_BOOLEAN_KEYS) if (typeof raw[key] === 'boolean') data[key] = raw[key];
  for (const key of PRESET_NUMBER_KEYS) if (Number.isInteger(raw[key]) && (raw[key] as number) >= 0) data[key] = raw[key];
  for (const key of PRESET_TEXT_KEYS) if (raw[key] === null || (typeof raw[key] === 'string' && (raw[key] as string).length <= MAX_TEMPLATE_LENGTH)) data[key] = raw[key];
  const stages = raw.stageTemplates;
  if (stages && typeof stages === 'object' && !Array.isArray(stages)) {
    data.stageTemplates = Object.fromEntries(
      Object.entries(stages as Record<string, unknown>).filter((entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1].length <= MAX_TEMPLATE_LENGTH),
    );
  }
  return data as PresetData;
}

const TEMPLATE_PATCH_KEYS = ['duelTemplate', 'announceTemplate', 'roundTemplate', 'winnerTemplate', 'buttonsTemplate', 'byeTemplate', 'finalSpotAdTemplate'] as const;
const SETTINGS_ID = 1;
const CACHE_TTL_MS = 5_000;

export class SettingsService {
  private cache: { value: BotSettings; expiresAt: number } | undefined;

  constructor(
    private readonly prisma: PrismaClient,
    private readonly activity: ActivityService,
  ) {}

  /** Creates the singleton settings row if it does not exist. */
  async ensureDefaults(): Promise<BotSettings> {
    const settings = await this.prisma.botSettings.upsert({ where: { id: SETTINGS_ID }, create: { id: SETTINGS_ID }, update: {} });
    this.cache = { value: settings, expiresAt: Date.now() + CACHE_TTL_MS };
    return settings;
  }

  async get(): Promise<BotSettings> {
    if (this.cache && this.cache.expiresAt > Date.now()) return this.cache.value;
    const settings = await this.prisma.botSettings.findUnique({ where: { id: SETTINGS_ID } });
    if (!settings) return this.ensureDefaults();
    this.cache = { value: settings, expiresAt: Date.now() + CACHE_TTL_MS };
    return settings;
  }

  async update(patch: SettingsPatch, actorUserId: number | null): Promise<BotSettings> {
    if (patch.maxPhotosPerBattle !== undefined && (!Number.isInteger(patch.maxPhotosPerBattle) || patch.maxPhotosPerBattle < 0 || patch.maxPhotosPerBattle > 100)) {
      throw new RangeError('Invalid maxPhotosPerBattle');
    }
    if (patch.finalSpotCount !== undefined && (!Number.isInteger(patch.finalSpotCount) || patch.finalSpotCount < 1 || patch.finalSpotCount > 4)) {
      throw new RangeError('Invalid finalSpotCount');
    }
    if (patch.finalSpotPrice !== undefined && (!Number.isInteger(patch.finalSpotPrice) || patch.finalSpotPrice < 1 || patch.finalSpotPrice > 100_000)) {
      throw new RangeError('Invalid finalSpotPrice');
    }
    if (patch.prizeSecondPercent !== undefined && (!Number.isInteger(patch.prizeSecondPercent) || patch.prizeSecondPercent < 0 || patch.prizeSecondPercent > 100)) {
      throw new RangeError('Invalid prizeSecondPercent');
    }
    for (const key of ['prizeBase', 'prizeThreshold', 'prizePerHundred', 'prizeMinVotes', 'prizeReduced', 'prizeStepVotes', 'prizeStepStars', 'prizeSecondFrom'] as const) {
      const value = patch[key];
      if (value !== undefined && (!Number.isInteger(value) || value < 0 || value > 10_000_000)) throw new RangeError(`Invalid ${key}`);
    }
    // Monobank jars accept transfers from 10 UAH.
    if (patch.finalSpotPriceCard !== undefined && (!Number.isInteger(patch.finalSpotPriceCard) || patch.finalSpotPriceCard < 1000 || patch.finalSpotPriceCard > 10_000_000)) {
      throw new RangeError('Invalid finalSpotPriceCard');
    }
    const templates = TEMPLATE_PATCH_KEYS.filter((key) => patch[key] !== undefined);
    if (templates.some((key) => (patch[key]?.length ?? 0) > MAX_TEMPLATE_LENGTH)) throw new RangeError('Template is too long');
    const updated = await this.prisma.botSettings.update({ where: { id: SETTINGS_ID }, data: { ...patch, updatedById: actorUserId } });
    this.cache = { value: updated, expiresAt: Date.now() + CACHE_TTL_MS };
    // Template bodies are not copied into the audit log, only which one changed.
    const details = templates.length > 0 ? { templates: templates.map((key) => `${key}${patch[key] === null ? ':reset' : ''}`) } : { ...patch };
    await this.activity.log({ action: templates.length > 0 ? 'TEMPLATE_UPDATED' : 'SETTINGS_UPDATED', userId: actorUserId, details });
    return updated;
  }

  /** Saves (or with null removes) the design of one template for one round. */
  async setStageTemplate(key: StagedKey, variant: StageVariant, html: string | null, actorUserId: number | null): Promise<BotSettings> {
    if (html !== null && html.length > MAX_TEMPLATE_LENGTH) throw new RangeError('Template is too long');
    const id = stageTemplateId(key, variant);
    const next = { ...stageTemplates(await this.ensureDefaults()) };
    if (html === null) delete next[id];
    else next[id] = html;
    const updated = await this.prisma.botSettings.update({ where: { id: SETTINGS_ID }, data: { stageTemplates: next, updatedById: actorUserId } });
    this.cache = { value: updated, expiresAt: Date.now() + CACHE_TTL_MS };
    await this.activity.log({ action: 'TEMPLATE_UPDATED', userId: actorUserId, details: { templates: [`${id}${html === null ? ':reset' : ''}`] } });
    return updated;
  }

  /** Saved battle presets, by name. */
  listPresets(): Promise<BattlePreset[]> {
    return this.prisma.battlePreset.findMany({ orderBy: { name: 'asc' } });
  }

  getPreset(id: number): Promise<BattlePreset | null> {
    return this.prisma.battlePreset.findUnique({ where: { id } });
  }

  /** Remembers the current prize rules, paid votes and post designs under a name (overwrites a preset with that name). */
  async savePreset(name: string, actorUserId: number | null): Promise<BattlePreset> {
    const title = name.replace(/\s+/g, ' ').trim();
    if (title.length === 0 || title.length > MAX_PRESET_NAME) throw new RangeError('Invalid preset name');
    const exists = await this.prisma.battlePreset.findUnique({ where: { name: title }, select: { id: true } });
    if (!exists && (await this.prisma.battlePreset.count()) >= MAX_PRESETS) throw new DomainError('INVALID_STATE', {}, 'Too many presets');
    const settings = await this.ensureDefaults();
    const data: Record<string, unknown> = { stageTemplates: stageTemplates(settings) };
    for (const key of [...PRESET_BOOLEAN_KEYS, ...PRESET_NUMBER_KEYS, ...PRESET_TEXT_KEYS]) data[key] = settings[key];
    const preset = await this.prisma.battlePreset.upsert({
      where: { name: title },
      create: { name: title, data: data as object },
      update: { data: data as object },
    });
    await this.activity.log({ action: 'SETTINGS_UPDATED', userId: actorUserId, entityType: 'BattlePreset', entityId: String(preset.id), details: { preset: title, saved: true } });
    return preset;
  }

  /** Puts a preset's prize rules, paid votes and post designs into the live settings. */
  async applyPreset(id: number, actorUserId: number | null): Promise<BattlePreset | null> {
    const preset = await this.getPreset(id);
    if (!preset) return null;
    const { stageTemplates: stages, ...patch } = presetData(preset);
    await this.update(patch, actorUserId);
    if (stages) {
      const updated = await this.prisma.botSettings.update({ where: { id: SETTINGS_ID }, data: { stageTemplates: stages, updatedById: actorUserId } });
      this.cache = { value: updated, expiresAt: Date.now() + CACHE_TTL_MS };
    }
    await this.activity.log({ action: 'SETTINGS_UPDATED', userId: actorUserId, entityType: 'BattlePreset', entityId: String(id), details: { preset: preset.name, applied: true } });
    return preset;
  }

  async deletePreset(id: number, actorUserId: number | null): Promise<boolean> {
    const deleted = await this.prisma.battlePreset.deleteMany({ where: { id } });
    if (deleted.count > 0) await this.activity.log({ action: 'SETTINGS_UPDATED', userId: actorUserId, entityType: 'BattlePreset', entityId: String(id), details: { deleted: true } });
    return deleted.count > 0;
  }

  invalidate(): void {
    this.cache = undefined;
  }
}
