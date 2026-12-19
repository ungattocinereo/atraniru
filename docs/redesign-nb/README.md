# Атрани × Nano Banana: структура, стиль, промпты

Концепт редизайна 2026-12. Макет: канвас «Атрани × Nano Banana — макет редизайна» (https://claude.ai/artifact/Wrv1tdTGzozbvwbRMUWsRE).
Шрифты остаются: Unbounded (заголовки) и Manrope (текст). Палитра «Ночного Атрани» остаётся, к ней добавляются кобальт майолики и морская зелень купола.

## 1. Идея

**Show, not tell.** Atrani.ru становится журналом о самом маленьком городе Италии, а не ещё одним сайтом про Амальфи.
Главный герой — сам город: 3D-модель в hero, которая меняется по сезонам (весна-рассвет, лето-полдень, осень-закат, зима-ночь).
Каждый раздел получает своего нарисованного «персонажа»-иконку в стиле расписной керамики, а каждая карточка — иллюстрацию.
Услуги (жильё, туры) вынесены в отдельную дверь и не смешиваются с журналом.

Чем отличаемся от сайта по Амальфи: там — путеводитель по побережью (практика, маршруты, весь регион).
Здесь — один город крупным планом: люди, праздники, еда, места внутри Атрани, жизнь по сезонам, и жильё у нас.

## 2. Структура сайта

```
Главная
├─ Город (hero 3D по сезонам)
├─ Журнал  /journal  (бывший «Бложенька», те же статьи из Ghost по тегам)
│   ├─ Жизнь города      — люди, ремёсла, история, легенды
│   ├─ Еда и вино        — рестораны, рецепты, лимоны, колатура, вино Трамонти
│   ├─ Тропы и виды      — лестницы, пешие маршруты, смотровые
│   ├─ Море              — пляжи, лодки, гроты, погода на воде
│   ├─ Праздники         — традиции, процессии, Рождество
│   └─ Практика          — как добраться, парковки, транспорт, когда ехать (сюда переезжают /transport и /parking)
├─ Места  /places  (новое: карточки-открытки, у каждой — страница)
│   Пьяцца Умберто I · Санта-Мария Маддалена · Сан-Сальваторе де Бирето ·
│   Пляж и аркада · Башня Дзиро · Долина Драконе (Valle del Dragone)
├─ События  /events  (новое: календарь по месяцам, архив прошлых лет)
├─ Жильё  /apartments  (как сейчас: 10 вариантов, бронирование)
├─ Впечатления  /experience  (лодка, машина, мото, гастрономия, фото; фотосессии — подраздел)
├─ Помощь в поездке  (новое: трансфер, парковка, консьерж — собирает услуги из «Практики»)
└─ О нас · Контакты · Канал «Меж двух лимонов» · «Орёл и решка»
```

Меню в шапке: **Город · Журнал · Места · События · Жильё и туры · [тема] · Меню**.
Текущее выпадающее меню остаётся, в него добавляются иллюстрированные плитки разделов.
Старые URL (`/blog`, `/transport`, `/parking`) сохраняем редиректами.

> Даты событий в макете (22 июля — праздник Маддалены и т. п.) — проверить перед публикацией.

## 3. Визуальный язык

| Что | Решение |
|---|---|
| Иллюстрации | акварель + расписная майолика (Vietri sul Mare): прозрачные заливки на кремовой бумаге, уверенный кобальтовый контур, кракелюр в «глазури» |
| Фон день | тёплая штукатурка `#F7F2E8`, карточки белые |
| Фон ночь | `#000A27`, панели `#0A1628`, акценты светятся (радиальные оранжевые ореолы, свечение слова в hero) |
| Акценты | фонарь `#FF5722` (одно главное действие), лимон `#FFD84D` (метки, футер), **новые:** кобальт `#1E4FA3` (ночью `#8FB0F2`), морская зелень `#2F8F83` |
| Скругления | минимальные: карточки и плитки 6 px; капсулы только у кнопок и чипов |
| Росчерки | одна тонкая оранжевая линия-волна на экран (hero, переходы между секциями) |
| Hero | на всю ширину, фоновая картинка + иногда объект без фона поверх края (лимонная ветка, лодка, виноград) |
| Карточка | сверху картинка 4:3 с короткой надписью поверх, снизу метка и 1–2 строки описания; при наведении подъём на 4 px и мягкая тень |
| Иконка раздела | один предмет, расписанный как плитка майолики, в квадратной «плитке» с двойной кобальтовой рамкой |
| Футер | тёмный, большой, колонки + панорама-росчерк + гигантское контурное слово «АТРАНИ» |

## 4. Бюджет на сегодня: 50 картинок

| Группа | Коды | Штук |
|---|---|---|
| Небо по сезонам за 3D-городом | H01–H04 | 4 |
| Hero разделов | H05–H09 | 5 |
| Объекты без фона (поверх hero) | F01–F05 | 5 |
| Иконки разделов | I01–I12 | 12 (или 3, если делать листами 2×2) |
| Журнал: рубрики | C01–C06 | 6 |
| Места | P01–P06 | 6 |
| События | E01–E04 | 4 |
| Услуги | S01–S03 | 3 |
| Текстуры и спецкартинки | X01–X03 | 3 |
| Запас на перегенерацию | — | 2 |
| **Итого** | | **50** |

Если иконки делать листами 2×2 (одна генерация — четыре иконки, потом нарезать), освобождается 9 генераций на повторы.

## 5. Как генерировать, чтобы всё было «сшито»

1. Сначала сделайте **X01** (эталон стиля). Если нравится — прикладывайте его как референс к каждой следующей генерации с фразой *«Match the style, palette and paper texture of the attached reference image»*.
2. К каждому промпту добавляйте **якорь стиля** (ниже) целиком, без изменений.
3. Объекты «без фона» Nano Banana рисует на белом; фон снимаем потом (Photoshop / Adobe Express / я могу снять через Adobe, если загрузите файлы сюда).
4. Называйте файлы кодами: `nb-h01.webp`, `nb-i07.png` — я по кодам расставлю их в макет и на сайт.
5. Соотношения: hero 16:9 (или 21:9), карточки 4:3, места 3:4, события 1:1, иконки 1:1. Максимальное разрешение.

### Якорь стиля (вставлять в каждый промпт)

```
Style: hand-painted Amalfi Coast illustration that mixes loose transparent watercolor washes on warm cream cotton paper with confident brushwork of Vietri sul Mare majolica ceramics. Palette limited to cobalt blue #1E4FA3, lemon yellow #FFD84D, lantern orange #FF5722, sea green #2F8F83, terracotta, warm cream #F7F2E8 and deep night navy #000A27. Visible paper grain, soft wet-edge blooms, fine craquelure where colors look glazed. Calm Mediterranean light from the upper left. No text, no letters, no logos, no watermark, no signature, not photorealistic, not a 3D render.
```

### Якорь иконки (для I01–I12 вместо последнего абзаца якоря стиля)

```
Single object painted like a hand-glazed majolica tile motif, centered, isolated on a plain flat pure white background, wide empty margin around it, thick cobalt-blue brush outline, flat glaze colors with subtle crackle, readable at 48 px, square 1:1. No tile border, no frame, no shadow, no text.
```

## 6. Промпты

### Небо по сезонам за 3D-городом (16:9, без города: город — наша 3D-модель)
- **H01 Весна, рассвет** — `Wide panoramic watercolor sky and sea at dawn over the Amalfi Coast, pale rose and apricot clouds, steep green cliffs fading into mist at both sides, calm sea in the lower third, a few lemon blossoms drifting in the air, empty middle area for a town to be placed later.` + якорь стиля
- **H02 Лето, полдень** — `Wide panoramic watercolor summer sky at noon over the Amalfi Coast, clear cobalt and turquoise, one or two cotton clouds, sparkling sea in the lower third, tiny white sailboats far away, empty middle area.` + якорь
- **H03 Осень, закат** — `Wide panoramic watercolor autumn sunset over the Amalfi Coast, honey and amber sky, golden haze, yellow vine leaves drifting across the frame, terraced vineyards on the side cliffs, empty middle area.` + якорь
- **H04 Зима, ночь** — `Wide panoramic watercolor winter night over the Amalfi Coast, deep navy sky with a few warm stars, thin crescent moon, faint glow of lanterns reflected on dark calm sea, mountains as soft indigo silhouettes, empty middle area.` + якорь

### Hero разделов (16:9, текст слева — оставить спокойную зону слева)
- **H05 Журнал** — `An open sketchbook on a sunlit cream terrace table with a lemon, an espresso cup and a majolica tile, watercolor pages showing tiny scenes of a seaside town; calm empty area on the left third.`
- **H06 Места** — `Aerial watercolor map of a tiny Amalfi Coast town squeezed between two cliffs: a domed church with green-yellow majolica tiles, a bell tower, white arches above a small beach, stairs winding up; drawn like an illustrated travel map; calm area on the left.`
- **H07 События** — `Night procession along a seaside promenade, people holding candles, a saint statue carried towards the sea, fireworks blooming over the water in orange and lemon yellow; watercolor and ink; calm area on the left.`
- **H08 Жильё** — `View through an open arched window with green shutters onto the sea and a domed church, a linen bed and a ceramic jug with lemons on the windowsill, morning light; calm area on the left.`
- **H09 Впечатления** — `A small traditional wooden boat (gozzo) on turquoise water near a sea cave, two swimmers, cliffs with a watchtower above; watercolor; calm area on the left.`

Каждый промпт H05–H09 + якорь стиля.

### Объекты без фона (1:1, на белом, потом снять фон)
- **F01** `A branch of Amalfi lemons with glossy leaves and two white blossoms, diagonal composition, isolated on plain pure white background.`
- **F02 весна** `A sprig of blooming lemon and orange blossoms with a small swallow, isolated on plain pure white background.`
- **F03 лето** `A small wooden gozzo boat painted white and blue with a rolled orange sail, seen at three quarters, isolated on plain pure white background.`
- **F04 осень** `A bunch of dark grapes with three yellow vine leaves, one leaf falling, isolated on plain pure white background.`
- **F05 зима** `A wrought-iron street lantern glowing warm orange with a small paper star hanging from it, isolated on plain pure white background.`

Каждый + якорь стиля.

### Иконки разделов (1:1, якорь иконки)
| Код | Раздел | Предмет |
|---|---|---|
| I01 | Город | `the majolica dome of a seaside church with a small cross` |
| I02 | Журнал | `an open book with a lemon resting on its pages` |
| I03 | Места | `a round arch gateway with a tiny map pin above it` |
| I04 | События | `a church bell with a small burst of fireworks` |
| I05 | Жильё | `an old iron key with a lemon-shaped ceramic keychain` |
| I06 | Впечатления | `a small wooden gozzo boat on two waves` |
| I07 | Еда и вино | `a ceramic plate with three anchovies and a lemon slice` |
| I08 | Тропы и виды | `steep stone stairs winding up between two white walls` |
| I09 | Море | `a breaking wave with a small fish jumping` |
| I10 | Праздники | `a tall procession candle with a ribbon` |
| I11 | Практика | `a small blue coastal bus on a curved road` |
| I12 | Связь | `an envelope with a stamp showing a lemon` |

Вариант экономии: `A 2x2 sheet of four separate icons, evenly spaced, each one ...` — четыре предмета в одной генерации.

### Журнал: рубрики (4:3, + якорь стиля; верх кадра спокойный, снизу ляжет подпись)
- **C01 Жизнь города** — `An old fisherman mending orange nets on a pebble beach under stone arches, a cat watching.`
- **C02 Еда и вино** — `A table with spaghetti with lemon, a bowl of anchovies, a small bottle of colatura, a glass of white wine, lemons and a majolica plate, seen from above.`
- **C03 Тропы и виды** — `A stone staircase climbing through lemon terraces, a hiker in the distance, a view down to the sea and a tiny domed church.`
- **C04 Море** — `Swimmers and a red umbrella on a small beach, turquoise water, a boat anchored near cliffs.`
- **C05 Праздники** — `Fireworks over a small harbour at night, people on the promenade, reflections on the water.`
- **C06 Практика** — `A blue coastal bus on a cliff road with a ferry below in the bay, a small road sign and a parking meter.`

### Места (3:4, + якорь стиля)
- **P01** `A small town square entered through an arch from the beach, café tables, a fountain, laundry above.`
- **P02** `A white baroque church with a green-and-yellow majolica dome and a bell tower high above the sea.`
- **P03** `A tiny ancient church facade with a bronze door, on a narrow square near the sea.`
- **P04** `A row of stone arches under a coastal road, wooden boats pulled up on the pebbles in front.`
- **P05** `A round medieval watchtower on a cliff top, a sea view to a neighbouring town far below.`
- **P06** `A narrow green valley with a stream, old stone mills and lemon terraces climbing up.`

### События (1:1, + якорь стиля)
- **E01** `A saint statue carried on shoulders towards the sea at dusk, candles, orange fireworks.`
- **E02** `Summer night on a town square: a small band playing, string lights, people dining.`
- **E03** `A Neapolitan nativity scene (presepe) built inside a stone alcove in a narrow lane, warm light.`
- **E04** `Lemon harvest: baskets full of lemons on a terrace, a ladder, people picking fruit.`

### Услуги (16:10, + якорь стиля)
- **S01 Жильё** — `A cozy room with an arched window over the sea, a majolica tiled floor, white linen.`
- **S02 Впечатления** — `A boat, a vintage scooter and a picnic basket on a coastal road above the sea.`
- **S03 Помощь в поездке** — `A suitcase with travel stickers, a ferry ticket and a car key on a cream table by the sea.`

### Текстуры и спецкартинки
- **X01 эталон стиля и текстура** — `Seamless square pattern of hand-painted majolica tiles with lemons, leaves and cobalt swirls, fine craquelure, soft watercolor edges.` + якорь (это первая генерация; дальше — референс для всех)
- **X02 панорама для футера** — `A single continuous line drawing in orange ink of the skyline of a tiny seaside town with a domed church, bell tower and arches, on flat navy #000A27 background, very wide 21:9.`
- **X03 страница 404** — `A lost lemon wearing a tiny backpack sitting on stone stairs looking at a map, whimsical, isolated on cream background.` + якорь

## 7. Что дальше

1. Greg генерирует X01 → утверждаем стиль → остальное пачками.
2. Я ставлю картинки в макет по кодам, затем делаем страницы: главная, журнал (с рубриками), места, события.
3. Объекты F01–F05 после снятия фона — в hero поверх края.
4. Логотип и сезонный «персонаж»-вид Атрани — в отдельной ветке.
