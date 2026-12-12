# Акварельный 3D-город на hero: варианты

Декабрь 2026. Прототип: ветка `claude/project-thread-7l39d6`, файл `src/scripts/atrani-blender/watercolor.ts`,
включается параметром `?wc` в адресе (`/?wc`, `/?wc=paper` — с бумажным листом вместо прозрачного фона).
Без параметра сайт работает как раньше.

## Что сейчас на hero

- `public/models/atrani-blender/town.glb`: 335 тыс. треугольников, цвет домов в вершинах.
- Свет и тени запечены в атласы `light-day-near` / `light-night-near` (4096²) и `far` (2048²).
- Поверх: день/ночь, праздничная подсветка арок, вода, лодки, чайки, облака, фейерверки и цветной дым (`fireworks.ts`).

**Почему «дать текстуры Nano Banana» напрямую не сработает.** Атлас — это тысячи мелких островков
развёртки (см. `atlas.png`). Nano Banana перерисует картинку целиком: островки поплывут,
на стыках граней пойдут швы, а дома окрасятся «чужими» кусками. Поэтому Nano Banana полезна не для
перекраски атласа, а для картинок без привязки к геометрии: бумага, мазки, кляксы, дым, эталон палитры.

## Вариант A. Чистый шейдер (прототип уже работает)

Пост-обработка поверх готового кадра, сам город и все слои не трогаются:

1. Лёгкое «дрожание руки» (wobble) и смена рисунка несколько раз в секунду, как перерисованные кадры.
2. Фильтр Кувахары: плоские пятна краски вместо гладких градиентов.
3. Мазки вдоль форм (по направлению контуров), растекание цветов (wet-in-wet).
4. Затемнение пигмента на стыках цветов, грануляция, фактура бумаги.
5. Рваный «мокрый» край силуэта с тёмной линией высыхания.
6. Палитра веселее: насыщеннее, теплее днём, ультрамарин в тенях; ночью тёмно-синяя бумага.

Плюсы: работает с днём/ночью, праздником, фейерверками, поворотом камеры; ноль новых ассетов; всё
настраивается ползунками. Минусы: нагрузка на видеокарту (на телефонах нужен пониженный радиус или
половинное разрешение); «процедурный» вид, до ручной живописи Disco Elysium не дотягивает.
Доводка: 2–4 дня (анизотропная Кувахара для длинных мазков, режим для телефонов, настройки, тесты).

## Вариант B. Гибрид: шейдер + текстуры из Nano Banana (рекомендую)

Тот же шейдер, но «материал» для него рисует Nano Banana:

- лист акварельной бумаги (бесшовный) вместо шума;
- набор настоящих мазков кистью: шейдер штампует их вдоль форм, это и даёт ощущение Disco Elysium;
- спрайты кляксы-взрыва и дыма для фейерверков (см. ниже);
- эталон палитры: ты перерисовываешь `ref-render-day.png` в Nano Banana, я строю из пары
  «рендер → акварель» цветовую таблицу (LUT), и город на сайте получает ровно ту палитру, что понравилась.

Плюсы: живописность заметно выше, палитра под контролем Greg, все интерактивные слои остаются.
Минусы: +10–15 генераций, чуть больше работы (3–5 дней). Риск низкий: если картинка не понравится,
шейдер просто вернётся к процедурной текстуре.

## Вариант C. Нарисованный кадр, спроецированный на модель

Nano Banana перерисовывает стартовый кадр целиком, картинка проецируется на город с позиции камеры.
Самый «ручной» вид, но только у стартового ракурса: камера ходит от −45° до +65°, при повороте
проекция расползается и нужен откат на шейдер. Nano Banana слегка сдвигает дома, поэтому совпадение
с геометрией придётся подгонять вручную, на день и ночь нужно по картинке. Риск высокий.
Реалистичное применение: красивый статичный постер (заглушка до загрузки 3D и на слабых телефонах).

## Фейерверки и дым в акварели

Сейчас частицы — светящиеся точки и цветной дым (`fireworks.ts`, один draw call). План:

- взрыв = клякса пигмента, которая раскрывается кольцом с тёмной линией высыхания;
- затем пигмент бледнеет, гранулирует и «впитывается» в бумагу (растворение через шум, а не прозрачность);
- дым = мягкие пятна wet-in-wet, которые расползаются по ветру и тают;
- цвет берём из текущей палитры залпа, спрайты белые и подкрашиваются в коде.

Можно процедурно (вариант A) или из спрайт-листов Nano Banana (вариант B).


## Обновление: Blender в связке, стиль «тушь + акварель» (12.12)

Картинки Greg из Nano Banana (логотип, вид на Атрани) — это стиль urban sketch: тонкие коричневые
контуры тушью, лёгкие прозрачные заливки, много белой бумаги. Под него прототип получил режим
`/?wc=ink` (линии контуров из глубины кадра + светлые заливки): `poc-ink-wash-day.png`,
`detail-ink-before-after.png`. Направление верное, но линии из экранного фильтра пока толстые и
«комковатые», а заливки рисуются заново в каждом кадре и слегка «плывут» при повороте камеры.

Это как раз то, что лучше сделать в Blender (файл `blender/Atrani-web.blend` и скрипты запекания
`scripts/atrani-blender/bake.py` уже есть):

1. **Запечь акварельные заливки в атлас.** Новый этап в `bake.py`: к запечённому свету добавляются
   неровность заливки, скопление пигмента на углах и рёбрах (AO / pointiness), тени с ультрамарином,
   зерно бумаги. Акварель «приклеена» к домам и не плывёт при движении камеры.
2. **Выгрузить линии туши как геометрию.** Line Art / острые рёбра зданий (углы, карнизы, арки,
   окна, купол) экспортируются тонкими линиями в GLB. Получаются чистые ровные штрихи, как на картинках.
   Браузер дорисовывает только силуэты, бумагу, рваный край и фейерверки.
3. **Nano Banana — эталон.** Чистый рендер из Blender с линиями (Freestyle) → Nano Banana перерисовывает
   его в стиле картинок Greg → по этой паре подбираем палитру и толщину линий.

Для пунктов 1–2 нужно запускать Blender на Mac Greg (Remote Control в папке Atraniru): запекание
final идёт на его видеокарте. Сначала делаю draft-запекание (быстро), показываю кадр, потом final.

## Промпты для Nano Banana

Все — на английском, так модель точнее. Картинки, помеченные «приложить», — из этой папки.

**0. Эталон в стиле твоих картинок** (приложить `ref-render-day.png` и твою картинку с видом Атрани)

> Repaint the first image in exactly the style of the second one: thin brown ink outlines drawn by hand,
> light transparent watercolor washes, lots of white paper showing, soft blue shadows. Keep the camera
> angle, the composition and every building, arch, road and boat exactly where they are. No text.

**1. Эталон стиля, день** (приложить `ref-render-day.png`)

> Repaint this exact image as a cheerful hand-painted watercolor illustration. Keep the composition, the
> camera angle and every building, road, arch, beach umbrella and boat exactly where they are. Loose,
> visible brush strokes in the spirit of Disco Elysium concept art, but sunny, light and joyful. Amalfi
> palette: terracotta roofs, pastel pink and ochre facades, cobalt shutters, turquoise sea, sage green
> terraces. Transparent washes with white paper showing through, darker pigment pooling at the edges of
> each wash, granulation, cold-press paper texture. No ink outlines, no text, no people, no new objects.

**2. Эталон стиля, ночь** (приложить `ref-render-night.png`)

> Repaint this exact image as a night watercolor illustration, same composition and every object in place.
> Deep ultramarine and indigo washes for the sky and sea, warm glowing windows painted as soft wet-in-wet
> yellow blooms, pink and violet festival light under the arches. Visible brush strokes, pigment pooling at
> edges, granulation, cold-press paper. Cheerful and magical, not gloomy. No text, no people.

**3. Бумага**

> Seamless tileable texture of cold-press watercolor paper, warm off-white (#F6EFE2), subtle fibres and
> tooth, perfectly even lighting, no stains, no shadows, no vignette, flat top-down scan, square.

**4. Мазки**

> A sheet of 12 separate watercolor brush strokes on a pure white background, one neutral grey pigment,
> arranged in an even 4 by 3 grid with space between them: flat wash strokes, dry-brush strokes, short
> dabs and round blobs, each with darker pigment at its edges and visible granulation. Flat scan, no shadows.

**5. Клякса-фейерверк (спрайт-лист)**

> A 4 by 4 grid sprite sheet on a pure black background showing, frame by frame, one drop of white
> watercolor pigment bursting outward and dissolving: a tight drop, a splash of radiating drips, a wide
> ragged ring bloom with a darker tide line, then pale granulated pigment fading away. One centred element
> per cell, identical cell size, nothing crossing the cell borders.

**6. Дым (спрайт-лист)**

> A 4 by 4 grid sprite sheet on a pure black background: a single puff of white watercolor smoke evolving
> from a dense soft blob into thin dissolving wisps, wet-in-wet bleeding edges, granulation. One centred
> element per cell, identical cell size, nothing crossing the cell borders.

Порядок: сначала 1 (можно 2–3 попытки), по ней решаем палитру; потом 3–6. Итого около 10–15 картинок.
Готовые файлы класть в `/mnt/project-files/watercolor-hero/nb/` с именами `nb-wc-<номер>.png`.

## Файлы в этой папке

- `current-day.png` — как сейчас.
- `poc-watercolor-day.png`, `poc-watercolor-night.png`, `poc-watercolor-day-clean.png` — прототип A.
- `detail-before-after.png` — крупно: церковь до и после.
- `ref-render-day.png`, `ref-render-night.png` — чистые рендеры для Nano Banana (промпты 1 и 2).
- `atlas.png` — запечённый атлас света (почему его нельзя просто перерисовать).
- `blender/` — опорные кадры, инвентаризация сцены и черновой кадр, собранный в Blender: см. `blender/inventory.md`.
