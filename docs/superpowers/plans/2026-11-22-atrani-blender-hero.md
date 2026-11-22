# Atrani Blender Hero Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Второй прототип hero для atrani.ru: город из `blender/Atrani.blend` в браузере, с запечённым светом, ограниченным вращением, днём и ночью, бликом, морем, чайками, облаками и фейерверками.

**Architecture:** Скрипты Blender без интерфейса делают из исходника рабочую копию, запекают свет в две пары атласов (день, ночь) и экспортируют сжатый glTF. В браузере three.js рисует модель неосвещаемым материалом «цвет вершины × текстура света», а блик, вода, огни и живность — отдельные шейдерные слои поверх. Страница-концепт использует обвязку главной 3GS и новый компонент hero.

**Tech Stack:** Blender 5.3 (Cycles, Python), three.js 0.187.0, Astro 7, gltf-transform + meshoptimizer (dev), sharp, Playwright, `node --test`.

**Spec:** `docs/superpowers/specs/2026-11-22-atrani-blender-hero-design.md`

## Global Constraints

- Не менять: `blender/Atrani.blend`, `src/scripts/atrani-live/`, `src/components/Hero.astro`, `src/pages/index.astro`, `src/pages/concept-atrani-live.astro`. Из 3GS можно только импортировать.
- Рабочее дерево `main` содержит незакоммиченный 3GS. Никаких `git stash`, `git reset`, `git checkout --`, `git clean`. Работать прямо в этом дереве, без worktree.
- **Коммиты только по прямой просьбе заказчика.** Шаг «Контрольная точка» в задачах — это прогон тестов и запись в журнал, не коммит.
- Blender: `/Applications/Blender.app/Contents/MacOS/Blender -b`. Сцена в метрах, ось Z вверх. Город занимает примерно x −177…119, y −70…264, z 0…138; камера `01 | Dal mare - Hero` стоит в (88, −303, 96).
- Бюджеты: модель + дневной свет + код сцены ≤ 4,5 МБ по сети; ночной свет ≤ 3 МБ; всего ≤ 8 МБ; заставки ≤ 150 КБ на все четыре; ≤ 60 вызовов отрисовки; ≤ 350 тыс. треугольников.
- Кадры: 60 в секунду на ноутбуке. Плотность пикселей ≤ 2.
- Камера в покое неподвижна. Блики широкие и мягкие, без мерцания на кромках.
- В сцене нет источников света и теней three.js: весь свет из атласов.
- При `prefers-reduced-motion: reduce` остаются только поворот и смена темы.
- Весь текст интерфейса на русском, берётся из `panoramaCopy` 3GS или добавляется в `src/scripts/atrani-blender/copy.ts`.
- Страница `/concept-atrani-blender` с `noindex`.
- Новые зависимости — только в `devDependencies`, кроме декодера meshopt, который уже входит в three (`three/examples/jsm/libs/meshopt_decoder.module.js`).
- Тесты запускаются `node --test tests/atrani-blender*.test.mjs`. Node 26 импортирует `.ts` напрямую, поэтому чистые модули (без импорта three и DOM) тестируются импортом.

## Review Focus

1. **WebGL2 пропал или контекст потерян посреди работы** — остаётся заставка, страница работает, в консоли нет необработанных ошибок. Тест в задаче 4.
2. **Модель или атлас не загрузились (404, обрыв сети)** — `data-state="fallback"`, без вечного индикатора загрузки. Тест в задаче 4.
3. **Тему переключили до того, как догрузился ночной атлас** — переход ждёт загрузки и не показывает чёрный город; повторные быстрые нажатия не ломают состояние. Тест в задаче 6.
4. **Жест на телефоне** — вертикальный свайп по сцене прокручивает страницу, горизонтальный вращает город; у пределов нет рывка. Тест в задаче 5.
5. **Hero ушёл с экрана или вкладка скрыта во время фейерверка** — отрисовка стоит, после возврата нет скачка времени и «взрыва» накопленных частиц. Тест в задаче 9.

---

## Файлы

```
scripts/atrani-blender/
  common.py          общие имена, пути, границы сцены
  prepare.py         исходник → blender/Atrani-web.blend
  bake.py            развёртка под свет и запекание дня и ночи
  export.py          GLB из рабочей копии
  pack.mjs           сжатие GLB, атласы в WebP, manifest.json
  verify.mjs         снимки Playwright и замеры
src/scripts/atrani-blender/
  copy.ts            тексты, которых нет в 3GS
  orbit.ts           чистая математика камеры и пределов
  theme.ts           чистая машина состояний день/ночь
  clock.ts           чистые часы сцены с паузой
  entry.ts           проверка WebGL2, ленивый импорт сцены
  scene.ts           сборка, цикл отрисовки, состояния
  load.ts            загрузка GLB и атласов
  materials.ts       неосвещаемый материал с атласом и бликом
  controls.ts        указатель, клавиатура, кнопки → orbit
  water.ts           плоскость моря
  glint.ts           параметры блика
  life.ts            чайки, облака, лодки, мигание огней
  fireworks.ts       дневные и ночные залпы
src/components/BlenderHero.astro
src/pages/concept-atrani-blender.astro
src/styles/atrani-blender.css
public/models/atrani-blender/   town.glb, light-*.webp, manifest.json
public/images/atrani-blender/   poster-*.webp
tests/atrani-blender.test.mjs          страница, бюджеты, манифест
tests/atrani-blender-logic.test.mjs    orbit, theme, clock
docs/concepts/atrani-blender.md        журнал решений
build/atrani-blender/                  промежуточные файлы, в .gitignore
```

## Контракт артефактов

Его производит задача 3, потребляют задачи 4–10.

`public/models/atrani-blender/town.glb` — сжатие meshopt. Корневые узлы с точными именами:

| Узел | Что внутри | Атлас |
|---|---|---|
| `terrain` | рельеф, растительность склонов | `far` |
| `town` | дома, улицы, лестницы, площадь | `near` |
| `landmarks` | церковь, купол, колокольня | `near` |
| `shore` | арки, виадук, дорога, пляж, скалы | `near` |
| `props` | зонтики, лежаки, машины, фигуры | `near` |
| `glass` | стёкла окон | нет |
| `lamps` | лампочки, фонари, иллюминация | нет |
| `boats` | дочерние узлы `boat.000`…, по одной лодке | `near` |
| `gull` | один меш чайки: тело и два крыла | нет |

Атрибуты вершин: `POSITION`, `NORMAL`, `COLOR_0` (цвет поверхности), `TEXCOORD_0` (координаты в атласе света; у узлов без атласа отсутствует), `_PHASE` (число 0…1, одно на исходный объект; есть только у `glass` и `lamps`). Система координат после экспорта: Y вверх, метры, начало в исходном начале сцены.

Атласы света: `light-{day|night}-{near|far}.webp` и уменьшенные `light-{day|night}-{near|far}.m.webp` для узких экранов. Размеры: `near` 4096 и 2048, `far` 2048 и 1024. Кодировка: sRGB, значение = освещённость ÷ `lightScale`, обрезанная до 1.

`manifest.json`:

```json
{
  "version": 1,
  "quality": "draft | final",
  "lightScale": 2.0,
  "bounds": { "min": [x, y, z], "max": [x, y, z] },
  "focus": [x, y, z],
  "heroCamera": { "position": [x, y, z], "fovDeg": 0 },
  "seaLevel": 0,
  "limits": { "azimuthDeg": [-65, 65], "polarDeg": [8, 60] },
  "triangles": 0,
  "files": { "town.glb": 0, "light-day-near.webp": 0 }
}
```

`files` — размер каждого файла в байтах. `limits` заполняются значениями по умолчанию в задаче 3 и уточняются в задаче 10.

---

### Task 1: Рабочая копия макета

**Files:**
- Create: `scripts/atrani-blender/common.py`, `scripts/atrani-blender/prepare.py`
- Modify: `.gitignore` (добавить `build/atrani-blender/` и `blender/Atrani-web.blend`), `package.json` (скрипт `atrani-blender:prepare`)
- Test: `tests/atrani-blender.test.mjs`

**Interfaces:**
- Produces: `blender/Atrani-web.blend` с коллекциями `terrain`, `town`, `landmarks`, `shore`, `props`, `glass`, `lamps`, `boats`, `gull` (в каждой, кроме `boats`, один объединённый меш с тем же именем); `build/atrani-blender/prepare.json` вида `{ "triangles": { "<group>": n }, "total": n, "bounds": {...}, "focus": [...], "heroCamera": {...}, "boats": n }`.
- `common.py` экспортирует: `GROUPS` (кортеж девяти имён), `SOURCE`, `WORK`, `BUILD_DIR`, `OUT_DIR`, `FRAME` — прямоугольник обрезки рельефа `(x_min, y_min, x_max, y_max)`.

- [ ] **Step 1: Написать падающий тест**

```js
test('prepare report keeps the scene inside its budget', t => {
  const p = 'build/atrani-blender/prepare.json';
  if (!existsSync(p)) { t.skip('Run npm run atrani-blender:prepare'); return; }
  const r = JSON.parse(readFileSync(p, 'utf8'));
  assert.deepEqual(Object.keys(r.triangles).sort(),
    ['boats','glass','gull','lamps','landmarks','props','shore','terrain','town']);
  assert.ok(r.total <= 350_000, `triangles: ${r.total}`);
  assert.ok(r.triangles.terrain <= 60_000);
  assert.ok(r.bounds.max[0] - r.bounds.min[0] <= 1400);
  assert.ok(r.boats >= 6);
});
test('the source blend is never written', () => {
  const src = readFileSync('scripts/atrani-blender/prepare.py', 'utf8');
  assert.match(src, /save_as_mainfile/);
  assert.doesNotMatch(src, /save_mainfile\(\s*\)/);
});
```

- [ ] **Step 2: Запустить и убедиться, что второй тест падает**

Run: `node --test tests/atrani-blender.test.mjs`
Expected: FAIL, файла `prepare.py` нет.

- [ ] **Step 3: Написать `common.py` и `prepare.py`**

`prepare.py` открывает `SOURCE`, сразу сохраняет как `WORK` и дальше работает только с копией. Порядок действий:

1. Применить все модификаторы (`NODES`, `BEVEL`) и сделать данные мешей единоличными.
2. Удалить меш `Mar Tirreno | baia di Atrani`, все камеры кроме `01 | Dal mare - Hero`, анимации крыльев.
3. Обрезать `Valle del Dragone | rilievo TINITALY` и растительность по `FRAME`. Начальное значение `FRAME = (-560, -140, 520, 760)`; оно уточняется в задаче 10. Упростить рельеф модификатором Decimate до ≤ 60 тыс. треугольников, сохраняя силуэт гребней.
4. Запечь цвет поверхности каждого материала в атрибут цвета вершин `albedo` (Cycles, проход `DIFFUSE` только `COLOR`, цель `VERTEX_COLORS`). Процедурный шум при этом усредняется — так и задумано.
5. Гротеск, значения по умолчанию: колокольня и купол × 1,12 по высоте и × 1,06 в плане относительно своего основания; лодки, зонтики, чайка × 1,15; насыщенность `albedo` у `town`, `props` × 1,12; склоны `terrain` × 1,10 по Z выше отметки 60 м.
6. Записать `_PHASE`: одно случайное число на исходный объект стекла или лампы, зерно генератора фиксировано (`random.seed(1837)`).
7. Разложить объекты по группам по исходным коллекциям и материалам, объединить каждую группу в один меш. Лодки не объединять, назвать `boat.000`…. Из чаек оставить одну, остальные удалить.
8. Удалить грани, которые не видны ни с одного допустимого ракурса: низ рельефа, дно под пляжем.
9. Записать `prepare.json`. `focus` — точка над набережной: центр `shore` по X и Y, Z = 20.

- [ ] **Step 4: Запустить подготовку и тесты**

Run: `npm run atrani-blender:prepare && node --test tests/atrani-blender.test.mjs`
Expected: PASS; `git status --short blender/Atrani.blend` пуст.

- [ ] **Step 5: Посмотреть результат глазами**

Отрендерить один кадр из камеры `01 | Dal mare - Hero` рабочей копии (Cycles, 16 сэмплов, 1200 × 667) в `build/atrani-blender/prepare-check.png` и сравнить с `blender/Atrani.png`: город на месте, нет пропавших домов, гротеск заметен, но не карикатурен.

- [ ] **Step 6: Контрольная точка**

Записать в `docs/concepts/atrani-blender.md` числа из `prepare.json` и принятые значения гротеска.

---

### Task 2: Запекание света

**Files:**
- Create: `scripts/atrani-blender/bake.py`
- Modify: `package.json` (скрипт `atrani-blender:bake`)
- Test: `tests/atrani-blender.test.mjs`

**Interfaces:**
- Consumes: `WORK`, `GROUPS`, `BUILD_DIR` из `common.py`; коллекции задачи 1.
- Produces: в рабочей копии у групп `terrain`, `town`, `landmarks`, `shore`, `props`, `boats` — UV-слой `light`; файлы `build/atrani-blender/light-{day|night}-{near|far}.exr` (линейные, без цвета поверхности); `build/atrani-blender/bake.json` вида `{ "quality": "draft|final", "lightScale": 2.0, "atlases": { "near": 4096, "far": 2048 } }`.
- CLI: `Blender -b blender/Atrani-web.blend --python scripts/atrani-blender/bake.py -- --quality draft|final`.

- [ ] **Step 1: Написать падающий тест**

```js
test('bake produces four linear atlases', t => {
  const p = 'build/atrani-blender/bake.json';
  if (!existsSync(p)) { t.skip('Run npm run atrani-blender:bake'); return; }
  const b = JSON.parse(readFileSync(p, 'utf8'));
  assert.equal(b.atlases.near, 4096); assert.equal(b.atlases.far, 2048);
  assert.ok(b.lightScale >= 1 && b.lightScale <= 4);
  for (const f of ['day-near','day-far','night-near','night-far'])
    assert.ok(statSync(`build/atrani-blender/light-${f}.exr`).size > 100_000, f);
});
```

- [ ] **Step 2: Написать `bake.py`**

- Развёртка: `near` — общий атлас групп `town`, `landmarks`, `shore`, `props`, `boats`; `far` — группа `terrain`. Smart UV Project с отступом между островами не меньше 4 пикселей при 2048. Перед упаковкой масштаб островов умножить: `landmarks` × 2,0, `shore` × 1,5, `town` × 1,0, `props` × 0,6.
- Проход: Cycles `DIFFUSE` с `DIRECT` и `INDIRECT`, без `COLOR`. Поле растекания 8 пикселей.
- День: солнце `Sole del mattino` как в исходнике, мир `Cielo di costa`, коллекция `Luci serali` выключена, свечение ламп 0.
- Ночь: солнце выключено; мир — ровный тёмно-синий `(0.012, 0.02, 0.05)` силой 1; `Luci serali` включена; материал `Lampadine e fanali` светится с силой 8; стёкла с `_PHASE < 0.45` светятся тёплым `(1.0, 0.72, 0.38)` с силой 3.
- Качество: `draft` — 16 сэмплов, атласы 1024 и 512, шумоподавление включено; `final` — 256 сэмплов, 4096 и 2048, шумоподавление включено. В `bake.json` для `draft` всё равно писать целевые размеры 4096 и 2048: уменьшенные черновики растягиваются при упаковке.
- `lightScale` = 99-й процентиль яркости дневного атласа `near`, округлённый вверх до 0,5.

- [ ] **Step 3: Запустить черновое запекание и тесты**

Run: `npm run atrani-blender:bake -- --quality draft && node --test tests/atrani-blender.test.mjs`
Expected: PASS. Засечь время и записать в журнал.

- [ ] **Step 4: Посмотреть атласы**

Сконвертировать четыре EXR в PNG предпросмотра и открыть: нет чёрных островов, нет резких швов на фасадах церкви, ночной атлас не чёрный — видны пятна света у фонарей и окон.

- [ ] **Step 5: Контрольная точка**

---

### Task 3: Экспорт и упаковка

**Files:**
- Create: `scripts/atrani-blender/export.py`, `scripts/atrani-blender/pack.mjs`
- Modify: `package.json` (dev-зависимости `@gltf-transform/core`, `@gltf-transform/extensions`, `@gltf-transform/functions`, `meshoptimizer`; скрипты `atrani-blender:pack` и `atrani-blender:build` = prepare → bake → pack)
- Test: `tests/atrani-blender.test.mjs`

**Interfaces:**
- Consumes: рабочая копия после задач 1–2, `prepare.json`, `bake.json`, четыре EXR.
- Produces: всё из раздела «Контракт артефактов».

- [ ] **Step 1: Написать падающие тесты**

```js
const dir = 'public/models/atrani-blender';
test('manifest matches the artifact contract', () => {
  const m = JSON.parse(readFileSync(`${dir}/manifest.json`, 'utf8'));
  assert.equal(m.version, 1);
  assert.ok(m.triangles <= 350_000);
  assert.deepEqual(m.limits, { azimuthDeg: [-65, 65], polarDeg: [8, 60] });
  for (const f of Object.keys(m.files)) assert.equal(statSync(`${dir}/${f}`).size, m.files[f], f);
});
test('network budgets hold', () => {
  const m = JSON.parse(readFileSync(`${dir}/manifest.json`, 'utf8'));
  const s = n => m.files[n];
  const day = s('town.glb') + s('light-day-near.webp') + s('light-day-far.webp');
  const night = s('light-night-near.webp') + s('light-night-far.webp');
  assert.ok(day <= 4_150_000, `day: ${day}`);          // 4.5 МБ минус 350 КБ кода
  assert.ok(night <= 3_000_000, `night: ${night}`);
  const dayM = s('town.glb') + s('light-day-near.m.webp') + s('light-day-far.m.webp');
  assert.ok(dayM <= 3_000_000, `mobile day: ${dayM}`);
});
test('glb exposes the nine named groups', async () => {
  const { NodeIO } = await import('@gltf-transform/core');
  const { EXTMeshoptCompression } = await import('@gltf-transform/extensions');
  const { MeshoptDecoder } = await import('meshoptimizer');
  const io = new NodeIO().registerExtensions([EXTMeshoptCompression]).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const doc = await io.read(`${dir}/town.glb`);
  const names = doc.getRoot().listScenes()[0].listChildren().map(n => n.getName()).sort();
  assert.deepEqual(names, ['boats','glass','gull','lamps','landmarks','props','shore','terrain','town']);
  const glass = doc.getRoot().listNodes().find(n => n.getName() === 'glass').getMesh().listPrimitives()[0];
  assert.ok(glass.getAttribute('_PHASE')); assert.ok(glass.getAttribute('COLOR_0'));
});
```

- [ ] **Step 2: Написать `export.py`**

Экспорт glTF из рабочей копии: Y вверх, без материалов, камер, света и анимаций; `albedo` → `COLOR_0`, слой `light` → `TEXCOORD_0`, пользовательский атрибут `_PHASE` сохраняется. Результат — `build/atrani-blender/town.raw.glb`.

- [ ] **Step 3: Написать `pack.mjs`**

- gltf-transform: `dedup`, `weld`, `quantize` (позиции 14 бит, нормали 8, цвет 8, UV 12), `meshopt` уровня `high`. Запись в `public/models/atrani-blender/town.glb`.
- Атласы: EXR → делить на `lightScale` → обрезать до 1 → sRGB → WebP качеством 82 через sharp; варианты `.m.webp` вдвое меньше. Если sharp не читает EXR, `bake.py` дополнительно сохраняет 16-битные PNG, и `pack.mjs` читает их.
- Если ночные атласы не укладываются в 3 МБ — снижать качество до 70, затем уменьшить ночной `near` до 2048.
- Записать `manifest.json`; `limits` по умолчанию `{ azimuthDeg: [-65, 65], polarDeg: [8, 60] }`, но не перезаписывать `limits`, если файл уже существует и в нём другие значения.

- [ ] **Step 4: Запустить и проверить**

Run: `npm run atrani-blender:pack && node --test tests/atrani-blender.test.mjs`
Expected: PASS.

- [ ] **Step 5: Контрольная точка**

Записать в журнал размеры файлов из манифеста.

---

### Task 4: Страница, загрузка и первый кадр

**Files:**
- Create: `src/components/BlenderHero.astro`, `src/pages/concept-atrani-blender.astro`, `src/styles/atrani-blender.css`, `src/scripts/atrani-blender/{copy,entry,scene,load,materials,clock}.ts`
- Test: `tests/atrani-blender.test.mjs`, `tests/atrani-blender-logic.test.mjs`

**Interfaces:**
- Consumes: контракт артефактов.
- Produces:
  - `load.ts`: `loadManifest(): Promise<Manifest>`; `loadTown(): Promise<THREE.Group>`; `loadLight(theme: 'day' | 'night', small: boolean): Promise<{ near: THREE.Texture; far: THREE.Texture }>`; тип `Manifest` по схеме из контракта.
  - `materials.ts`: `createLitMaterial(): THREE.ShaderMaterial` с униформами `uDay`, `uNight` (sampler2D), `uMix` (0 день … 1 ночь), `uLightScale`, а также заготовленными под задачу 8 `uGlintDir` (vec3), `uGlintPos` (float), `uGlintStrength` (float, по умолчанию 0).
  - `clock.ts`: `createClock(): { tick(nowMs: number): number; pause(): void; resume(nowMs: number): void; readonly time: number }` — `tick` возвращает шаг в секундах, не больше 0,1; после `resume` первый шаг равен 0.
  - `scene.ts`: `mount(viewport: HTMLElement): Promise<() => void>`; тип `Layer = { update(dt: number, time: number): void; dispose(): void }`; `mount` держит массив слоёв, в который задачи 5–9 добавляют свои.
  - Разметка: `[data-blender-viewport]` с `data-state` из набора `loading | starting | ready | fallback`, `canvas[data-blender-canvas]`, кнопки `[data-turn="left|right|up|down"]`, `[data-reset]`, `[data-moment="fireworks"]`, `[data-blender-theme][data-theme-toggle]`.
  - Отладочный объект `window.__atraniBlender = { state, drawCalls, triangles, fps, time }`.

- [ ] **Step 1: Написать падающие тесты**

```js
// tests/atrani-blender.test.mjs
test('concept page is noindex and carries every control', () => {
  const page = readFileSync('src/pages/concept-atrani-blender.astro', 'utf8');
  const hero = readFileSync('src/components/BlenderHero.astro', 'utf8');
  assert.match(page, /noindex/); assert.match(page, /layouts\/Layout\.astro/);
  for (const t of ['data-blender-viewport','data-blender-canvas','data-turn="left"','data-turn="right"',
    'data-turn="up"','data-turn="down"','data-reset','data-moment="fireworks"','data-theme-toggle','aria-describedby'])
    assert.ok(hero.includes(t), t);
  assert.doesNotMatch(hero, /PanoramaStatistics|data-statistics-toggle/);
});
test('3GS files are not imported for anything but copy and icons', () => {
  for (const f of readdirSync('src/scripts/atrani-blender')) {
    const s = readFileSync(`src/scripts/atrani-blender/${f}`, 'utf8');
    assert.doesNotMatch(s, /atrani-live\/(?!copy)/, f);
    assert.doesNotMatch(s, /(DirectionalLight|PointLight|AmbientLight|shadowMap)/, f);
  }
});
// tests/atrani-blender-logic.test.mjs
import { createClock } from '../src/scripts/atrani-blender/clock.ts';
test('clock clamps long gaps and resumes without a jump', () => {
  const c = createClock();
  c.tick(0); assert.equal(c.tick(16), 0.016);
  assert.equal(c.tick(5016), 0.1);
  c.pause(); c.resume(60_000); assert.equal(c.tick(60_000), 0);
  assert.ok(Math.abs(c.tick(60_016) - 0.016) < 1e-9);
});
```

- [ ] **Step 2: Запустить и убедиться, что тесты падают**

Run: `node --test tests/atrani-blender*.test.mjs`

- [ ] **Step 3: Сделать страницу и компонент**

`concept-atrani-blender.astro`: `Layout` с `noindex`, затем `BlenderHero`, затем `Marquee` и `Experiences` с главной. `BlenderHero.astro` повторяет структуру `Hero.astro` (те же классы `.atrani-hero`, `.model-stage`, `.round`, те же `CityControlIcon`), но без `PanoramaStatistics`, без кнопки приближения и автооблёта; группа поворота — четыре стрелки и сброс. Стили — в `atrani-blender.css`, общие правила скопировать из `<style>` `Hero.astro`. Заставка — `/images/atrani-blender/poster-{day|night}[-mobile].webp`; до задачи 10 это временные копии заставок 3GS.

- [ ] **Step 4: Сделать загрузку и сцену**

- `entry.ts` повторяет логику `src/scripts/atrani-live/entry.ts` с селектором `[data-blender-viewport]`.
- `scene.ts`: `WebGLRenderer` с `alpha: true`, `antialias: true`, sRGB-выход, без тональной компрессии. Камера — перспективная, стартует из `manifest.heroCamera`. Плотность пикселей `min(devicePixelRatio, 2, sqrt(3_200_000 / (w·h)))`. Узкий экран (`innerWidth < 768`) грузит варианты `.m.webp`.
- Материал: `цвет = COLOR_0 × mix(texture(uDay), texture(uNight), uMix) × uLightScale`. Узлы `terrain` используют атлас `far`, остальные с `TEXCOORD_0` — `near`. `glass` и `lamps` на этом шаге рисуются плоским `COLOR_0`.
- Состояние `ready` ставится после первого отрисованного кадра с дневным атласом. Любая ошибка загрузки и событие `webglcontextlost` → `fallback` и остановка цикла.
- Цикл: `IntersectionObserver` и `visibilitychange` вызывают `clock.pause()` и `clock.resume()`; пока hero не виден, кадры не запрашиваются. Отрисовка идёт только когда что-то изменилось или есть активные слои.
- Уборка: `mount` возвращает функцию, которая снимает слушатели и освобождает ресурсы; `entry.ts` вызывает её на `astro:before-swap` и `pagehide`.

- [ ] **Step 5: Проверить в браузере**

Открыть `/concept-atrani-blender` через предпросмотр `atrani-dev`. Ожидается: заставка, затем город с запечённым дневным светом в том же ракурсе; `__atraniBlender.drawCalls <= 60`; в консоли нет ошибок. Затем через Playwright проверить отказы (Review Focus 1 и 2): заблокировать `**/town.glb` → `data-state="fallback"`; вызвать `WEBGL_lose_context.loseContext()` → `fallback`, без необработанных ошибок.

- [ ] **Step 6: Прогнать тесты и контрольная точка**

Run: `node --test tests/atrani-blender*.test.mjs`
Expected: PASS.

---

### Task 5: Вращение с пределами

**Files:**
- Create: `src/scripts/atrani-blender/orbit.ts`, `src/scripts/atrani-blender/controls.ts`
- Modify: `src/scripts/atrani-blender/scene.ts`
- Test: `tests/atrani-blender-logic.test.mjs`

**Interfaces:**
- Produces в `orbit.ts` (без импортов):
  - `type Limits = { azimuth: [number, number]; polar: [number, number] }` — радианы; азимут 0 = вид из `heroCamera`, полярный угол = возвышение над горизонтом.
  - `type Orbit = { azimuth: number; polar: number; va: number; vp: number }`
  - `createOrbit(start: { azimuth: number; polar: number }): Orbit`
  - `drag(o: Orbit, dAz: number, dPol: number, l: Limits): void` — за пределом смещение умножается на 0,35 (резинка), максимум на 6° дальше предела.
  - `step(o: Orbit, dt: number, l: Limits, held: boolean): boolean` — инерция с затуханием 4 с⁻¹; когда указатель отпущен, пружина возвращает внутрь пределов за ≈ 0,4 с; возвращает `true`, пока есть движение.
  - `position(o: Orbit, focus: [number, number, number], distance: number): [number, number, number]`
  - `classifyGesture(dx: number, dy: number): 'orbit' | 'scroll' | 'undecided'` — до 8 пикселей `undecided`; затем `scroll`, если `|dy| > 1.2·|dx|`, иначе `orbit`.
- `controls.ts`: `createControls(viewport: HTMLElement, orbit: Orbit, limits: Limits, reducedMotion: boolean): Layer & { reset(): void }`.

- [ ] **Step 1: Написать падающие тесты**

```js
import { createOrbit, drag, step, position, classifyGesture } from '../src/scripts/atrani-blender/orbit.ts';
const rad = d => d * Math.PI / 180;
const L = { azimuth: [rad(-65), rad(65)], polar: [rad(8), rad(60)] };
test('drag past a limit stretches at most 6 degrees', () => {
  const o = createOrbit({ azimuth: 0, polar: rad(17) });
  for (let i = 0; i < 400; i++) drag(o, rad(2), 0, L);
  assert.ok(o.azimuth > rad(65) && o.azimuth <= rad(71) + 1e-9);
});
test('release springs back inside the limits and comes to rest', () => {
  const o = createOrbit({ azimuth: rad(70), polar: rad(64) });
  let moving = true, t = 0;
  while (moving && t < 5) { moving = step(o, 1 / 60, L, false); t += 1 / 60; }
  assert.ok(t < 1.5, `settled in ${t}s`);
  assert.ok(o.azimuth <= rad(65) + 1e-4 && o.polar <= rad(60) + 1e-4);
});
test('an orbit at rest reports no motion', () => {
  assert.equal(step(createOrbit({ azimuth: 0, polar: rad(17) }), 1 / 60, L, false), false);
});
test('camera keeps its distance from the focus', () => {
  const p = position(createOrbit({ azimuth: rad(30), polar: rad(40) }), [0, 20, 0], 300);
  assert.ok(Math.abs(Math.hypot(p[0], p[1] - 20, p[2]) - 300) < 1e-6);
});
test('vertical swipes scroll the page, horizontal ones orbit', () => {
  assert.equal(classifyGesture(3, 4), 'undecided');
  assert.equal(classifyGesture(4, 30), 'scroll');
  assert.equal(classifyGesture(30, 6), 'orbit');
  assert.equal(classifyGesture(20, 20), 'orbit');
});
```

- [ ] **Step 2: Запустить, убедиться в падении; реализовать `orbit.ts`; добиться прохождения**

Run: `node --test tests/atrani-blender-logic.test.mjs`

- [ ] **Step 3: Реализовать `controls.ts` и подключить в `scene.ts`**

- Стартовые углы и расстояние вычисляются из `manifest.heroCamera` и `manifest.focus`; пределы — из `manifest.limits`.
- Мышь: перетаскивание вращает сразу. Касание: `touch-action: pan-y` на холсте; жест классифицируется `classifyGesture`, при `scroll` указатель отпускается. Чувствительность: ширина холста = 90° азимута, высота = 45° возвышения.
- Клавиатура (холст в фокусе): стрелки по 6° за нажатие, `Home` — сброс. Кнопки `[data-turn]` — по 12° плавно за 0,35 с; `[data-reset]` — возврат к стартовому виду за 0,6 с.
- Приближения нет.
- После загрузки кнопки получают `disabled = false`.
- При `reducedMotion` повороты кнопками и сброс мгновенные, инерции нет.

- [ ] **Step 4: Проверить в браузере**

Playwright: довести азимут до обоих пределов и возвышение до обоих пределов, снять четыре кадра — нет рывка, камера остановилась. На эмуляции телефона вертикальный свайп по сцене меняет `scrollY`, горизонтальный меняет азимут (Review Focus 4). Камера в покое: два кадра с интервалом 3 с попиксельно одинаковы, если слои жизни ещё не добавлены.

- [ ] **Step 5: Контрольная точка**

---

### Task 6: День и ночь

**Files:**
- Create: `src/scripts/atrani-blender/theme.ts`
- Modify: `src/scripts/atrani-blender/{scene,materials}.ts`, `src/styles/atrani-blender.css`
- Test: `tests/atrani-blender-logic.test.mjs`

**Interfaces:**
- Produces в `theme.ts` (без импортов):
  - `type ThemeState = { target: 0 | 1; mix: number; nightReady: boolean; nightRequested: boolean }`
  - `createTheme(initial: 0 | 1): ThemeState` — `mix = initial`.
  - `setTarget(s: ThemeState, t: 0 | 1): void`
  - `stepTheme(s: ThemeState, dt: number, duration?: number): { changed: boolean; needNight: boolean }` — по умолчанию 2,5 с; `mix` не уходит от 0, пока `nightReady` ложно; `needNight` истинно ровно один раз, когда ночь нужна, а её ещё не запрашивали.
  - `lampGlow(mix: number, phase: number, height01: number): number` — яркость лампы или окна 0…1; волна зажигания идёт снизу вверх: порог включения `0.15 + 0.6·height01 + 0.1·phase`.
- `materials.ts`: `createGlowMaterial(kind: 'glass' | 'lamps'): THREE.ShaderMaterial` с униформами `uMix`, `uTime`, `uHeightRange` (vec2); читает атрибут `_phase`.

- [ ] **Step 1: Написать падающие тесты**

```js
import { createTheme, setTarget, stepTheme, lampGlow } from '../src/scripts/atrani-blender/theme.ts';
test('night waits for its atlas and is requested once', () => {
  const s = createTheme(0); setTarget(s, 1);
  assert.deepEqual(stepTheme(s, 0.5), { changed: false, needNight: true });
  assert.equal(stepTheme(s, 0.5).needNight, false);
  assert.equal(s.mix, 0);
  s.nightReady = true;
  for (let i = 0; i < 300; i++) stepTheme(s, 1 / 60);
  assert.equal(s.mix, 1);
});
test('rapid toggling reverses smoothly and never leaves 0..1', () => {
  const s = createTheme(0); s.nightReady = true;
  for (let i = 0; i < 40; i++) { setTarget(s, i % 2 ? 0 : 1); stepTheme(s, 0.2); assert.ok(s.mix >= 0 && s.mix <= 1); }
});
test('lamps light from the waterfront upward', () => {
  assert.equal(lampGlow(0, 0.5, 0.5), 0);
  assert.ok(lampGlow(0.4, 0, 0) > lampGlow(0.4, 0, 1));
  assert.equal(lampGlow(1, 0.9, 1), 1);
});
```

- [ ] **Step 2: Реализовать `theme.ts`, добиться прохождения тестов**

- [ ] **Step 3: Подключить в сцене**

- Тема сцены следует `document.documentElement.dataset.theme` через `MutationObserver`, как в 3GS; кнопка `[data-theme-toggle]` обслуживается существующим `src/scripts/theme.ts`.
- Ночной атлас грузится по `needNight`, а также в простое через 2 с после `ready`. Пока он не готов, на кнопке темы `aria-busy="true"`.
- Если страница открыта сразу в тёмной теме: показывается ночная заставка, загружаются оба атласа, `ready` ставится после ночного.
- Цвет «неба» — фон секции hero в CSS; переход по `transition` той же длительности 2,5 с.
- `glass`: днём тёмное стекло, ночью окна с `_phase < 0.45` светятся тёплым. `lamps`: ночью светятся, 20 % ламп (`_phase > 0.8`) мигают с частотой 0,5–1,5 Гц.
- При `prefers-reduced-motion` переход мгновенный, мигания нет.

- [ ] **Step 4: Проверить в браузере**

Playwright: переключить тему, снять кадр на 0 %, 50 %, 100 % перехода; ночью видны окна, фонари, иллюминация. Review Focus 3: задержать `light-night-*.webp` на 3 с, нажать тему пять раз подряд — нет чёрного кадра, итоговое состояние совпадает с темой сайта.

- [ ] **Step 5: Контрольная точка**

---

### Task 7: Море и края сцены

**Files:**
- Create: `src/scripts/atrani-blender/water.ts`
- Modify: `src/scripts/atrani-blender/{scene,materials,life}.ts` (`life.ts` создаётся здесь с покачиванием лодок)

**Interfaces:**
- Consumes: `Manifest.bounds`, `Manifest.seaLevel`, `Layer`.
- Produces:
  - `createWater(manifest: Manifest): Layer & { mesh: THREE.Mesh; setMix(m: number): void; flash(color: THREE.Color, strength: number, x: number, z: number): void }` — `flash` рисует на воде затухающее цветное пятно; им пользуется задача 9.
  - В `createLitMaterial` добавляются униформы `uEdgeCenter` (vec2), `uEdgeRadius` (vec2: начало и конец растворения).
  - `life.ts`: `createBoats(town: THREE.Group, reducedMotion: boolean): Layer`.

- [ ] **Step 1: Реализовать воду**

Один прямоугольник на уровне `seaLevel`, покрывающий `bounds` с запасом. Фрагментный шейдер: цвет от бирюзового у берега к синему вдали по расстоянию до береговой линии (расстояние берётся из маленькой текстуры глубины 256 × 256, которую `water.ts` один раз рендерит сверху по узлам `shore` и `terrain`); две медленные синусоидальные волны в нормали; светлая полоса пены шириной 2–4 м у берега, «дышит» с периодом 5 с; ночью цвет темнее и холоднее по `setMix`. Никакой мелкой высокочастотной ряби.

- [ ] **Step 2: Реализовать растворение краёв**

Прозрачность моря и узла `terrain` падает до нуля между `uEdgeRadius.x` и `uEdgeRadius.y` от `uEdgeCenter` (эллипс в плане, центр в `focus`). Начальные радиусы: 420 и 560 м. Задний край за гребнем не растворяется — он должен оставаться за кадром; это проверяется в задаче 10.

- [ ] **Step 3: Лодки**

Каждый `boat.NNN` качается: вертикально ±0,12 м и крен ±3°, период 3–5 с, фаза по индексу. При `reducedMotion` лодки стоят.

- [ ] **Step 4: Проверить в браузере**

Кадры: день и ночь в стартовом виде и на обоих пределах азимута. Нет видимого прямого среза моря или рельефа; вода читается как бирюзовая бухта, пена есть у пляжа и скал.

- [ ] **Step 5: Контрольная точка**

---

### Task 8: Солнечный блик

**Files:**
- Create: `src/scripts/atrani-blender/glint.ts`
- Modify: `src/scripts/atrani-blender/{materials,water,scene}.ts`
- Test: `tests/atrani-blender-logic.test.mjs`

**Interfaces:**
- Produces в `glint.ts` (без импортов):
  - `glintPosition(time: number, azimuth: number, reducedMotion: boolean): number` — положение полосы вдоль оси блика в диапазоне −1…1. Период прохода 16 с; поворот города на весь диапазон азимута сдвигает полосу на 0,6; при `reducedMotion` время не участвует.
  - `glintStrength(mix: number): number` — 1 днём, 0 при `mix ≥ 0.5`.
  - `GLINT_WIDTH = 0.22` — полуширина полосы в тех же единицах.

- [ ] **Step 1: Написать падающие тесты**

```js
import { glintPosition, glintStrength, GLINT_WIDTH } from '../src/scripts/atrani-blender/glint.ts';
test('the band sweeps once per 16 seconds and follows the turn', () => {
  assert.ok(Math.abs(glintPosition(0, 0, false) - glintPosition(16, 0, false)) < 1e-9);
  assert.notEqual(glintPosition(4, 0, false), glintPosition(8, 0, false));
  assert.notEqual(glintPosition(0, 0.5, false), glintPosition(0, 0, false));
  assert.equal(glintPosition(3, 0.2, true), glintPosition(11, 0.2, true));
});
test('the sun band is gone at night and stays broad', () => {
  assert.equal(glintStrength(0), 1); assert.equal(glintStrength(0.5), 0); assert.equal(glintStrength(1), 0);
  assert.ok(GLINT_WIDTH >= 0.15);
});
```

- [ ] **Step 2: Реализовать `glint.ts`, добиться прохождения**

- [ ] **Step 3: Реализовать блик в шейдерах**

- Ось блика — горизонтальное направление от солнца из исходника (азимут солнца записать в `manifest` не требуется: взять вектор `(-0.64, 0, -0.77)` в координатах three как начальный и подобрать на глаз).
- В `createLitMaterial`: к цвету добавляется тёплый `(1.0, 0.86, 0.62)` × `smoothstep` по расстоянию фрагмента до полосы × множитель освещённости из дневного атласа (в тени блик слабее втрое) × `uGlintStrength`. Максимальная добавка 0,35.
- `glass` и купол (`landmarks`, вершины с зелёным `COLOR_0`): искра, когда полоса проходит через фрагмент и отражённый взгляд близок к оси блика; длительность вспышки не меньше 0,4 с, размер не меньше 3 пикселей — никаких однопиксельных вспышек.
- Вода: широкая светлая дорожка в том же положении, ширина вдвое больше, чем на суше. Ночью — бледная лунная дорожка постоянного положения, без движения.

- [ ] **Step 4: Проверить в браузере**

Снять 8 кадров через каждые 2 с при неподвижной камере и 5 кадров при повороте: полоса заметна, мягкая, идёт по фасадам, куполу и воде, сдвигается при повороте. Записать 5 секунд видео 60 к/с и просмотреть на мерцание тонких кромок (карнизы, перила, зонтики). Ночью полосы нет.

- [ ] **Step 5: Контрольная точка**

---

### Task 9: Чайки, облака, фейерверки

**Files:**
- Create: `src/scripts/atrani-blender/fireworks.ts`
- Modify: `src/scripts/atrani-blender/{life,scene,copy}.ts`, `src/components/BlenderHero.astro`
- Test: `tests/atrani-blender-logic.test.mjs`

**Interfaces:**
- Consumes: `Layer`, `createWater(...).flash`, узел `gull`, `clock`.
- Produces:
  - `life.ts`: `createGulls(gull: THREE.Mesh, manifest: Manifest, reducedMotion: boolean): Layer`; `createClouds(manifest: Manifest, reducedMotion: boolean): Layer & { setMix(m: number): void }`.
  - `fireworks.ts`: `createFireworks(opts: { manifest: Manifest; water: { flash(c: THREE.Color, s: number, x: number, z: number): void }; reducedMotion: boolean }): Layer & { launch(mode: 'day' | 'night'): void; setFacadeFlash(cb: (color: THREE.Color, strength: number) => void): void; readonly active: number }`.
  - Чистая функция в `fireworks.ts`, экспортируемая отдельно и без three в сигнатуре: `planVolley(mode: 'day' | 'night', seed: number): Array<{ delay: number; x: number; y: number; z: number; hue: number; count: number }>` — координаты в долях `bounds` 0…1 по X и Z и в метрах по Y.

- [ ] **Step 1: Написать падающие тесты**

Чтобы `planVolley` тестировалась без three, вынести её в `src/scripts/atrani-blender/volley.ts` и реэкспортировать из `fireworks.ts`.

```js
import { planVolley } from '../src/scripts/atrani-blender/volley.ts';
test('a volley is deterministic, bounded and stays over the bay', () => {
  for (const mode of ['day', 'night']) {
    const a = planVolley(mode, 7), b = planVolley(mode, 7);
    assert.deepEqual(a, b);
    assert.ok(a.length >= 5 && a.length <= 9);
    for (const s of a) {
      assert.ok(s.delay >= 0 && s.delay <= 4);
      assert.ok(s.x >= 0.2 && s.x <= 0.8 && s.z >= 0.1 && s.z <= 0.6);
      assert.ok(s.y >= 90 && s.y <= 220);
      assert.ok(s.count <= 400);
    }
    assert.ok(a.reduce((n, s) => n + s.count, 0) <= 2400);
  }
});
test('day volleys are pale, night volleys are coloured', () => {
  assert.ok(planVolley('day', 1).every(s => s.hue === -1));
  assert.ok(new Set(planVolley('night', 1).map(s => Math.round(s.hue * 6))).size >= 3);
});
```

- [ ] **Step 2: Реализовать `volley.ts`, добиться прохождения**

- [ ] **Step 3: Чайки и облака**

- Чайки: 14 экземпляров `InstancedMesh` из меша `gull`, на узком экране 8. Траектории — замкнутые петли над бухтой и вокруг колокольни на высоте 40–120 м; взмах крыльев — в вершинном шейдере по локальной координате X. Цвет — `COLOR_0` × средняя освещённость (0,9 днём, 0,25 ночью).
- Облака: 6 облаков, на узком экране 4; каждое — 5–7 слитых низкополигональных сфер, созданных кодом, белые с мягким градиентом снизу. Высота 240–330 м, дрейф 2–4 м/с по X с переносом через край, у краёв сцены растворяются. Ночью прозрачность 0,15. Теней нет.

- [ ] **Step 4: Фейерверки**

- Один `Points` с пулом на 2400 частиц, аддитивное смешивание ночью и обычное днём.
- Ночь: ракета поднимается 0,8 с, разрыв сферой, частицы гаснут 1,6 с с лёгким падением; при разрыве вызываются `water.flash` и обратный вызов вспышки на фасадах (кратко добавляет цвет в `createLitMaterial`, сила до 0,25).
- День: белые и светло-серые клубы дыма (крупные мягкие частицы, живут 3 с, растут и тают) плюс 60–100 цветных конфетти, которые падают 2,5 с.
- Запуск: кнопка `[data-moment="fireworks"]` (режим по текущей теме) и автоматически раз в 40–70 с, только когда hero виден. Во время перехода темы запуск откладывается.
- Статус для скринридера пишется в `[data-moment-status]` текстами из `copy.ts`.
- `clock` уже ограничивает шаг 0,1 с и обнуляет его после паузы, поэтому после возврата на вкладку частицы не «выстреливают» (Review Focus 5).
- При `reducedMotion`: чайки и облака неподвижны, автозапуска нет, кнопка даёт один статичный кадр разрыва на 1,5 с без движения частиц.

- [ ] **Step 5: Проверить в браузере**

Кадры и короткое видео: дневной и ночной залп, отражение в воде, вспышка на фасадах, чайки и облака в движении. Review Focus 5: запустить залп, скрыть вкладку на 20 с (`page.evaluate` с подменой `visibilityState` и событием), вернуть — `__atraniBlender.time` вырос меньше чем на 0,2 с, `fireworks.active` не скакнул. Замерить `__atraniBlender.fps` во время ночного залпа: не ниже 55 на ноутбуке.

- [ ] **Step 6: Контрольная точка**

---

### Task 10: Чистовое запекание, пределы, заставки, приёмка

**Files:**
- Create: `scripts/atrani-blender/verify.mjs`, `public/images/atrani-blender/poster-{day,night,day-mobile,night-mobile}.webp`
- Modify: `scripts/atrani-blender/common.py` (`FRAME`), `public/models/atrani-blender/manifest.json` (`limits`), `package.json` (скрипт `atrani-blender:verify`), `docs/concepts/atrani-blender.md`, `tests/atrani-blender.test.mjs`
- Test: `tests/atrani-blender.test.mjs`

**Interfaces:**
- Consumes: всё предыдущее; `window.__atraniBlender`.
- Produces: `docs/concepts/previews/atrani-blender/{theme}-{view}-{screen}.webp` для `theme ∈ day, night`, `view ∈ center, left, right, low, high`, `screen ∈ wide (1440×900), phone (390×844)`; `build/atrani-blender/measurements.json` вида `{ "fpsIdle": n, "fpsFireworks": n, "drawCalls": n, "readyMs": n, "transferBytes": { "initial": n, "night": n } }`.

- [ ] **Step 1: Написать `verify.mjs`**

Поднимает `astro preview` собранного сайта, открывает страницу в Playwright (Chromium, аппаратное ускорение включено), выставляет ракурсы через кнопки и клавиши, снимает 20 кадров, пишет замеры. `readyMs` — время от появления заставки до `data-state="ready"` без ограничения сети. `transferBytes` — сумма размеров ответов по сети до `ready` и после первого переключения темы.

- [ ] **Step 2: Подобрать пределы и границы**

Просмотреть кадры `left`, `right`, `low`, `high`. Для каждого дефекта выбрать одно из трёх: сузить предел в `manifest.limits`, расширить `FRAME` и пересобрать, закрыть дыру в `prepare.py`. Правила:
- задний край рельефа за гребнем не виден ни в одном кадре — если виден в `high`, уменьшать верхний предел возвышения;
- азимут не уже ±50°: если дыры мешают, чинить геометрию, а не сужать дальше;
- нигде нет прямого среза моря или рельефа и изнанки зданий.

Записать итоговые пределы и причины в журнал.

- [ ] **Step 3: Чистовое запекание**

Run: `npm run atrani-blender:build -- --quality final`
Затем заново `npm run build && npm run atrani-blender:verify`.

- [ ] **Step 4: Сравнить с референсами**

Положить рядом `day-center-wide.webp`, `blender/Atrani.png` и `Atrani-photovideo/123.jpg`. Проверить по списку: церковь, купол и колокольня узнаются первыми; арки и дорога идут как на фото; пляж с зонтиками на месте; горы замыкают кадр; свет мягкий, как в рендере; гротеск заметен, но город узнаваем. Расхождения исправить или записать в журнал как известные.

- [ ] **Step 5: Заставки**

Из кадров `center` сделать четыре заставки (широкая 1440 × 820, телефонная 780 × 1100, день и ночь), WebP, суммарно ≤ 150 КБ. Заменить временные.

- [ ] **Step 6: Добавить приёмочные тесты и прогнать всё**

```js
test('posters fit 150 KB', () => {
  const d = 'public/images/atrani-blender';
  const names = ['poster-day','poster-night','poster-day-mobile','poster-night-mobile'].map(n => `${n}.webp`);
  assert.ok(names.reduce((s, n) => s + statSync(`${d}/${n}`).size, 0) <= 150_000);
});
test('final bake is shipped', () => {
  assert.equal(JSON.parse(readFileSync('public/models/atrani-blender/manifest.json', 'utf8')).quality, 'final');
});
test('measured scene meets the spec', t => {
  const p = 'build/atrani-blender/measurements.json';
  if (!existsSync(p)) { t.skip('Run npm run atrani-blender:verify'); return; }
  const m = JSON.parse(readFileSync(p, 'utf8'));
  assert.ok(m.drawCalls <= 60); assert.ok(m.fpsIdle >= 58); assert.ok(m.fpsFireworks >= 55);
  assert.ok(m.readyMs <= 3000);
  assert.ok(m.transferBytes.initial <= 4_500_000); assert.ok(m.transferBytes.night <= 3_000_000);
  assert.ok(m.transferBytes.initial + m.transferBytes.night <= 8_000_000);
});
```

Run: `npm test`
Expected: PASS, включая существующие тесты 3GS.

- [ ] **Step 7: Проверить 3GS и исходник**

`/` и `/concept-atrani-live` открываются и работают как раньше; `git status --short blender/Atrani.blend src/scripts/atrani-live src/components/Hero.astro` не показывает новых изменений относительно начала работы.

- [ ] **Step 8: Журнал и передача**

В `docs/concepts/atrani-blender.md`: как пересобрать (`npm run atrani-blender:build`), итоговые числа, принятые решения, известные недостатки, и отдельной строкой — что частота кадров на телефоне не измерена и её проверяет заказчик на своём устройстве.
