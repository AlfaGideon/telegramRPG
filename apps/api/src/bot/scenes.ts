export interface SceneCondition {
  flag: string;
  value?: string;
}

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
  teleport?: string;
  showIf?: SceneCondition;
  hideIf?: SceneCondition;
  once?: string;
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
        teleport: 'eldoria/square',
        flags: { chapter: '1', prologue_step: 'gate' },
      },
      {
        id: 'temple',
        label: 'Заглянуть в храм',
        next: 'temple',
        log: 'заглянул(а) в заколоченный храм',
        xp: 5,
        heal: true,
        teleport: 'eldoria/temple',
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
      'Слева темнеет Шепчущий лес. Прямо, за пепельными холмами, угадываются руины старой крепости. Справа тракт ведёт к столице — туда, где тебя уже ждут.',
      '',
      'Первая глава только начинается. Выбор пути останется с тобой.',
    ].join('\n'),
    choices: [
      {
        id: 'fork',
        label: 'Идти к развилке',
        next: 'chapter1_fork',
        log: 'вышел(ла) на развилку северного тракта',
        xp: 15,
        teleport: 'road/north',
        flags: { chapter: '1', prologue_step: 'chapter1_fork' },
      },
      {
        id: 'forest',
        label: 'Свернуть к лесу',
        next: 'chapter1_forest',
        log: 'свернул(а) к Шепчущему лесу',
        xp: 10,
        teleport: 'forest/whisper',
        flags: { chapter: '1', prologue_step: 'chapter1_forest' },
      },
      {
        id: 'rest',
        label: 'Перевести дыхание',
        next: 'chapter1',
        log: 'перевёл(ла) дыхание на тракте',
        heal: true,
        xp: 5,
      },
      {
        id: 'back',
        label: 'Вернуться на площадь',
        next: 'square',
        log: 'вернулся(лась) на площадь',
        teleport: 'eldoria/square',
        flags: { prologue_step: 'square' },
      },
    ],
  },

  chapter1_fork: {
    id: 'chapter1_fork',
    title: 'Глава 1. Развилка',
    text: [
      'На развилке стоит покосившийся указатель. Стрелки обгорели, но буквы ещё можно разобрать: «Лес», «Руины», «Столица».',
      '',
      'Под указателем сидит ворона. Она смотрит на тебя одним глазом и ждёт, будто от твоего выбора зависит, полетит ли она дальше.',
    ].join('\n'),
    choices: [
      {
        id: 'forest',
        label: 'Пойти в Шепчущий лес',
        next: 'chapter1_forest',
        log: 'выбрал(а) тропу в Шепчущий лес',
        xp: 10,
        teleport: 'forest/whisper',
        flags: { path_forest: 'true', prologue_step: 'chapter1_forest' },
      },
      {
        id: 'ruins',
        label: 'Пойти к Пепельным руинам',
        next: 'chapter1_ruins',
        log: 'выбрал(а) дорогу к Пепельным руинам',
        xp: 10,
        teleport: 'ruins/ash',
        flags: { path_ruins: 'true', prologue_step: 'chapter1_ruins' },
      },
      {
        id: 'capital',
        label: 'Идти к столице',
        next: 'chapter1_capital',
        log: 'направился(лась) к воротам столицы',
        xp: 10,
        teleport: 'capital/gate',
        flags: { path_capital: 'true', prologue_step: 'chapter1_capital' },
      },
      {
        id: 'back',
        label: 'Вернуться на тракт',
        next: 'chapter1',
        log: 'вернулся(лась) на северный тракт',
        teleport: 'road/north',
        flags: { prologue_step: 'chapter1' },
      },
    ],
  },

  chapter1_forest: {
    id: 'chapter1_forest',
    title: 'Глава 1. Шепчущий лес',
    text: [
      'Лес встречает тебя тишиной, которая слишком быстро повторяет твои шаги.',
      '',
      'Под корнями старого дуба лежит раненый волк. Из его бока торчит обломок стрелы, а глаза — слишком человеческие для зверя.',
      '',
      'Где-то глубже в чаще кто-то поёт. Голос знакомый, но ты не можешь вспомнить, откуда его знаешь.',
    ].join('\n'),
    choices: [
      {
        id: 'help',
        label: 'Вытащить стрелу и перевязать волка',
        next: 'chapter1_forest',
        log: 'помог(ла) раненому волку в Шепчущем лесу',
        xp: 35,
        gold: 20,
        item: { id: 'material/glow_herb', qty: 2 },
        once: 'wolf_friend',
        heal: true,
        flags: { wolf_friend: 'true' },
      },
      {
        id: 'listen',
        label: 'Пойти на голос',
        next: 'chapter1_forest',
        log: 'пошёл(ла) на голос в чаще',
        xp: 20,
        once: 'heard_forest_song',
        flags: { heard_forest_song: 'true' },
      },
      {
        id: 'back',
        label: 'Вернуться к развилке',
        next: 'chapter1_fork',
        log: 'вернулся(лась) из леса к развилке',
        teleport: 'road/north',
        flags: { prologue_step: 'chapter1_fork' },
      },
    ],
  },

  chapter1_ruins: {
    id: 'chapter1_ruins',
    title: 'Глава 1. Пепельные руины',
    text: [
      'Крепость сгорела так давно, что пепел успел стать камнем. Ветер носит его, как снег, и не оставляет следов.',
      '',
      'В центре зала стоит обгоревший алтарь. На нём лежит клинок, который почему-то не тронул огонь. На стене — надпись, выжженная чужой рукой.',
    ].join('\n'),
    choices: [
      {
        id: 'blade',
        label: 'Забрать клинок с алтаря',
        next: 'chapter1_ruins',
        log: 'забрал(а) клинок рассвета из Пепельных руин',
        xp: 45,
        item: { id: 'weapon/dawn_blade', qty: 1 },
        once: 'ash_blade',
        flags: { ash_blade: 'true' },
      },
      {
        id: 'read',
        label: 'Прочитать надпись',
        next: 'chapter1_ruins',
        log: 'прочитал(а) надпись на стене руин',
        xp: 25,
        once: 'read_ash_warning',
        flags: { read_ash_warning: 'true' },
      },
      {
        id: 'back',
        label: 'Уйти из руин',
        next: 'chapter1_fork',
        log: 'покинул(а) Пепельные руины',
        teleport: 'road/north',
        flags: { prologue_step: 'chapter1_fork' },
      },
    ],
  },

  chapter1_capital: {
    id: 'chapter1_capital',
    title: 'Глава 1. Ворота столицы',
    text: [
      'Столица вырастает из тумана внезапно — стена, башни и золотой шпиль, который пронзает низкое небо.',
      '',
      'Ворота открыты. Стража не спрашивает имени. Она просто отступает в сторону, будто тебя здесь ждали.',
      '',
      'За воротами начинается город, в котором слишком тихо для такого раннего часа.',
    ].join('\n'),
    choices: [
      {
        id: 'enter',
        label: 'Войти в столицу',
        next: 'chapter1_capital',
        log: 'вошёл(ла) в столицу королевства',
        xp: 60,
        gold: 40,
        once: 'capital_entered',
        flags: { capital_entered: 'true', chapter1_done: 'true' },
      },
      {
        id: 'wait',
        label: 'Осмотреть ворота',
        next: 'chapter1_capital',
        log: 'осмотрел(а) ворота столицы',
        xp: 15,
        once: 'capital_scouted',
        flags: { capital_scouted: 'true' },
      },
      {
        id: 'back',
        label: 'Вернуться на тракт',
        next: 'chapter1_fork',
        log: 'вернулся(лась) от столицы на тракт',
        teleport: 'road/north',
        flags: { prologue_step: 'chapter1_fork' },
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
