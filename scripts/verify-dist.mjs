import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { loadEnvFile } from 'node:process';
import { pathToFileURL } from 'node:url';

export function containsEmbeddedSecret(text) {
  return /\b\d{8,12}:[A-Za-z0-9_-]{35}\b/.test(text)
    || /\b[a-f\d]{24}:[a-f\d]{64}\b/i.test(text)
    || /cloudinary:\/\/(?!YOUR_)[^\s"'<>]+:[^\s"'<>]+@/i.test(text);
}

function walk(directory) {
  if (!existsSync(directory)) return [];
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? walk(path) : [path];
  });
}

const decode = (value) => value.replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');
function attrs(tag) {
  // Astro's HTML compressor removes quotes where HTML permits it.
  return Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gs)]
    .map((match) => [match[1].toLowerCase(), decode(match[2] ?? match[3] ?? match[4])]));
}

export function verifyDist(directory, { env = {}, requireBlog = true } = {}) {
  const issues = [];
  if (requireBlog && existsSync(join(directory, '.atrani-blog-preview'))) issues.push('A blog preview cannot be published. Build the release from Ghost.');
  const required = ['index.html', 'apartments/index.html', 'contacts/index.html', 'experience/index.html',
    'transport/index.html', 'tours-moto/index.html', 'blog/index.html', '404.html', 'robots.txt',
    'llms.txt', 'sitemap-index.xml', 'sitemap-0.xml', 'data/availability.json'];
  for (const file of required) if (!existsSync(join(directory, file))) issues.push(`Missing required artifact: ${file}`);
  const files = walk(directory);
  const secrets = ['CONTENT_API_KEY', 'GHOST_ADMIN_API_KEY', 'TELEGRAM_BOT_TOKEN', 'WEBHOOK_SECRET',
    'GITHUB_WEBHOOK_SECRET', 'GHOST_DATABASE_PASSWORD', 'CLOUDINARY_URL'].map((name) => env[name])
    .filter((value) => value && value.length >= 16 && !/^(YOUR_|generate_|replace_)/i.test(value));
  let articles = 0;
  for (const path of files) {
    const label = relative(directory, path);
    if (/(^|\/)\.env(?:\.|$)/.test(label) || /^(?:api-test|preview|concept-[^/]+|logo-concepts|images-original)\//.test(label)) issues.push(`Private or diagnostic artifact: ${label}`);
    if (!/\.(html|js|css|json|xml|txt|svg)$/.test(path)) continue;
    const source = readFileSync(path, 'utf8');
    if (containsEmbeddedSecret(source) || secrets.some((secret) => source.includes(secret) || source.includes(encodeURIComponent(secret)))) {
      issues.push(`Embedded credential in artifact: ${label}`);
    }
    if (!path.endsWith('.html')) continue;
    const metas = [...source.matchAll(/<meta\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi)].map((match) => attrs(match[0]));
    if (metas.some((meta) => meta['http-equiv']?.toLowerCase() === 'refresh')) continue;
    if ((source.match(/<h1\b/gi) || []).length !== 1) issues.push(`Expected one main heading: ${label}`);
    if (!metas.some((meta) => meta.name === 'description' && meta.content?.trim())) issues.push(`Missing description: ${label}`);
    if (metas.some((meta) => meta.property === 'og:type' && meta.content === 'article')) articles++;
    const canonical = [...source.matchAll(/<link\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi)].map((match) => attrs(match[0]))
      .find((link) => link.rel === 'canonical')?.href;
    if (!canonical?.startsWith('https://atrani.ru/')) issues.push(`Invalid canonical URL: ${label}`);
    if (/(?:https?:)?\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?/i.test(source)) issues.push(`Local URL in public HTML: ${label}`);
    for (const match of source.matchAll(/<(?:a|img|script|link|source|video)\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi)) {
      const attributes = attrs(match[0]);
      for (const attribute of ['href', 'src', 'poster']) {
        const value = attributes[attribute];
        if (!value || /^(?:data:|mailto:|tel:|javascript:)/i.test(value)) continue;
        let url;
        try { url = new URL(value, canonical || 'https://atrani.ru/'); } catch { issues.push(`Invalid ${attribute}: ${label}`); continue; }
        if (url.origin !== 'https://atrani.ru' || url.pathname === '/blog/rss/' || /^\/(?:blog\/content|blog\/ghost|hooks|webhook)\//.test(url.pathname)) continue;
        let pathname;
        try { pathname = decodeURIComponent(url.pathname); } catch { issues.push(`Invalid encoded URL: ${label}`); continue; }
        if (pathname.includes('\0') || pathname.split('/').includes('..')) { issues.push(`Unsafe local path: ${label}`); continue; }
        const base = join(directory, pathname.replace(/^\/+/, ''));
        const target = [base, join(base, 'index.html'), `${base}.html`]
          .find((candidate) => existsSync(candidate) && statSync(candidate).isFile());
        if (!target) { issues.push(`Missing local target ${pathname} referenced by ${label}`); continue; }
        if (url.hash && target.endsWith('.html')) {
          let fragment;
          try { fragment = decodeURIComponent(url.hash.slice(1)); } catch { issues.push(`Invalid fragment: ${label}`); continue; }
          const ids = [...readFileSync(target, 'utf8').matchAll(/<[^>]+>/gs)]
            .map((tag) => attrs(tag[0]).id).filter(Boolean);
          if (!ids.includes(fragment)) issues.push(`Missing anchor ${pathname}#${fragment} referenced by ${label}`);
        }
      }
    }
  }
  if (requireBlog && !articles) issues.push('No published blog articles in release; check Ghost before publishing.');
  return [...new Set(issues)];
}

export function verifySourceCredentials(root) {
  return ['src', 'scripts', 'docs', 'README.md', 'CONTACT_FORM_README.md', 'compose.yml']
    .flatMap((name) => statFile(join(root, name)))
    .filter((path) => /\.(astro|ts|mjs|js|md|yml|css)$/.test(path))
    .filter((path) => containsEmbeddedSecret(readFileSync(path, 'utf8')))
    .map((path) => `Embedded credential in source: ${relative(root, path)}`);
}
function statFile(path) {
  if (!existsSync(path)) return [];
  return statSync(path).isDirectory() ? walk(path) : [path];
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  if (existsSync('.env')) loadEnvFile('.env');
  const issues = [...verifyDist(resolve('dist'), { env: process.env, requireBlog: !process.argv.includes('--draft') }),
    ...verifySourceCredentials(process.cwd())];
  if (issues.length) {
    console.error(issues.slice(0, 30).map((issue) => `[release] ${issue}`).join('\n'));
    console.error(`[release] ${issues.length} issue(s). Release cancelled.`);
    process.exitCode = 1;
  } else {
    console.log(`[release] Links, assets, metadata and credentials verified${process.argv.includes('--draft') ? ' (local draft; Ghost completeness excluded)' : ''}.`);
  }
}
