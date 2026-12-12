# From the Blender scene to the table of the town

`public/atrani-code/index.html` draws Atrani without a model file or an image. What it knows about the town is one table,
`../data.json`. These scripts make that table from `public/models/atrani-blender/town.glb`. They are only needed when the
Blender scene changes; the page itself needs nothing but a browser.

Needs: Node with `meshoptimizer`, Python with `numpy`, `scipy`, `opencv-python-headless`.

```sh
cd scripts/atrani-code/extract && mkdir -p out
node decode.mjs ../../../public/models/atrani-blender/town.glb   # the meshes as plain arrays
python3 hmap.py        # the town and the ground seen from above: height, colour, normal, 0.5 m a cell
python3 prepare.py     # ground heights, the quay, trees, rocks
python3 extract.py     # every roof becomes an outline in plan with a height, a slope and two colours
python3 gen.py         # packs it all into out/data.json
cp out/data.json ../data.json && node ../build.mjs
```

What goes into the table: 177 house outlines, a 4 m grid of ground heights, the outline of the quay and the road, 14 arches,
77 rocks, 100 trees. The dome, the bell tower, the umbrellas, windows, tiles, masonry, the sea, the mountain and the paper
are written by hand in `../page.html`.

The numbers of the houses that are left out or treated specially in `gen.py` (bell tower 131, domes 153 and 159, apse 168)
are the numbers `extract.py` gives them. If the scene changes, look them up again.
