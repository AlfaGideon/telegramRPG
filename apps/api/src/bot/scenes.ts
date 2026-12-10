export interface SceneChoice {
  id: string;
  label: string;
  next: string;
  log: string;
  gold?: number;
  xp?: number;
  heal?: boolean;
  item?: { id: string; qty: number };
  flags?: Record<string, string>;
}

export interface Scene {
  id: string;
  title: string;
  text: string;
  choices: SceneChoice[];
}

/**
 * Маленький пролог. Каждый выбор пишет флаг и событие, поэтому ветки
 * детерминированы и видны в админке.
 */
export const SCENES: Record<string, Scene> = {
  awakening: {
    id: 'awakening',
    title: 'Пробуждение',
    text: [
      'Ты просыпаешься на холодном полу. Пахнет пылью, воском и чужой кровью.',
      '',
      'Над тобой — низкий потолок деревенского дома. За окном кто-то кричит, но звук будто пропускают через воду. На столе лежит письмо с королевской печатью. В углу кто-то тихо дышит.',
      '',
      'Ты не помнишь, как здесь оказался(ась). Но помнишь, что должен(на) успеть.',
    ].join('\n'),
    choices: [
      {
        id: 'look',
        label: 'Осмотреть дом',
        next: 'letter',
        log: 'осмотрел(а) дом и нашёл(ла) письмо',
        xp: 5,
        flags: { found_letter: 'true', prologue_step: 'letter' },
      },
      {
        id: 'call',
        label: 'Позвать того, кто дышит',
        next: 'voice',
        log: 'позвал(а) незнакомца из тени',
        xp: 5,
        flags: { heard_voice: 'true', prologue_step: 'voice' },
      },
      {
        id: 'leave',
        label: 'Выйти на улицу',
        next: 'square',
        log: 'вышел(ла) на площадь, не оглядываясь',
        xp: 5,
        flags: { saw_square: 'true', prologue_step: 'square' },
      },
    ],
  },

  letter: {
    id: 'letter',
    title: 'Королевская печать',
    text: [
      'Письмо запечатано багровым воском. На печати — корона, расколотая надвое.',
      '',
      'Внутри всего три строки, написанные знакомым почерком:',
      '',
      '«Если ты читаешь это — значит, я не успел. Не верь страже. Найди девочку с пустыми глазами. И не произноси её имя вслух».',
      '',
      'Внизу приписка: «Сожги письмо. Или сожги себя».',
    ].join('\n'),
    choices: [
      {
        id: 'read',
        label: 'Запомнить каждое слово',
        next: 'square',
        log: 'запомнил(а) письмо и спрятал(а) печать',
        xp: 10,
        flags: {
          knows_seal: 'true',
          prologue_step: 'square',
          letter_kept: 'true',
        },
      },
      {
        id: 'burn',
        label: 'Сжечь письмо',
        next: 'square',
        log: 'сжёг(ла) письмо, не дочитав',
        flags: { burned_letter: 'true', prologue_step: 'square' },
      },
    ],
  },

  voice: {
    id: 'voice',
    title: 'Тот, кто дышит в тени',
    text: [
      'В углу сидит человек в мокром плаще. Его лицо скрыто капюшоном, а на руках — свежие ожоги.',
      '',
      '— Ты всё-таки проснулся, — говорит он. — Слушай внимательно. Через час деревня сгорит. Не потому что война. Потому что кто-то очень хочет, чтобы ты не дошёл до столицы.',
      '',
      'Он протягивает тебе кинжал. Рукоять холодная, как чужая совесть.',
    ].join('\n'),
    choices: [
      {
        id: 'help',
        label: 'Взять кинжал и помочь',
        next: 'square',
        log: 'взял(а) кинжал незнакомца и обещал(а) помочь',
        xp: 15,
        gold: 10,
        item: { id: 'weapon/rusty_sword', qty: 1 },
        flags: {
          saved_stranger: 'true',
          prologue_step: 'square',
          has_knife: 'true',
        },
      },
      {
        id: 'hide',
        label: 'Отступить в тень',
        next: 'square',
        log: 'спрятал(ась) от незнакомца',
        xp: 5,
        flags: { hid_from_voice: 'true', prologue_step: 'square' },
      },
    ],
  },

  square: {
    id: 'square',
    title: 'Площадь Эльдории',
    text: [
      'Деревенская площадь встречает тебя пустотой. Только ветер гоняет по камням обугленные листья.',
      '',
      'Над воротами висит свежий труп в королевском плаще. Внизу кто-то нацарапал: «Она уже здесь».',
      '',
      'За воротами начинается тракт на столицу. Слева — храм с заколоченными окнами. Справа — кузница, из которой идёт дым.',
    ].join('\n'),
    choices: [
      {
        id: 'gate',
        label: 'Идти к воротам',
        next: 'gate',
        log: 'подошёл(ла) к воротам Эльдории',
        xp: 10,
        flags: { chapter: '1', prologue_step: 'gate' },
      },
      {
        id: 'temple',
        label: 'Заглянуть в храм',
        next: 'temple',
        log: 'заглянул(а) в заколоченный храм',
        xp: 5,
        heal: true,
        flags: { visited_temple: 'true' },
      },
      {
        id: 'rest',
        label: 'Перевести дыхание',
        next: 'square',
        log: 'перевёл(ла) дыхание на площади',
        heal: true,
        xp: 3,
      },
    ],
  },

  temple: {
    id: 'temple',
    title: 'Заколоченный храм',
    text: [
      'Внутри пахнет ладаном и мокрым камнем. Кто-то сорвал все иконы, но оставил одну — с выжженным лицом.',
      '',
      'На алтаре лежит маленькая деревянная фигурка девочки. Глаза у неё действительно пустые.',
      '',
      'Когда ты берёшь фигурку, где-то глубоко под полом начинает бить колокол.',
    ].join('\n'),
    choices: [
      {
        id: 'take',
        label: 'Забрать фигурку',
        next: 'square',
        log: 'забрал(а) фигурку девочки из храма',
        xp: 10,
        item: { id: 'trinket/old_coin', qty: 1 },
        flags: { has_doll: 'true', temple_bell: 'true' },
      },
      {
        id: 'leave',
        label: 'Оставить как было',
        next: 'square',
        log: 'оставил(а) фигурку на алтаре',
        xp: 5,
        flags: { left_doll: 'true' },
      },
    ],
  },

  gate: {
    id: 'gate',
    title: 'Глава 1. Ворота',
    text: [
      'Стражник у ворот не поднимает головы. Его доспех покрыт слоем пепла, а из-под шлема тянется тонкая струйка дыма.',
      '',
      '— Имя, — говорит он. Голосом, в котором слишком много чужих голосов.',
      '',
      'За его спиной тракт уходит в туман. Где-то там — столица, королева и ответы. Или новая смерть.',
    ].join('\n'),
    choices: [
      {
        id: 'truth',
        label: 'Назвать своё имя',
        next: 'chapter1',
        log: 'назвал(а) стражам своё имя',
        xp: 20,
        gold: 15,
        flags: { chapter: '1', gate_passed: 'true', scene: 'chapter1/road' },
      },
      {
        id: 'lie',
        label: 'Солгать',
        next: 'chapter1',
        log: 'солгал(а) стражам у ворот',
        xp: 15,
        flags: { chapter: '1', gate_passed: 'true', gate_lie: 'true', scene: 'chapter1/road' },
      },
    ],
  },

  chapter1: {
    id: 'chapter1',
    title: 'Глава 1. Дорога',
    text: [
      'Туман расступается. За воротами — тракт, уходящий в сердце королевства.',
      '',
      'Первая глава только начинается. Дальше будут развилки, бои, союзники и выборы, которые уже нельзя отменить.',
      '',
      'А пока — осмотрись. Мир ждёт.',
    ].join('\n'),
    choices: [
      {
        id: 'profile',
        label: 'Открыть профиль',
        next: 'chapter1',
        log: 'открыл(а) профиль на дороге',
      },
      {
        id: 'return',
        label: 'Вернуться на площадь',
        next: 'square',
        log: 'вернулся(лась) на площадь',
        flags: { prologue_step: 'square' },
      },
    ],
  },
};

export function getScene(id: string): Scene {
  return SCENES[id] ?? SCENES.awakening;
}

export function renderScene(scene: Scene, name: string, race: string, className: string): string {
  return `${scene.title ? `✦ ${scene.title}\n\n` : ''}${scene.text
    .replaceAll('{name}', name)
    .replaceAll('{race}', race)
    .replaceAll('{class}', className)}`;
}
