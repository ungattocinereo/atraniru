import { existsSync, readFileSync } from 'node:fs';
import type { GhostPost } from './types/ghost';

const snapshotPath = process.env.ATRANI_BLOG_SNAPSHOT;
if (snapshotPath && (process.env.ATRANI_RELEASE === '1' || (!import.meta.env.DEV && import.meta.env.MODE !== 'blog-preview'))) {
  throw new Error('ATRANI_BLOG_SNAPSHOT requires Astro dev or a local build with --mode blog-preview.');
}

function readSnapshot(path: string): GhostPost[] {
  const posts: GhostPost[] = JSON.parse(readFileSync(path, 'utf8'));
  if (!Array.isArray(posts) || !posts.length || posts.some(post => !post.slug || !post.id || !post.html || !post.published_at)) {
    throw new Error('ATRANI_BLOG_SNAPSHOT must contain published Ghost posts.');
  }
  return posts;
}

export const blogSnapshot = snapshotPath ? readSnapshot(snapshotPath) : null;
const mediaPath = snapshotPath && `${snapshotPath.replace(/\.json$/i, '')}-media`;
export const blogSnapshotMediaDir = mediaPath && existsSync(mediaPath) ? mediaPath : null;
