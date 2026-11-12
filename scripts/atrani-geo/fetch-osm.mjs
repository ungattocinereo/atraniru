// Downloads OSM buildings, roads, natural features and bridges around Atrani into data/atrani-geo/osm-raw.json.
import { writeFileSync } from 'node:fs';

const BBOX = '40.6335,14.6050,40.6395,14.6115';
const query = `[out:json][timeout:60];
(
  way["building"](${BBOX});
  relation["building"](${BBOX});
  way["highway"](${BBOX});
  way["natural"](${BBOX});
  relation["natural"](${BBOX});
  way["bridge"](${BBOX});
);
out tags geom;`;

const response = await fetch('https://overpass-api.de/api/interpreter', {
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'atrani-geo-pipeline/1.0' },
  body: new URLSearchParams({ data: query }),
});
if (!response.ok) throw new Error(`Overpass ${response.status}: ${await response.text()}`);
const osm = await response.json();
const buildings = osm.elements.filter(e => e.tags?.building);
const required = [524219410, 524219411, 121670306, 147039299, 904159105];
const missing = required.filter(id => !osm.elements.some(e => e.type === 'way' && e.id === id));
writeFileSync(new URL('../../data/atrani-geo/osm-raw.json', import.meta.url), JSON.stringify(osm));
console.log(`buildings: ${buildings.length}, elements: ${osm.elements.length}, missing required ways: ${missing.join(', ') || 'none'}`);
if (missing.length) process.exit(1);
