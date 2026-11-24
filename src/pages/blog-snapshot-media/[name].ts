import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { APIRoute } from 'astro';
import { blogSnapshotMediaDir } from '../../lib/blogSnapshot';

const imageTypes: Record<string, string> = {
  avif: 'image/avif',
  gif: 'image/gif',
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

export function getStaticPaths() {
  if (!blogSnapshotMediaDir) return [];
  return readdirSync(blogSnapshotMediaDir)
    .filter(name => /^[a-f0-9]{24}\.(avif|gif|jpe?g|png|webp)$/.test(name))
    .map(name => ({ params: { name } }));
}

export const GET: APIRoute = ({ params }) => {
  const name = params.name;
  if (!blogSnapshotMediaDir || !name || !/^[a-f0-9]{24}\.(avif|gif|jpe?g|png|webp)$/.test(name)) {
    return new Response(null, { status: 404 });
  }

  const type = imageTypes[name.split('.')[1]];
  const contents = readFileSync(join(blogSnapshotMediaDir, name));
  return new Response(new Uint8Array(contents), { headers: { 'Content-Type': type } });
};
