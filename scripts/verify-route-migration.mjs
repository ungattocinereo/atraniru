import { readFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

function indexedPaths(xml) {
  const paths = new Set();
  for (const [, location] of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    const url = new URL(location);
    if (url.origin !== 'https://atrani.ru') throw new Error('Unexpected host in the Atrani sitemap');
    paths.add(url.pathname.replace(/\/$/, '') || '/');
  }
  if (!paths.has('/')) throw new Error('Expected the full Atrani URL sitemap, including its home page');
  return paths;
}

// The old sitemap belongs to the version still serving visitors. Compare it
// before switching current, including the archive pages of a paginated blog.
export function checkMigration(previousXml, nextXml, caddyfile, dist) {
  const previous = indexedPaths(previousXml);
  const next = indexedPaths(nextXml);
  const redirects = new Map();
  for (const [, from, to] of caddyfile.matchAll(/^\s*redir\s+(\/[^\s*]+)\s+(\/[^\s{]+)(?:\{redirect_query\})?\s+(?:301|308)\s*$/gm)) {
    redirects.set(from, to);
  }
  const missing = [];
  const moved = [];
  for (const path of previous) {
    const target = redirects.get(path) ?? path;
    if (!next.has(target) || !existsSync(join(dist, decodeURIComponent(target), 'index.html'))) {
      missing.push(path);
    } else if (path !== target) {
      moved.push([path, target]);
    }
  }
  return { total: previous.size, moved, missing };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [, , previousFile, directory = 'dist'] = process.argv;
  const result = checkMigration(
    readFileSync(previousFile, 'utf8'), readFileSync(join(directory, 'sitemap-0.xml'), 'utf8'),
    readFileSync(new URL('../Caddyfile', import.meta.url), 'utf8'), directory,
  );
  if (result.missing.length) {
    console.error('[migration] Missing published URLs:\n' + result.missing.join('\n'));
    process.exitCode = 1;
  } else {
    console.log(`[migration] All ${result.total} published URLs accounted for, including ${result.moved.length} permanent redirect(s).`);
  }
}
