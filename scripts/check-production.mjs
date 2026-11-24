import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export function productionIssues(env) {
  const required = ['GHOST_URL', 'GHOST_PUBLIC_URL', 'CONTENT_API_KEY',
    'TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID', 'WEBHOOK_SECRET'];
  const issues = required.filter((name) => !env[name] || /^(your_|generate_|replace_|change_me)/i.test(env[name]))
    .map((name) => `${name}: required production value is missing`);
  for (const name of ['GHOST_URL', 'GHOST_PUBLIC_URL']) {
    if (!env[name]) continue;
    try {
      const url = new URL(env[name]);
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error();
      if (name === 'GHOST_PUBLIC_URL' && (url.origin !== 'https://atrani.ru' || url.pathname.replace(/\/$/, '') !== '/blog')) throw new Error();
    } catch { issues.push(`${name}: invalid production URL`); }
  }
  if (env.GHOST_ADMIN_API_KEY && !/^[a-f\d]{24}:[a-f\d]{64}$/i.test(env.GHOST_ADMIN_API_KEY)) issues.push('GHOST_ADMIN_API_KEY: invalid key format');
  if (env.TELEGRAM_CHAT_ID && !/^-?\d+$/.test(env.TELEGRAM_CHAT_ID)) issues.push('TELEGRAM_CHAT_ID: invalid chat identifier');
  if (env.WEBHOOK_SECRET && env.WEBHOOK_SECRET.length < 32) issues.push('WEBHOOK_SECRET: use at least 32 random characters');
  return issues;
}

export async function checkGhostContent(env, fetcher = fetch) {
  try {
    const url = new URL(`${env.GHOST_URL.replace(/\/$/, '')}/ghost/api/content/posts/`);
    url.search = new URLSearchParams({ key: env.CONTENT_API_KEY, limit: '1', fields: 'id,slug' }).toString();
    const response = await fetcher(url, { headers: { 'Accept-Version': 'v5.0' }, signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error();
    const data = await response.json();
    if (!Array.isArray(data.posts) || data.posts.length === 0) throw new Error();
  } catch {
    // Request URLs and upstream exceptions may contain credentials.
    throw new Error('Ghost Content API is unavailable or has no published posts. Release cancelled.');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  if (existsSync('.env')) loadEnvFile('.env');
  const issues = productionIssues(process.env);
  if (issues.length) {
    console.error(`[production] ${issues.join('\n[production] ')}`);
    process.exitCode = 1;
  } else {
    try {
      if (!process.env.GHOST_ADMIN_API_KEY) console.log('[production] Email subscription is paused. The public site offers the RSS feed.');
      await checkGhostContent(process.env);
      console.log('[production] Environment and published Ghost content verified.');
    } catch (error) {
      console.error(`[production] ${error.message}`);
      process.exitCode = 1;
    }
  }
}
