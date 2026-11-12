# Высотная модель под фигурой Атрани

Источник: **TINITALY 1.1**, плитка `w45095_s10` (10 м, WGS 84 / UTM 32N, EPSG:32632), со страницы
https://tinitaly.pi.ingv.it/Download_Area1_1.html — файл `data_1.1/w45095_s10/w45095_s10.zip`.
Точка `ORIGIN` (40.63600 N, 14.60850 E) в EPSG:32632 — E 974 384, N 4 513 498.

Лицензия: CC BY 4.0. Цитата:

> Tarquini S., Isola I., Favalli M., Battistini A., Dotta G. (2023). TINITALY, a digital elevation model of Italy
> with a 10 meters cell size (Version 1.1). Istituto Nazionale di Geofisica e Vulcanologia (INGV).
> https://doi.org/10.13127/tinitaly/1.1

Файлы плитки (`*.zip`, `*.tif`, 100 МБ) в git не хранятся. Чтобы пересобрать рельеф: скачать архив в эту папку,
распаковать `w45095_s10.tif` рядом и выполнить `node scripts/atrani-geo/build-terrain.mjs [--deck 11.5]`.
Без плитки скрипт берёт `data/atrani-geo/lidar/*.tif`, если он есть, иначе AWS Terrain Tiles.
