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
        flags: { has_doll: 'true', temple_bell: 'true', temple_made: 'true' },
        hideIf: { flag: 'temple_made' },
      },
      {
        id: 'leave',
        label: 'Оставить как было',
        next: 'square',
        log: 'оставил(а) фигурку на алтаре',
        xp: 5,
        flags: { left_doll: 'true', temple_made: 'true' },
        hideIf: { flag: 'temple_made' },
      },
      {
        id: 'exit',
        label: 'Вернуться на площадь',
        next: 'square',
        log: 'вернулся(лась) на площадь из храма',
        xp: 5,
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
        hideIf: { flag: 'gate_passed' },
      },
      {
        id: 'lie',
        label: 'Солгать',
        next: 'chapter1',
        log: 'солгал(а) стражам у ворот',
        xp: 15,
        flags: { chapter: '1', gate_passed: 'true', gate_lie: 'true', scene: 'chapter1/road' },
        hideIf: { flag: 'gate_passed' },
      },
      {
        id: 'pass',
        label: 'Пройти молча',
        next: 'chapter1',
        log: 'прошёл(ла) мимо стражей у ворот',
        xp: 10,
        flags: { chapter: '1', scene: 'chapter1/road' },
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
        next: 'chapter2',
        log: 'вошёл(ла) в столицу королевства',
        xp: 60,
        gold: 40,
        once: 'capital_entered',
        teleport: 'dungeon/echo',
        flags: {
          capital_entered: 'true',
          chapter1_done: 'true',
          chapter: '2',
          prologue_step: 'chapter2',
        },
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

  chapter2: {
    id: 'chapter2',
    title: 'Глава 2. Под столицей',
    text: [
      'Лестница уходит вниз так глубоко, что факел начинает гореть синим. Под столицей нет тишины — только эхо, которое повторяет шаги на полсекунды позже.',
      '',
      'В затопленном зале сидит пленник. Кандалы вросли в камень, а на коленях у него — карта, нарисованная кровью.',
      '',
      '«Ты пришёл(ла) за печатью, — говорит он без вопроса. — Тогда тебе нужен кто-то, кто уже был здесь и выжил».',
    ].join('\n'),
    choices: [
      {
        id: 'free',
        label: 'Освободить пленника',
        next: 'chapter2_depths',
        log: 'освободил(а) пленника под столицей',
        xp: 40,
        item: { id: 'material/glow_herb', qty: 1 },
        teleport: 'dungeon/echo',
        flags: { ally_mira: 'true', chapter: '2', prologue_step: 'chapter2_depths', chapter2_made: 'true' },
        hideIf: { flag: 'chapter2_made' },
      },
      {
        id: 'lantern',
        label: 'Забрать фонарь и идти одному',
        next: 'chapter2_depths',
        log: 'забрал(а) синий фонарь и пошёл(ла) один',
        xp: 20,
        teleport: 'dungeon/echo',
        flags: { ally_none: 'true', chapter: '2', prologue_step: 'chapter2_depths', chapter2_made: 'true' },
        hideIf: { flag: 'chapter2_made' },
      },
      {
        id: 'guard',
        label: 'Доложить страже',
        next: 'chapter2_depths',
        log: 'доложил(а) страже о пленнике',
        xp: 15,
        gold: 25,
        teleport: 'dungeon/echo',
        flags: { reported_prisoner: 'true', chapter: '2', prologue_step: 'chapter2_depths', chapter2_made: 'true' },
        hideIf: { flag: 'chapter2_made' },
      },
      {
        id: 'descend',
        label: 'Спуститься вглубь',
        next: 'chapter2_depths',
        log: 'спустился(лась) вглубь без лишних слов',
        xp: 10,
        teleport: 'dungeon/echo',
      },
    ],
  },

  chapter2_depths: {
    id: 'chapter2_depths',
    title: 'Глава 2. Затопленный зал',
    text: [
      'Вода доходит до колен и пахнет железом. В центре зала — алтарь, накрытый маской из чёрного стекла. Маска дышит.',
      '',
      'На полу лежит раскрытый гроссбух. Последняя запись сделана сегодняшним числом: «Печать держится на памяти. Чем больше отдашь, тем дольше проживёт город».',
      '',
      'Где-то за стеной начинает петь женский голос.',
    ].join('\n'),
    choices: [
      {
        id: 'mask',
        label: 'Коснуться маски',
        next: 'chapter2_altar',
        log: 'коснулся(лась) маски под столицей',
        xp: 30,
        flags: { mask_touched: 'true' },
      },
      {
        id: 'ledger',
        label: 'Прочитать гроссбух',
        next: 'chapter2_altar',
        log: 'прочитал(а) гроссбух хранителей печати',
        xp: 20,
        gold: 35,
        flags: { found_ledger: 'true' },
      },
      {
        id: 'listen',
        label: 'Пойти на голос',
        next: 'chapter2_altar',
        log: 'пошёл(ла) на голос за стеной',
        xp: 15,
        once: 'heard_voice_deep',
        flags: { heard_voice_deep: 'true' },
      },
      {
        id: 'back',
        label: 'Вернуться к лестнице',
        next: 'chapter2',
        log: 'вернулся(лась) к лестнице под столицей',
        teleport: 'dungeon/echo',
        flags: { prologue_step: 'chapter2' },
      },
    ],
  },

  chapter2_altar: {
    id: 'chapter2_altar',
    title: 'Глава 2. Цена печати',
    text: [
      'Маска поднимается в воздух. За ней открывается разлом — узкий, как порез, и глубокий, как чужой сон.',
      '',
      'Пленник, если он рядом, кладёт ладонь тебе на плечо. «Печать можно удержать вдвоём. Или забрать себе. Я не буду тебя осуждать — я слишком долго здесь сидел».',
      '',
      'Голос за стеной наконец складывается в слова: «Отпусти меня, и я запомню твоё имя».',
    ].join('\n'),
    choices: [
      {
        id: 'trust',
        label: 'Довериться союзнику',
        next: 'chapter2_choice',
        log: 'доверился(лась) союзнику у печати',
        xp: 35,
        showIf: { flag: 'ally_mira', value: 'true' },
        flags: { trusted_ally: 'true', chapter2_bond: 'trust' },
      },
      {
        id: 'bind',
        label: 'Связать союзника печатью',
        next: 'chapter2_choice',
        log: 'связал(а) союзника печатью',
        xp: 45,
        showIf: { flag: 'ally_mira', value: 'true' },
        flags: { betrayed_ally: 'true', chapter2_bond: 'betray' },
      },
      {
        id: 'take',
        label: 'Забрать печать себе',
        next: 'chapter2_choice',
        log: 'забрал(а) печать себе',
        xp: 40,
        flags: { took_seal: 'true', chapter2_bond: 'self' },
      },
      {
        id: 'refuse',
        label: 'Отказаться и уйти',
        next: 'chapter2_choice',
        log: 'отказался(лась) от печати',
        xp: 25,
        flags: { refused_seal: 'true', chapter2_bond: 'refuse' },
      },
    ],
  },

  chapter2_choice: {
    id: 'chapter2_choice',
    title: 'Глава 2. Разлом',
    text: [
      'Печать трескается с сухим щелчком. Разлом выдыхает горячий пепел, и наверху, в столице, начинает бить колокол.',
      '',
      'Голос за стеной смеётся. «Спасибо. Теперь нас двое».',
      '',
      'Ты успеваешь заметить, как маска складывается в птичий силуэт и уходит вверх, сквозь камень. Вслед за ней по стенам ползут трещины.',
    ].join('\n'),
    choices: [
      {
        id: 'up',
        label: 'Подняться в столицу',
        next: 'chapter3',
        log: 'поднялся(лась) в столицу, разлом открыт',
        xp: 50,
        teleport: 'capital/gate',
        flags: { seal_broken: 'true', chapter: '3', prologue_step: 'chapter3' },
      },
      {
        id: 'blood',
        label: 'Закрыть разлом кровью',
        next: 'chapter3',
        log: 'закрыл(а) разлом кровью',
        xp: 60,
        gold: -50,
        heal: true,
        teleport: 'capital/gate',
        flags: { blood_seal: 'true', seal_broken: 'false', chapter: '3', prologue_step: 'chapter3' },
      },
      {
        id: 'follow',
        label: 'Пойти за птицей',
        next: 'chapter3',
        log: 'пошёл(ла) за птицей из разлома',
        xp: 45,
        teleport: 'capital/gate',
        flags: { followed_bird: 'true', chapter: '3', prologue_step: 'chapter3' },
      },
    ],
  },

  chapter3: {
    id: 'chapter3',
    title: 'Глава 3. Колокол',
    text: [
      'Столица горит синим. Над шпилем висит птица размером с башню, и каждый взмах её крыльев срывает черепицу с крыш.',
      '',
      'Люди бегут не к воротам, а к храму. Стража стоит на стенах и не стреляет — у неё нет приказа, которого хватило бы на такое.',
      '',
      'Колокол бьёт третий раз. На площади появляется старик в мокрой мантии: «Пепельный Хор проснулся. Если его не остановить до рассвета, город станет его гнездом».',
    ].join('\n'),
    choices: [
      {
        id: 'walls',
        label: 'Встать на стены',
        next: 'chapter3_camp',
        log: 'встал(а) на стены столицы',
        xp: 40,
        teleport: 'capital/gate',
        flags: { defend_walls: 'true', chapter: '3', prologue_step: 'chapter3_camp', chapter3_made: 'true' },
        hideIf: { flag: 'chapter3_made' },
      },
      {
        id: 'camp',
        label: 'Собрать союзников у храма',
        next: 'chapter3_camp',
        log: 'собрал(а) союзников у храма',
        xp: 30,
        teleport: 'capital/gate',
        flags: { gather_allies: 'true', chapter: '3', prologue_step: 'chapter3_camp', chapter3_made: 'true' },
        hideIf: { flag: 'chapter3_made' },
      },
      {
        id: 'ask',
        label: 'Спросить старика о цене',
        next: 'chapter3_camp',
        log: 'спросил(а) старика о цене победы',
        xp: 25,
        once: 'asked_old_man',
        flags: { old_man_warning: 'true', chapter3_made: 'true' },
        hideIf: { flag: 'chapter3_made' },
      },
      {
        id: 'to_camp',
        label: 'Идти к храму',
        next: 'chapter3_camp',
        log: 'пошёл(ла) к храму к союзникам',
        xp: 10,
        teleport: 'capital/gate',
      },
    ],
  },

  chapter3_camp: {
    id: 'chapter3_camp',
    title: 'Глава 3. У храма',
    text: [
      'У храма собираются те, кто ещё готов стоять. Кто-то приносит факелы, кто-то — старые щиты, кто-то просто садится на ступени и ждёт.',
      '',
      'Старик чертит на камне круг. «Пепельный Хор нельзя убить мечом. Его можно переспорить, связать или отдать ему что-то, что он захочет больше города».',
      '',
      'До рассвета — меньше часа.',
    ].join('\n'),
    choices: [
      {
        id: 'wolf',
        label: 'Позвать волка из Шепчущего леса',
        next: 'chapter3_boss',
        log: 'позвал(а) волка на битву',
        xp: 50,
        showIf: { flag: 'wolf_friend', value: 'true' },
        flags: { ally_wolf: 'true', prologue_step: 'chapter3_boss' },
      },
      {
        id: 'mira',
        label: 'Встать рядом с Мирой',
        next: 'chapter3_boss',
        log: 'встал(а) рядом с Мирой',
        xp: 50,
        showIf: { flag: 'ally_mira', value: 'true' },
        flags: { ally_mira_join: 'true', prologue_step: 'chapter3_boss' },
      },
      {
        id: 'militia',
        label: 'Собрать ополчение',
        next: 'chapter3_boss',
        log: 'собрал(а) ополчение у храма',
        xp: 30,
        flags: { ally_militia: 'true', prologue_step: 'chapter3_boss' },
      },
      {
        id: 'rest',
        label: 'Перевязать раны перед боем',
        next: 'chapter3_camp',
        log: 'перевязал(а) раны перед рассветом',
        xp: 10,
        heal: true,
        once: 'chapter3_rested',
      },
      {
        id: 'back',
        label: 'Вернуться на площадь',
        next: 'chapter3',
        log: 'вернулся(лась) на площадь',
        teleport: 'capital/gate',
        flags: { prologue_step: 'chapter3' },
      },
    ],
  },

  chapter3_boss: {
    id: 'chapter3_boss',
    title: 'Глава 3. Пепельный Хор',
    text: [
      'Птица опускается на шпиль и складывает крылья. Под перьями — не плоть, а сотни лиц, и каждое поёт свою ноту.',
      '',
      '«Я не пришёл разрушать, — говорит Хор голосами твоих знакомых. — Я пришёл забрать то, что вы всё равно потеряете. Отдайте мне город, и я оставлю вам память о нём».',
      '',
      'Старик поднимает руку. Круг на камне вспыхивает. Время до рассвета почти вышло.',
    ].join('\n'),
    choices: [
      {
        id: 'dawn',
        label: 'Ударить клинком рассвета',
        next: 'chapter3_final',
        log: 'ударил(а) Пепельный Хор клинком рассвета',
        xp: 80,
        showIf: { flag: 'ash_blade', value: 'true' },
        flags: { dawn_strike: 'true', prologue_step: 'chapter3_final' },
      },
      {
        id: 'wolf',
        label: 'Пустить волка вперёд',
        next: 'chapter3_final',
        log: 'пустил(а) волка вперёд',
        xp: 70,
        showIf: { flag: 'ally_wolf', value: 'true' },
        flags: { wolf_strike: 'true', prologue_step: 'chapter3_final' },
      },
      {
        id: 'bargain',
        label: 'Предложить Хору сделку',
        next: 'chapter3_final',
        log: 'предложил(а) Пепельному Хору сделку',
        xp: 45,
        gold: 100,
        flags: { bargained: 'true', prologue_step: 'chapter3_final' },
      },
      {
        id: 'toll',
        label: 'Заплатить золотом',
        next: 'chapter3_final',
        log: 'заплатил(а) Пепельному Хору золотом',
        xp: 50,
        gold: -100,
        flags: { paid_toll: 'true', prologue_step: 'chapter3_final' },
      },
      {
        id: 'dawn_hold',
        label: 'Держаться до рассвета',
        next: 'chapter3_final',
        log: 'держал(ась) до рассвета',
        xp: 40,
        flags: { held_until_dawn: 'true', prologue_step: 'chapter3_final' },
      },
    ],
  },

  chapter3_final: {
    id: 'chapter3_final',
    title: 'Глава 3. Рассвет',
    text: [
      'Первый луч солнца падает на шпиль. Хор замолкает — не от боли, а от удивления, будто впервые видит утро.',
      '',
      'Разлом под площадью открывается ещё раз. Он ждёт решения: закрыть его навсегда, забрать силу себе или просто уйти и позволить миру решить самому.',
      '',
      'Старик смотрит на тебя. Мира — если она рядом — тоже. Город молчит.',
    ].join('\n'),
    choices: [
      {
        id: 'seal',
        label: 'Закрыть разлом навсегда',
        next: 'chapter3_end',
        log: 'закрыл(а) разлом навсегда',
        xp: 100,
        gold: 150,
        flags: { ending_seal: 'true', chapter3_done: 'true' },
      },
      {
        id: 'crown',
        label: 'Забрать силу Хора',
        next: 'chapter3_end',
        log: 'забрал(а) силу Пепельного Хора',
        xp: 90,
        item: { id: 'ring/moon_ring', qty: 1 },
        flags: { ending_crown: 'true', chapter3_done: 'true' },
      },
      {
        id: 'walk',
        label: 'Уйти из города',
        next: 'chapter3_end',
        log: 'ушёл(ла) из столицы',
        xp: 80,
        gold: 100,
        flags: { ending_walk: 'true', chapter3_done: 'true' },
      },
      {
        id: 'mira',
        label: 'Спасти Миру',
        next: 'chapter3_end',
        log: 'спас(ла) Миру из разлома',
        xp: 95,
        gold: 80,
        showIf: { flag: 'ally_mira_join', value: 'true' },
        flags: { ending_ally: 'true', chapter3_done: 'true' },
      },
      {
        id: 'wait',
        label: 'Подождать ещё немного',
        next: 'chapter3_final',
        log: 'медлил(а) у разлома',
        xp: 5,
        once: 'waited_at_rift',
      },
    ],
  },

  chapter3_end: {
    id: 'chapter3_end',
    title: 'Послесловие. Сезон I',
    text: [
      'К полудню над столицей снова обычное небо. Пепел смывает дождь, а на площади остаётся круг, который никто не решается стереть.',
      '',
      'Ты сделал(а) то, что мог(ла). Мир запомнит не только выбор, но и цену, которую ты за него заплатил(а).',
      '',
      'Глава закончена. Дальше — новые земли, старые долги и те, кто уже слышал твоё имя.',
    ].join('\n'),
    choices: [
      {
        id: 'stay',
        label: 'Остаться в столице',
        next: 'chapter3_end',
        log: 'остался(лась) в столице после рассвета',
        teleport: 'capital/gate',
        heal: true,
        once: 'stayed_capital',
      },
      {
        id: 'square',
        label: 'Вернуться на площадь Эльдории',
        next: 'chapter1',
        log: 'вернулся(лась) в Эльдорию',
        teleport: 'eldoria/square',
        flags: { prologue_step: 'chapter1' },
      },
      {
        id: 'season2',
        label: '▶️ Сезон II: принять зов',
        next: 'season2_open',
        log: 'принял(а) зов Сезона II',
        xp: 20,
      },
    ],
  },

  season2_open: {
    id: 'season2_open',
    title: 'Сезон II. Долг',
    text: [
      'Через три дня после рассвета тебе приносят письмо без печати. Бумага тёплая, будто её только что вынули из огня.',
      '',
      '«Ты закрыл(а) разлом, но не закрыл(а) дверь. Пепельный Хор унёс твоё имя — теперь оно звучит в чужих устах. Приди на северный тракт, пока имя не кончилось».',
      '',
      'Подпись — выжженный круг. Такой же, как на площади, который никто не решается стереть.',
    ].join('\n'),
    choices: [
      {
        id: 'go',
        label: 'Отправиться на северный тракт',
        next: 'season2_debt',
        log: 'пошёл(ла) на северный тракт по зову имени',
        xp: 25,
        teleport: 'road/north',
      },
      {
        id: 'burn',
        label: 'Сжечь письмо',
        next: 'season2_refuse',
        log: 'сжёг(ла) письмо Пепельного Хора',
        xp: 20,
      },
    ],
  },

  season2_debt: {
    id: 'season2_debt',
    title: 'Сезон II. Имя взято в долг',
    text: [
      'На повороте тракта ты встречаешь себя: тот же плащ, тот же шаг — но лицо, как будто его стёрли тряпкой.',
      '',
      '«Долг нужно отдавать, — говорит двойник. — Либо я начну с тех, кто носит твоё имя в списке близких».',
      '',
      'Ветер несёт пепел с юга. Двойник ждёт, опустив руку на рукоять — твою рукоять.',
    ].join('\n'),
    choices: [
      {
        id: 'defy',
        label: 'Бросить вызов двойнику',
        next: 'season2_hub',
        log: 'бросил(а) вызов двойнику на имени',
        xp: 45,
        flags: { s2_defied: 'true', chapter: '2' },
      },
      {
        id: 'deal',
        label: 'Вести торговлю о цене имени',
        next: 'season2_hub',
        log: 'торговался(ась) о цене своего имени',
        xp: 35,
        gold: 60,
        flags: { s2_dealt: 'true', chapter: '2' },
      },
    ],
  },

  season2_refuse: {
    id: 'season2_refuse',
    title: 'Сезон II. Отказ',
    text: [
      'Ты сжигаешь письмо. Круглая подпись не сгорает — она переползает на подоконник и ждёт.',
      '',
      'Ночью кто-то стучит в дверь и зовёт твоим именем — твоим, но чуть другим, как чужой, выучивший его наизусть.',
      '',
      'За дверью тишина, в которой очень аккуратно дышат.',
    ].join('\n'),
    choices: [
      {
        id: 'open',
        label: 'Открыть дверь',
        next: 'season2_hub',
        log: 'открыл(а) дверь зовущему твоим именем',
        xp: 40,
        flags: { s2_opened_door: 'true', chapter: '2' },
      },
      {
        id: 'silent',
        label: 'Не открывать до утра',
        next: 'season2_hub',
        log: 'просидел(а) ночь у запертой двери',
        xp: 30,
        heal: true,
        flags: { s2_waited_out: 'true', chapter: '2' },
      },
    ],
  },

  season2_hub: {
    id: 'season2_hub',
    title: 'Сезон II. Дальше',
    text: [
      'Утро ничего не объясняет. Долг впереди, а карта в кармане всё ещё показывает Эльдорию как дом.',
      '',
      'Где-то на севере имя кончается. Где-то на юге пепел снова идёт дождём. Выбор, как всегда, остаётся за тобой.',
    ].join('\n'),
    choices: [
      {
        id: 'return',
        label: 'Вернуться в Эльдорию',
        next: 'chapter1',
        log: 'вернулся(лась) в Эльдорию из Сезона II',
        xp: 15,
        teleport: 'eldoria/square',
        flags: { prologue_step: 'chapter1', chapter: '2' },
      },
      {
        id: 'wait',
        label: 'Остаться на тракте до ночи',
        next: 'season2_hub',
        log: 'остался(лась) ночевать на тракте',
        xp: 8,
        heal: true,
        once: 's2_waited_night',
      },
      {
        id: 'follow',
        label: 'Идти по следу двойника',
        next: 's2_road',
        log: 'пошёл(ла) по следу двойника на север',
        xp: 15,
        teleport: 'road/north',
      },
    ],
  },

  s2_road: {
    id: 's2_road',
    title: 'Сезон II. Северный тракт',
    text: [
      'Указатель у развилки обгорел дотла — стрелки севера больше не читаются. По колее тянутся комья пепла: след двойника идёт вверх по тракту, ровный, как у человека, который не устаёт.',
      '',
      'Слева, в сотне шагов, из трубы поднимается дым — приют для тех, кто едет без имени. Справа тракт уходит к реке.',
      '',
      'След ждёт. Дым тоже.',
    ].join('\n'),
    choices: [
      {
        id: 'trail',
        label: 'Идти по следам двойника',
        next: 's2_trail',
        log: 'шёл(ла) по следам двойника вверх по тракту',
        xp: 15,
        teleport: 'road/north',
      },
      {
        id: 'inn',
        label: 'Зайти в приют у тракта',
        next: 's2_inn',
        log: 'заглянул(а) в приют у северного тракта',
        xp: 10,
        teleport: 'road/north',
      },
      {
        id: 'back',
        label: 'Вернуться к разговору о долге',
        next: 'season2_hub',
        log: 'вернулся(лась) к разговору о долге',
        xp: 5,
      },
    ],
  },

  s2_inn: {
    id: 's2_inn',
    title: 'Сезон II. Приют у тракта',
    text: [
      'Внутри тепло, пахнет дымом и квашеной капустой. За стойкой стоит трактирщик — и не спрашивает имени. Здесь его и не спрашивают: гости сидят молча, и у каждого на губах слово, которое они не договаривают.',
      '',
      '«Тот, кто шёл рядом, — говорит трактирщик, вытирая кружку. — Прошёл сегодня на рассвете. Один в один. Заказал чай и не заплатил».',
      '',
      'Он ставит кружку на стойку и смотрит на тебя так, будто ждёт не благодарности, а решения.',
    ].join('\n'),
    choices: [
      {
        id: 'listen',
        label: 'Дослушать до конца',
        next: 's2_inn',
        log: 'дослушал(а) историю трактирщика',
        xp: 10,
        once: 's2_heard_inn',
        flags: { s2_heard_inn: 'true' },
      },
      {
        id: 'go',
        label: 'Идти по следу',
        next: 's2_trail',
        log: 'ушёл(ла) из приюта по следу двойника',
        xp: 10,
        teleport: 'road/north',
      },
      {
        id: 'out',
        label: 'Вернуться на тракт',
        next: 's2_road',
        log: 'вернулся(лась) на северный тракт',
        xp: 5,
      },
    ],
  },

  s2_trail: {
    id: 's2_trail',
    title: 'Сезон II. След',
    text: [
      'След приводит к месту, где тракт разворачивается вокруг выгоревшего дуба. На земле лежит страница из гроссбуха — обгоревшая, но буквы ещё читаются: список имён, и в нём, третьим сверху, стоит твоё.',
      '',
      'Под страницей — свежий отпечаток босой ноги. Двойник недавно здесь и не спешил.',
    ].join('\n'),
    choices: [
      {
        id: 'take',
        label: 'Забрать страницу',
        next: 's2_crossing',
        log: 'забрал(а) обгоревшую страницу со списком имён',
        xp: 20,
        flags: { s2_names_page: 'true', s2_trail_made: 'true' },
        hideIf: { flag: 's2_trail_made' },
      },
      {
        id: 'leave',
        label: 'Не трогать — идти дальше',
        next: 's2_crossing',
        log: 'прошёл(ла) мимо страницы со списком имён',
        xp: 10,
        flags: { s2_trail_made: 'true' },
        hideIf: { flag: 's2_trail_made' },
      },
      {
        id: 'forward',
        label: 'Идти к реке',
        next: 's2_crossing',
        log: 'пошёл(ла) к реке по тракту',
        xp: 10,
        teleport: 'road/north',
      },
      {
        id: 'back',
        label: 'Вернуться на тракт',
        next: 's2_road',
        log: 'вернулся(лась) на северный тракт',
        xp: 5,
      },
    ],
  },

  s2_crossing: {
    id: 's2_crossing',
    title: 'Сезон II. Переправа',
    text: [
      'Река здесь широкая и тихая, вода стоит туманом между ивами. Брод обозначен двумя плетнями, и на берегу сидит перевозчик — безвеслый, без лодки, просто сидит и смотрит на воду.',
      '',
      '«Пятьдесят золотых за переправу, — говорит он, не оборачиваясь. — Или имя. Деньги можно вернуть — имя нет».',
    ].join('\n'),
    choices: [
      {
        id: 'pay',
        label: 'Заплатить 50 золота',
        next: 's2_mirror',
        log: 'заплатил(а) перевозчику за переправу',
        gold: -50,
        xp: 20,
        flags: { paid_ferry: 'true', s2_crossing_made: 'true' },
        hideIf: { flag: 's2_crossing_made' },
      },
      {
        id: 'wade',
        label: 'Бродом, по пояс',
        next: 's2_mirror',
        log: 'перешёл(ла) реку бродом',
        xp: 25,
        flags: { waded_crossing: 'true', s2_crossing_made: 'true' },
        hideIf: { flag: 's2_crossing_made' },
      },
      {
        id: 'name',
        label: 'Отдать перевозчику имя',
        next: 's2_mirror',
        log: 'отдал(а) перевозчику своё имя',
        xp: 30,
        flags: { gave_name_ferry: 'true', s2_crossing_made: 'true' },
        hideIf: { flag: 's2_crossing_made' },
      },
      {
        id: 'back',
        label: 'Вернуться к следу',
        next: 's2_trail',
        log: 'вернулся(лась) к следу у выгоревшего дуба',
        xp: 5,
      },
    ],
  },

  s2_mirror: {
    id: 's2_mirror',
    title: 'Сезон II. Двойник',
    text: [
      'На повороте он стоит посреди тракта — в твоём плаще, с твоей походкой. Лицо под капюшоном скрыто тенью, и всё же ты знаешь: это оно.',
      '',
      '«Имя кончается, — говорит он твоим голосом. — Дальше оно моё. Можно отнять, можно выкупить, можно оставить как есть — но тогда долг переходит к тем, кто стоит за тобой».',
      '',
      'Позади него рассвет ложится на мокрый тракт. Он ждёт, как ждут ответа на уже заданный вопрос.',
    ].join('\n'),
    choices: [
      {
        id: 'fight',
        label: 'Отнять имя назад',
        next: 'season2_hub',
        log: 'отнял(а) имя у двойника на тракте',
        xp: 50,
        flags: { s2_took_name: 'true', s2_opening_done: 'true', s2_mirror_made: 'true' },
        hideIf: { flag: 's2_mirror_made' },
      },
      {
        id: 'buy',
        label: 'Выкупить имя (−100 зол.)',
        next: 'season2_hub',
        log: 'выкупил(а) своё имя у двойника',
        gold: -100,
        xp: 40,
        flags: { s2_bought_name: 'true', s2_opening_done: 'true', s2_mirror_made: 'true' },
        hideIf: { flag: 's2_mirror_made' },
      },
      {
        id: 'defer',
        label: 'Оставить долг на потом',
        next: 'season2_hub',
        log: 'оставил(а) долг с двойником на потом',
        xp: 30,
        flags: { s2_debt_left: 'true', s2_opening_done: 'true', s2_mirror_made: 'true' },
        hideIf: { flag: 's2_mirror_made' },
      },
      {
        id: 'back',
        label: 'Отступить к реке',
        next: 's2_crossing',
        log: 'отступил(а) от двойника к реке',
        xp: 5,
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
