# Акварельный hero: инвентаризация сцены и черновой bake

Сцена `blender/Atrani-web.blend` (не изменялась), 12 декабря 2026.

## Где считалось

- Blender 5.3.0, `/Applications/Blender.app/Contents/MacOS/Blender`.
- Cycles, Metal, устройство «Apple M4 Pro (GPU - 20 cores)», 24 ГБ памяти.

## Файлы

| Файл | Что это |
| --- | --- |
| `draft-watercolor.webp` | черновой кадр, текстуры тайлятся в материале (так может работать шейдер на сайте) |
| `draft-watercolor-atlas.webp` | тот же кадр только из запечённых атласов (near 4096, far 2048) |
| `detail-atlas-vs-tiling.webp` | фрагмент: слева атласы, справа тайлинг |
| `ref-lit.webp`, `ref-albedo.webp`, `ref-classes.png`, `ref-lines.webp` | опорные кадры 2560x1440 со стартовой камеры сайта, белый фон |

Скрипты: `scripts/atrani-blender/watercolor_ref.py` (опорные кадры, `--inventory`),
`watercolor_bake.py` (bake, линии, кадр), `watercolor_lib.py`, `watercolor_textures.py` (заглушки).
Результаты bake лежат в `build/watercolor/` и в git не входят. Скрипту bake нужен готовый дневной
свет в `build/atrani-blender/` (`light-day-*.exr`, `terrain-albedo.png`).

## Камера

Стартовый вид сайта при 16:9, координаты glTF: глаз (192.387, 357.648, 845.999), цель
(-16.425, 43.490, 8.497), fov 12°. `heroCamera` в манифесте устарела: `framing.ts` её не использует.

## Классы

| Класс | Граней | Треугольников | Площадь, м² | Текстура |
| --- | ---: | ---: | ---: | --- |
| hills | 36113 | 36113 | 1193614 | 10_26AM-2 и 10_26AM-3 на скалах |
| facades | 75952 | 89478 | 397706 | 10_24AM-2 |
| vegetation | 40808 | 41234 | 85083 | 10_26AM-2 |
| stone | 13039 | 13482 | 25617 | 10_27AM |
| paving | 11051 | 11152 | 23107 | 10_24AM-2 |
| beach | 18081 | 18427 | 21860 | 10_24AM-2 (своей нет) |
| roofs | 2736 | 3429 | 17782 | 10_25AM |
| terraces | 20668 | 27289 | 17235 | 10_24AM-2 |
| rocks | 9876 | 9876 | 8239 | 10_26AM-3 |
| other | 43953 | 51709 | 4996 | 10_24AM-2 |
| shutters | 15226 | 15226 | 4785 | 10_24AM-2 |
| glass | 3619 | 3654 | 4776 | 10_24AM-2 |
| majolica | 12520 | 12520 | 710 | 10_24AM-2 |
| sea | 856 | 966 | 107 | 10_24AM-2 (ручей); море: 10_25AM-2 и 10_26AM |

## Объекты и материалы

| Объект | Материал | Класс | Атлас | Цвет | Граней | Треугольников | Площадь, м² |
| --- | --- | --- | --- | --- | ---: | ---: | ---: |
| boat.000 | Legno, tessuti e vernici | other | near | COLOR_0 | 59 | 59 | 24 |
| boat.001 | Legno, tessuti e vernici | other | near | COLOR_0 | 59 | 59 | 24 |
| boat.002 | Legno, tessuti e vernici | other | near | COLOR_0 | 59 | 59 | 24 |
| boat.003 | Legno, tessuti e vernici | other | near | COLOR_0 | 59 | 59 | 24 |
| boat.004 | Legno, tessuti e vernici | other | near | COLOR_0 | 59 | 59 | 30 |
| boat.005 | Legno, tessuti e vernici | other | near | COLOR_0 | 59 | 59 | 19 |
| glass | Vetri delle finestre | glass | none | COLOR_0 | 3619 | 3654 | 4776 |
| gull | Legno, tessuti e vernici | other | none | COLOR_0 | 42 | 42 | 2 |
| lamps | Lampadine e fanali | other | none | COLOR_0 | 5544 | 8508 | 667 |
| landmarks | Calce e colori del borgo | other | near | COLOR_0 | 1645 | 1994 | 217 |
| landmarks | Calce e colori del borgo | facades | near | COLOR_0 | 4625 | 4986 | 19710 |
| landmarks | Calce e colori del borgo | roofs | near | COLOR_0 | 27 | 52 | 26 |
| landmarks | Calce e colori del borgo | terraces | near | COLOR_0 | 665 | 731 | 2983 |
| landmarks | Calce e colori del borgo | vegetation | near | COLOR_0 | 390 | 434 | 151 |
| landmarks | Coppi della Maddalena | IMG_2182 | roofs | near | COLOR_0 | 50 | 50 | 2058 |
| landmarks | Maiolica delle cupole | majolica | near | COLOR_0 | 12520 | 12520 | 710 |
| landmarks | Pietra, sabbia e selciato | roofs | near | COLOR_0 | 34 | 68 | 370 |
| landmarks | Pietra, sabbia e selciato | paving | near | COLOR_0 | 25 | 50 | 81 |
| props | Calce e colori del borgo | other | near | COLOR_0 | 18282 | 20008 | 2849 |
| props | Figura | terracotta | other | near | COLOR_0 | 1344 | 2352 | 2 |
| props | Legno, tessuti e vernici | other | near | COLOR_0 | 7191 | 7191 | 276 |
| props | Poltrona | smalto rosso | other | near | COLOR_0 | 392 | 752 | 9 |
| props | Capelli | terra bruna | other | near | COLOR_0 | 112 | 196 | 0 |
| props | Costume | ocra | other | near | COLOR_0 | 112 | 196 | 0 |
| props | Pannello ceramico | IMG_9572 | other | near | COLOR_0 | 4 | 8 | 4 |
| props | Pietra, sabbia e selciato | other | near | COLOR_0 | 140 | 280 | 332 |
| props | Basamento | pietra grigia | other | near | COLOR_0 | 6 | 12 | 9 |
| shore | Calce e colori del borgo | other | near | COLOR_0 | 6386 | 6386 | 287 |
| shore | Calce e colori del borgo | stone | near | COLOR_0 | 5571 | 5981 | 7216 |
| shore | Calce e colori del borgo | vegetation | near | COLOR_0 | 2422 | 2422 | 274 |
| shore | Muratura delle arcate | stone | near | COLOR_0 | 4084 | 4100 | 15812 |
| shore | Pietra, sabbia e selciato | stone | near | COLOR_0 | 718 | 731 | 1159 |
| shore | Pietra, sabbia e selciato | paving | near | COLOR_0 | 5186 | 5262 | 8494 |
| shore | Pietra, sabbia e selciato | beach | near | COLOR_0 | 17335 | 17681 | 7833 |
| shore | Pietra, sabbia e selciato | vegetation | near | COLOR_0 | 70 | 70 | 636 |
| shore | Pietra, sabbia e selciato | sea | near | COLOR_0 | 856 | 966 | 107 |
| shore | Scoglio calcareo | rocks | near | COLOR_0 | 9876 | 9876 | 8239 |
| terrain | Calce e colori del borgo | vegetation | far | COLOR_0 | 20640 | 20640 | 78211 |
| terrain | Monte Aureo e Monte Civita | macchia e calcare | hills | far | атлас (COLOR_0 белый) | 34072 | 34072 | 1148893 |
| terrain | Ghiaia vulcanica | beach | far | атлас (COLOR_0 белый) | 746 | 746 | 14027 |
| terrain | Pietra dei vicoli | hills | far | атлас (COLOR_0 белый) | 2041 | 2041 | 44721 |
| town | Calce e colori del borgo | other | near | COLOR_0 | 2399 | 3430 | 193 |
| town | Calce e colori del borgo | facades | near | COLOR_0 | 71327 | 84492 | 377997 |
| town | Calce e colori del borgo | roofs | near | COLOR_0 | 1146 | 1780 | 14980 |
| town | Calce e colori del borgo | terraces | near | COLOR_0 | 19850 | 26310 | 12832 |
| town | Calce e colori del borgo | vegetation | near | COLOR_0 | 16853 | 17235 | 2565 |
| town | Calce e colori del borgo | shutters | near | COLOR_0 | 15226 | 15226 | 4785 |
| town | Coppi della Maddalena | IMG_2182 | roofs | near | COLOR_0 | 1479 | 1479 | 348 |
| town | Coppi della Maddalena | IMG_2182 | terraces | near | COLOR_0 | 153 | 248 | 1419 |
| town | Pietra, sabbia e selciato | paving | near | COLOR_0 | 5840 | 5840 | 14532 |
| town | Pietra, sabbia e selciato | vegetation | near | COLOR_0 | 433 | 433 | 3246 |
| town | Muratura delle arcate | stone | near | COLOR_0 | 2666 | 2670 | 1431 |

На сайте цвет = COLOR_0 x атлас света. На рельефе COLOR_0 белый, а дальний атлас уже хранит цвет x свет.

## Картинки Грега (`3dTextures/`, только чтение)

Имена файлов: `Generated Image December 12, 2026 - <метка>.jpg`. Все 2048x2048, кроме первой (2336x1752).

| Метка | Что на ней | Куда идёт |
| --- | --- | --- |
| 10_23AM | нарисованный вид Атрани | образец стиля, в bake не входит |
| 10_24AM | бумага | лист под кадром |
| 10_24AM-2 | нейтральная заливка | фасады, террасы, мощение, пляж, мелочи |
| 10_25AM | черепица | крыши |
| 10_25AM-2 | бирюзовая вода | море у берега |
| 10_26AM | тёмно-синяя вода | море на глубине |
| 10_26AM-2 | зелень | холмы, растения |
| 10_26AM-3 | скала | скалы на холмах, камни у воды |
| 10_27AM | каменная кладка | виадук, подпорные стены |

Швы: перепад между противоположными краями у восьми квадратных текстур в 1,3-2 раза больше, чем между
соседними пикселями внутри. На кадре швов не видно. Отдельной текстуры галечного пляжа нет.

## Время

- Bake near 4096 и far 2048 (32 сэмпла), линии и кадр из атласов: 59.0 с
  (near 13.1 + 22.0, far 1.8 + 2.1, линии 2.0, заливка 2.8, чернила 11.9, сборка 1.5).
- Кадр с тайлингом: 18.4 с.

## Линии

- Кадр рисует Freestyle. Эти линии зависят от камеры, на сайт их перенести нельзя.
- Для сайта выгружены рёбра, не зависящие от камеры: грани с поворотом больше 40°, двойные линии фасок
  слиты. 37 127 отрезков, `lines.glb` 1,19 МБ, в int16 около 446 КБ. Их можно рисовать в three.js
  толстыми линиями. В браузере это ещё не проверено.
- Силуэты купола, камней и деревьев зависят от вида, их должен рисовать шейдер сайта.
- Модификатор Line Art не проверялся. Его штрихи строятся для одной камеры, а камера hero двигается.

## Что важно для сайта

- Одних атласов мало: на холмах около 0,5 м на тексель, мазки размываются. Лучше хранить в атласах тени
  и кромки заливок, а картинки тайлить в шейдере.
- Шейдер рельефа `PAPER_TERRAIN` (`materials.ts`) красит холмы своими цветами и не берёт цвет атласа.
  Для акварельного режима его надо отключить.
- Дрожание линий, бумага и рваный край листа сделаны в экранных координатах, на сайте это постобработка.
- Вода на кадре неподвижна.

## Известные недостатки черновика

- Часть карнизов обведена двойной линией.
- Ряды деревьев на террасах остаются гранёными кружками: такова геометрия сцены.
- Пляж раскрашен нейтральной заливкой.
