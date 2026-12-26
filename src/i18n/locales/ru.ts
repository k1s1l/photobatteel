import type { DomainErrorCode } from '../../lib/errors.js';

/**
 * Russian locale — the reference dictionary. Every other locale must satisfy
 * `Locale` (= typeof ru), so missing keys are caught at compile time.
 * Strings are HTML (parse_mode: 'HTML'); dynamic values are escaped by callers.
 */
export const ru = {
  languageName: 'Русский',
  /** BCP 47 tag for dates and numbers. */
  intl: 'ru-RU',

  menu: {
    submit: '📸 Отправить фото или видео',
    votes: '⭐ Купить голоса',
    battle: '⚔️ Текущий батл',
    finalSpot: '🎟 Купить место в финале',
    rules: 'ℹ️ Правила',
    help: '❓ Помощь',
    friends: '👥 Позвать друзей',
    admin: '🛠 Админ-панель',
  },

  /** Descriptions of bot commands shown in the Telegram command menu. */
  commands: {
    start: 'Главное меню',
    battle: 'Текущий батл',
    votes: 'Купить голоса',
    myphotos: 'Мои работы',
    stats: 'Моя статистика',
    rules: 'Правила',
    help: 'Помощь',
    language: 'Сменить язык',
    cancel: 'Отменить действие',
    deletedata: 'Удалить мои работы',
    paysupport: 'Помощь с оплатой',
  },

  language: {
    choose: 'Выбери язык интерфейса:\nОбери мову інтерфейсу:',
    changed: '✅ Язык интерфейса: русский.',
  },

  common: {
    cancel: '❌ Отмена',
    back: '⬅️ Назад',
    prev: '◀️',
    next: '▶️',
    yes: '✅ Да',
    no: '❌ Нет',
    cancelled: 'Действие отменено.',
    alreadyProcessed: 'Это действие уже выполнено.',
    tooFast: '⏳ Слишком много действий. Подожди немного и попробуй снова.',
    busy: '⏳ Обрабатываю предыдущий запрос…',
    unknownError: '⚠️ Произошла ошибка. Попробуй ещё раз чуть позже.',
    blocked: '🚫 Твой доступ к Photo Battle ограничен администратором.',
    useMenu: 'Выбери действие в меню ниже 👇',
    notFound: 'Ничего не найдено.',
  },

  start: {
    welcome:
      'Добро пожаловать в Photo Battle! 📸\n' +
      'Отправляй фото или видео, сражайся в дуэлях и побеждай в батлах нашего канала!',
    afterVote:
      '✅ Твой голос засчитан!\n\n' +
      'Теперь ты первым узнаешь о новых батлах. Хочешь сам поучаствовать — отправь своё фото или видео 📸',
    /** Under the welcome: today's prize and until when entries are accepted. */
    today: (p: { prize: string | null; until: string | null; running: boolean }) =>
      (p.prize ? `🏆 Приз сегодня: <b>${p.prize}</b>\n` : '') +
      (p.until
        ? `⏰ Приём фото до <b>${p.until}</b>\n\nПришли фото или видео — и я поставлю тебя в пару 👇`
        : p.running
          ? '⚔️ Батл уже идёт — заходи голосовать! Следующий набор объявим в канале.'
          : 'Следующий батл скоро — время объявим в канале.'),
    watchButton: '👀 Смотреть батл',
    prizeFixed: (p: { stars: number }) => `${p.stars} ⭐`,
    prizeUpTo: (p: { stars: number }) => `до ${p.stars} ⭐`,
    prizeGrowing: (p: { stars: number }) => `от ${p.stars} ⭐ и растёт с голосами`,
  },

  rules: {
    text: (p: { maxPerBattle: number; maxSizeMb: number; maxVideoSec: number; moderation: boolean }) =>
      '<b>ℹ️ Правила Photo Battle</b>\n\n' +
      '1. До начала батла участники присылают фото или видео. Работы не публикуются до старта.\n' +
      '2. В назначенное время работы случайно делятся на пары, и каждая пара выходит в канал отдельным постом.\n' +
      '3. Голосуют подписчики канала: один бесплатный голос в каждой паре, передумать можно до конца голосования.\n' +
      '4. Работа с большим числом голосов проходит в следующий раунд — и так до финала.\n' +
      '5. Ничья — пару публикуют заново на короткое переголосование.\n' +
      '6. Если в раунде нечётное число работ, работа, присланная последней, проходит дальше без голосования.\n' +
      '7. Авторы не указываются: побеждает работа, а не имя.\n' +
      `8. ${p.maxPerBattle > 0 ? `Не больше ${p.maxPerBattle} работ от одного участника в батле.` : 'Количество работ в батле не ограничено.'}\n` +
      `9. Фото: JPG, PNG, WEBP до ${p.maxSizeMb} МБ. Видео: до ${p.maxVideoSec} сек.\n` +
      `10. ${p.moderation ? 'Каждую работу проверяет модератор.' : 'Работы с нарушениями удаляются администратором.'}\n` +
      '11. Запрещены чужие работы, откровенный, жестокий и оскорбительный контент, реклама.\n' +
      '12. Удалить свои работы: /myphotos или /deletedata.',
  },

  help: {
    text:
      '<b>❓ Помощь</b>\n\n' +
      '<b>Как участвовать:</b>\n' +
      '1. Нажми «📸 Отправить фото или видео».\n' +
      '2. Отправь одну работу и подтверди её.\n' +
      '3. В момент старта батла твоя работа выйдет в канал в паре с другой — бот пришлёт ссылку.\n\n' +
      '<b>Голосование:</b> под постом пары нажми «Поддержать 1» или «Поддержать 2». ' +
      'Голосовать могут подписчики канала. «⭐ +1» — дополнительные голоса за Звёзды или картой.\n\n' +
      '<b>Команды:</b>\n' +
      '/battle — текущий батл\n' +
      '/myphotos — мои работы\n' +
      '/stats — моя статистика\n' +
      '/votes — купить голоса\n' +
      '/invite — бесплатные голоса за друзей\n' +
      '/language — сменить язык\n' +
      '/deletedata — удалить мои работы\n' +
      '/paysupport — помощь с оплатой',
  },

  consent: {
    request:
      '<b>Согласие на публикацию</b>\n\n' +
      'Отправляя работу, ты подтверждаешь, что:\n' +
      '• являешься её автором или имеешь право её публиковать;\n' +
      '• согласен(на) на её публикацию в публичном Telegram-канале (без указания твоего имени);\n' +
      '• ознакомлен(а) с правилами (/rules).\n\n' +
      'Ты в любой момент можешь удалить свои работы.',
    accept: '✅ Согласен(на)',
    accepted: '✅ Спасибо! Согласие сохранено.',
  },

  submission: {
    prompt: (p: { battle: string; start: string }) =>
      `📸 Отправь одно фото или видео для батла «${p.battle}».\n\n` +
      `Приём работ — до ${p.start}. Фото можно отправить как обычное фото или как файл (JPG, PNG, WEBP).`,
    processing: '⏳ Проверяю работу…',
    onlyOne: '⚠️ Отправляй работы по одной. Я обработаю только первую из альбома.',
    notMedia: '⚠️ Это не фото и не видео. Отправь фото (JPG, PNG, WEBP) или видео.',
    previewCaption: (p: { id: string; battle: string; start: string; moderation: boolean }) =>
      `<b>Предпросмотр</b> — работа ${p.id}\n` +
      `⚔️ Батл: ${p.battle} (старт ${p.start})\n` +
      '\nПроверь работу. Нажимая «✅ Подтвердить», ты соглашаешься на её публикацию в канале.' +
      (p.moderation ? '\nПеред батлом работу проверит модератор.' : ''),
    confirm: '✅ Подтвердить',
    cancel: '❌ Отменить',
    accepted: (p: { battle: string; start: string }) =>
      `✅ Работа принята в батл «${p.battle}»!\nСтарт — ${p.start}. Когда твоя пара выйдет в канал, я пришлю ссылку.`,
    acceptedModeration: (p: { battle: string; start: string }) =>
      `✅ Работа отправлена на модерацию для батла «${p.battle}» (старт ${p.start}).`,
    cancelledByUser: '❌ Отправка отменена.',
    previewConfirmed: (id: string) => `✅ Работа ${id} подтверждена.`,
    previewCancelled: (id: string) => `❌ Работа ${id} — отправка отменена.`,
    previewExpired: 'Этот предпросмотр больше не действителен (истёк срок или ты отправил другую работу). Отправь её ещё раз.',
  },

  errors: {
    NOT_FOUND: () => 'Не найдено.',
    FORBIDDEN: () => '⛔ Недостаточно прав для этого действия.',
    USER_BLOCKED: () => '🚫 Твой доступ к Photo Battle ограничен администратором.',
    CONSENT_REQUIRED: () => 'Сначала нужно дать согласие на публикацию.',
    INVALID_STATE: () => 'Это действие уже недоступно.',
    VOTING_STARTED: () => 'Голосование уже началось.',
    FINAL_SPOT_UNAVAILABLE: (p) =>
      ({
        DISABLED: '🎟 Продажа мест в финале выключена.',
        NO_BATTLE: '🎟 Сейчас нет идущего батла.',
        TOO_EARLY: `🎟 Места в финале можно купить начиная с ${p.fromRound}-го раунда.`,
        FINAL_STARTED: '🎟 Финал уже начался — места больше не продаются.',
        SOLD_OUT: '🎟 Все места в финале уже раскуплены.',
        NO_ROOM: '🎟 В этом батле места в финале не продаются.',
        ALREADY_BOUGHT: '🎟 Ты уже купил место в финале этого батла.',
        STILL_PLAYING: '🎟 Твоя работа ещё в игре — место в финале покупать не нужно.',
      })[String(p.reason)] ?? '🎟 Место в финале сейчас купить нельзя.',
    FINAL_SPOTS_TAKEN: (p) => `🎟 Уже куплено мест в финале: ${p.taken}. Финал вмещает максимум 8 работ, поэтому такой размер выбрать нельзя.`,
    BATTLE_LIMIT: (p) => `⚠️ В этом батле можно участвовать не более чем ${p.limit} работ(ой).`,
    NO_ACTIVE_BATTLE: () => '⏳ Сейчас приём работ закрыт. Следи за анонсами в канале — скоро новый батл!',
    DUPLICATE_PHOTO: () => '⚠️ Эта работа уже отправлялась в Photo Battle. Повторная отправка невозможна.',
    INVALID_IMAGE: () => '⚠️ Не удалось прочитать изображение: файл повреждён или это не фото. Попробуй другой файл.',
    FILE_TOO_LARGE: (p) => `⚠️ Файл слишком большой. Максимальный размер — ${p.maxMb} МБ.`,
    UNSUPPORTED_FORMAT: () => '⚠️ Формат не поддерживается. Допустимы фото JPG, PNG, WEBP и видео.',
    DIMENSIONS: (p) => `⚠️ Неподходящее разрешение. Каждая сторона должна быть от ${p.min} до ${p.max} px.`,
    VIDEO_TOO_LONG: (p) => `⚠️ Видео слишком длинное. Максимум — ${p.max} сек.`,
    BATTLE_EXISTS: () => 'Уже есть запланированный или идущий батл. Заверши или отмени его, прежде чем создавать новый.',
    SELF_VOTE: () => 'Нельзя голосовать за свою работу 🙂',
    VOTING_CLOSED: () => 'Голосование в этой паре уже завершено.',
    NOT_SUBSCRIBED: () => 'Голосовать могут только подписчики канала. Подпишись и нажми ещё раз 🙌',
    INSUFFICIENT_BALANCE: (p) => `Недостаточно купленных голосов на балансе (сейчас: ${p.balance}).`,
    PAYMENTS_DISABLED: () => 'Покупка голосов сейчас недоступна.',
  } satisfies Record<DomainErrorCode, (p: Record<string, string | number>) => string>,

  status: {
    DRAFT: '📝 Ожидает подтверждения',
    PENDING_MODERATION: '🛡 На модерации',
    ACCEPTED: '⏳ Ждёт старта батла',
    IN_BATTLE: '⚔️ В батле',
    ELIMINATED: '🏁 Выбыла',
    WINNER: '🏆 Победитель',
    REJECTED: '⛔ Отклонена',
    DELETED: '🗑 Удалена',
    CANCELLED: '❌ Отменена',
  },

  mediaType: {
    PHOTO: '📷 Фото',
    VIDEO: '🎬 Видео',
  },

  myPhotos: {
    title: (total: number) => `<b>🗂 Мои работы</b> (${total})\n\nНажми на работу, чтобы открыть её.`,
    empty: 'У тебя пока нет работ. Нажми «📸 Отправить фото или видео», чтобы участвовать!',
    card: (p: { id: string; status: string; date: string; votes: number; battle: string | null; link: string | null; reason: string | null }) =>
      `<b>Работа ${p.id}</b>\n` +
      `Статус: ${p.status}\n` +
      `Отправлена: ${p.date}\n` +
      `🔥 Голосов: ${p.votes}` +
      (p.battle ? `\n⚔️ Батл: ${p.battle}` : '') +
      (p.reason ? `\nПричина: ${p.reason}` : '') +
      (p.link ? `\n\n<a href="${p.link}">Открыть пару в канале</a>` : ''),
    delete: '🗑 Удалить работу',
    deleteConfirm: (id: string) => `Удалить работу ${id}? Если она сейчас в батле, она выбывает, а пост пары удаляется из канала.`,
    deleted: (id: string) => `🗑 Работа ${id} удалена.`,
    deleteAllConfirm: '⚠️ Удалить <b>все</b> твои работы? Работы в идущем батле выбудут. Действие необратимо.',
    deleteAllDone: (count: number) => `🗑 Удалено работ: ${count}.`,
  },

  stats: {
    text: (p: { since: string; submitted: number; waiting: number; votes: number; balance: number }) =>
      '<b>📊 Моя статистика</b>\n\n' +
      `📅 Участник с: ${p.since}\n` +
      `📸 Отправлено работ: ${p.submitted}\n` +
      `⏳ Сейчас в батле или ждут старта: ${p.waiting}\n` +
      `🔥 Получено голосов: ${p.votes}\n` +
      `⭐ Купленных голосов на балансе: ${p.balance}`,
  },

  battle: {
    none: 'Сейчас нет батла. Следи за анонсами в канале!',
    info: (p: { title: string; status: string; start: string; round: number; entries: number }) =>
      `<b>⚔️ ${p.title}</b>\n` +
      `Статус: ${p.status}\n` +
      `Старт: ${p.start}\n` +
      (p.round > 0 ? `Раунд: ${p.round}\n` : '') +
      `Работ: ${p.entries}`,
    statusScheduled: '📸 Идёт приём работ',
    statusRunning: '🔥 Идёт голосование',
    statusFinished: '🏁 Завершён',
    statusCancelled: '❌ Отменён',
    defaultTitle: (n: number) => `Фотобатл #${n}`,
    startMoved: (p: { title: string; start: string; bot: string }) =>
      `⏳ <b>Приём фото продлён!</b>\n\nБатл «${p.title}» стартует ${p.start}. Ещё успеваешь — кидай свою работу в бота ${p.bot} 📸`,
    announceNoEntries: (title: string) => `😔 Батл «${title}» не состоялся: не было ни одной работы.`,
    winnerDm: (title: string) => `🏆 Поздравляем! Твоя работа победила в батле «${title}»! 🎉`,
    byeDm: (round: number) => `➡️ Твоя работа проходит в следующий раунд без голосования (раунд ${round}: нечётное число работ, а твою прислали последней). Удачи дальше! 🔥`,
    byeGoalPassed: (goal: number) => `🎉 Твоя работа набрала ${goal} голосов и проходит в следующий раунд!`,
    byeGoalFailed: (p: { votes: number; goal: number }) => `😔 Твоя работа набрала ${p.votes} из ${p.goal} голосов — не хватило, чтобы пройти дальше. Спасибо за участие!`,
    challengePassed: (goal: number) => `🎉 Твоя работа набрала ${goal} голосов и проходит в финал!`,
    challengeFailed: (p: { votes: number; goal: number }) => `😔 Твоя работа набрала ${p.votes} из ${p.goal} голосов — в этот раз не хватило. Спасибо за участие!`,
    endReminder: (p: { kind: 'ahead' | 'behind' | 'tie' | 'goal'; diff: number; minutes: number; votes: number }) =>
      `⏰ <b>До конца голосования ${p.minutes} мин!</b>\n\n` +
      (p.kind === 'behind'
        ? `Твоя работа <b>отстаёт на ${p.diff}</b> голос(ов) — ещё можно отыграться! Попроси друзей проголосовать или докупи голоса 💪`
        : p.kind === 'ahead'
          ? `Твоя работа <b>впереди на ${p.diff}</b> голос(ов). Соперник ещё может догнать — не расслабляйся 🔥`
          : p.kind === 'tie'
            ? `Сейчас <b>ничья</b> — ${p.votes} : ${p.votes}. Один голос может всё решить ⚡`
            : p.diff > 0
              ? `До цели осталось <b>${p.diff}</b> голос(ов) — успей добрать 💪`
              : 'Цель уже набрана 🎉'),
    scoreChanged: (p: { kind: 'ahead' | 'behind' | 'tie' | 'goal'; diff: number; minutes: number; votes: number }) =>
      (p.kind === 'behind'
        ? `😱 <b>Тебя обогнали!</b>\n\nТвоя работа теперь <b>отстаёт на ${p.diff}</b> голос(ов). До конца ${p.minutes} мин — ещё можно отыграться 💪`
        : p.kind === 'ahead'
          ? `🔥 <b>Ты вышел вперёд!</b>\n\nТвоя работа <b>впереди на ${p.diff}</b> голос(ов). До конца ${p.minutes} мин — не расслабляйся.`
          : `⚡ <b>Счёт сравнялся!</b>\n\nСейчас ничья — ${p.votes} : ${p.votes}. До конца ${p.minutes} мин, один голос всё решит.`),
    endReminderBuy: '⭐ Докупить голоса',
    endReminderOpen: '👀 Открыть пару',
    shareButton: '📤 Отправить друзьям',
    shareText: 'Проголосуй за меня в фотобатле 🙏 Нажми «Поддержать» под постом!',
    entryPosted: (p: { round: number; link: string }) =>
      `⚔️ <b>Твоя работа вышла в канал — раунд ${p.round}!</b>\n\nГолосование уже идёт. Отправь пост друзьям, чтобы они проголосовали, или докупи голоса — кнопки ниже 👇`,
    duelWon: (p: { round: number; link: string }) => `🎉 Твоя работа выиграла пару в раунде ${p.round} и проходит дальше! <a href="${p.link}">Пост</a>`,
    duelLost: (p: { round: number; link: string }) => `😔 В раунде ${p.round} твоя работа уступила сопернику. Спасибо за участие! <a href="${p.link}">Пост</a>`,
  },

  /**
   * Default designs of the posts the bot prepares (admins can replace each one).
   * Placeholders are listed in modules/duels/templates.ts.
   */
  templates: {
    duel: '⚔️ <b>PHOTO BATTLE</b> · {battle}\n{stage}\n\n1️⃣ или 2️⃣ — какая работа сильнее?\n🔥 Поддержи свою!',
    announce:
      '🏆 <b>НОВЫЙ ФОТОБАТЛ: {battle}</b>\n\n' +
      '📸 Приём фото и видео — до {start}\n' +
      '⚔️ В {start} все работы выйдут в канал парами — голосуй за лучшую!\n\n' +
      'Отправляй свою работу в бота {bot}',
    round: '⚔️ <b>{battle} — {roundName}</b>\n\nВ борьбе {entries} работ. Голосуй в парах ниже! 🔥',
    winner: '🏆 <b>Победитель батла «{battle}»</b>\n\n🔥 Голосов за весь батл: {votes}\n\nПоздравляем автора! 🎉',
    buttons: '🗳 {stage} — голосуй 👇',
    bye: '➡️ <b>{roundName}</b>\n\nЭта работа проходит дальше без голосования: в раунде нечётное число работ, а её прислали последней.',
  },

  duel: {
    roundNames: {
      final: 'Финал',
      semifinal: 'Полуфинал',
      round: (n: number) => `Раунд ${n}`,
    },
    stage: (p: { roundName: string; duel: number; final: boolean; tiebreak: boolean }) =>
      `${p.tiebreak ? '⚡ Переголосование! ' : ''}${p.final ? p.roundName : `${p.roundName} · Пара ${p.duel}`}`,
    voteButton: (p: { side: number; votes: number }) => `Поддержать ${p.side} · ${p.votes}`,
    endsAtButton: (time: string) => `⏱ Голосование до ${time}`,
    prizeButton: (p: { stars: number; left: number; full?: number; next?: number }) =>
      p.full !== undefined
        ? `💰 Приз ${p.stars}⭐ · ещё ${p.left} голосов — и приз ${p.full}⭐`
        : p.next !== undefined
          ? `💰 Приз ${p.stars}⭐ · ещё ${p.left} голосов — и приз ${p.next}⭐!`
          : p.left > 0
          ? `💰 Приз ${p.stars}⭐ · ещё ${p.left} голосов до роста`
          : `💰 Приз ${p.stars}⭐ — растёт с каждым голосом!`,
    prizeHint: (p: { threshold: number; perVote: string; minVotes: number; reduced: number; stepVotes: number; stepStars: number }) =>
      (p.minVotes > 0 ? `💰 Меньше ${p.minVotes} платных голосов за батл — приз ${p.reduced}⭐. ` : '💰 ') +
      (p.stepVotes > 0
        ? `После ${p.threshold} платных голосов каждые ${p.stepVotes} голосов добавляют +${p.stepStars}⭐ к призу. Без ограничений!`
        : `После ${p.threshold} платных голосов каждый следующий добавляет +${p.perVote}⭐ к призу. Без ограничений!`),
    timeHint: 'Голосование продлевается на 5 минут, если в последние минуты кто-то закидывает голоса.',
    challengeCaption: (p: { goal: number; end: string }) =>
      `🎯 <b>Проходишь дальше, если набираешь ${p.goal} голосов!</b>\n\nГолосование до ${p.end}. Жми кнопку ниже, а «⭐ +1 голос» — чтобы помочь ещё сильнее.`,
    challengeButton: (p: { votes: number; goal: number }) => `🔥 Поддержать · ${p.votes} / ${p.goal}`,
    challengeLabel: (goal: number) => `Фото на ${goal} голосов`,
    paidButton: '⭐ +1 голос',
    closedButton: '🏁 Голосование завершено',
    tieButton: '⚡ Ничья — переголосование ниже',
    voted: (side: number) => `🔥 Голос за работу ${side} учтён!`,
    withdrawn: 'Голос отменён.',
    closed: 'Голосование в этой паре завершено.',
    chooseSide: (p: { round: number; duel: number }) => `<b>⭐ Голоса — раунд ${p.round}, пара ${p.duel}</b>\n\nЗа какую работу?`,
    side: (side: number) => `Работа ${side}`,
  },

  finalSpot: {
    button: (price: number) => `🎟 Купить место в финале · ${price} ⭐`,
    offer: (p: { price: number; left: number; battle: string; card?: string | null }) =>
      `<b>🎟 Место в финале «${p.battle}»</b>\n\n` +
      `Можно сразу попасть в финал за ${p.price} ⭐${p.card ? ` или ${p.card} на банку` : ''} — даже если твоя работа выбыла или ты ещё не участвовал. ` +
      `Осталось мест: ${p.left}.\n\nПосле оплаты пришли фото или видео для финала (можно ту же работу, что отправлял раньше).`,
    invoiceTitle: 'Место в финале',
    invoiceDescription: (battle: string) => `Твоя работа выйдет сразу в финал батла «${battle}».`,
    invoiceLabel: 'Место в финале',
    reserved:
      '🎟 <b>Место в финале твоё!</b>\n\nТеперь пришли сюда фото или видео для финала. Можно ту же работу, что отправлял раньше. ' +
      'Если не пришлёшь до начала финала — звёзды вернутся.',
    photoAccepted: '✅ Работа принята в финал! Когда финал выйдет в канал, я пришлю ссылку. До начала финала её можно заменить — просто пришли другую.',
    waitingPhoto: '🎟 У тебя куплено место в финале — пришли фото или видео для него.',
    granted:
      '🎟 <b>Админ дал тебе место в финале!</b>\n\nПришли сюда фото или видео для финала (можно ту же работу, что отправлял раньше) — бот сам добавит его в финал.',
    cancelled: '↩️ Твоё место в финале отменено (не пришло фото до начала финала или батл закончился).',
    adButton: '🎟 Купить место в финале',
    soldOutRefunded: '😔 Последнее место в финале купили на секунду раньше. Звёзды вернутся автоматически.',
    refunded: (price: number) => `↩️ Место в финале не использовано (не пришло фото до начала финала или батл отменён). ${price} ⭐ возвращены.`,
    payCardButton: (price: string) => `💳 Оплатить ${price} на банку`,
    starsBelow: '⭐ Или оплати звёздами — счёт ниже:',
    reservedCard:
      '🎟 <b>Оплата получена — место в финале твоё!</b>\n\nТеперь пришли сюда фото или видео для финала. Можно ту же работу, что отправлял раньше. ' +
      'Если не пришлёшь до начала финала — админ вернёт деньги.',
    soldOutCard: (amount: string) => `😔 Пока шла оплата, последнее место в финале купили. Админ вернёт тебе ${amount} — уже передал ему.`,
    refundedCard: (amount: string) => `↩️ Место в финале не использовано (не пришло фото до начала финала или батл отменён). Админ вернёт тебе ${amount}.`,
    transferClaimed: '⏳ Проверяю оплату. Как только она подтвердится, место в финале закрепится за тобой — я напишу.',
  },

  referrals: {
    menuButton: '👥 Бесплатные голоса за друзей',
    screen: (p: { link: string; counted: number; need: number; votes: number; bonuses: number }) =>
      `<b>👥 Пригласи ${p.need} друзей — получи ${p.votes} голоса</b>\n\n` +
      'Отправь друзьям свою ссылку. Друг засчитывается, когда впервые откроет бота по ней и проголосует в канале.\n\n' +
      `Твоя ссылка:\n${p.link}\n\n` +
      `Засчитано: ${p.counted} из ${p.need}` +
      (p.bonuses > 0 ? `\nУже получено бонусов: ${p.bonuses}` : '') +
      '\n\nГолоса придут на баланс — потратить их можно кнопкой «⭐ +1 голос» под любой парой.',
    shareButton: '📤 Отправить друзьям',
    shareText: 'Заходи на фотобатл — голосуй за лучшие фото и выигрывай 🔥',
    friendCounted: (p: { counted: number; need: number }) => `👥 Друг засчитан! ${p.counted} из ${p.need} — ещё немного до бонусных голосов.`,
    rewarded: (p: { votes: number; balance: number }) => `🎁 Ты пригласил 5 друзей — +${p.votes} голоса на баланс! Сейчас на балансе: ${p.balance}.`,
  },

  friends: {
    entries: (p: { count: number }) =>
      `<b>👥 Позвать друзей</b>\n\n` +
      (p.count > 0
        ? 'Твоя работа сейчас в канале — отправь её друзьям, пусть проголосуют 👇'
        : 'Когда твоя работа выйдет в канал, здесь появится кнопка, чтобы отправить её друзьям.'),
    entryButton: (p: { photoId: number; final: boolean }) => `📤 Отправить друзьям: работа ${p.photoId}${p.final ? ' (финал)' : ''}`,
    boost: (p: { votes: number }) =>
      `<b>🚀 Бустни канал — +${p.votes} голосов</b>\n` +
      `За каждый буст канала — ${p.votes} голосов на баланс. Буст есть у пользователей Telegram Premium. ` +
      'Бустни по кнопке ниже, вернись и нажми «Забрать голоса».',
    boostButton: '🚀 Бустнуть канал',
    claimButton: '✅ Забрать голоса за буст',
    claimOff: 'Голоса за бусты сейчас не начисляются.',
    claimError: 'Не получилось проверить бусты. Попробуй через пару минут.',
    claimNone: 'Не вижу твоего буста канала. Бустни по кнопке «🚀 Бустнуть канал» (нужен Telegram Premium) и нажми ещё раз.',
    claimAlready: 'За твои бусты голоса уже начислены. Спасибо, что поддерживаешь канал ❤️',
    claimed: (p: { boosts: number; votes: number; balance: number }) =>
      `🚀 Спасибо за буст! +${p.votes} голосов на баланс. Сейчас на балансе: ${p.balance}.\nПотратить — кнопкой «⭐ +1 голос» под любой парой.`,
  },

  giveaway: {
    channelPost: (p: { prize: string; need: number; goal: number | null }) =>
      `🎁 <b>Розыгрыш: ${p.prize}</b>\n\n` +
      `Чтобы участвовать — пригласи ${p.need} друзей в наш фотобатл.\n` +
      'Друг засчитывается, когда откроет бота по твоей ссылке, подпишется на канал и проголосует в батле.\n\n' +
      (p.goal ? `Разыграем, когда нас будет ${p.goal} 🔥\n\n` : '') +
      'Жми кнопку ниже — там твоя ссылка и сколько друзей уже засчитано 👇',
    channelPostSimple: (p: { prize: string; draw: string | null; photo: boolean; bot: string }) =>
      `🎁 <b>Розыгрыш: ${p.prize}</b>\n\n` +
      (p.photo
        ? `Условия: быть подписанным на канал и отправить фото на батл в @${p.bot}.\n` + 'Отправил фото — ты уже в розыгрыше, жать ничего не нужно. Проверить себя — кнопка 👇\n\n'
        : 'Условие одно — быть подписанным на канал.\n' + 'Жми «Участвовать» 👇 Бот проверит подписку и запишет тебя.\n\n') +
      (p.draw ? `Победителя бот выберет сам: <b>${p.draw}</b> 🍀` : 'Победителя бот выберет случайно 🍀'),
    joinButton: '🎁 Участвовать',
    channelResult: (p: { prize: string; entrants: number; simple: boolean }) =>
      `🎉 <b>Розыгрыш «${p.prize}» завершён!</b>\n\n` +
      `Участников: ${p.entrants}. Победитель уже получил сообщение от бота. ` +
      (p.simple ? 'Всем спасибо за участие ❤️' : 'Всем спасибо, что зовёте друзей ❤️'),
    simpleJoined: (p: { prize: string; draw: string | null }) =>
      `✅ <b>Ты участвуешь в розыгрыше «${p.prize}»!</b>\n\n` + (p.draw ? `Итог: ${p.draw}. ` : '') + 'Не отписывайся от канала до розыгрыша 🍀',
    simpleAlready: (p: { prize: string; draw: string | null }) =>
      `Ты уже участвуешь в розыгрыше «${p.prize}» ✅` + (p.draw ? `\nИтог: ${p.draw}.` : ''),
    simpleNotSubscribed: (p: { prize: string }) =>
      `🎁 <b>Розыгрыш: ${p.prize}</b>\n\nЧтобы участвовать, подпишись на канал и нажми «Проверить».`,
    simpleNoPhoto: (p: { prize: string }) =>
      `🎁 <b>Розыгрыш: ${p.prize}</b>\n\nЕщё одно условие: отправь фото или видео на батл кнопкой «📸 Отправить фото или видео» в меню. Потом нажми «Проверить» 👇`,
    subscribeButton: '📢 Подписаться на канал',
    checkButton: '✅ Проверить',
    none: 'Сейчас розыгрыша нет. Следи за каналом — скоро будет 🙂',
    screen: (p: { prize: string; need: number; friends: number; link: string; goal: number | null; subscribers: number | null }) =>
      `<b>🎁 Розыгрыш: ${p.prize}</b>\n\n` +
      `Условие: пригласи ${p.need} друзей. Друг засчитывается, когда впервые откроет бота по твоей ссылке, подпишется на канал и проголосует в батле.\n\n` +
      `Твоя ссылка:\n${p.link}\n\n` +
      (p.friends >= p.need ? `✅ Ты участвуешь! Засчитано друзей: ${p.friends}` : `Засчитано: ${p.friends} из ${p.need}`) +
      (p.goal ? `\n\nРозыгрыш — когда в канале будет ${p.goal} подписчиков` + (p.subscribers !== null ? ` (сейчас ${p.subscribers}).` : '.') : '') +
      '\n\nПобедитель должен быть подписан на канал в момент розыгрыша.',
    shareText: 'Залетай на фотобатл — голосуй за лучшие фото 🔥',
    menuButton: '🎁 Розыгрыш',
    joined: (prize: string) => `✅ Ты участвуешь в розыгрыше «${prize}»! Не отписывайся от канала до розыгрыша.`,
    youWon: (prize: string) => `🎉 <b>Ты выиграл в розыгрыше «${prize}»!</b>\n\nАдмин скоро напишет тебе, чтобы отправить приз. Не отписывайся от канала.`,
    admin: {
      title: '<b>🎁 Розыгрыш</b>',
      none: 'Сейчас розыгрыша нет.\n\nДва варианта: 🙋 просто подписка — участник жмёт «Участвовать», бот проверяет подписку и сам разыгрывает в заданное время; 👥 5 друзей — участник приглашает 5 новых друзей (подписка + голос в батле).',
      newButton: '➕ Новый розыгрыш',
      askPrize: 'Что разыгрываем? Например: <code>NFT-подарок Plush Pepe</code>',
      invalidPrize: 'Напиши приз текстом, до 100 символов.',
      askMode: 'Какое условие участия?',
      modeFriends: '👥 Пригласить 5 друзей',
      modeSimple: '🙋 Просто подписка',
      modePhoto: '📸 Подписка + фото на батл',
      askDraw: 'Когда разыграть? Бот сам выберет победителя и опубликует итог.\nНапример: <code>12:30</code> или <code>25.12 12:30</code> (по Киеву).',
      invalidDraw: 'Не понял время. Напиши, например, 12:30 или 25.12 12:30 — и оно должно быть в будущем.',
      autoDrawn: (p: { prize: string; winner: string; entrants: number }) =>
        `🎉 <b>Розыгрыш «${p.prize}» проведён автоматически</b>\n\nПобедитель: ${p.winner}\nУчастников: ${p.entrants}\n\n` +
        'Бот написал победителю и опубликовал итог в канале. Отправь приз. Выбрать другого — Админ-панель → 🎁 Розыгрыш.',
      autoNobody: (prize: string) => `🎁 Время розыгрыша «${prize}» пришло, но участников нет (или никто не подписан). Розыгрыш ждёт тебя: Админ-панель → 🎁 Розыгрыш.`,
      askGoal: 'При скольких подписчиках разыгрываем? Например: <code>1000</code>\n\nЕсли без цели — отправь <code>0</code>.',
      invalidGoal: 'Нужно число, например 1000 (или 0 — без цели).',
      preview: (p: { prize: string; goal: number | null; friends: number; draw: string | null; photo: boolean }) =>
        p.friends === 0
          ? `<b>Проверь розыгрыш</b>\n\nПриз: ${p.prize}\nУсловие: подписка на канал${p.photo ? ' + фото на батл' : ''}\nИтог: ${p.draw} (бот разыграет сам)\n\n` +
            'После запуска бот опубликует пост в канале с кнопкой «Участвовать».'
          : `<b>Проверь розыгрыш</b>\n\nПриз: ${p.prize}\nНужно друзей: ${p.friends}\nЦель: ${p.goal ? `${p.goal} подписчиков` : 'без цели'}\n\n` +
            'После запуска бот опубликует пост в канале с кнопкой «Участвовать». Друзья считаются с этого момента.',
      launchButton: '📢 Запустить и опубликовать',
      alreadyActive: 'Уже идёт другой розыгрыш.',
      active: (p: { prize: string; need: number; goal: number | null; subscribers: number | null; entrants: number; inviters: number; started: string; draw: string | null; photo: boolean }) =>
        p.need === 0
          ? `<b>🎁 Идёт розыгрыш: ${p.prize}</b>\n\nНачат: ${p.started}\nУсловие: подписка на канал${p.photo ? ' + фото на батл' : ''}\n` +
            (p.draw ? `Бот разыграет сам: ${p.draw}\n` : '') +
            `\nУчаствуют: <b>${p.entrants}</b>`
          : `<b>🎁 Идёт розыгрыш: ${p.prize}</b>\n\n` +
        `Начат: ${p.started}\nНужно друзей: ${p.need}\n` +
        `Подписчиков: ${p.subscribers ?? '—'}` + (p.goal ? ` из ${p.goal}` + (p.subscribers !== null && p.subscribers >= p.goal ? ' ✅' : '') : '') +
        `\n\nУчаствуют (привели ${p.need}+): <b>${p.entrants}</b>\nПривели хотя бы одного: ${p.inviters}`,
      drawButton: '🎲 Разыграть',
      listButton: '👥 Участники',
      listTitle: (p: { prize: string; total: number }) => `<b>👥 Участники розыгрыша «${p.prize}»: ${p.total}</b>`,
      listEmpty: 'Пока никого.',
      listMore: (n: number) => `…и ещё ${n}.`,
      refreshButton: '🔄 Обновить',
      cancelButton: '❌ Отменить розыгрыш',
      confirmDraw: (p: { entrants: number; goalReached: boolean }) =>
        `Разыграть сейчас? Участников: ${p.entrants}.` + (p.goalReached ? '' : '\n\n⚠️ Цель по подписчикам ещё не достигнута.') + '\n\nПосле розыгрыша кнопка «Участвовать» исчезнет из поста.',
      confirmCancel: 'Отменить розыгрыш? Кнопка «Участвовать» исчезнет из поста, участники ничего не получат.',
      cancelled: 'Розыгрыш отменён.',
      nobody: 'Некого разыгрывать: нет участников, которые привели нужное число друзей и всё ещё подписаны.',
      drawn: (p: { prize: string; winner: string; friends: number; entrants: number }) =>
        `<b>🎉 Розыгрыш «${p.prize}» проведён</b>\n\nПобедитель: ${p.winner}\nДрузей подписано: ${p.friends}\nУчастников было: ${p.entrants}\n\n` +
        'Бот уже написал победителю. Отправь ему приз, потом нажми «Объявить в канале». Если не отвечает — выбери другого.',
      announceButton: '📢 Объявить в канале',
      announced: 'Итог опубликован в канале.',
      rerollButton: '🔁 Выбрать другого победителя',
      goalReached: (p: { goal: number; subscribers: number; entrants: number }) =>
        `🎁 В канале уже ${p.subscribers} подписчиков — цель ${p.goal} достигнута!\nУчастников розыгрыша: ${p.entrants}.\n\nМожно разыгрывать: Админ-панель → 🎁 Розыгрыш.`,
    },
  },

  payments: {
    menu: (p: { balance: number }) =>
      '<b>⭐ Дополнительные голоса</b>\n\n' +
      'Купленные голоса добавляются к работе в её текущей паре.\n' +
      'Удобнее всего — нажать «⭐ +1 голос» под нужной парой в канале.\n' +
      '\n' +
      `Твой баланс: <b>${p.balance}</b>\n\n` +
      'Купить голоса на баланс:',
    menuForSide: (p: { side: number; round: number; duel: number; balance: number }) =>
      `<b>⭐ Голоса за работу ${p.side}</b> (раунд ${p.round}, пара ${p.duel})\n\n` +
      'Купленные голоса сразу добавятся этой работе.' +
      (p.balance > 0 ? `\nНа балансе: ${p.balance} — можно отдать прямо сейчас.` : ''),
    packStars: (p: { votes: number; price: number }) => `${p.votes} гол. — ${p.price} ⭐`,
    packCard: (p: { votes: number; price: string; bonus?: number }) => (p.bonus ? `${p.votes}+${p.bonus}🎁 гол. — ${p.price} 💳` : `${p.votes} гол. — ${p.price} 💳`),
    spendButton: (amount: number) => `🎁 +${amount} с баланса`,
    spent: (p: { amount: number; side: number; left: number }) => `⭐ Работа ${p.side} получила +${p.amount}. Осталось на балансе: ${p.left}.`,
    invoiceTitle: (votes: number) => `${votes} голосов — Photo Battle`,
    invoiceToBalance: (votes: number) => `${votes} дополнительных голосов на баланс.`,
    invoiceToSide: (p: { votes: number; side: number }) => `${p.votes} дополнительных голосов за работу ${p.side} в текущей паре.`,
    invoiceLabel: (votes: number) => `${votes} голосов`,
    paidToBalance: (p: { votes: number; balance: number }) => `✅ Оплата прошла! На баланс зачислено ${p.votes} гол. Сейчас на балансе: ${p.balance}.`,
    paidToPhoto: (votes: number) => `✅ Оплата прошла! Работа получила +${votes} гол.`,
    giveNow: '👇 Сейчас идёт голосование — выбери пару, чтобы сразу отдать голоса (⚔️ — пара, 🏆 — финал, 🎯 — фото на N голосов):',
    paidPhotoGone: (p: { votes: number; balance: number }) =>
      `✅ Оплата прошла! Голосование в паре уже закончилось, поэтому ${p.votes} гол. зачислены на баланс (${p.balance}).`,
    checkoutExpired: 'Этот счёт устарел. Открой «⭐ Купить голоса» и создай новый.',
    checkoutUnavailable: 'Голосование в этой паре уже завершено.',
    support:
      '<b>💬 Помощь с оплатой</b>\n\n' +
      'Если голоса не начислились или возникла другая проблема с оплатой, напиши администратору канала. ' +
      'Укажи дату, сумму и способ оплаты — мы проверим платёж и вернём средства, если голоса не были получены.',
    terms:
      '<b>Условия покупки голосов</b>\n\n' +
      '• Голоса — цифровой товар внутри Photo Battle; они зачисляются сразу после оплаты.\n' +
      '• Голоса действуют в текущей паре; отданные голоса нельзя вернуть на баланс.\n' +
      '• Если голосование закончилось до оплаты, голоса зачисляются на баланс.\n' +
      '• Возврат возможен, если голоса не были начислены: /paysupport.',
    refunded: (votes: number) => `↩️ Оплата возвращена. Списано голосов: ${votes}.`,
    transferInstructions: (p: { amount: string; code: string; details: string; minutes: number; automatic: boolean; link: boolean; spot?: boolean }) =>
      (p.spot ? '<b>🎟 Оплата места в финале</b>\n\n' : '<b>💳 Оплата голосов</b>\n\n') +
      (p.link ? '<b>1.</b> Нажми «💳 Оплата» ниже\n' : `<b>1.</b> Переведи на: ${p.details}\n`) +
      `<b>2.</b> Сумма: <b>${p.amount}</b>\n` +
      '<b>3.</b> В поле <b>«Комментарий»</b> вставь код:\n\n' +
      `👉 <b><code>${p.code}</code></b> 👈\n\n` +
      `‼️ <b>ВСТАВЬ КОД — ТАК ${p.spot ? 'ОПЛАТА ЗАСЧИТАЕТСЯ' : 'ГОЛОСА ЗАСЧИТАЮТСЯ'} ТОЧНО И СРАЗУ</b>\n` +
      'Нажми «📋 Скопировать код» — и просто вставь его. Без кода бот найдёт оплату только по сумме, и если в это время платит кто-то ещё — придётся ждать проверки админом.\n\n' +
      `<b>4.</b> После оплаты нажми «✅ Я оплатил». На оплату — ${p.minutes} мин.` +
      (p.automatic ? (p.spot ? '\nМесто закрепится автоматически.' : '\nГолоса начислятся автоматически.') : '') +
      (p.spot ? '' : '\n\n⏳ <b>Если голосование заканчивается</b>, пара подождёт твою оплату <b>5 минут</b> с момента заказа — один раз. Не оплатил за 5 минут — пара закроется без тебя, а голоса после оплаты придут на баланс.'),
    transferOpenJar: '💳 Оплата',
    transferCopyCode: '📋 Скопировать код',
    transferPaidButton: '✅ Я оплатил',
    transferCancelButton: '❌ Отменить',
    transferClaimedAuto: '⏳ Проверяю оплату — обычно это 1–2 минуты. Как только она подтвердится, голоса начислятся, я напишу.\nЕсли за 10 минут перевода в банке не будет — заказ отменится.',
    transferClaimedManual: '⏳ Администратор проверит перевод и начислит голоса. Я напишу, как только это произойдёт.',
    transferCancelled: 'Заказ отменён.',
    transferExpired: (code: string) => `⌛ Время на оплату заказа ${code} вышло, заказ отменён. Если ты уже перевёл деньги — нажми «✅ Я оплатил» в сообщении с реквизитами: бот всё равно засчитает перевод.`,
    transferNotConfirmed: (code: string) => `⚠️ Перевод по заказу ${code} не подтверждён, заказ отменён. Если деньги списались — напиши /paysupport.`,
    transferNotFound: (code: string, minutes: number) =>
      `⛔ За ${minutes} мин перевода по заказу ${code} в банке нет — заказ отменён, пара тебя больше не ждёт.\nЕсли ты всё-таки переведёшь деньги с кодом ${code} — бот найдёт их и начислит голоса (если пара уже закрыта — на баланс).`,
    transferRejected: (code: string) => `⛔ Перевод по заказу ${code} не найден, заказ отменён. Если деньги списались — напиши /paysupport.`,
  },

  notifications: {
    approved: (id: string) => `✅ Работа ${id} прошла модерацию и примет участие в батле.`,
    rejected: (p: { id: string; reason: string }) => `⛔ Работа ${p.id} отклонена модератором.\nПричина: ${p.reason}`,
    deletedByAdmin: (id: string) => `🗑 Работа ${id} удалена администратором.`,
    blocked: '🚫 Твой доступ к Photo Battle ограничен администратором.',
    unblocked: '🔓 Доступ к Photo Battle восстановлен. Добро пожаловать обратно!',
  },

  rejectReasons: {
    rules: 'Нарушение правил',
    quality: 'Низкое качество',
    theme: 'Не соответствует теме батла',
    duplicate: 'Повтор или чужая работа',
    blocked: 'Пользователь заблокирован',
  },

  admin: {
    accessDenied: '⛔ У тебя нет доступа к админ-панели.',
    panelTitle: (p: { battle: string | null; pending: number; paid: boolean }) =>
      '<b>🛠 Админ-панель Photo Battle</b>\n\n' +
      `Батл: ${p.battle ?? 'не запланирован'}\n` +
      `На модерации: ${p.pending}\n` +
      `Продажа голосов: ${p.paid ? 'включена' : 'выключена'}`,
    buttons: {
      stats: '📊 Статистика',
      users: '👥 Пользователи',
      photos: '🗂 Все работы',
      moderation: '🛡 Модерация',
      battles: '⚔️ Батлы',
      design: '🎨 Оформление поста',
      delete: '🗑 Удалить работу',
      block: '🚫 Заблокировать',
      unblock: '🔓 Разблокировать',
      settings: '⚙️ Настройки',
      broadcast: '📢 Объявление',
      payments: '💰 Платежи',
      finalSpots: '🎟 Места в финале',
      admins: '👮 Админы',
      giveaway: '🎁 Розыгрыш',
      panel: '🛠 В админ-панель',
    },
    stats: (p: {
      users: number;
      newUsers24h: number;
      blockedUsers: number;
      received: number;
      waiting: number;
      pending: number;
      inBattle: number;
      rejected: number;
      deleted: number;
      battlesFinished: number;
      duelsFinished: number;
      freeVotes: number;
      paidVotes: number;
    }) =>
      '<b>📊 Статистика</b>\n\n' +
      `👥 Пользователей: ${p.users} (+${p.newUsers24h} за сутки), заблокировано: ${p.blockedUsers}\n\n` +
      `📸 Получено работ: ${p.received}\n` +
      `⏳ Ждут старта: ${p.waiting} · 🛡 На модерации: ${p.pending}\n` +
      `⚔️ Сейчас в батле: ${p.inBattle}\n` +
      `⛔ Отклонено: ${p.rejected} · 🗑 Удалено: ${p.deleted}\n\n` +
      `🏆 Проведено батлов: ${p.battlesFinished} · пар: ${p.duelsFinished}\n` +
      `🔥 Бесплатных голосов: ${p.freeVotes} · ⭐ платных: ${p.paidVotes}`,
    usersTitle: (total: number) => `<b>👥 Пользователи</b> (${total})`,
    userCard: (p: {
      name: string;
      telegramId: string;
      since: string;
      lastActive: string;
      submitted: number;
      votes: number;
      balance: number;
      blocked: boolean;
      reason: string | null;
      admin: boolean;
    }) =>
      `<b>${p.name}</b>${p.admin ? ' (админ)' : ''}\n` +
      `Telegram ID: <code>${p.telegramId}</code>\n` +
      `Регистрация: ${p.since}\n` +
      `Активность: ${p.lastActive}\n` +
      `📸 Работ: ${p.submitted} · 🔥 Голосов: ${p.votes} · ⭐ Баланс: ${p.balance}\n` +
      `Статус: ${p.blocked ? `🚫 заблокирован${p.reason ? ` (${p.reason})` : ''}` : '✅ активен'}`,
    userPhotos: '🗂 Работы пользователя',
    photosTitle: (p: { filter: string; total: number }) => `<b>🗂 Работы</b> — ${p.filter} (${p.total})`,
    filterAll: 'Все',
    moderationTitle: (total: number) => `<b>🛡 Модерация</b> — ожидают решения: ${total}`,
    moderationEmpty: 'Нет работ, ожидающих модерации.',
    photoCard: (p: {
      id: string;
      type: string;
      author: string;
      authorId: string;
      status: string;
      created: string;
      size: string;
      votes: number;
      battle: string | null;
      reason: string | null;
    }) =>
      `<b>Работа ${p.id}</b> · ${p.type}\n` +
      `Автор: ${p.author} (<code>${p.authorId}</code>)\n` +
      `Статус: ${p.status}\n` +
      `Создана: ${p.created}\n` +
      `Размер: ${p.size} · 🔥 ${p.votes}` +
      (p.battle ? `\n⚔️ Батл: ${p.battle}` : '') +
      (p.reason ? `\nПричина отклонения: ${p.reason}` : ''),
    actions: {
      approve: '✅ Одобрить',
      reject: '⛔ Отклонить',
      delete: '🗑 Удалить',
      author: '👤 Автор',
      block: '🚫 Заблокировать',
      unblock: '🔓 Разблокировать',
    },
    chooseRejectReason: 'Выбери причину отклонения:',
    deleteConfirm: (id: string) => `Удалить работу ${id}? Если она в батле — она выбывает, а пост её пары удаляется из канала.`,
    approved: (id: string) => `✅ Работа ${id} одобрена.`,
    rejected: (id: string) => `⛔ Работа ${id} отклонена.`,
    deleted: (id: string) => `🗑 Работа ${id} удалена.`,
    deletedForfeit: (id: string) => `🗑 Работа ${id} удалена и выбыла из батла: соперник проходит дальше, пост пары удалён.`,
    askPhotoIdDelete: 'Введи ID работы для удаления (например, #0012):',
    askUserBlock: 'Введи Telegram ID, @username пользователя или ID его работы (#0012), чтобы заблокировать:',
    askUserUnblock: 'Введи Telegram ID, @username пользователя или ID его работы (#0012), чтобы разблокировать:',
    invalidPhotoId: 'Некорректный ID работы. Пример: #0012',
    userNotFound: 'Пользователь не найден.',
    photoNotFound: 'Работа не найдена.',
    cannotBlockAdmin: 'Нельзя заблокировать администратора.',
    userBlocked: (p: { name: string; cancelled: number }) => `🚫 Пользователь ${p.name} заблокирован. Снято работ: ${p.cancelled}.`,
    userUnblocked: (name: string) => `🔓 Пользователь ${name} разблокирован.`,
    alreadyBlocked: 'Пользователь уже заблокирован.',
    notBlocked: 'Пользователь не заблокирован.',
    newForModeration: (p: { id: string; author: string }) => `🛡 Новая работа на модерацию: ${p.id} от ${p.author}`,
    duelPostFailed: (error: string) =>
      `⚠️ Не удаётся подготовить пост пары.\nОшибка: <code>${error}</code>\n\nБот будет повторять попытки.`,
    duelReady: (stage: string) =>
      `⚔️ ${stage}\n` +
      'Перешли пост ниже в канал <b>без автора</b> (Переслать → Скрыть отправителя). Подпись можно поправить перед отправкой. Кнопки голосования бот добавит сам.',
    duelPublished: (p: { stage: string; ends: string }) => `✅ ${p.stage} — опубликовано, кнопки добавлены. Голосование до ${p.ends}.`,
    publishReminder: (stage: string) => `⏰ ${stage} — пост ещё не опубликован. Перешли его в канал без автора, чтобы началось голосование.`,
    wrongChannel: (p: { got: string; expected: string }) =>
      `⚠️ Пост пары опубликован в канале «${p.got}», а бот работает с каналом ${p.expected}. Кнопки голосования не добавлены — перешли пост в ${p.expected} (или поменяй CHANNEL_ID).`,
    byeReady: (round: number) => `➡️ Раунд ${round}: одна работа проходит без голосования (нечётное число работ). Перешли пост ниже в канал без автора:`,
    finalSpots: {
      title: (r: { enabled: boolean; price: number; count: number; card?: string }) =>
        `<b>🎟 Места в финале</b>\n\nПродажа: ${r.enabled ? '✅ включена' : '⛔ выключена'} · Цена: ${r.price} ⭐${r.card ? ` или ${r.card} (банка)` : ''} · Мест на батл: ${r.count}`,
      battleLine: (p: { title: string; sold: number }) => `Батл «${p.title}»: куплено мест — ${p.sold}`,
      saleOpen: (left: number) => `Сейчас продажа открыта, осталось мест: ${left}.`,
      saleClosed: (reason: string) => `Сейчас не продаётся: ${reason.replace(/^🎟\s*/, '')}`,
      noBattle: 'Сейчас нет батла.',
      noRoomHint: (size: number) =>
        `⚠️ Финал этого батла — на ${size} работ, а больше 8 в финал не помещается, поэтому продавать нечего. ` +
        `Купленные места идут <b>сверх</b> размера финала: чтобы в финале было 8 работ и продавались 2 места, поставь финал на 6 (Батлы → «Размер финала»).`,
      hint: 'Продажа открывается со 2-го раунда (при 25+ работах — с 3-го) и закрывается со стартом финала. Финал вмещает максимум 8 работ: продаётся столько мест, сколько выставлено (до 4), но не больше, чем осталось до 8 (финал на 6 — 2 места, на 7 — 1, на 8 — ни одного). Без фото до начала финала звёзды возвращаются сами.',
      stateNoPhoto: '⏳ ждём фото',
      statePhoto: '📸 фото есть',
      stateInFinal: '🏁 в финале',
      stateRefunded: '↩️ звёзды возвращены',
      enable: '✅ Включить продажу',
      disable: '⛔ Выключить продажу',
      countButton: (n: number) => `🎟 Мест: ${n} (сменить)`,
      priceButton: (price: number) => `⭐ Цена: ${price}`,
      refundButton: (n: number) => `↩️ Вернуть звёзды покупателю ${n}`,
      refundConfirm: 'Вернуть звёзды за место в финале? Место освободится, покупатель получит уведомление.',
      refundDone: '↩️ Звёзды возвращены.',
      askPrice: 'Пришли цену места в финале в звёздах, например <code>25</code>.',
      priceInvalid: 'Нужно целое число звёзд от 1, например 25.',
      priceSaved: (price: number) => `✅ Цена места в финале: ${price} ⭐.`,
      priceCardButton: (price: string) => `💳 Цена: ${price}`,
      askPriceCard: 'Пришли цену места в финале в гривнах (оплата на банку), например <code>40</code>. Минимум 10 — меньше банка не принимает.',
      priceCardInvalid: 'Нужно целое число гривен от 10, например 40.',
      priceCardSaved: (price: string) => `✅ Цена места в финале на банку: ${price}.`,
      grantButton: '🎁 Выдать место в финале',
      askGrant:
        'Кому выдать место в финале? Пришли @ник или ID пользователя (он должен хоть раз открыть бота).\n\n' +
        'Бот попросит у него фото и сам добавит его в финал — даже если финал уже идёт (до 8 работ). Звёзды за такое место не берутся.',
      granted: (name: string) => `✅ Место в финале выдано: ${name}. Ему пришло сообщение — как только он пришлёт фото, работа попадёт в финал.`,
      userNotFound: 'Не нашёл такого пользователя. Он должен хотя бы раз открыть бота. Пришли @ник или ID ещё раз.',
      sendPhotoForHim: '📸 Прислать фото за него',
      askPhoto: 'Пришли фото или видео этого участника — оно сразу пойдёт в финал.',
      needPhoto: 'Нужно фото или видео. Пришли ещё раз.',
      photoAdded: '✅ Фото добавлено. Если финал уже идёт — пост финала пересоберётся с этим фото (в ручном режиме он придёт ниже — перешли его в канал).',
      adButton: '📣 Пост с кнопкой «Купить»',
      adGetButton: '📤 Получить пост «Купить» для канала',
      adTemplateButton: '🖼 Макет поста «Купить»',
      adTemplateAsk:
        '<b>🖼 Макет поста «Купить место в финале»</b>\n\nПришли пост один раз — текст или фото/видео с подписью, с любым оформлением и премиум-эмодзи. ' +
        'Дальше по кнопке «📤 Получить пост» бот будет присылать его готовым, с кнопкой «🎟 Купить место в финале» — останется только переслать в канал.',
      adTemplateNeedsContent: 'Нужен текст или фото/видео с подписью. Пришли ещё раз.',
      adTemplateSaved: '✅ Макет сохранён. Вот готовый пост:',
      adTemplateMissing: 'Сначала загрузи макет поста — это нужно сделать один раз.',
      adForwardHint:
        '☝️ Перешли этот пост в канал (можно без автора). Кнопка «Купить» будет под ним — а если Telegram её уберёт, бот сам добавит её под пост в канале.',
      adAsk:
        '<b>Как повесить кнопку «🎟 Купить место в финале»:</b>\n\n' +
        '1️⃣ <b>Сохранить премиум-эмодзи:</b> выложи пост в канал сам, потом <b>перешли его сюда</b> из канала (или пришли ссылку на пост). Бот сразу добавит кнопку под ним.\n\n' +
        '2️⃣ Или пришли сюда новое сообщение — бот выложит его в канал сам (премиум-эмодзи тогда станут обычными).',
      adAttached: '✅ Кнопка «Купить место в финале» добавлена под твой пост в канале.',
      adAttachFailed: (reason: string) =>
        `⚠️ Не получилось добавить кнопку: <code>${reason}</code>\n\nПроверь, что у бота в канале есть право «Редактировать сообщения».`,
      adWrongChannel: 'Это пост не из нашего канала. Перешли пост из канала батла или пришли ссылку на него.',
      adPosted: '✅ Пост с кнопкой «Купить» опубликован в канале.',
      adPostedStripped: '✅ Пост опубликован с кнопкой «Купить». Премиум-эмодзи Telegram не даёт публиковать ботам — они заменены обычными.',
      adFailed: (reason: string) => `⚠️ Не получилось опубликовать пост: <code>${reason}</code>`,
      back: '🎟 К местам в финале',
    },
    emojiPlaces: { duel: 'пост пары', buttons: 'подпись над кнопками', bye: 'пост «проходит без голосования»' },
    emojiRejected: (p: { where: string; reason: string }) =>
      `⚠️ Telegram не принял премиум-эмодзи (${p.where}) — пост вышел с обычными эмодзи (на месте букв могут быть ❤️). Шаблон не испорчен, переделывать его не нужно.\n\nПричина от Telegram: <code>${p.reason}</code>`,
    emojiPreviewRejected: (reason: string) =>
      `⚠️ Telegram не принял премиум-эмодзи в этом тексте, поэтому выше они показаны обычными. Причина: <code>${reason}</code>`,
    duelHeldForTransfer: (p: { stage: string; code: string }) =>
      `⏳ ${p.stage}: время вышло, но по ней ждёт подтверждения перевод <code>${p.code}</code>. Пара <b>не закончится, пока оплата не решится</b>: бот найдёт её в банке сам, или подтверди/отклони её вручную.`,
    finalJoined: (n: number, auto = false) =>
      `🏁 В финал добавлена работа — теперь их ${n}. ` +
      (auto ? 'Бот сам выложил новый пост финала. Голоса сохранены.' : 'Пост финала пересобран: удали старый из канала (если бот не смог) и перешли новый, он придёт ниже. Голоса сохранены.'),
    bankWebhook: {
      button: '⚡ Мгновенное подтверждение',
      needUrl:
        '<b>⚡ Мгновенное подтверждение оплат</b>\n\nMonobank может сам сообщать боту о каждом поступлении — голоса будут засчитываться за секунды, а не раз в минуту.\n\n' +
        'Для этого боту нужен публичный адрес:\n' +
        '1. Railway → сервис бота → <b>Settings → Networking → Generate Domain</b>.\n' +
        '2. Скопируй адрес (вида <code>https://….up.railway.app</code>).\n' +
        '3. Variables → добавь <code>PUBLIC_URL</code> = этот адрес → Deploy.\n\n' +
        'После перезапуска бот подключится сам. Проверить — этой же кнопкой.',
      connected: '⚡ Готово! Monobank теперь сам сообщает боту о поступлениях — оплаты с кодом засчитываются за секунды.',
      failed: (message: string) => `⚠️ Monobank не подключил уведомления: <code>${message}</code>\nПроверь, что адрес PUBLIC_URL открывается, и попробуй через минуту.`,
      lastEvent: (time: string) => `⚡ Мгновенные уведомления работают — последнее: ${time}.`,
      noEvents: '⚡ Мгновенных уведомлений от Monobank пока не было (если они подключены — придут при следующем поступлении).',
    },
    bankCheckFailing: (message: string) =>
      `⚠️ Бот не может проверить банку Monobank: <code>${message.replace(/[<>&]/g, '')}</code>\nОплаты на банку сейчас не засчитываются автоматически — заявки придут тебе. Нажми 💳 Платежи → «🔍 Проверить банку», чтобы увидеть, что исправить.`,
    unmatchedTransfer: (p: { amount: string; text: string; orders: number }) =>
      `💰 <b>На банку пришло ${p.amount}</b>, но бот не понял, чей это перевод.\n${p.text}\n\n` +
      (p.orders > 0 ? 'Недавние заказы — нажми нужный, чтобы засчитать голоса:' : 'Недавних заказов нет — возможно, это донат или человек не открывал оплату в боте. Если знаешь, кто это, начисли голоса через «🗳 Изменить голоса».'),
    paymentMethods: { STARS: 'звёзды', CARD: 'карта', TRANSFER: 'банка' } as Record<'STARS' | 'CARD' | 'TRANSFER', string>,
    paymentCodeLine: (p: { code: string; sender: string | null }) => `\nКод: <code>${p.code}</code>` + (p.sender ? ` · в банке: ${p.sender}` : ''),
    paymentFindButton: '🔍 Найти оплату (код, ник, отправитель)',
    paymentFindAsk: 'Пришли <b>код оплаты</b> (например <code>PB7K2M</code>), <b>@ник</b> или имя покупателя, или <b>имя отправителя</b>, как оно в банке («Олена»).',
    paymentFindEmpty: 'Ничего не нашёл. Проверь код или ник и пришли ещё раз.',
    paymentFound: (n: number) => `<b>Найдено оплат: ${n}</b>`,
    paymentFoundRow: (p: { id: number; date: string; who: string; amount: string; votes: number; status: string; code: string | null; sender: string | null }) =>
      `#${p.id} · ${p.date} · ${p.who} · ${p.amount} · ${p.votes} гол. · ${p.status}` + (p.code ? `\n   код <code>${p.code}</code>` : '') + (p.sender ? ` · в банке: ${p.sender}` : ''),
    paymentReceived: (p: { amount: string; method: string; who: string; votes: number; toEntry: boolean }) =>
      `💰 <b>Оплата ${p.amount}</b> (${p.method}) — ${p.who} — ${p.votes} голосов ${p.toEntry ? 'сразу в пару' : 'на баланс'}. Засчитано автоматически.`,
    autoConfirmOff: '👤 Подтверждать оплаты только вручную',
    autoConfirmOn: '🤖 Включить автоподтверждение оплат',
    autoConfirmDisabled: 'Автоподтверждение выключено: каждая оплата на банку придёт тебе заявкой сразу после «Я оплатил».',
    autoConfirmEnabled: 'Автоподтверждение включено: бот сам засчитывает оплаты по выписке Monobank.',
    bankCheckButton: '🔍 Проверить банку',
    bankCheck: {
      noToken: '🔍 Автопроверка выключена: на сервере нет переменной <code>MONOBANK_TOKEN</code> (или токен вставлен с ошибкой — тогда бот его не принимает).',
      noAccount: '🔍 Токен есть, но не выбрано, что проверять. Нажми «Monobank» в разделе Платежи и выбери свою банку.',
      wait: (s: number) => `⏳ Monobank разрешает 1 запрос в минуту. Попробуй через ${s} сек.`,
      error: (message: string) =>
        `⚠️ Monobank ответил ошибкой: <code>${message}</code>\n\n` +
        'HTTP 401/403 — токен неверный или отозван: возьми новый на api.monobank.ua и впиши его на сервере (/opt/bots/&lt;бот&gt;/.env). ' +
        'HTTP 400 — выбранная банка/счёт не найден: выбери банку заново в «Monobank».',
      ok: (p: { total: number; credited: number; open: number; lines: string }) =>
        `✅ <b>Банка проверена</b> — связь с Monobank работает.\n\nОпераций за сутки: ${p.total}. Открытых заказов: ${p.open}. Засчитано сейчас: ${p.credited}.` +
        (p.lines ? `\n\n<b>Последние поступления:</b>\n${p.lines}\n\nЕсли в поступлении нет кода PB… — бот не может понять, чей это перевод.` : '\n\nПоступлений за сутки нет.'),
      item: (p: { time: string; amount: string; text: string }) => `• ${p.time} — ${p.amount} — ${p.text}`,
      again: '🔄 Проверить ещё раз',
    },
    admins: {
      title: '<b>👮 Админы</b>',
      owner: 'владелец',
      notStarted: '(ещё не открывал бота)',
      hint: 'Владельцы — из ADMIN_IDS в настройках на сервере (.env), их убрать можно только там. Остальных можно добавлять и убирать здесь.',
      add: '➕ Добавить админа',
      remove: (name: string) => `➖ Убрать: ${name}`,
      ask: 'Пришли @ник или числовой ID нового админа (ID можно узнать у бота @userinfobot). По @нику найду только того, кто уже открывал бота.',
      notFound: 'Не нашёл такого пользователя. Пусть он откроет бота и нажмёт /start, или пришли его числовой ID.',
      added: (id: number) => `✅ Админ добавлен (<code>${id}</code>). Пусть откроет бота и нажмёт /start — появится «🛠 Админ-панель».`,
      removeConfirm: 'Убрать этого админа? Он сразу потеряет доступ к админ-панели.',
      removed: '➖ Админ убран.',
      ownerOnly: 'Управлять админами может только владелец.',
      back: '👮 К списку админов',
    },
    finalSpotSoldCard: (p: { who: string; amount: string }) => `🎟 Куплено место в финале за ${p.amount} (банка): ${p.who}. Работа появится в финале автоматически.`,
    finalSpotPayBack: (p: { who: string; amount: string; code: string }) =>
      `↩️ <b>Верни деньги вручную:</b> ${p.amount} — ${p.who} (заказ <code>${p.code}</code>). Место в финале за банку не использовано или все места уже заняты.`,
    finalSpotSold: (p: { who: string; price: number }) => `🎟 Куплено место в финале за ${p.price} ⭐: ${p.who}. Работа появится в финале автоматически.`,
    finalSpotRefundFailed: (paymentId: number) => `⚠️ Не удалось вернуть звёзды за место в финале (платёж #${paymentId}). Верни вручную в разделе «Платежи».`,
    announcementReady: '📢 Пост для канала — перешли сообщение ниже без автора:',
    progress: (p: { finished: number; total: number; ready: number }) =>
      `завершено ${p.finished}/${p.total}` + (p.ready > 0 ? `, ждут публикации: ${p.ready}` : ''),
    settingsTitle: (p: { moderation: boolean; subscribersOnly: boolean; maxPerBattle: number; autoPublish: boolean }) =>
      '<b>⚙️ Настройки</b>\n\n' +
      `🛡 Модерация работ: ${p.moderation ? 'вкл' : 'выкл'}\n` +
      `📢 Голосуют только подписчики канала: ${p.subscribersOnly ? 'да' : 'нет'}\n` +
      `📸 Работ от участника в батле: ${p.maxPerBattle || 'без лимита'}\n` +
      `📤 Публикация в канал: ${p.autoPublish ? '<b>бот публикует сам</b>' : 'через тебя (бот присылает посты, ты пересылаешь)'}`,
    settingsButtons: {
      moderation: '🛡 Модерация',
      subscribersOnly: '📢 Только подписчики',
      maxPerBattle: '📸 Лимит работ',
      publishAuto: '📤 Пусть бот публикует сам',
      publishManual: '✋ Публиковать через меня',
    },
    chooseLimit: 'Сколько работ может отправить один участник в батл? (0 — без лимита)',
    settingsSaved: '✅ Настройки сохранены.',
    broadcastAsk:
      '📢 Отправь сообщение для рассылки всем пользователям (текст, фото, видео — любое сообщение).\n' +
      'Перед отправкой я покажу предпросмотр.',
    broadcastPreview: '👆 Так будет выглядеть объявление. Отправить всем пользователям?',
    broadcastSend: '📢 Отправить',
    broadcastStarted: (recipients: number) => `📢 Рассылка запущена. Получателей: ${recipients}. Отчёт придёт по завершении.`,
    broadcastDone: (p: { sent: number; failed: number }) => `📢 Рассылка завершена.\n✅ Доставлено: ${p.sent}\n⚠️ Не доставлено: ${p.failed}` + (p.failed > 0 ? '\n\nНе доставлено тем, кто голосовал в канале, но ни разу не открывал бота, или заблокировал его. Telegram не даёт ботам писать первыми. В следующих рассылках они не будут учитываться, пока сами не напишут боту.' : ''),
    battlesTitle: '<b>⚔️ Батлы</b>',
    battlesEmpty: 'Батлов пока не было.',
    battleInfo: (p: { title: string; status: string; start: string; roundMinutes: number; finalMinutes: number; tiebreakMinutes: number; entries: number; round: number; progress: string | null }) =>
      `<b>${p.title}</b> — ${p.status}\n` +
      `Старт: ${p.start} · Голосование в паре: ${p.roundMinutes} мин · Финал: ${p.finalMinutes} мин · Переголосование: ${p.tiebreakMinutes} мин\n` +
      `Работ: ${p.entries}` +
      (p.round > 0 ? ` · Раунд ${p.round}${p.progress ? ` (${p.progress})` : ''}` : ''),
    battleCreate: '➕ Запланировать батл',
    extendButton: (m: number) => `⏳ +${m % 60 === 0 ? `${m / 60} ч` : `${m} мин`}`,
    startTimeButton: '🕐 Указать время старта',
    startTimeAsk: (p: { current: string; example: string }) =>
      `<b>🕐 Новое время старта</b>\n\nСейчас батл стартует: <b>${p.current}</b>.\nНапиши новое время, например <code>15:00</code> или <code>${p.example}</code>. До старта бот продолжит принимать фото.`,
    startMoved: (start: string) => `✅ Старт перенесён на <b>${start}</b> — приём фото продлён. Пост для канала пришёл выше, перешли его.`,
    finishNowButton: '🏁 Завершить раунд сейчас',
    finishNowConfirm: (round: number) =>
      `<b>🏁 Завершить раунд ${round} сейчас?</b>\n\nВсе пары раунда закроются по голосам, которые есть прямо сейчас (при ничьей проходит работа, присланная раньше, без переголосования). ` +
      'Если это финал — батл сразу закончится и выйдет пост победителя. Если нет — начнётся следующий раунд.',
    finishNowDoneBattle: '🏆 Батл завершён — победитель определён, пост победителя готов.',
    finishNowDoneRound: '✅ Раунд завершён, начинается следующий.',
    bothAdvanceButton: '🤝 Обе работы проходят дальше',
    bothAdvanceConfirm:
      '<b>🤝 Пропустить обе работы в следующий раунд?</b>\n\nПара закроется сейчас, обе работы пройдут дальше, а их авторам придёт сообщение. В финале так сделать нельзя.',
    bothAdvanceDone: '✅ Готово: обе работы проходят в следующий раунд.',
    bothAdvanceNotPossible: 'Так нельзя: пара уже закрыта, это финал или в паре не две работы.',
    reopenButton: (n: number) => `↩️ Открыть пару ${n} заново`,
    reopenConfirm: (n: number) =>
      `<b>↩️ Открыть пару ${n} заново?</b>\n\nПара снова станет голосованием (например, если «обе проходят» нажали не на той паре). Голоса сохранятся, старый пост удалится, бот подготовит новый.`,
    reopenDone: (auto = false): string =>
      auto ? '✅ Пара открыта — бот сам выложит её в канал с кнопками.' : '✅ Пара открыта. Новый пост придёт сюда — перешли его в канал без автора, кнопки появятся.',
    challengeResult: (p: { passed: boolean; votes: number; goal: number }) =>
      p.passed ? `🎯 Фото набрало ${p.votes}/${p.goal} голосов и проходит в финал.` : `🎯 Фото набрало ${p.votes}/${p.goal} голосов — не прошло.`,
    challengeButton: '🎯 Фото на N голосов',
    byeGoalResult: (p: { passed: boolean; votes: number; goal: number; round: number }) =>
      p.passed
        ? `🎯 Раунд ${p.round}: работа без пары набрала ${p.votes}/${p.goal} голосов и проходит дальше.`
        : `🎯 Раунд ${p.round}: работа без пары набрала ${p.votes}/${p.goal} голосов — выбывает.`,
    byeGoalButton: (n: number) => (n > 0 ? `🎯 Без пары: набрать ${n} голосов` : '🎯 Без пары: проходит сама'),
    byeGoalSaved: (n: number) =>
      n > 0
        ? `Работа, которой не хватило пары, получит свой пост и пройдёт дальше, только если наберёт ${n} голосов (бесплатные и платные) до конца раунда.`
        : 'Работа без пары снова проходит дальше автоматически.',
    challengeChooseGoal: '<b>🎯 Фото на прохождение</b>\n\nСколько голосов нужно набрать, чтобы пройти в финал?',
    challengeAskPhoto: (goal: number) =>
      `Пришли фото или видео. Оно выйдет отдельным постом: «Проходишь дальше, если набираешь ${goal} голосов» с кнопками голосования и «⭐ +1 голос».\n\nЧтобы бот знал автора (ему придёт результат), напиши в подписи к фото его @ник. Без подписи автором будешь ты.`,
    challengeCreated: (p: { goal: number; auto: boolean }) =>
      `✅ Готово: фото на ${p.goal} голосов создано. ` + (p.auto ? 'Бот сам выложит его в канал.' : 'Пост придёт сюда — перешли его в канал без автора, кнопки появятся.'),
    challengeNeedMedia: 'Нужно фото или видео. Пришли ещё раз.',
    replaceFinalButton: '🔁 Заменить работу в финале',
    replaceFinalWhich: '<b>🔁 Заменить работу в финале</b>\n\nКакую работу убрать из финала?',
    replaceFinalEntry: (side: number, votes: number) => `Работа ${side} · ${votes}`,
    replaceFinalWith: (side: number) => `Что поставить вместо работы ${side}? 🎯 — фото на N голосов (в скобках набранные голоса), 🎟 — купленное/выданное место.`,
    replaceFinalCandidate: (label: string, votes: number) => `${label} фото${votes > 0 ? ` (${votes} голосов)` : ''}`,
    replaceFinalNone: 'Нечем заменить: нет фото на N голосов и купленных мест с фото.',
    replaceFinalDone: (auto = false): string =>
      '✅ Работа заменена. Новая работа начинает с 0 голосов, у остальных голоса сохранены. ' +
      (auto ? 'Бот сам выложит новый пост финала.' : 'Старый пост финала удалён — новый придёт сюда, перешли его в канал без автора.'),
    votesButton: '🗳 Изменить голоса',
    voters: {
      button: '👥 Кто голосует',
      choose: 'Выбери пару — покажу, кто за кого голосует (видно только админам):',
      challengeLabel: (n: number) => `📸 Челлендж ${n}`,
      title: (p: { round: number; duel: number; stage: number }) =>
        `<b>👥 ${p.round === 0 ? `Челлендж ${p.duel}` : `Раунд ${p.round}, пара ${p.duel}`}${p.stage > 0 ? ' (переголосование)' : ''}</b>`,
      entry: (p: { n: number; votes: number }) => `<b>Работа ${p.n} — ${p.votes} голосов</b>`,
      paid: (list: string) => `💰 Донатили (голосов):\n${list}`,
      noPaid: '💰 Донатов нет',
      free: (p: { count: number; names: string }) => `🆓 Бесплатно (${p.count}): ${p.names}`,
      noFree: '🆓 Бесплатных голосов нет',
      more: (n: number) => ` и ещё ${n}`,
      hint: 'Голоса, добавленные вручную, здесь не видны — только в счётчике.',
      refresh: '🔄 Обновить',
    },
    endReminderButton: (n: number, early: number) =>
      n > 0 ? `⏰ Напоминание участникам: за ${early > n ? `${early} и ` : ''}${n} мин` : '⏰ Напоминание участникам: выкл',
    endReminderSaved: (n: number, early: number) =>
      n > 0
        ? `За ${early > n ? `${early} и ` : ''}${n} мин до конца пары бот напишет каждому участнику, отстаёт он или лидирует, с кнопками «Докупить голоса» и «Открыть пару».`
        : 'Напоминания участникам выключены.',
    boostVotesButton: (n: number) => (n > 0 ? `🚀 Голоса за буст канала: ${n}` : '🚀 Голоса за буст канала: выкл'),
    overtimeButton: (n: number) => (n > 0 ? `⏱ Овертайм: ${n} мин` : '⏱ Овертайм: выкл'),
    overtimeSaved: (n: number) =>
      n > 0
        ? `Овертайм ${n} мин: платный голос в последние ${n} мин переносит конец пары на ${n} мин от этого момента. В обычной паре — до 3 раз, финал идёт, пока ${n} мин подряд никто не платит (но не дольше 30 мин сверх плана).`
        : 'Овертайм выключен: пары закрываются точно по времени.',
    boostVotesSaved: (n: number) =>
      n > 0
        ? `За каждый буст канала участник получит ${n} голосов на баланс (кнопка в «👥 Позвать друзей»). Каждый буст засчитывается один раз. Бот должен быть админом канала.`
        : 'Голоса за бусты выключены.',
    votesChoosePair: '<b>🗳 Изменить голоса</b>\n\nВыбери пару текущего раунда:',
    votesNoPairs: 'Сейчас нет открытых пар.',
    votesPair: (n: number) => `Пара ${n}`,
    votesScreen: (p: { duel: number; lines: string }) =>
      `<b>🗳 Пара ${p.duel} — голоса</b>\n\n${p.lines}\n\nДобавь или сними голоса кнопками ниже (например, если оплата пришла мимо бота). Кнопки в канале обновятся сами.`,
    votesLine: (side: number, votes: number) => `Работа ${side}: <b>${votes}</b>`,
    votesCustom: (side: number) => `✏️ Работа ${side}: своё число`,
    votesAsk: (side: number) => `Сколько голосов изменить у работы ${side}? Пришли число: <code>20</code> — добавить, <code>-3</code> — снять.`,
    votesInvalid: 'Нужно целое число, например 20 или -3.',
    votesSaved: '✅ Голоса изменены',
    roundEndButton: '⏰ Изменить конец раунда',
    roundEndAsk: (p: { round: number; current: string | null; example: string }) =>
      `<b>⏰ Конец раунда ${p.round}</b>\n\n` +
      (p.current ? `Сейчас раунд заканчивается: <b>${p.current}</b>.\n\n` : '') +
      'Напиши, во сколько закончить голосование, например <code>16:00</code> или <code>' + p.example + '</code>. ' +
      'Все пары этого раунда — и уже опубликованные, и те, что ты перешлёшь позже, — закончатся в это время. Сразу после этого начнётся следующий раунд.',
    roundEndSet: (p: { round: number; end: string; changed: number }) =>
      `✅ Раунд ${p.round} закончится <b>${p.end}</b>.` + (p.changed > 0 ? ` Время изменено у пар в канале: ${p.changed}.` : ''),
    republishButton: (n: number) => `🔁 Пара ${n} заново`,
    republishConfirm: (n: number) =>
      `<b>🔁 Перевыложить пару ${n}?</b>\n\nБот удалит из канала её пост и кнопки и заново пришлёт тебе готовый пост. ` +
      'Перешли его в канал без автора — появятся новые кнопки. Уже отданные голоса сохранятся, время голосования начнётся заново.',
    republishDone: (auto = false): string => (auto ? '✅ Готово. Бот сам заново выложит пару в канал.' : '✅ Готово. Пост пары сейчас придёт сюда — перешли его в канал без автора.'),
    battleCancel: '❌ Отменить батл',
    battleCancelConfirm: (title: string) => `Отменить батл «${title}»? Все работы снимаются, открытые пары закрываются.`,
    battleAskStart: (p: { timeZone: string; example: string }) =>
      `Когда старт? До этого времени бот собирает работы, затем публикует пары.\n\n` +
      `Формат: <code>14:00</code> (сегодня/завтра) или <code>${p.example}</code>.\nЧасовой пояс: ${p.timeZone}.`,
    battleStartInvalid: 'Не понял время или оно уже прошло. Пример: <code>14:00</code> или <code>06.11 14:00</code>',
    battleAskRound: 'Сколько длится голосование в каждой паре?',
    battleAskFinal: 'А сколько длится голосование в финале?',
    battleAskFinalSize: 'Сколько работ будет в финале? Финал — один пост со всеми финалистами и кнопками «Поддержать 1 … 6».',
    finalSizeOption: (n: number) => `${n} ${n >= 5 ? 'работ' : 'работы'}`,
    finalSizeButton: (n: number) => `🏁 Финал: ${n} ${n >= 5 ? 'работ' : 'работы'} (нажми, чтобы сменить)`,
    finalSizeSet: (n: number) => `В финале будет до ${n} работ.`,
    finalSizeVoting: 'В этом раунде уже голосуют — пересобрать его в финал нельзя. Новый размер финала можно выбрать до начала голосования.',
    finalRebuilt: (n: number, auto = false) =>
      `🏁 Раунд пересобран: теперь это финал из ${n} работ одним постом. ` + (auto ? 'Бот сам выложит пост финала.' : 'Старые посты пар этого раунда не пересылай — сейчас придёт новый пост финала.'),
    finalSizeLocked: 'Финал уже начался — размер финала менять нельзя.',
    battleFinalSame: 'Как в раундах',
    battleCreated: (p: { title: string; start: string }) => `⚔️ Батл «${p.title}» запланирован на ${p.start} и анонсирован в канале.`,
    battleCancelled: (title: string) => `❌ Батл «${title}» отменён.`,
    minutes: (m: number) => (m % 60 === 0 ? `${m / 60} ч` : `${m} мин`),
    designMenu:
      '<b>🎨 Оформление постов</b>\n\n' +
      'Выбери, какой пост оформить. Пришли боту сообщение, оформленное как пост (жирный, курсив, ссылки, премиум-эмодзи), — бот будет подставлять в него значения сам.\n\n' +
      'Все посты приходят тебе в личку, ты пересылаешь их в канал — премиум-эмодзи сохраняются (нужен Telegram Premium у владельца бота). ' +
      'Исключение — подпись над кнопками: её публикует сам бот, там премиум-эмодзи заменятся обычными.',
    templateNames: {
      duel: '⚔️ Пост пары',
      announce: '📢 Анонс батла',
      round: '🔁 Анонс раунда',
      winner: '🏆 Пост победителя',
      buttons: '🗳 Подпись над кнопками',
      bye: '➡️ Проходит без голосования',
    },
    designType: (p: { name: string; custom: boolean; placeholders: string }) =>
      `<b>${p.name}</b>\n\n` +
      (p.custom ? 'Сейчас — <b>твоё оформление</b>.' : 'Сейчас — стандартный текст.') +
      ' Пример ниже.\n\n' +
      `Подстановки: ${p.placeholders}\n\n` +
      '<code>{stage}</code> — «Раунд 1 · Пара 3», «Полуфинал · Пара 2», «Финал», при ничьей с «⚡ Переголосование!». ' +
      '<code>{roundName}</code> — «Раунд 1» / «Полуфинал» / «Финал». <code>{end}</code> — до скольки идёт голосование, например «16:00».',
    designRoundsHint:
      '👇 Можно оформить каждый раунд по-своему: выбери Раунд 1–4 или Финал (на 2–8 работ). Где ничего не загружено, берётся общее оформление (кнопка «Загрузить своё»).',
    premiumEmoji: {
      on: '⭐ Премиум-эмодзи от бота: работают ✅ (проверить снова)',
      off: '⭐ Проверить премиум-эмодзи в канале',
      testText: 'проверка премиум-эмодзи (сообщение сейчас удалится)',
      noSample: 'Сначала загрузи хотя бы один макет с премиум-эмодзи («🎨 Оформление» → любой пост), чтобы было чем проверить.',
      works:
        '✅ <b>Премиум-эмодзи работают!</b> Telegram разрешил боту публиковать их в канале.\n\n' +
        'Теперь бот оставляет твои эмодзи и в надписи над кнопками, и в постах, которые публикует сам. Можно включать автопубликацию.',
      replaced: 'Telegram заменил премиум-эмодзи обычными',
      notWorking: (reason: string) =>
        `❌ <b>Пока не работают.</b> Причина: <code>${reason}</code>\n\n` +
        'Нужен коллекционный юзернейм с Fragment, привязанный к этому боту. Если ты его уже привязал — подожди пару минут и проверь ещё раз.',
    },
    buttonsOnPostOn: '📌 Кнопки прямо под постом ✅ (нажми, чтобы сменить)',
    buttonsOnPostOff: '📌 Кнопки отдельным сообщением с надписью (нажми, чтобы сменить)',
    buttonsOnPostOnHint: 'Теперь кнопки будут прямо под постом пары, без надписи над ними. Для пар с видео (альбом) Telegram так не умеет — там останется сообщение без текста.',
    buttonsOnPostOffHint: 'Теперь кнопки будут отдельным сообщением с надписью «Надпись над кнопками». Премиум-эмодзи в ней бот использовать не может — тогда надпись будет пустой.',
    stageNames: { r1: 'Раунд 1', r2: 'Раунд 2', r3: 'Раунд 3', r4: 'Раунд 4', final: 'Финал', final3: 'Финал (3 работы)', final4: 'Финал (4 работы)', final5: 'Финал (5 работ)', final6: 'Финал (6 работ)', final7: 'Финал (7 работ)', final8: 'Финал (8 работ)' },
    designVariant: (p: { name: string; stage: string; custom: boolean; placeholders: string }) =>
      `<b>${p.name} · ${p.stage}</b>\n\n` +
      (p.custom ? 'Сейчас — <b>отдельное оформление</b> для этого этапа.' : 'Отдельного оформления нет — берётся общее.') +
      ' Пример ниже.\n\n' +
      `Подстановки: ${p.placeholders}`,
    designUpload: '✏️ Загрузить своё',
    designReset: '↩️ Стандартное оформление',
    designAsk: (placeholders: string) => `Пришли одним сообщением текст поста с нужным оформлением и эмодзи. Подстановки: ${placeholders}`,
    designNeedsText: 'Нужно текстовое сообщение (без фото). Попробуй ещё раз.',
    designSaved: '✅ Оформление сохранено. Так будет выглядеть пост:',
    designResetDone: '↩️ Вернул стандартное оформление.',
    textTooLong: (max: number) => `Слишком длинный текст. Максимум ${max} символов.`,
    paymentsTitle: (p: { enabled: boolean; card: boolean; paid: number; stars: number; card24: string; cardTotal: string; votesSold: number; paid24h: number }) =>
      '<b>💰 Платежи и голоса</b>\n\n' +
      `Продажа голосов: ${p.enabled ? '✅ включена' : '⛔ выключена'}\n` +
      `Оплата картой: ${p.card ? '✅ подключена' : '— не подключена (нет PAYMENT_PROVIDER_TOKEN)'}\n\n` +
      `Оплат всего: ${p.paid} (за сутки: ${p.paid24h})\n` +
      `⭐ Получено звёзд: ${p.stars}\n` +
      `💳 Получено картой: ${p.cardTotal} (за сутки: ${p.card24})\n` +
      `🔥 Продано голосов: ${p.votesSold}\n\n` +
      'Пакеты (нажми, чтобы изменить цену):',
    paymentsToggleOn: '✅ Включить продажу голосов',
    paymentsToggleOff: '⛔ Выключить продажу голосов',
    packageRow: (p: { votes: number; stars: number; card: string; active: boolean; bonus: number; starsOn: boolean }) =>
      `${p.active ? '' : '🚫 '}${p.votes} гол. · ${p.starsOn ? `${p.stars}⭐` : 'без ⭐'} · ${p.card}${p.bonus ? ` (+${p.bonus}🎁)` : ''}`,
    packageCard: (p: { votes: number; stars: number; card: string; active: boolean; bonus: number; starsOn: boolean }) =>
      `<b>Пакет: ${p.votes} голосов</b>\nЦена: ${p.starsOn ? `${p.stars} ⭐` : 'звёздами не продаётся'} / ${p.card}\n` +
      `Бонус за оплату на банку: ${p.bonus ? `+${p.bonus} голосов (итого ${p.votes + p.bonus})` : 'нет'}\nСтатус: ${p.active ? 'продаётся' : 'скрыт'}`,
    packageBonusButton: (n: number) => `🎁 Бонус за банку: +${n}`,
    packageStarsOff: '⭐ Не продавать за звёзды',
    packageStarsOn: '⭐ Продавать и за звёзды',
    askPackageBonus: (votes: number) => `Сколько бонусных голосов давать за пакет «${votes} голосов» при оплате на банку? Например <code>10</code> (0 — без бонуса).`,
    packageBonusInvalid: 'Нужно целое число от 0, например 10.',
    packageEditPrice: '✏️ Изменить цену',
    packageHide: '🚫 Скрыть пакет',
    packageShow: '✅ Показывать пакет',
    askPackagePrice: (p: { votes: number; currency: string }) =>
      `Введи новую цену пакета «${p.votes} голосов»: звёзды и сумму в ${p.currency} через пробел, например <code>90 89</code>`,
    packagePriceInvalid: 'Формат: два числа через пробел — звёзды и сумма картой, например <code>20 20</code>. Сумма картой — от 10 (меньше Monobank не принимает).',
    packageSaved: '✅ Пакет обновлён.',
    paymentsList: '🧾 Последние оплаты',
    paidTo: (d: { round: number; duel: number; side: number }) => (d.round === 0 ? ` → в фото на N голосов` : ` → в раунд ${d.round}, пара ${d.duel}, работа ${d.side}`),
    paidToBalance: ' → на баланс покупателя (пара уже была закрыта или голоса покупали без пары)',
    findUserButton: '🔍 Найти пользователя (ник, ID, имя)',
    askUserFind: 'Пришли @ник, ссылку t.me/…, ID или имя — открою карточку (баланс, оплаты, работы).',
    userNotFoundHint:
      'Никого не нашёл. Можно искать по @нику, ссылке t.me/…, числовому ID или по имени (например, <code>Женя</code>). Человек должен хотя бы раз открыть бота или проголосовать в канале.',
    usersFound: (n: number) => `Нашёл ${n} — выбери нужного:`,
    userPayments: '💳 Оплаты и баланс',
    userPaymentsTitle: (p: { name: string; balance: number }) => `<b>💳 ${p.name}</b>\nНа балансе сейчас: <b>${p.balance}</b> голосов`,
    userPaymentsTotals: (p: { stars: number; money: string }) => `Оплачено всего: <b>${p.stars} ⭐</b> и <b>${p.money}</b> (последние 15 оплат)`,
    paidForFinalSpot: ' → место в финале',
    balanceSpentTitle: '<b>Потрачено с баланса:</b>',
    balanceSpentRow: (p: { amount: number; date: string; round: number; duel: number; side: number }) =>
      `• ${p.date} — ${p.amount} гол. → ` + (p.round === 0 ? 'фото на N голосов' : `раунд ${p.round}, пара ${p.duel}, работа ${p.side}`),
    paymentsListTitle: '<b>🧾 Последние оплаты</b>',
    paymentsEmpty: 'Оплат пока нет.',
    paymentRow: (p: { id: number; user: string; votes: number; amount: string; status: string; date: string }) =>
      `#${p.id} · ${p.date} · ${p.user} · ${p.votes} гол. · ${p.amount} · ${p.status}`,
    refund: (id: number) => `↩️ Вернуть звёзды по оплате #${id}`,
    refundConfirm: (p: { id: number; amount: string; user: string }) =>
      `Вернуть оплату #${p.id} (${p.amount}) пользователю ${p.user}? Голоса, ещё не учтённые в завершённых парах, будут списаны.`,
    refundDone: (p: { id: number; reclaimed: number }) => `↩️ Оплата #${p.id} возвращена. Списано голосов: ${p.reclaimed}.`,
    refundOnlyStars: 'Автоматический возврат доступен только для оплат звёздами. Оплату картой возвращайте в кабинете платёжного провайдера.',
    paymentStatus: { PENDING: '⏳ ожидает', CLAIMED: '🔎 на проверке', PAID: '✅ оплачено', REFUNDED: '↩️ возврат', CANCELLED: '❌ отменено' },
    transferStatus: (p: { enabled: boolean; details: string | null; bank: 'off' | 'no-account' | 'on' }) =>
      '\n\n<b>💳 Перевод на карту</b>: ' +
      (p.enabled ? '✅ включён' : '⛔ выключен') +
      `\nРеквизиты: ${p.details ?? '— не заданы'}` +
      `\nПроверка оплат: ${p.bank === 'on' ? '🤖 автоматически (Monobank)' : p.bank === 'no-account' ? '⚠️ Monobank подключён, но не выбран счёт' : '👤 вручную админом'}`,
    transferToggleOn: '💳 Включить перевод на карту',
    transferToggleOff: '💳 Выключить перевод на карту',
    transferDetailsButton: '✏️ Реквизиты для перевода',
    monobankButton: '🏦 Счёт Monobank',
    transfersButton: '🔎 Заявки на перевод',
    askTransferDetails: 'Пришли реквизиты, которые увидит покупатель: номер карты или ссылку на банку Monobank (можно с пояснением, до 200 символов).',
    transferDetailsSaved: '✅ Реквизиты сохранены.',
    monobankNoToken:
      '<b>🏦 Автоматическая проверка Monobank</b>\n\n' +
      '1. Открой <b>api.monobank.ua</b> и отсканируй QR-код в приложении Monobank.\n' +
      '2. Скопируй личный токен (он даёт только просмотр выписки).\n' +
      '3. На сервере впиши <code>MONOBANK_TOKEN</code> с этим токеном в файл настроек бота (.env) и перезапусти бота.\n' +
      '4. Вернись сюда и выбери счёт или банку, куда приходят оплаты.\n\n' +
      'Без этого переводы подтверждаются вручную.',
    monobankChoose: 'Выбери счёт или банку, куда покупатели переводят деньги. Бот будет проверять её выписку каждую минуту:',
    monobankSaved: (label: string) => `✅ Бот проверяет оплаты на: ${label}`,
    monobankError: '⚠️ Не удалось получить счета Monobank (токен неверный или лимит запросов — попробуй через минуту).',
    transfersTitle: '<b>🔎 Заявки на перевод</b>',
    transfersEmpty: 'Открытых заявок нет.',
    transferRow: (p: { id: number; code: string; amount: string; votes: number; buyer: string; status: string; created: string; claimed: string | null }) =>
      `#${p.id} · <code>${p.code}</code> · ${p.amount} · ${p.votes} гол. · ${p.buyer} · ${p.status}\n` +
      `   🕐 заявка: ${p.created} · ${p.claimed ? `✅ «Я оплатил»: ${p.claimed}` : '«Я оплатил» не нажимал'}`,
    transferExpiredStatus: '⌛ время вышло — можно подтвердить',
    transferAutoConfirmed: (code: string) => `✅ Оплата ${code} подтверждена автоматически по выписке Monobank — нажимать ничего не нужно.`,
    transferFakeClaim: (p: { code: string; buyer: string; amount: string }) =>
      `🚫 ${p.buyer} нажал «Я оплатил» (заказ ${p.code}, ${p.amount}), но за 10 мин перевода в банке нет — заказ отменён сам, пара его больше не ждёт. Ничего делать не нужно.`,
    transferReview: (p: { id: number; code: string; amount: string; votes: number; buyer: string; spot?: boolean; bank?: 'not_found' | 'error' | null }) =>
      (p.bank === 'not_found'
        ? '⚠️ <b>Бот 10 минут проверял банку — этого перевода там нет.</b> Скорее всего, денег не было. Подтверждай, только если сам видишь перевод в банке.\n\n'
        : p.bank === 'error'
          ? '⚠️ <b>Бот не смог проверить банку</b> (Monobank не ответил). Проверь перевод в приложении банка сам.\n\n'
          : '') +
      `🔎 <b>Проверь перевод</b> #${p.id}\nКод: <code>${p.code}</code>\nСумма: ${p.amount}\n${p.spot ? '🎟 Место в финале' : `Голосов: ${p.votes}`}\nПокупатель: ${p.buyer}\n\nДеньги пришли? ✅ — ${p.spot ? 'дать место' : 'начислить голоса'}, ❌ — отклонить.`,
    transferApproved: (id: number) => `✅ Перевод #${id} подтверждён, голоса начислены.`,
    transferDeclined: (id: number) => `❌ Перевод #${id} отклонён.`,
    presets: {
      button: '📂 Шаблоны батла (300⭐ / 150⭐ …)',
      title:
        '<b>📂 Шаблоны батла</b>\n\n' +
        'Шаблон запоминает приз, продажу голосов и мест в финале и оформление постов. Настрой всё один раз (например, для батла на 300⭐), сохрани как шаблон — ' +
        'и перед следующим батлом просто нажми на нужный шаблон.',
      empty: '\n\nШаблонов пока нет.',
      saveButton: '💾 Сохранить текущие настройки как шаблон',
      askName: 'Как назвать шаблон? Например: <code>Батл 300⭐</code> или <code>Батл 150⭐ без доп. голосов</code>.',
      invalidName: 'Название — от 1 до 40 символов. Пришли ещё раз.',
      tooMany: 'Шаблонов уже 10 — удали ненужный, чтобы сохранить новый.',
      saved: (name: string) => `💾 Шаблон «${name}» сохранён.`,
      screen: (p: { name: string; prize: string; paid: boolean; spots: boolean; designs: number }) =>
        `<b>📂 ${p.name}</b>\n\n` +
        `💰 Приз: ${p.prize}\n` +
        `⭐ Продажа голосов: ${p.paid ? 'вкл' : 'выкл'}\n` +
        `🎟 Места в финале: ${p.spots ? 'продаются' : 'не продаются'}\n` +
        `🎨 Своих оформлений: ${p.designs}`,
      prizeOff: 'не показывается',
      prizeFixed: (stars: number) => `${stars}⭐`,
      prizeLadder: (p: { base: number; min: number; reduced: number }) => `${p.base}⭐ (меньше ${p.min} платных голосов — ${p.reduced}⭐)`,
      applyButton: '✅ Применить к батлу',
      overwriteButton: '♻️ Записать сюда текущие настройки',
      deleteButton: '🗑 Удалить шаблон',
      applied: (name: string) => `✅ Применён шаблон «${name}». Приз, продажа голосов и оформление постов — как в шаблоне.`,
      deleted: '🗑 Шаблон удалён.',
    },
    prize: {
      button: '💰 Призовой фонд',
      screen: (p: { enabled: boolean; base: number; threshold: number; perVote: string; current: string | null; extra?: string; steps?: boolean }) =>
        `<b>💰 Растущий призовой фонд</b>\n\n` +
        `${p.enabled ? '✅ Включён' : '⛔ Выключен'}\n` +
        `Приз: <b>${p.base}⭐</b>.` + (p.steps ? '' : ` После <b>${p.threshold}</b> платных голосов за батл каждый платный голос добавляет <b>+${p.perVote}⭐</b>.`) + ` Без потолка.${p.extra ?? ''}\n\n` +
        'Считаются только платные голоса (звёзды и банка) во всех парах батла. Бесплатные, бонусные за друзей и добавленные вручную — не считаются. ' +
        'Под кнопками каждой пары строка «💰 Приз …» обновляется раз в 2–3 минуты.' +
        (p.current ? `\n\n${p.current}` : ''),
      current: (p: { battle: string; paid: number; stars: number; left: number; full?: number; next?: number }) =>
        `Сейчас «${p.battle}»: платных голосов — <b>${p.paid}</b>, приз — <b>${p.stars}⭐</b>` +
        (p.full !== undefined ? ` (до приза ${p.full}⭐ ещё ${p.left})` : p.next !== undefined ? ` (до приза ${p.next}⭐ ещё ${p.left})` : p.left > 0 ? ` (до роста ещё ${p.left})` : ' — растёт!'),
      enable: '✅ Включить',
      disable: '⛔ Выключить',
      baseButton: (n: number) => `⭐ Приз: ${n}`,
      thresholdButton: (n: number) => `🎯 Порог: ${n} голосов`,
      rateButton: (v: string) => `➕ За голос: ${v}⭐`,
      minVotesButton: (n: number) => (n > 0 ? `📉 Меньше ${n} голосов → приз меньше` : '📉 Уменьшение приза: выкл'),
      reducedButton: (n: number) => `📉 Уменьшенный приз: ${n}⭐`,
      askMinVotes: 'Если за батл наберётся меньше скольки платных голосов, приз будет уменьшенным? Например <code>300</code>. <code>0</code> — выключить.',
      askReduced: 'Какой приз, если платных голосов мало? Например <code>150</code>.',
      stepButton: (p: { votes: number; stars: number }) => (p.votes > 0 ? `🪜 Ступеньки: +${p.stars}⭐ за каждые ${p.votes} голосов` : '🪜 Ступеньки: выкл (рост за каждый голос)'),
      stepStarsButton: (n: number) => `🪜 Шаг приза: +${n}⭐`,
      askStepVotes: 'Через сколько платных голосов приз поднимается на ступеньку? Например <code>200</code>. <code>0</code> — выключить ступеньки (тогда рост за каждый голос).',
      askStepStars: 'На сколько звёзд растёт приз за ступеньку? Например <code>50</code>.',
      stepRule: (p: { threshold: number; votes: number; stars: number }) => `\n🪜 После <b>${p.threshold}</b> голосов каждые <b>${p.votes}</b> платных голосов — <b>+${p.stars}⭐</b> к призу.`,
      minRule: (p: { minVotes: number; reduced: number }) => `\n📉 Меньше <b>${p.minVotes}</b> платных голосов за батл — приз <b>${p.reduced}⭐</b>.`,
      askBase: 'Пришли начальный приз в звёздах, например <code>300</code>.',
      askThreshold: 'После скольких платных голосов приз начинает расти? Например <code>600</code>.',
      askRate: 'Сколько звёзд добавляет каждый голос сверх порога? Например <code>0,5</code> или <code>1</code>.',
      invalid: 'Нужно число, например 300 (для «за голос» — 0,5).',
      saved: '✅ Сохранено.',
      toPay: (p: { battle: string; who: string; stars: number; paid: number }) =>
        `🏆 <b>Батл «${p.battle}» закончен.</b>\nПобедитель: ${p.who}\n💰 Приз к выплате: <b>${p.stars}⭐</b> (платных голосов за батл: ${p.paid}).`,
    },
  },
};

export type Locale = typeof ru;
