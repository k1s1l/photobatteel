import { Redis } from 'ioredis';
import { Telegraf, Telegram } from 'telegraf';
import type { Update } from 'telegraf/types';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBot } from '../../src/bot/bot.js';
import type { BotContext } from '../../src/bot/context.js';
import { parseEnv } from '../../src/config/env.js';
import { LockService } from '../../src/lib/locks.js';
import { ADMIN_TG_ID, CHANNEL, createEntry, createTestContext, createUser, expireDuels, openBattle, postPendingDuels, preparePendingDuels, startBattle, type TestContext } from '../helpers/context.js';
import { TEST_REDIS_URL } from '../helpers/env.js';
import { telegramError } from '../helpers/fakes.js';
import { silentLogger } from '../helpers/fakes.js';
import { makeJpeg, makeUniqueJpeg } from '../helpers/images.js';

const redis = new Redis(TEST_REDIS_URL, { maxRetriesPerRequest: null });
afterAll(() => redis.disconnect());

interface ApiCall {
  method: string;
  payload: Record<string, unknown>;
}

let ctx: TestContext;
let bot: Telegraf<BotContext>;
let api: ApiCall[];
let updateId = 1;
let messageId = 5000;

const env = parseEnv({
  BOT_TOKEN: '123456789:AAFakeTokenForTestingPurposesOnly_1234',
  CHANNEL_ID: String(CHANNEL.id),
  DATABASE_URL: 'postgresql://unused@localhost/test',
  RATE_LIMIT_PER_MINUTE: '1000',
  DEFAULT_LANGUAGE: 'ru',
  PAYMENT_PROVIDER_TOKEN: 'test-provider-token',
});

beforeEach(async () => {
  ctx = await createTestContext();
  await redis.flushdb();
  api = [];
  bot = new Telegraf<BotContext>(env.BOT_TOKEN);
  bot.botInfo = { id: 1, is_bot: true, first_name: 'PB', username: 'photobattle_bot', can_join_groups: false, can_read_all_group_messages: false, supports_inline_queries: false } as typeof bot.botInfo;
  // Telegraf creates a Telegram client per update, so the API is intercepted on the prototype.
  vi.restoreAllMocks();
  vi.spyOn(Telegram.prototype, 'callApi').mockImplementation((async (method: string, payload: Record<string, unknown> = {}) => {
    api.push({ method, payload });
    const id = messageId++;
    if (method === 'sendPhoto') return { message_id: id, date: 0, chat: { id: payload.chat_id }, photo: [{ file_id: `preview-${id}`, file_unique_id: `pu-${id}`, width: 800, height: 600 }] };
    if (method === 'sendVideo') return { message_id: id, date: 0, chat: { id: payload.chat_id }, video: { file_id: 'v', file_unique_id: 'vu', width: 1, height: 1, duration: 1 } };
    if (method.startsWith('send') || method === 'copyMessage') return { message_id: id, date: 0, chat: { id: payload.chat_id } };
    return true;
  }) as typeof Telegram.prototype.callApi);
  createBot(bot, { services: ctx.services, locks: new LockService(redis), gateway: ctx.telegram, channel: CHANNEL, logger: silentLogger, env }, redis);
});

function from(id: number, username = `u${id}`, languageCode?: string) {
  return { id, is_bot: false, first_name: `Name${id}`, username, ...(languageCode ? { language_code: languageCode } : {}) };
}

const privateChat = (id: number) => ({ id, type: 'private' as const, first_name: 'N' });

async function sendText(userId: number, text: string, extra: Record<string, unknown> = {}) {
  const entities = text.startsWith('/') ? [{ type: 'bot_command' as const, offset: 0, length: text.split(' ')[0]!.length }] : undefined;
  await bot.handleUpdate({
    update_id: updateId++,
    message: { message_id: messageId++, date: 0, chat: privateChat(userId), from: from(userId), text, ...(entities ? { entities } : {}), ...extra },
  } as Update);
}

async function sendPhoto(userId: number, fileId: string, fileUniqueId: string) {
  await bot.handleUpdate({
    update_id: updateId++,
    message: { message_id: messageId++, date: 0, chat: privateChat(userId), from: from(userId), photo: [{ file_id: fileId, file_unique_id: fileUniqueId, width: 800, height: 600, file_size: 50_000 }] },
  } as Update);
}

async function sendVideo(userId: number, duration: number) {
  await bot.handleUpdate({
    update_id: updateId++,
    message: {
      message_id: messageId++,
      date: 0,
      chat: privateChat(userId),
      from: from(userId),
      video: { file_id: `video-${userId}`, file_unique_id: `vu-${userId}`, width: 1280, height: 720, duration, file_size: 5_000_000, mime_type: 'video/mp4' },
    },
  } as Update);
}

async function press(userId: number, data: string, chat: { id: number; type: 'private' | 'channel' } = { id: userId, type: 'private' }) {
  await bot.handleUpdate({
    update_id: updateId++,
    callback_query: {
      id: String(updateId),
      from: from(userId),
      chat_instance: 'ci',
      data,
      message: { message_id: 1, date: 0, chat: chat.type === 'private' ? privateChat(chat.id) : { id: chat.id, type: 'channel', title: 'C' }, text: 'x' },
    },
  } as Update);
}

const texts = (method: string) => api.filter((c) => c.method === method).map((c) => String(c.payload.text ?? c.payload.caption ?? ''));
const answers = () => api.filter((c) => c.method === 'answerCallbackQuery').map((c) => String(c.payload.text ?? ''));

async function consent(userId: number) {
  const { user } = await ctx.services.users.upsertFromTelegram({ id: userId, first_name: 'C' });
  await ctx.services.users.giveConsent(user.id);
}

describe('bot: registration and menu', () => {
  it('registers the user on /start and shows the short menu', async () => {
    await sendText(10, '/start');
    expect(await ctx.prisma.user.count({ where: { telegramId: 10n } })).toBe(1);
    const reply = api.find((c) => c.method === 'sendMessage')!;
    expect(String(reply.payload.text)).toContain('Добро пожаловать в Photo Battle! 📸');
    const keyboard = JSON.stringify(reply.payload.reply_markup);
    for (const label of ['📸 Отправить фото или видео', '⭐ Купить голоса', '⚔️ Текущий батл', '👥 Позвать друзей', 'ℹ️ Правила', '❓ Помощь']) expect(keyboard).toContain(label);
    expect(keyboard).not.toContain('Админ-панель');
  });

  it('speaks the channel language to everyone, whatever their Telegram language, and lets them switch', async () => {
    await bot.handleUpdate({
      update_id: updateId++,
      message: { message_id: messageId++, date: 0, chat: privateChat(90), from: from(90, 'olena', 'uk'), text: '/start', entities: [{ type: 'bot_command', offset: 0, length: 6 }] },
    } as Update);
    expect(texts('sendMessage').at(-2)).toContain('Добро пожаловать в Photo Battle! 📸');
    await press(90, 'lang:uk');
    expect(texts('sendMessage').at(-1)).toContain('Мова інтерфейсу');
  });

  it('tells on /start the prize and until when photos are accepted, with a button to the channel', async () => {
    await sendText(91, '/start');
    expect(texts('sendMessage').at(-1)).toContain('Следующий батл скоро');
    await ctx.services.settings.update({ prizeEnabled: true, prizeBase: 300, prizePerHundred: 0, prizeStepStars: 0, prizeMinVotes: 0 }, null);
    await openBattle(ctx);
    await sendText(91, '/start');
    const today = api.filter((c) => c.method === 'sendMessage').at(-1)!;
    expect(String(today.payload.text)).toContain('Приз сегодня: <b>300 ⭐</b>');
    expect(String(today.payload.text)).toContain('Приём фото до');
    expect(JSON.stringify(today.payload.reply_markup)).toContain(`https://t.me/${CHANNEL.username}`);
  });
});

describe('bot: submission', () => {
  it('says submissions are closed when no battle is scheduled', async () => {
    await consent(19);
    await sendText(19, '📸 Отправить фото или видео');
    expect(texts('sendMessage').at(-1)).toContain('приём работ закрыт');
  });

  it('goes consent → photo → preview → confirm, keeps the entry until the start, and ignores a second confirm', async () => {
    await openBattle(ctx);
    ctx.telegram.files.set('tg-file-1', await makeJpeg());
    await sendText(20, '📸 Отправить фото или видео');
    expect(texts('sendMessage').at(-1)).toContain('Согласие на публикацию');
    await press(20, 'consent');
    expect(texts('sendMessage').at(-1)).toContain('для батла «Осень»');

    await sendPhoto(20, 'tg-file-1', 'tg-unique-1');
    const photo = await ctx.prisma.photo.findFirstOrThrow();
    expect(String(api.filter((c) => c.method === 'sendPhoto').at(-1)!.payload.caption)).toContain('Предпросмотр');
    await press(20, `ph:ok:${photo.id}`);
    expect(texts('sendMessage').some((t) => t.includes('Работа принята в батл «Осень»'))).toBe(true);
    expect((await ctx.prisma.photo.findUniqueOrThrow({ where: { id: photo.id } })).status).toBe('ACCEPTED');

    await press(20, `ph:ok:${photo.id}`);
    expect(answers().at(-1)).toBe('Это действие уже выполнено.');
    expect(ctx.telegram.callsOf('sendPhoto')).toHaveLength(0); // nothing posted to the channel yet
  });

  it('accepts videos and rejects ones that are too long', async () => {
    await openBattle(ctx);
    await consent(21);
    await sendVideo(21, 999);
    expect(texts('sendMessage').at(-1)).toContain('Видео слишком длинное');
    await sendVideo(21, 30);
    expect(api.some((c) => c.method === 'sendVideo' && String(c.payload.caption).includes('Предпросмотр'))).toBe(true);
    expect(await ctx.prisma.photo.findFirstOrThrow()).toMatchObject({ mediaType: 'VIDEO', durationSec: 30, status: 'DRAFT' });
  });

  it('rejects non-media and corrupted files with a clear message', async () => {
    await openBattle(ctx);
    ctx.telegram.files.set('broken', (await makeUniqueJpeg(1)).subarray(0, 200));
    await consent(30);
    await sendText(30, '📸 Отправить фото или видео');
    await sendText(30, 'hello');
    expect(texts('sendMessage').at(-1)).toContain('Это не фото и не видео');
    await sendPhoto(30, 'broken', 'broken-u');
    expect(texts('sendMessage').at(-1)).toContain('Не удалось прочитать изображение');
  });
});

describe('bot: voting under duel posts', () => {
  async function runningDuel() {
    const battle = await openBattle(ctx);
    for (const userId of [60, 61]) {
      await consent(userId);
      ctx.telegram.files.set(`p${userId}`, await makeUniqueJpeg(userId));
      await sendPhoto(userId, `p${userId}`, `pu${userId}`);
      const photo = await ctx.prisma.photo.findFirstOrThrow({ where: { user: { telegramId: BigInt(userId) } } });
      await press(userId, `ph:ok:${photo.id}`);
    }
    await startBattle(ctx, battle.id);
    await postPendingDuels(ctx);
    return ctx.prisma.duel.findFirstOrThrow();
  }

  it('attaches vote buttons when the admin forwards the prepared post to the channel', async () => {
    const battle = await openBattle(ctx);
    for (const userId of [62, 63]) {
      await consent(userId);
      ctx.telegram.files.set(`p${userId}`, await makeUniqueJpeg(userId));
      await sendPhoto(userId, `p${userId}`, `pu${userId}`);
      const photo = await ctx.prisma.photo.findFirstOrThrow({ where: { user: { telegramId: BigInt(userId) } } });
      await press(userId, `ph:ok:${photo.id}`);
    }
    await startBattle(ctx, battle.id);
    await preparePendingDuels(ctx);
    const duel = await ctx.prisma.duel.findFirstOrThrow();
    // Posts in other channels are ignored.
    await bot.handleUpdate({
      update_id: updateId++,
      channel_post: { message_id: 1, date: 0, chat: { id: -1009999, type: 'channel', title: 'Other' }, photo: [{ file_id: 'x', file_unique_id: duel.preparedFileUniqueId!, width: 1, height: 1 }] },
    } as Update);
    expect((await ctx.prisma.duel.findUniqueOrThrow({ where: { id: duel.id } })).status).toBe('READY');
    expect(ctx.telegram.callsOf('sendMessage').some((c) => c.chatId === ADMIN_TG_ID && String(c.args[0]).includes('опубликован в канале «Other»'))).toBe(true);

    await bot.handleUpdate({
      update_id: updateId++,
      channel_post: {
        message_id: 777,
        date: 0,
        chat: { id: CHANNEL.id, type: 'channel', title: 'C' },
        photo: [
          { file_id: 'small', file_unique_id: 'small-u', width: 90, height: 60 },
          { file_id: 'big', file_unique_id: duel.preparedFileUniqueId!, width: 1452, height: 900 },
        ],
        caption: 'designed caption',
      },
    } as Update);
    const live = await ctx.prisma.duel.findUniqueOrThrow({ where: { id: duel.id } });
    expect(live).toMatchObject({ status: 'ACTIVE', mediaMessageIds: [777] });
    const buttons = ctx.telegram.callsOf('sendMessage').find((c) => c.chatId === CHANNEL.id)!;
    expect((buttons.args[1] as { replyToMessageId: number }).replyToMessageId).toBe(777);
  });

  it('counts a free vote from a channel subscriber and lets them switch', async () => {
    const duel = await runningDuel();
    await press(70, `d:${duel.id}:0:a`, { id: CHANNEL.id, type: 'channel' });
    // The first vote from someone who never opened the bot sends them to it once.
    expect(api.filter((c) => c.method === 'answerCallbackQuery').at(-1)!.payload.url).toBe('https://t.me/photobattle_bot?start=voted');
    await press(70, `d:${duel.id}:0:b`, { id: CHANNEL.id, type: 'channel' });
    expect(await ctx.prisma.duel.findUniqueOrThrow({ where: { id: duel.id } })).toMatchObject({ votesA: 0, votesB: 1 });
    await press(70, `d:${duel.id}:0:a`, { id: CHANNEL.id, type: 'channel' });
    expect(answers().at(-1)).toContain('Голос за работу 1 учтён');
  });

  it('asks non-subscribers to subscribe', async () => {
    const duel = await runningDuel();
    ctx.telegram.nonMembers.add(71);
    await press(71, `d:${duel.id}:0:a`, { id: CHANNEL.id, type: 'channel' });
    expect(answers().at(-1)).toContain('Голосовать могут только подписчики');
  });

  it('"⭐ +1" opens the bot, lets the user pick a side and pay with Stars', async () => {
    await ctx.services.settings.update({ paidVotesEnabled: true }, null);
    const duel = await runningDuel();
    await press(72, `dp:${duel.id}`, { id: CHANNEL.id, type: 'channel' });
    expect(api.filter((c) => c.method === 'answerCallbackQuery').at(-1)!.payload.url).toBe(`https://t.me/photobattle_bot?start=duel_${duel.id}`);

    await sendText(72, `/start duel_${duel.id}`);
    expect(texts('sendMessage').at(-1)).toContain('За какую работу?');
    await press(72, `pay:side:${duel.id}:b`);
    expect(texts('sendMessage').at(-1)).toContain('Голоса за работу 2');
    const [pack] = await ctx.services.payments.listPackages(true);
    await press(72, `pay:s:${pack!.id}:${duel.photoBId}`);
    const invoice = api.find((c) => c.method === 'sendInvoice')!;
    expect(invoice.payload).toMatchObject({ currency: 'XTR', provider_token: '', prices: [{ amount: pack!.priceStars }] });
    expect(String(invoice.payload.description)).toContain('работу 2');

    await bot.handleUpdate({
      update_id: updateId++,
      pre_checkout_query: { id: 'pcq1', from: from(72), currency: 'XTR', total_amount: pack!.priceStars, invoice_payload: String(invoice.payload.payload) },
    } as Update);
    expect(api.find((c) => c.method === 'answerPreCheckoutQuery')?.payload).toMatchObject({ ok: true });
    await bot.handleUpdate({
      update_id: updateId++,
      message: {
        message_id: messageId++,
        date: 0,
        chat: privateChat(72),
        from: from(72),
        successful_payment: { currency: 'XTR', total_amount: pack!.priceStars, invoice_payload: String(invoice.payload.payload), telegram_payment_charge_id: 'c1', provider_payment_charge_id: '' },
      },
    } as Update);
    expect(texts('sendMessage').at(-1)).toContain('Работа получила +10');
    expect((await ctx.prisma.duel.findUniqueOrThrow({ where: { id: duel.id } })).votesB).toBe(10);
  });
});

describe('bot: place in the final', () => {
  it('sells a place for Stars from the battle screen and takes the photo for the final', async () => {
    const battle = await openBattle(ctx);
    for (let i = 0; i < 6; i += 1) await createEntry(ctx, await createUser(ctx));
    await startBattle(ctx, battle.id);
    await postPendingDuels(ctx);
    await ctx.prisma.duel.updateMany({ where: { status: 'ACTIVE' }, data: { votesA: 1 } });
    await expireDuels(ctx);

    await consent(90);
    await sendText(90, '/battle');
    const info = api.filter((c) => c.method === 'sendMessage').at(-1)!;
    expect(JSON.stringify(info.payload.reply_markup)).toContain('fs:buy');
    await press(90, 'fs:buy');
    const invoice = api.find((c) => c.method === 'sendInvoice')!;
    expect(invoice.payload).toMatchObject({ currency: 'XTR', provider_token: '', prices: [{ amount: 25 }] });
    const payload = String(invoice.payload.payload);
    expect(payload.startsWith('spot:')).toBe(true);

    await bot.handleUpdate({ update_id: updateId++, pre_checkout_query: { id: 'pcq-fs', from: from(90), currency: 'XTR', total_amount: 25, invoice_payload: payload } } as Update);
    expect(api.filter((c) => c.method === 'answerPreCheckoutQuery').at(-1)?.payload).toMatchObject({ ok: true });
    await bot.handleUpdate({
      update_id: updateId++,
      message: { message_id: messageId++, date: 0, chat: privateChat(90), from: from(90), successful_payment: { currency: 'XTR', total_amount: 25, invoice_payload: payload, telegram_payment_charge_id: 'fs-1', provider_payment_charge_id: '' } },
    } as Update);
    expect(texts('sendMessage').at(-1)).toContain('Место в финале твоё');

    ctx.telegram.files.set('final90', await makeUniqueJpeg(90));
    await sendPhoto(90, 'final90', 'fu90');
    expect(texts('sendMessage').at(-1)).toContain('Работа принята в финал');
    const spot = await ctx.prisma.finalSpot.findFirstOrThrow({ include: { photo: true } });
    expect(spot.photo).toMatchObject({ fileUniqueId: 'fu90', status: 'ACCEPTED', battleId: battle.id });
  });
});

describe('bot: admin — places in the final', () => {
  it('shows buyers and lets the admin change count, price, switch the sale off and refund a buyer', async () => {
    const battle = await openBattle(ctx);
    for (let i = 0; i < 6; i += 1) await createEntry(ctx, await createUser(ctx));
    await startBattle(ctx, battle.id);
    await postPendingDuels(ctx);
    await ctx.prisma.duel.updateMany({ where: { status: 'ACTIVE' }, data: { votesA: 1 } });
    await expireDuels(ctx);
    const buyer = await ctx.prisma.user.update({ where: { id: (await createUser(ctx)).id }, data: { consentAt: new Date(), firstName: 'Buyer' } });
    const invoice = await ctx.services.finalSpots.createInvoice(buyer);
    await ctx.services.finalSpots.completePayment({ payload: invoice.payload, telegramUserId: Number(buyer.telegramId), telegramChargeId: 'adm-1' });

    await press(ADMIN_TG_ID, 'a:fs');
    const screen = texts('editMessageText').at(-1)!;
    expect(screen).toContain('Места в финале');
    expect(screen).toContain('Buyer');
    expect(screen).toContain('ждём фото');

    await press(ADMIN_TG_ID, 'a:fs:cnt');
    expect((await ctx.services.settings.get()).finalSpotCount).toBe(3);
    await press(ADMIN_TG_ID, 'a:fs:price');
    await sendText(ADMIN_TG_ID, '30');
    expect((await ctx.services.settings.get()).finalSpotPrice).toBe(30);

    const spot = await ctx.prisma.finalSpot.findFirstOrThrow();
    await press(ADMIN_TG_ID, `a:fs:rf:${spot.id}`);
    await press(ADMIN_TG_ID, `a:fs:rfy:${spot.id}`);
    expect(ctx.telegram.callsOf('refundStarPayment').map((c) => c.args[0])).toEqual(['adm-1']);

    await press(ADMIN_TG_ID, 'a:fs:tog');
    expect(await ctx.services.finalSpots.offer(null)).toMatchObject({ available: false, reason: 'DISABLED' });
  });
});

describe('bot: invite friends', () => {
  it('counts a friend who opened the bot by the link and voted in the channel', async () => {
    await sendText(300, '/start');
    const inviter = await ctx.prisma.user.findFirstOrThrow({ where: { telegramId: 300n } });
    await sendText(300, '/invite');
    expect(texts('sendMessage').at(-1)).toContain(`start=ref_${inviter.id.toString(36)}`);

    const battle = await openBattle(ctx);
    for (let i = 0; i < 2; i += 1) await createEntry(ctx, await createUser(ctx));
    await startBattle(ctx, battle.id);
    await postPendingDuels(ctx);
    const duel = await ctx.prisma.duel.findFirstOrThrow();

    await sendText(301, `/start ref_${inviter.id.toString(36)}`);
    expect((await ctx.prisma.user.findFirstOrThrow({ where: { telegramId: 301n } })).referredById).toBe(inviter.id);
    await press(301, `d:${duel.id}:0:a`, { id: CHANNEL.id, type: 'channel' });
    expect((await ctx.prisma.user.findUniqueOrThrow({ where: { id: inviter.id } })).referralsCount).toBe(1);
    expect(ctx.telegram.callsOf('sendMessage').some((c) => String(c.args[0]).includes('Друг засчитан'))).toBe(true);
  });
});

describe('bot: admin gives a place in the final', () => {
  it('gives a place by @username and sends the photo for the person', async () => {
    const battle = await openBattle(ctx);
    for (let i = 0; i < 6; i += 1) await createEntry(ctx, await createUser(ctx));
    await startBattle(ctx, battle.id);
    await postPendingDuels(ctx);
    await ctx.prisma.duel.updateMany({ where: { status: 'ACTIVE' }, data: { votesA: 1 } });
    await expireDuels(ctx);
    await sendText(400, '/start');

    await press(ADMIN_TG_ID, 'a:fs:grant');
    await sendText(ADMIN_TG_ID, '@u400');
    const spot = await ctx.prisma.finalSpot.findFirstOrThrow();
    expect(spot).toMatchObject({ paymentId: null, photoId: null });
    expect(JSON.stringify(api.filter((c) => c.method === 'sendMessage').at(-1)!.payload.reply_markup)).toContain(`a:fs:ph:${spot.id}`);

    await press(ADMIN_TG_ID, `a:fs:ph:${spot.id}`);
    ctx.telegram.files.set('adm-photo', await makeUniqueJpeg(400));
    await sendPhoto(ADMIN_TG_ID, 'adm-photo', 'adm-photo-u');
    expect(texts('sendMessage').at(-1)).toContain('Фото добавлено');
    const filled = await ctx.prisma.finalSpot.findUniqueOrThrow({ where: { id: spot.id }, include: { photo: true } });
    expect(filled.photo).toMatchObject({ fileUniqueId: 'adm-photo-u', userId: spot.userId, status: 'ACCEPTED' });
  });
});

describe('bot: more time to collect photos', () => {
  it('moves the start by +1 h or to a typed time and keeps accepting photos', async () => {
    const battle = await openBattle(ctx);
    const before = battle.startsAt.getTime();
    await press(ADMIN_TG_ID, 'a:bt');
    expect(JSON.stringify(api.filter((c) => c.method === 'editMessageText' || c.method === 'sendMessage').at(-1)!.payload.reply_markup)).toContain(`a:bt:ext:${battle.id}:60`);
    await press(ADMIN_TG_ID, `a:bt:ext:${battle.id}:60`);
    const moved = await ctx.prisma.battle.findUniqueOrThrow({ where: { id: battle.id } });
    expect(moved.startsAt.getTime()).toBe(before + 60 * 60_000);
    expect(texts('sendMessage').some((t) => t.includes('Старт перенесён'))).toBe(true);
    expect(ctx.telegram.callsOf('sendMessage').some((c) => String(c.args[0]).includes('Приём фото продлён'))).toBe(true);

    // The tick at the old start time does not start the battle.
    await ctx.services.battles.tick(new Date(before + 1000));
    expect((await ctx.prisma.battle.findUniqueOrThrow({ where: { id: battle.id } })).status).toBe('SCHEDULED');

    await press(ADMIN_TG_ID, `a:bt:st:${battle.id}`);
    await sendText(ADMIN_TG_ID, '23:57');
    expect(texts('sendMessage').at(-1)).toContain('Старт перенесён');
  });
});

describe('bot: admin corrects votes', () => {
  it('adds and removes votes of an entry in an open pair', async () => {
    const battle = await openBattle(ctx);
    for (let i = 0; i < 2; i += 1) await createEntry(ctx, await createUser(ctx));
    await startBattle(ctx, battle.id);
    await postPendingDuels(ctx);
    const duel = await ctx.prisma.duel.findFirstOrThrow();

    await press(ADMIN_TG_ID, `a:bt:votes:${battle.id}`);
    expect(texts('editMessageText').at(-1)).toContain('Выбери пару');
    await press(ADMIN_TG_ID, `a:bt:v:${duel.id}`);
    await press(ADMIN_TG_ID, `a:bt:va:${duel.id}:b:5`);
    expect((await ctx.prisma.duel.findUniqueOrThrow({ where: { id: duel.id } })).votesB).toBe(5);
    await press(ADMIN_TG_ID, `a:bt:vi:${duel.id}:b`);
    await sendText(ADMIN_TG_ID, '-2');
    expect((await ctx.prisma.duel.findUniqueOrThrow({ where: { id: duel.id } })).votesB).toBe(3);
    // Never below zero.
    await press(ADMIN_TG_ID, `a:bt:vi:${duel.id}:a`);
    await sendText(ADMIN_TG_ID, '-10');
    expect((await ctx.prisma.duel.findUniqueOrThrow({ where: { id: duel.id } })).votesA).toBe(0);
    expect((await ctx.prisma.photo.findUniqueOrThrow({ where: { id: duel.photoBId! } })).votesCount).toBe(3);
    expect(ctx.scheduler.voteRefreshes).toContain(duel.id);
  });
});

describe('bot: managing admins', () => {
  it('the owner adds an admin by id and removes them; other admins cannot manage admins', async () => {
    await sendText(ADMIN_TG_ID, '/start');
    await press(ADMIN_TG_ID, 'a:adm');
    expect(texts('editMessageText').at(-1)).toContain('Админы');
    await press(ADMIN_TG_ID, 'a:adm:add');
    await sendText(ADMIN_TG_ID, '5076629083');
    expect(texts('sendMessage').at(-1)).toContain('Админ добавлен');
    expect(await ctx.services.admins.isAdmin(5076629083)).toBe(true);

    // The new admin opens the bot: the panel works, admin management does not.
    await sendText(5076629083, '/start');
    await sendText(5076629083, '/admin');
    expect(texts('sendMessage').at(-1)).not.toContain('Недостаточно прав');
    await press(5076629083, 'a:adm');
    expect(answers().at(-1)).toContain('только владелец');

    const added = await ctx.prisma.admin.findFirstOrThrow({ where: { telegramId: 5076629083n } });
    expect(added.userId).not.toBeNull();
    await press(ADMIN_TG_ID, `a:adm:rmy:${added.id}`);
    expect(await ctx.services.admins.isAdmin(5076629083)).toBe(false);
  });
});

describe('bot: final place from the main menu', () => {
  it('shows the button in the menu and explains when a place cannot be bought yet', async () => {
    await sendText(500, '/start');
    const menu = JSON.stringify(api.filter((c) => c.method === 'sendMessage').at(-2)!.payload.reply_markup);
    expect(menu).toContain('🎟 Купить место в финале');
    await sendText(500, '🎟 Купить место в финале');
    expect(texts('sendMessage').at(-1)).toContain('Сейчас нет идущего батла');
  });

  it('a channel link t.me/<bot>?start=final opens the purchase', async () => {
    const battle = await openBattle(ctx);
    for (let i = 0; i < 6; i += 1) await createEntry(ctx, await createUser(ctx));
    await startBattle(ctx, battle.id);
    await postPendingDuels(ctx);
    await ctx.prisma.duel.updateMany({ where: { status: 'ACTIVE' }, data: { votesA: 1 } });
    await expireDuels(ctx);
    await consent(501);
    await sendText(501, '/start final');
    expect(api.some((c) => c.method === 'sendInvoice' && String(c.payload.payload).startsWith('spot:'))).toBe(true);
  });
});

describe('bot: post with a "Buy" button', () => {
  it('copies the admin\'s message to the channel with a button that opens the purchase', async () => {
    await press(ADMIN_TG_ID, 'a:fs:ad');
    await sendText(ADMIN_TG_ID, '🎟 Место в финале — 25 ⭐');
    const copy = ctx.telegram.callsOf('copyMessage').at(-1)!;
    expect(copy.chatId).toBe(CHANNEL.id);
    expect(JSON.stringify(copy.args[2])).toContain('https://t.me/photobattle_bot?start=final');
    expect(texts('sendMessage').at(-1)).toContain('опубликован');
  });

  it('when Telegram refuses the copy (premium emoji), posts it with regular emoji and the button', async () => {
    ctx.telegram.failNext('copyMessage', telegramError(400, 'Bad Request: CUSTOM_EMOJI_NOT_ALLOWED'));
    await press(ADMIN_TG_ID, 'a:fs:ad');
    await sendText(ADMIN_TG_ID, '⭐ ФИНАЛ', { entities: [{ type: 'custom_emoji', offset: 0, length: 1, custom_emoji_id: '9' }] });
    const post = ctx.telegram.callsOf('sendMessage').filter((c) => c.chatId === CHANNEL.id).at(-1)!;
    expect(String(post.args[0])).toBe('⭐ ФИНАЛ');
    expect(JSON.stringify(post.args[1])).toContain('start=final');
    expect(texts('sendMessage').at(-1)).toContain('заменены обычными');
  });

  it('keeps a design of the post: the bot sends it ready with the button, and puts the button back if the forward lost it', async () => {
    await press(ADMIN_TG_ID, 'a:fs:get');
    expect(texts('sendMessage').at(-1)).toContain('загрузи макет');

    await press(ADMIN_TG_ID, 'a:fs:tpl');
    await bot.handleUpdate({
      update_id: updateId++,
      message: { message_id: messageId++, date: 0, chat: privateChat(ADMIN_TG_ID), from: from(ADMIN_TG_ID), photo: [{ file_id: 'ad-file', file_unique_id: 'ad-uid', width: 800, height: 600 }], caption: 'Место в финале' },
    } as Update);
    expect(await ctx.services.settings.get()).toMatchObject({ finalSpotAdTemplate: 'Место в финале', finalSpotAdMediaUid: 'ad-uid' });

    await press(ADMIN_TG_ID, 'a:fs:get');
    const ready = api.filter((c) => c.method === 'sendPhoto').at(-1)!;
    expect(ready.payload).toMatchObject({ photo: 'ad-file', caption: 'Место в финале' });
    expect(JSON.stringify(ready.payload.reply_markup)).toContain('start=final');

    // Forwarded to the channel without the button: the bot adds it.
    await bot.handleUpdate({
      update_id: updateId++,
      channel_post: { message_id: 901, date: 0, chat: { id: CHANNEL.id, type: 'channel', title: 'C' }, photo: [{ file_id: 'x', file_unique_id: 'ad-uid', width: 800, height: 600 }], caption: 'Место в финале' },
    } as Update);
    const edit = ctx.telegram.callsOf('editMessageReplyMarkup').at(-1)!;
    expect(edit.chatId).toBe(CHANNEL.id);
    expect(edit.args[0]).toBe(901);
    expect(JSON.stringify(edit.args[1])).toContain('start=final');
  });
});

describe('bot: votes bought to the balance', () => {
  it('offers to give them right away and the admin sees the balance and history', async () => {
    await ctx.services.settings.update({ paidVotesEnabled: true }, null);
    const battle = await openBattle(ctx);
    for (let i = 0; i < 2; i += 1) await createEntry(ctx, await createUser(ctx));
    await startBattle(ctx, battle.id);
    await postPendingDuels(ctx);
    const duel = await ctx.prisma.duel.findFirstOrThrow();

    await sendText(700, '/start');
    const [pack] = await ctx.services.payments.listPackages(true);
    await press(700, `pay:s:${pack!.id}:0`);
    const invoice = api.filter((c) => c.method === 'sendInvoice').at(-1)!;
    const payload = String(invoice.payload.payload);
    await bot.handleUpdate({ update_id: updateId++, pre_checkout_query: { id: 'pcq-b', from: from(700), currency: 'XTR', total_amount: pack!.priceStars, invoice_payload: payload } } as Update);
    await bot.handleUpdate({
      update_id: updateId++,
      message: { message_id: messageId++, date: 0, chat: privateChat(700), from: from(700), successful_payment: { currency: 'XTR', total_amount: pack!.priceStars, invoice_payload: payload, telegram_payment_charge_id: 'bal-1', provider_payment_charge_id: '' } },
    } as Update);
    const reply = api.filter((c) => c.method === 'sendMessage').at(-1)!;
    expect(String(reply.payload.text)).toContain('выбери пару');
    expect(JSON.stringify(reply.payload.reply_markup)).toContain(`pay:pick:${duel.id}`);
    await press(700, `pay:pick:${duel.id}`);
    expect(texts('sendMessage').at(-1)).toContain('За какую работу');

    const buyer = await ctx.prisma.user.findFirstOrThrow({ where: { telegramId: 700n } });
    await press(ADMIN_TG_ID, `a:upay:${buyer.id}`);
    const card = texts('editMessageText').at(-1) ?? texts('sendMessage').at(-1)!;
    expect(card).toContain(`На балансе сейчас: <b>${pack!.votes}</b>`);
    expect(card).toContain('на баланс покупателя');
  });
});

describe('bot: find a user', () => {
  it('opens the user card by @username', async () => {
    await sendText(800, '/start');
    await press(ADMIN_TG_ID, 'a:users:0');
    await press(ADMIN_TG_ID, 'a:in:find');
    await sendText(ADMIN_TG_ID, '@u800');
    const card = texts('sendMessage').at(-1) ?? '';
    expect(card).toContain('@u800');
    expect(JSON.stringify(api.filter((c) => c.method === 'sendMessage').at(-1)!.payload.reply_markup)).toContain('a:upay:');
  });
});

describe('bot: card transfer', () => {
  it('shows transfer details with a code and accepts "I paid" (manual check)', async () => {
    await ctx.services.settings.update({ paidVotesEnabled: true, transferEnabled: true, transferDetails: 'monobank jar link' }, null);
    // No Telegram payment provider in this test: the card button leads to a transfer.
    const services = ctx.services as unknown as { payments: { options: { cardEnabled: boolean } } };
    services.payments.options.cardEnabled = false;
    await sendText(80, '⭐ Купить голоса');
    const [pack] = await ctx.services.payments.listPackages(true);
    expect(JSON.stringify(api.filter((c) => c.method === 'sendMessage').at(-1)!.payload.reply_markup)).toContain(`pay:t:${pack!.id}:0`);

    await press(80, `pay:t:${pack!.id}:0`);
    const instructions = texts('sendMessage').at(-1)!;
    const payment = await ctx.prisma.payment.findFirstOrThrow({ where: { method: 'TRANSFER' } });
    expect(instructions).toContain(payment.code!);
    expect(instructions).toContain('monobank jar link');
    await press(80, `pay:tc:${payment.id}`);
    expect(texts('sendMessage').at(-1)).toContain('Администратор проверит перевод');
    expect((await ctx.prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })).status).toBe('CLAIMED');
  });
});

describe('bot: jar payment', () => {
  it('shows a jar button, a copy-code button and the code in bold', async () => {
    await ctx.services.settings.update({ paidVotesEnabled: true, transferEnabled: true, transferDetails: 'https://send.monobank.ua/jar/AbC123' }, null);
    const services = ctx.services as unknown as { payments: { options: { cardEnabled: boolean } } };
    services.payments.options.cardEnabled = false;
    await sendText(81, '/start');
    const [pack] = await ctx.services.payments.listPackages(true);
    await press(81, `pay:t:${pack!.id}:0`);
    const message = api.filter((c) => c.method === 'sendMessage').at(-1)!;
    const payment = await ctx.prisma.payment.findFirstOrThrow({ where: { method: 'TRANSFER' } });
    expect(String(message.payload.text)).toContain(`<b><code>${payment.code}</code></b>`);
    expect(String(message.payload.text)).toContain('«💳 Оплата»');
    const rows = (message.payload.reply_markup as { inline_keyboard: Record<string, unknown>[][] }).inline_keyboard;
    expect(rows[0]![0]).toMatchObject({ url: 'https://send.monobank.ua/jar/AbC123' });
    expect(rows[1]![0]).toMatchObject({ copy_text: { text: payment.code } });
  });
});

describe('bot: admin', () => {
  it('denies admin buttons and commands to regular users', async () => {
    await press(40, 'a:stats');
    expect(answers().at(-1)).toContain('нет доступа');
    await sendText(40, '/admin');
    expect(texts('sendMessage').at(-1)).toContain('нет доступа');
    expect(await ctx.prisma.activityLog.count({ where: { action: 'ADMIN_ACCESS_DENIED' } })).toBe(2);
  });

  it('schedules a battle: start time → round duration → final duration (named automatically)', async () => {
    await sendText(ADMIN_TG_ID, '/admin');
    expect(texts('sendMessage').at(-1)).toContain('Админ-панель Photo Battle');
    await press(ADMIN_TG_ID, 'a:bt:new');
    expect(texts('editMessageText').at(-1)).toContain('Когда старт');
    await sendText(ADMIN_TG_ID, 'вчера');
    expect(texts('sendMessage').at(-1)).toContain('Не понял время');
    await sendText(ADMIN_TG_ID, '23:59');
    expect(texts('sendMessage').at(-1)).toContain('Сколько длится голосование');
    await press(ADMIN_TG_ID, 'a:bt:round:120');
    expect(texts('editMessageText').at(-1)).toContain('голосование в финале');
    await press(ADMIN_TG_ID, 'a:bt:final:360');
    expect(texts('editMessageText').at(-1)).toContain('Сколько работ будет в финале');
    await press(ADMIN_TG_ID, 'a:bt:size:3');
    const battle = await ctx.prisma.battle.findFirstOrThrow();
    expect(battle).toMatchObject({ title: 'Фотобатл #1', status: 'SCHEDULED', roundMinutes: 120, finalMinutes: 360, tiebreakMinutes: 10, finalSize: 3 });
    expect(battle.startsAt.getTime()).toBeGreaterThan(Date.now());
  });

  it('saves a duel design with premium emoji from a formatted message', async () => {
    await press(ADMIN_TG_ID, 'a:tpl');
    expect(texts('editMessageText').some((t) => t.includes('Оформление постов'))).toBe(true);
    await press(ADMIN_TG_ID, 'a:tpl:k:duel');
    await press(ADMIN_TG_ID, 'a:tpl:up:duel');
    await sendText(ADMIN_TG_ID, '🔥 БАТЛ {stage}', {
      entities: [
        { type: 'custom_emoji', offset: 0, length: 2, custom_emoji_id: '5368324170671202286' },
        { type: 'bold', offset: 3, length: 4 },
      ],
    });
    expect((await ctx.services.settings.get()).duelTemplate).toBe('<tg-emoji emoji-id="5368324170671202286">🔥</tg-emoji> <b>БАТЛ</b> {stage}');
    expect(texts('sendMessage').some((t) => t.includes('<tg-emoji emoji-id="5368324170671202286">🔥</tg-emoji> <b>БАТЛ</b> Раунд 1 · Пара 3'))).toBe(true);
  });

  it('saves a separate design for the final buttons message', async () => {
    await press(ADMIN_TG_ID, 'a:tpl:k:buttons');
    expect(texts('editMessageText').at(-1)).toContain('Раунд 1–4 или Финал');
    await press(ADMIN_TG_ID, 'a:tpl:v:buttons:final');
    await press(ADMIN_TG_ID, 'a:tpl:up:buttons:final');
    await sendText(ADMIN_TG_ID, 'Ф ИНАЛ {stage}', { entities: [{ type: 'custom_emoji', offset: 0, length: 1, custom_emoji_id: '77' }] });
    const settings = await ctx.services.settings.get();
    expect(settings.stageTemplates).toEqual({ 'buttons:final': '<tg-emoji emoji-id="77">Ф</tg-emoji> ИНАЛ {stage}' });
    expect(settings.buttonsTemplate).toBeNull();
    expect(texts('sendMessage').some((t) => t === '<tg-emoji emoji-id="77">Ф</tg-emoji> ИНАЛ Финал')).toBe(true);
    await press(ADMIN_TG_ID, 'a:tpl:reset:buttons:final');
    expect((await ctx.services.settings.get()).stageTemplates).toEqual({});
  });

  it('changes the end of the current round from the battles screen', async () => {
    const battle = await openBattle(ctx);
    for (let i = 0; i < 2; i += 1) await createEntry(ctx, await createUser(ctx));
    await startBattle(ctx, battle.id);
    await press(ADMIN_TG_ID, 'a:bt');
    await press(ADMIN_TG_ID, `a:bt:end:${battle.id}`);
    expect(texts('sendMessage').at(-1)).toContain('Конец раунда 1');
    await sendText(ADMIN_TG_ID, '23:58');
    expect(texts('sendMessage').at(-1)).toContain('Раунд 1 закончится');
    expect((await ctx.prisma.battle.findUniqueOrThrow({ where: { id: battle.id } })).roundEndsAt).not.toBeNull();
  });

  it('blocks a user by @username', async () => {
    await sendText(50, '/start');
    await press(ADMIN_TG_ID, 'a:in:block');
    await sendText(ADMIN_TG_ID, '@u50');
    expect((await ctx.prisma.user.findUniqueOrThrow({ where: { telegramId: 50n } })).isBlocked).toBe(true);
    api.length = 0;
    await sendText(50, '/start');
    expect(texts('sendMessage').at(-1)).toContain('доступ к Photo Battle ограничен');
  });
});

describe('bot: premium emoji check', () => {
  it('asks for a design first, then tests in the channel and remembers the result', async () => {
    await press(ADMIN_TG_ID, 'a:tpl:pe');
    expect(texts('sendMessage').at(-1)).toContain('загрузи хотя бы один макет');

    await ctx.services.settings.update({ duelTemplate: '<tg-emoji emoji-id="77">🔥</tg-emoji> ПАРА' }, null);
    await press(ADMIN_TG_ID, 'a:tpl:pe');
    const test = api.find((c) => c.method === 'sendMessage' && c.payload.chat_id === CHANNEL.id)!;
    expect(String(test.payload.text)).toContain('<tg-emoji emoji-id="77">');
    expect(api.some((c) => c.method === 'deleteMessage' && c.payload.chat_id === CHANNEL.id)).toBe(true);
    // The fake Telegram returns no custom emoji entities: not allowed yet.
    expect(texts('sendMessage').at(-1)).toContain('Пока не работают');
    expect((await ctx.services.settings.get()).premiumEmoji).toBe(false);
  });
});

describe('bot: giveaway', () => {
  it('lets an admin start a giveaway and users open it from the post button', async () => {
    await press(ADMIN_TG_ID, 'a:gw');
    expect(texts('editMessageText').at(-1) ?? texts('sendMessage').at(-1)).toContain('Сейчас розыгрыша нет');
    await press(ADMIN_TG_ID, 'a:gw:new');
    await sendText(ADMIN_TG_ID, 'NFT Plush Pepe');
    expect(texts('sendMessage').at(-1)).toContain('Какое условие участия');
    await press(ADMIN_TG_ID, 'a:gw:m:f');
    expect(texts('sendMessage').at(-1)).toContain('При скольких подписчиках');
    await sendText(ADMIN_TG_ID, 'сто');
    expect(texts('sendMessage').at(-1)).toContain('Нужно число');
    await sendText(ADMIN_TG_ID, '1000');
    expect(texts('sendMessage').at(-1)).toContain('Проверь розыгрыш');
    expect(await ctx.services.giveaways.active()).toBeNull(); // nothing is published before the confirmation
    await press(ADMIN_TG_ID, 'a:gw:go');
    const giveaway = (await ctx.services.giveaways.active())!;
    expect(giveaway).toMatchObject({ prize: 'NFT Plush Pepe', subscriberGoal: 1000 });
    expect(ctx.telegram.callsOf('sendMessage').some((c) => c.chatId === CHANNEL.id && String(c.args[0]).includes('Розыгрыш: NFT Plush Pepe'))).toBe(true);

    await sendText(80, '/start gw');
    expect(texts('sendMessage').at(-1)).toContain('Засчитано: 0 из 5');
    expect(texts('sendMessage').at(-1)).toContain('сейчас 100');

    await press(ADMIN_TG_ID, `a:gw:d:${giveaway.id}`);
    await press(ADMIN_TG_ID, `a:gw:dy:${giveaway.id}`);
    expect(answers().at(-1)).toContain('Некого разыгрывать');
    await press(ADMIN_TG_ID, `a:gw:xy:${giveaway.id}`);
    expect(await ctx.services.giveaways.active()).toBeNull();
  });
});

describe('bot: simple giveaway', () => {
  it('admin sets a draw time; subscribers join with one press; the bot draws and announces by itself', async () => {
    await press(ADMIN_TG_ID, 'a:gw:new');
    await sendText(ADMIN_TG_ID, '🧸 Мишка');
    await press(ADMIN_TG_ID, 'a:gw:m:s');
    expect(texts('sendMessage').at(-1)).toContain('Когда разыграть');
    await sendText(ADMIN_TG_ID, 'когда-нибудь');
    expect(texts('sendMessage').at(-1)).toContain('Не понял время');
    await sendText(ADMIN_TG_ID, '23:59');
    expect(texts('sendMessage').at(-1)).toContain('Условие: подписка на канал');
    await press(ADMIN_TG_ID, 'a:gw:go');
    const giveaway = (await ctx.services.giveaways.active())!;
    expect(giveaway).toMatchObject({ friendsNeeded: 0 });
    expect(giveaway.drawAt).not.toBeNull();
    const post = ctx.telegram.callsOf('sendMessage').find((c) => c.chatId === CHANNEL.id && String(c.args[0]).includes('Розыгрыш: 🧸 Мишка'))!;
    expect(String(post.args[0])).toContain('быть подписанным');

    // Not subscribed: asked to subscribe, then joins after checking.
    ctx.telegram.nonMembers.add(70);
    await sendText(70, '/start gw');
    expect(texts('sendMessage').at(-1)).toContain('подпишись на канал');
    ctx.telegram.nonMembers.delete(70);
    await press(70, 'gw:show');
    expect(texts('sendMessage').at(-1)).toContain('Ты участвуешь в розыгрыше');
    await press(70, 'gw:show');
    expect(texts('sendMessage').at(-1)).toContain('Ты уже участвуешь');
    await sendText(71, '/start gw');
    expect(await ctx.prisma.giveawayEntry.count()).toBe(2);
    await press(ADMIN_TG_ID, `a:gw:ls:${giveaway.id}`);
    expect(texts('sendMessage').at(-1)).toContain('Участники розыгрыша «🧸 Мишка»: 2');
    expect(texts('sendMessage').at(-1)).toContain('tg://user?id=70');
    expect(texts('sendMessage').at(-1)).toContain('>Name70</a> @u70');

    // Before the time nothing happens; after it the bot draws once and posts the result.
    expect(await ctx.services.giveaways.drawDue(new Date(giveaway.drawAt!.getTime() - 1000))).toBeNull();
    const result = await ctx.services.giveaways.drawDue(new Date(giveaway.drawAt!.getTime() + 1000));
    expect(result!.entrants).toBe(2);
    expect([70n, 71n]).toContain(result!.winner.telegramId);
    expect(ctx.telegram.callsOf('sendMessage').some((c) => c.chatId === CHANNEL.id && String(c.args[0]).includes('Спасибо за участие'.toLowerCase()) || (c.chatId === CHANNEL.id && String(c.args[0]).includes('завершён')))).toBe(true);
    expect(ctx.telegram.callsOf('sendMessage').some((c) => c.chatId === Number(result!.winner.telegramId) && String(c.args[0]).includes('Ты выиграл'))).toBe(true);
    expect(ctx.telegram.callsOf('sendMessage').some((c) => c.chatId === ADMIN_TG_ID && String(c.args[0]).includes('проведён автоматически'))).toBe(true);
    expect(await ctx.services.giveaways.drawDue(new Date(giveaway.drawAt!.getTime() + 60_000))).toBeNull();
  });

  it('with the photo condition only people who sent a photo after the start get in', async () => {
    const battle = await openBattle(ctx);
    await ctx.services.giveaways.create({ prize: 'Мишка', goal: null, friends: 0, drawAt: new Date(Date.now() + 3_600_000), drawText: 'в 20:00', photo: true }, null);
    const post = ctx.telegram.callsOf('sendMessage').filter((c) => c.chatId === CHANNEL.id).at(-1)!;
    expect(String(post.args[0])).toContain('отправить фото на батл');
    await sendText(72, '/start gw');
    expect(texts('sendMessage').at(-1)).toContain('отправь фото или видео на батл');
    const user = await ctx.services.users.giveConsent((await ctx.prisma.user.findFirstOrThrow({ where: { telegramId: 72n } })).id);
    await createEntry(ctx, user);
    expect(battle.id).toBeGreaterThan(0);
    await press(72, 'gw:show');
    expect(texts('sendMessage').at(-1)).toContain('Ты участвуешь в розыгрыше');
  });

  it('an entry of the current battle sent before the giveaway counts too', async () => {
    await openBattle(ctx);
    await sendText(73, '/start');
    const user = await ctx.services.users.giveConsent((await ctx.prisma.user.findFirstOrThrow({ where: { telegramId: 73n } })).id);
    await createEntry(ctx, user);
    await ctx.prisma.photo.updateMany({ where: { userId: user.id }, data: { createdAt: new Date(Date.now() - 3_600_000) } });
    await ctx.services.giveaways.create({ prize: 'Мишка', goal: null, friends: 0, drawAt: new Date(Date.now() + 3_600_000), drawText: 'в 20:00', photo: true }, null);
    await press(73, 'gw:show');
    expect(texts('sendMessage').at(-1)).toContain('Ты участвуешь в розыгрыше');
  });

  it('with the photo condition everyone who sent a photo takes part without pressing the button', async () => {
    await openBattle(ctx);
    const giveaway = await ctx.services.giveaways.create({ prize: 'Мишка', goal: null, friends: 0, drawAt: new Date(Date.now() + 3_600_000), drawText: 'в 20:00', photo: true }, null);
    const authors = [await createUser(ctx), await createUser(ctx), await createUser(ctx)];
    for (const author of authors) await createEntry(ctx, author);
    expect((await ctx.services.giveaways.stats(giveaway)).entrants).toBe(3);
    ctx.telegram.nonMembers.add(Number(authors[0]!.telegramId));
    ctx.telegram.nonMembers.add(Number(authors[1]!.telegramId));
    const result = await ctx.services.giveaways.drawDue(new Date(Date.now() + 3_700_000));
    expect(result!.winner.id).toBe(authors[2]!.id); // unsubscribed authors are skipped
  });

  it('with nobody to draw, admins are told and the giveaway waits', async () => {
    const drawAt = new Date(Date.now() + 60_000);
    const giveaway = await ctx.services.giveaways.create({ prize: 'Мишка', goal: null, friends: 0, drawAt, drawText: 'скоро' }, null);
    expect(await ctx.services.giveaways.drawDue(new Date(drawAt.getTime() + 1000))).toBeNull();
    expect((await ctx.services.giveaways.get(giveaway.id))).toMatchObject({ status: 'ACTIVE', drawAt: null });
  });
});

describe('bot: call friends and boosts', () => {
  it('shows the open pair with a share button, and rewards each channel boost once', async () => {
    const battle = await openBattle(ctx);
    const author = await createUser(ctx);
    await createEntry(ctx, author);
    await createEntry(ctx, await createUser(ctx));
    await startBattle(ctx, battle.id);
    await postPendingDuels(ctx);
    const tg = Number(author.telegramId);

    await sendText(tg, '👥 Позвать друзей');
    const screen = api.filter((c) => c.method === 'sendMessage').at(-1)!;
    expect(String(screen.payload.text)).toContain('Твоя работа сейчас в канале');
    expect(String(screen.payload.text)).toContain('Бустни канал — +5 голосов');
    const markup = JSON.stringify(screen.payload.reply_markup);
    expect(markup).toContain('Отправить друзьям: работа');
    expect(markup).toContain('t.me/boost/');
    expect(markup).toContain('boost:claim');

    await press(tg, 'boost:claim');
    expect(answers().at(-1)).toContain('Не вижу твоего буста');

    ctx.telegram.boosts.set(tg, [
      { id: 'b1', expiresAt: new Date(Date.now() + 86_400_000) },
      { id: 'b2', expiresAt: new Date(Date.now() + 86_400_000) },
      { id: 'old', expiresAt: new Date(Date.now() - 1000) },
    ]);
    await press(tg, 'boost:claim');
    expect(texts('sendMessage').at(-1)).toContain('+10 голосов на баланс');
    expect((await ctx.prisma.user.findUniqueOrThrow({ where: { id: author.id } })).voteBalance).toBe(10);

    await press(tg, 'boost:claim');
    expect(answers().at(-1)).toContain('уже начислены');
    expect((await ctx.prisma.user.findUniqueOrThrow({ where: { id: author.id } })).voteBalance).toBe(10);

    ctx.telegram.boostsFail = true;
    await press(tg, 'boost:claim');
    expect(answers().at(-1)).toContain('Не получилось проверить');

    await ctx.services.settings.update({ boostVotes: 0 }, null);
    await sendText(tg, '👥 Позвать друзей');
    expect(JSON.stringify(api.filter((c) => c.method === 'sendMessage').at(-1)!.payload.reply_markup)).not.toContain('boost:claim');
  });
});

describe('bot: support', () => {
  it('passes a user message to admins, the admin reply back, and credits votes for a transfer without a code', async () => {
    await sendText(ADMIN_TG_ID, '/start');
    await sendText(31, '/support');
    expect(texts('sendMessage').at(-1)).toContain('🆘 Поддержка');

    // Topic with an instant answer, then "write to support".
    await press(31, 'sup:t:nocode');
    expect(texts('editMessageText').at(-1)).toContain('до 30 минут');
    await press(31, 'sup:w:nocode');
    await sendText(31, 'Скинул 50 грн без кода в 14:05, Иван');
    expect(texts('sendMessage').at(-1)).toContain('✅ Отправлено');

    const toAdmin = ctx.telegram.callsOf('sendMessage').filter((c) => c.chatId === ADMIN_TG_ID).at(-1)!;
    expect(String(toAdmin.args[0])).toContain('💳 Оплатил без кода');
    const copied = ctx.telegram.callsOf('copyMessage').filter((c) => c.chatId === ADMIN_TG_ID);
    expect(copied).toHaveLength(1);
    expect(JSON.stringify(copied[0]!.args[2])).toContain('sup:r:');

    // A second message right away is held back (flood guard).
    await press(31, 'sup:w:other');
    await sendText(31, 'ещё');
    expect(texts('sendMessage').at(-1)).toContain('Подожди');

    const user = (await ctx.prisma.user.findFirstOrThrow({ where: { telegramId: 31n } }))!;
    // Admin replies.
    await press(ADMIN_TG_ID, `sup:r:${user.id}`);
    await sendText(ADMIN_TG_ID, 'Нашли перевод, сейчас зачислим');
    expect(ctx.telegram.callsOf('sendMessage').filter((c) => c.chatId === 31).map((c) => String(c.args[0]))).toContain('💬 <b>Ответ поддержки:</b>');
    expect(ctx.telegram.callsOf('copyMessage').filter((c) => c.chatId === 31)).toHaveLength(1);
    expect(texts('sendMessage').at(-1)).toContain('✅ Ответ отправлен');

    // Admin credits 60 votes for 50 UAH: a paid transfer on the balance.
    await press(ADMIN_TG_ID, `sup:g:${user.id}`);
    await sendText(ADMIN_TG_ID, 'много');
    expect(texts('sendMessage').at(-1)).toContain('Не понял');
    await sendText(ADMIN_TG_ID, '50 60');
    expect(texts('sendMessage').at(-1)).toContain('Зачислено 60 гол.');
    const after = await ctx.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(after.voteBalance).toBe(user.voteBalance + 60);
    const payment = await ctx.prisma.payment.findFirstOrThrow({ where: { userId: user.id } });
    expect(payment).toMatchObject({ method: 'TRANSFER', status: 'PAID', amount: 5000, votes: 60 });
    expect(ctx.telegram.callsOf('sendMessage').filter((c) => c.chatId === 31).some((c) => String(c.args[0]).includes('зачислил <b>60</b>'))).toBe(true);
  });

  it('does not let a regular user use the admin support buttons', async () => {
    const { user } = await ctx.services.users.upsertFromTelegram({ id: 32, first_name: 'X' });
    await press(33, `sup:g:${user.id}`);
    await sendText(33, '50 60');
    expect(await ctx.prisma.payment.count()).toBe(0);
  });
});

describe('bot: ticket giveaway', () => {
  it('shows the join screen with the tickets and a button to the chat when not in it', async () => {
    ctx.telegram.linked = { id: -100555, link: 'https://t.me/clash_chat' };
    await ctx.services.giveaways.create({ prize: 'NFT', goal: null, tickets: true, drawAt: new Date(Date.now() + 3_600_000) }, null);
    ctx.telegram.chatNonMembers.set(-100555, new Set([41]));
    await sendText(41, '/start gw');
    const notIn = api.filter((c) => c.method === 'sendMessage').at(-1)!;
    expect(String(notIn.payload.text)).toContain('вступи в наш чат');
    expect(JSON.stringify(notIn.payload.reply_markup)).toContain('https://t.me/clash_chat');

    ctx.telegram.chatNonMembers.clear();
    await press(41, 'gw:show');
    expect(texts('sendMessage').at(-1)).toContain('Твои билеты: <b>1</b>');
  });

  it('shows the ticket list only when the admin opened it, with hidden names', async () => {
    ctx.telegram.linked = { id: -100555, link: null };
    const giveaway = await ctx.services.giveaways.create({ prize: 'NFT', goal: null, tickets: true, drawAt: new Date(Date.now() + 3_600_000) }, null);
    await sendText(41, '/start gw');
    await sendText(42, '/start gw');
    await press(41, 'gw:tl:1');
    expect(api.filter((c) => c.method === 'answerCallbackQuery').at(-1)!.payload.text).toContain('закрыт');

    await press(ADMIN_TG_ID, `a:gw:lo:${giveaway.id}:1`);
    expect((await ctx.services.giveaways.get(giveaway.id))!.ticketsListOpen).toBe(true);
    await press(41, 'gw:tl:1');
    const list = texts('sendMessage').at(-1)!;
    expect(list).toContain('Твои билеты: <b>№1</b>');
    expect(list).toContain('№2 ·');
    expect(list).not.toContain('@');

    await press(ADMIN_TG_ID, `a:gw:lo:${giveaway.id}:0`);
    expect((await ctx.services.giveaways.get(giveaway.id))!.ticketsListOpen).toBe(false);
  });
});
