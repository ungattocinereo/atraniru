// data/atrani-geo/{osm-raw,hero-buildings}.json → src/data/atrani/footprints.json (curated hero composition in local metres).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { buildFootprints, buildPlate, viaductAxis, osmRing, BEACH_WAY_ID, ROCK_WAY_ID } from '../../src/lib/atrani/footprints.mjs';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const osm = read('../../data/atrani-geo/osm-raw.json');
const curation = read('../../data/atrani-geo/hero-buildings.json');
const r2 = v => Math.round(v * 100) / 100;
const pts = list => list.map(([x, z]) => [r2(x), r2(z)]);

const footprints = buildFootprints(osm, curation);
const viaduct = viaductAxis(osm);
const beach = osmRing(osm, BEACH_WAY_ID);
const rock = osmRing(osm, ROCK_WAY_ID);
const plate = buildPlate([...footprints.map(f => f.ring), viaduct, beach, rock], curation.defaults.plateMargin);

const out = {
  footprints: footprints.map(f => ({ ...f, ring: pts(f.ring), centroid: pts([f.centroid])[0], area: r2(f.area) })),
  viaduct: pts(viaduct), beach: pts(beach), rock: pts(rock), plate: pts(plate),
};
mkdirSync(new URL('../../src/data/atrani/', import.meta.url), { recursive: true });
writeFileSync(new URL('../../src/data/atrani/footprints.json', import.meta.url), JSON.stringify(out) + '\n');
const xs = plate.map(p => p[0]), zs = plate.map(p => p[1]);
console.log(`footprints ${out.footprints.length}, viaduct ${viaduct.length} pts, plate x ${Math.min(...xs).toFixed(0)}…${Math.max(...xs).toFixed(0)} z ${Math.min(...zs).toFixed(0)}…${Math.max(...zs).toFixed(0)}`);
