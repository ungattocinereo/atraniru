import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

function posterUrl(name: string) {
  const path = `/images/atrani-blender/poster-${name}.avif`;
  const bytes = readFileSync(resolve('public', path.slice(1)));
  const version = createHash('sha256').update(bytes).digest('hex').slice(0, 16);
  return `url('${path}?v=${version}')`;
}

export function getScenePosterStyles() {
  return {
    '--poster-day': posterUrl('day'),
    '--poster-night': posterUrl('night'),
    '--poster-day-mobile': posterUrl('day-mobile'),
    '--poster-night-mobile': posterUrl('night-mobile'),
  };
}
