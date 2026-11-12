// Builds data/atrani-geo/terrain.{json,bin}: a 1 m heightfield around Atrani in local metres. Since the hero picture
// was rebuilt (see docs/concepts/atrani-real.md) it is only a hint for ground levels — nothing draws it, the site does not ship it.
// Source by availability: data/atrani-geo/lidar/*.tif → TINITALY 1.1 tile in data/atrani-geo/dem/ → AWS Terrain Tiles.
// Then the shore is shaped from OSM: beach ramp, sea floor, and the road strip over the arches flattened to the deck.
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync } from 'node:fs';
import { fromFile } from 'geotiff';
import proj4 from 'proj4';
import sharp from 'sharp';
import { toGeo, toLocal } from '../../src/lib/atrani/frame.mjs';
import { osmRing, viaductAxis, BEACH_WAY_ID } from '../../src/lib/atrani/footprints.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((a, i, all) => a.startsWith('--') ? [a.slice(2), all[i + 1]] : null).filter(Boolean));
const DECK = Number(args.deck ?? 11.5);
const VAULT_FLOOR = 3.6;
const GRID = { width: 271, height: 241, cell: 1, originX: -70, originZ: -90 };
const root = new URL('../../', import.meta.url);
const osm = JSON.parse(readFileSync(new URL('data/atrani-geo/osm-raw.json', root), 'utf8'));

proj4.defs('EPSG:32632', '+proj=utm +zone=32 +datum=WGS84 +units=m +no_defs');
proj4.defs('EPSG:32633', '+proj=utm +zone=33 +datum=WGS84 +units=m +no_defs');

const tifs = dir => existsSync(new URL(dir, root)) ? readdirSync(new URL(dir, root)).filter(f => /\.tiff?$/i.test(f)).map(f => new URL(`${dir}/${f}`, root)) : [];

function cubic(p0, p1, p2, p3, t) {
  return p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
}

/** Raster sampler over a window: bicubic in pixel space, nodata → 0. */
function rasterSampler(data, w, h, toPixel) {
  const at = (i, j) => { const v = data[Math.min(Math.max(j, 0), h - 1) * w + Math.min(Math.max(i, 0), w - 1)]; return v < -1000 || !Number.isFinite(v) ? 0 : v; };
  return (lat, lon) => {
    const [px, py] = toPixel(lat, lon);
    const i = Math.floor(px), j = Math.floor(py), tx = px - i, ty = py - j;
    const rows = [-1, 0, 1, 2].map(dj => cubic(at(i - 1, j + dj), at(i, j + dj), at(i + 1, j + dj), at(i + 2, j + dj), tx));
    return cubic(rows[0], rows[1], rows[2], rows[3], ty);
  };
}

async function geotiffSource(url) {
  const image = await (await fromFile(url.pathname)).getImage();
  const epsg = image.getGeoKeys().ProjectedCSTypeGeoKey;
  const crs = `EPSG:${epsg}`;
  if (!proj4.defs(crs)) throw new Error(`unsupported CRS ${crs} in ${url.pathname}`);
  const [ox, oy] = image.getOrigin(); const [rx, ry] = image.getResolution();
  // Read only the window around the grid, with a margin for the bicubic kernel.
  const corners = [[GRID.originX, GRID.originZ], [GRID.originX + GRID.width, GRID.originZ + GRID.height]].map(([x, z]) => proj4('EPSG:4326', crs, toGeo(x, z).reverse()));
  const x0 = Math.floor((Math.min(corners[0][0], corners[1][0]) - ox) / rx) - 4, x1 = Math.ceil((Math.max(corners[0][0], corners[1][0]) - ox) / rx) + 4;
  const y0 = Math.floor((Math.max(corners[0][1], corners[1][1]) - oy) / ry) - 4, y1 = Math.ceil((Math.min(corners[0][1], corners[1][1]) - oy) / ry) + 4;
  const [data] = await image.readRasters({ window: [x0, y0, x1, y1] });
  const toPixel = (lat, lon) => { const [e, n] = proj4('EPSG:4326', crs, [lon, lat]); return [(e - ox) / rx - x0 - 0.5, (n - oy) / ry - y0 - 0.5]; };
  return rasterSampler(data, x1 - x0, y1 - y0, toPixel);
}

async function terrariumSource() {
  const z = 14, n = 2 ** z;
  const tileXY = (lat, lon) => [(lon + 180) / 360 * n, (1 - Math.log(Math.tan(lat * Math.PI / 180) + 1 / Math.cos(lat * Math.PI / 180)) / Math.PI) / 2 * n];
  const [cx, cy] = tileXY(...toGeo(GRID.originX + GRID.width / 2, GRID.originZ + GRID.height / 2));
  const tx = Math.floor(cx), ty = Math.floor(cy);
  const tiles = {};
  for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) {
    const url = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${tx + dx}/${ty + dy}.png`;
    const png = Buffer.from(await (await fetch(url)).arrayBuffer());
    const { data } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
    tiles[`${dx},${dy}`] = data;
  }
  const W = 256 * 3, data = new Float32Array(W * W);
  for (const [key, px] of Object.entries(tiles)) {
    const [dx, dy] = key.split(',').map(Number);
    for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) {
      const k = (j * 256 + i) * 3; // sharp raw RGB
      data[((dy + 1) * 256 + j) * W + (dx + 1) * 256 + i] = px[k] * 256 + px[k + 1] + px[k + 2] / 256 - 32768;
    }
  }
  return rasterSampler(data, W, W, (lat, lon) => { const [x, y] = tileXY(lat, lon); return [(x - tx + 1) * 256 - 0.5, (y - ty + 1) * 256 - 0.5]; });
}

let source, sourceName, license;
const lidar = tifs('data/atrani-geo/lidar'), dem = tifs('data/atrani-geo/dem');
if (lidar.length) { source = await geotiffSource(lidar[0]); sourceName = `LiDAR MASE ${lidar[0].pathname.split('/').pop()}`; license = 'MASE — see data/atrani-geo/lidar'; }
else if (dem.length) { source = await geotiffSource(dem[0]); sourceName = `TINITALY 1.1 ${dem[0].pathname.split('/').pop()}`; license = 'CC BY 4.0 — Tarquini S. et al. (2023), TINITALY 1.1, INGV, doi:10.13127/tinitaly/1.1'; }
else { source = await terrariumSource(); sourceName = 'AWS Terrain Tiles (terrarium z14)'; license = 'Mapzen Terrain Tiles — see https://github.com/tilezen/joerd/blob/master/docs/attribution.md'; }

// --- OSM shore geometry -------------------------------------------------------------------------------------------
const coastSegments = osm.elements.filter(e => e.type === 'way' && e.tags?.natural === 'coastline').flatMap(way => {
  const pts = way.geometry.map(g => toLocal(g.lat, g.lon));
  return pts.slice(1).map((b, i) => [pts[i], b]);
});
function segmentDistance([a, b], p) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  return [Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz), t];
}
/** Signed distance to the coastline: positive on land (OSM keeps land on the left of the way). */
function coastDistance(p) {
  let best = Infinity, sign = 1;
  for (const seg of coastSegments) {
    const [d] = segmentDistance(seg, p);
    if (d < best) {
      best = d;
      const [a, b] = seg;
      // Left of travel on a north-up map; our z points south, hence the minus.
      sign = -((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) >= 0 ? 1 : -1;
    }
  }
  return best * sign;
}
const beach = osmRing(osm, BEACH_WAY_ID);
const inside = ([x, z], poly) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c;
  }
  return c;
};
const beachEdges = beach.map((a, i) => [a, beach[(i + 1) % beach.length]]);
const axis = viaductAxis(osm);
const axisSegments = axis.slice(1).map((b, i) => [axis[i], b]);
/** Distance across the road axis: positive to the north (land side). */
function axisOffset(p) {
  let best = Infinity, off = 0, along = 0;
  for (const seg of axisSegments) {
    const [d, t] = segmentDistance(seg, p);
    if (d < best) {
      best = d; along = t;
      const [a, b] = seg;
      const cross = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
      off = cross < 0 ? d : -d; // west→east axis: north (−z) is on the left
    }
  }
  const atEnd = (along === 0 && best === Math.hypot(p[0] - axis[0][0], p[1] - axis[0][1])) || (along === 1 && best === Math.hypot(p[0] - axis.at(-1)[0], p[1] - axis.at(-1)[1]));
  return { off, atEnd: atEnd && best > 0.5 };
}
const smooth = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

// --- Heightfield ------------------------------------------------------------------------------------------------
const heights = new Float32Array(GRID.width * GRID.height);
for (let j = 0; j < GRID.height; j++) for (let i = 0; i < GRID.width; i++) {
  const p = [GRID.originX + i * GRID.cell, GRID.originZ + j * GRID.cell];
  let y = source(...toGeo(...p));
  const coast = coastDistance(p);
  // Gentle on both sides of the water line: a steep step there turns into a sawtooth on the 2 m render grid.
  if (coast < 0) y = 0.2 - 6.2 * (1 - Math.exp(coast / 18));                    // sea floor: 0.34 m/m at the shore, −6 m offshore
  else {
    if (coast < 8) y = Math.min(y, 0.2 + 0.5 * coast);                          // no cliffs right at the water line
    // Beach: a 12 % ramp from the water line up to 3.5 m, by distance to the shore only (the OSM polygon stops short of
    // the water, so its seaward side must not count as a back edge), blended into the land within 12 m of the polygon.
    const toBeach = inside(p, beach) ? 0 : Math.min(...beachEdges.map(seg => segmentDistance(seg, p)[0]));
    const w = 1 - smooth(0, 12, toBeach);
    if (w > 0) y = y * (1 - w) + (0.2 + Math.min(3.3, 0.12 * coast)) * w;
  }
  const { off, atEnd } = axisOffset(p);
  if (!atEnd && off > -1 && off < 10) {
    const w = off <= 6 ? 1 : 1 - smooth(6, 10, off);                              // 6 m land-side strip at deck height
    y = y * (1 - w) + DECK * w;
  } else if (!atEnd && off > -6 && off <= -1) {
    y = Math.min(y, VAULT_FLOOR);                                                 // vaults under the road: open to the beach
  }
  heights[j * GRID.width + i] = y;
}
let minY = Infinity, maxY = -Infinity;
for (const y of heights) { minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
minY = Math.floor(minY); maxY = Math.ceil(maxY);
const bin = Buffer.alloc(heights.length * 2);
heights.forEach((y, k) => bin.writeUInt16LE(Math.round((y - minY) / (maxY - minY) * 65535), k * 2));
const meta = { ...GRID, minY, maxY, deck: DECK, source: sourceName, license };
mkdirSync(new URL('data/atrani-geo/', root), { recursive: true });
writeFileSync(new URL('data/atrani-geo/terrain.bin', root), bin);
writeFileSync(new URL('data/atrani-geo/terrain.json', root), JSON.stringify(meta, null, 2) + '\n');
console.log(`terrain ${GRID.width}×${GRID.height}, y ${minY}…${maxY} m, ${bin.length} bytes, source: ${sourceName}`);
