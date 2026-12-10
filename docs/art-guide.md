# Арт-гайд: единая стилистика

> Все изображения игры генерируются/рисуются строго по этому гайду.
> Меняются только локация, время суток и настроение. **Стиль рисовки, палитра линий и персонажи — константы.**

## 1. Стиль (обязательный префикс каждого промпта)

```
Anime fantasy illustration, one consistent art style for the whole series:
clean confident lineart, cel-shaded characters, detailed backgrounds,
harmonious vivid palette, light-novel illustration look,
FULL-BLEED artwork reaching all four edges of the canvas — no white borders,
no ragged watercolor edges, no paper texture, no frame, no vignette,
no text, no watermark, no signature.
```

## 2. Герой — анонимный игрок (правило маски)

Персонаж игрока **всегда под капюшоном**: лицо в тени, волосы и черты не видны.
Внешность у каждого игрока своя (раса/класс), поэтому в прологе и на иллюстрациях
герой — условная фигура, в которую игрок вкладывает себя.

```
the player character, always anonymous: a lone adventurer seen from behind or in
silhouette, face completely hidden in the deep shadow of a hood, no visible hair,
no facial features, dark-blue hooded travel cloak with the hood always pulled up,
brown leather tunic, fingerless gloves
```

Правила кадра (нарушение любого = перегенерация):
- В кадре **только один** игрок-герой — никаких двух одинаковых фигур.
- Герой **всегда со спины или силуэтом**. Фронтальные кадры героя запрещены:
  капюшон анфас читается как «мешок на голове».
- Герой направлен **к объекту сцены** (воротам, собеседнику, входу) и стоит на
  разумном расстоянии от него — не «упёрся лицом в предмет».
- Никаких предметов вне канона: **без рюкзаков, сумок, шляп, свёртков и
  постельных валиков за спиной** — только плащ, туннор, перчатки.
- Никакого читаемого текста на картинах (вывески, доски объявлений — только
  нечитаемые каракули). Игра русская, английские надписи — брак.
- Исключение — портреты NPC: там виден NPC, герой может стоять со спины в тени.
- После пролога игрок выбирает класс — на сценах глав, где важен класс, героя
  можно не показывать вовсе (показывать NPC, окружение, оружие).

Гигиена промпта (почему иначе вылезают «ляпы»):
1. Композиция — ПЕРВОЙ фразой: кто где стоит и откуда камера.
2. Промпт короткий: стиль → композиция → герой (1 раз) → окружение → свет.
3. Повторять «only one hooded traveler», «no backpack» — модель добавляет
   выдумки, если прямо не запретить.
4. Не смешивать в одном промпте два взгляда («идёт вперёд» + «видна затылочная
   часть») — выбирай одно направление камеры.

## 3. Ключевые NPC (канон)

| Персонаж | Описание для промпта |
|---|---|
| Рейна | `guild master Reina, a woman: short silver-grey hair, scar through her right eyebrow, steel-grey eyes, dark leather armor with a small dawn-sun emblem` |
| Торвин | `guard Torvin: middle-aged soldier in chainmail, short brown beard, kind tired eyes, amulet of violet rift-shard on his chest` |
| Брам | `innkeeper Bram: chubby jolly bald man with a big mustache, leather apron, rosy cheeks` |
| Аэль | `priestess Ael: gentle young woman with long light-blonde hair, white and gold robes` |
| Кэйл | `cheery sturdy old veteran instructor Kayl: muscular, tanned, white hair in a short topknot, energetic grin, rolled-up sleeves, grey training tunic, wooden sword` |
| Гаррик | `watchman Garrick: graying man with owl-like thick mustache, weathered steward's coat` |
| Кэйн | `smuggler boss Kane: rugged man in a dark traveling coat, crossbow, a scar on his cheek, grey scarf with a ferry emblem` |
| Гоблин-разведчик | `small green goblin scout in ragged leather armor, big ears, yellow eyes` |

## 4. Настроение = палитра (стиль не меняется!)

| Зона | Добавка к промпту |
|---|---|
| Мирная (день, город) | `warm sunny daylight, cheerful airy mood` |
| Опасная (лес, подземелье) | `same art style, tense atmosphere, deep greens and earthy shadows` |
| Ночь / Разлом | `same art style, night palette of violet and teal, moody cinematic light` |

Запрещено: менять тип рисунки (водяные краски ↔ мультяшный ↔ фотореализм), добавлять/убирать обводку, менять «возраст» рисунка между картинками.

## 5. Формат

- PNG, горизонтальные сцены ~1280×720 (или ближайший поддерживаемый размер).
- Арт-ключи: `loc/<id>`, `char/<id>`, `boss/<id>`, `item/<id>`; файлы — `packages/content/art/<ключ>.png`.
- Портреты NPC — по центру, фон размытый; сцены — широкий кадр.
