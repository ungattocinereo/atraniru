# Атрани: реалистичная 3D-фигура для hero — журнал

Страница: `/concept-atrani-real`. Спецификация: `docs/superpowers/specs/2026-11-12-atrani-realistic-hero-design.md` (редакция 2).
План: `docs/superpowers/plans/2026-11-12-atrani-realistic-hero.md`.

## Spike гибридного рендера (Задача 1, 12.11.2026)

Стенд: MacBook на Apple Silicon (адаптер WebGPU `apple / metal-3`), Google Chrome через Playwright (`channel: 'chrome'`),
холст 1440 × 780, `pixelRatio = 1`. Сцена: `createArchitecture()` старой миниатюры, `DirectionalLight`, equirect-окружение из
`DataTexture` (Float), `InstancedMesh` из 12 коробок, плоскость с `DataTexture`-картой, сфера `MeshPhysicalMaterial` с
`transmission: 1`, светящаяся сфера. `WebGPUPathTracer`: `renderToCanvas = false`, `maxBounces = 5`, `dynamicLowRes = false`,
`maxSamples = 256`; вывод — `RenderPipeline` Three (бывший `PostProcessing`): цвет `mix(растр, pathTracer.target, k)`,
альфа — из растрового `pass()` той же камеры.

| Замер / вопрос | Результат |
| --- | --- |
| `setScene` (BVH) | 85–100 мс |
| До 1 / 16 / 64 / 256 spp с холодным кэшем шейдеров (первая загрузка) | 5,5 / 7,8 / 11,3 / 17,9 с |
| До 1 / 16 / 64 / 256 spp с тёплым кэшем | 0,3–1,0 / 1,6–2,4 / 4,2–4,9 / 10,9–11,6 с |
| Сброс (сдвиг камеры) → 16 spp | 0,9–1,2 с |
| Скорость накопления | ≈ 23 spp/с при 1,12 Мп |
| OIDN (`rt_hdr_alb_nrm_small.tza`, 640 КБ) после 256 spp | +0,17 с; зерно в тенях убрано полностью |
| `InstancedMesh` виден в path-traced кадре | Да, с тенями |
| Направленный свет при `multipleImportanceSampling = true` | Работает: резкие солнечные тени, свет верный |
| `DataTexture`-карты (цвет, окружение Float) | Принимаются |
| Кайма при склейке «цвет из PT, альфа из растра» | Нет — ни на светлом, ни на тёмном фоне страницы (и без расширения цвета) |
| Bloom на прозрачном фоне (`alpha = max(a, яркость ореола)`) | Ореол виден и на светлом, и на тёмном фоне, тёмного ореола нет |
| `navigator.gpu` в Playwright | headless-shell Chromium — адаптер `swiftshader` (программный, непригоден); Google Chrome (`channel: 'chrome'`) — `metal-3` и в headless, и в headed |
| Старая сцена `/concept-amalfi-gate-3d` на Three 0.187 | Работает: день/ночь и поворот, ошибок в консоли нет; `npm test` 58/58, `astro build` проходит |

## Решения по развилкам

- **Слой path tracing — `WebGPUPathTracer` на общем `WebGPURenderer`.** 16 spp после остановки — ≈ 1 с (порог плана 5 с);
  холодная компиляция ядер (≈ 5 с) происходит один раз при загрузке, пока показан растр. `WebGLPathTracer` и второй холст не нужны.
- **`InstancedMesh` остаётся.** Path tracer видит экземпляры; запекать их в объединённую геометрию не нужно.
- **Расширение цвета на 2 px не нужно.** Каймы нет; если она появится при `pixelRatio > 1`, вернуться к этому пункту.
- **Playwright — всегда `channel: 'chrome'`.** headless допустим для снимков и проверок; `perf.mjs` идёт headed, как в плане.
- **Денойзер — OIDN.** `oidn-webgpu@0.6.0` (зависимость, грузится только вместе с модулем path tracer) и веса
  `rt_hdr_alb_nrm_small.tza` из `oidn-weights@2.3.0-1` (Apache-2.0, Intel Open Image Denoise), копия в
  `public/atrani-real/oidn/`. Денойзер запускается после `maxSamples`.
- **Постобработка — `RenderPipeline`** из `three/webgpu` (`PostProcessing` в 0.187 — устаревшее имя).
- Растр после остановки накопления должен брать текстуру денойзера (`denoiser.texture`), когда `denoiser.complete`,
  иначе `pathTracer.target`.
