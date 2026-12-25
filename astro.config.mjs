import { readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { finalize } from './scripts/finalize-seo.mjs';
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  site: 'https://atrani.ru',
  output: 'static',
  compressHTML: true,
  devToolbar: { enabled: false },
  trailingSlash: 'never',
  build: {
    format: 'directory',
  },
  redirects: {
    '/photosessions': '/photos',
    '/tours-vespa': '/tours-moto',
  },
  vite: {
    plugins: [tailwindcss()],
    server: {
      proxy: {
        '/hooks': 'http://127.0.0.1:40003',
        '/webhook': 'http://127.0.0.1:40003',
        // Direct booking: read-only GETs against the shared booking API (amalfi.day) for real prices in dev.
        '/api/booking': { target: process.env.BOOKING_API_ORIGIN || 'https://amalfi.day', changeOrigin: true },
      },
    },
  },
  integrations: [
    {
      name: 'atrani-local-pages',
      hooks: {
        'astro:config:setup': ({ config, command, injectRoute }) => {
          if (command === 'build' && process.env.ATRANI_BLOG_SNAPSHOT &&
              (process.env.ATRANI_RELEASE === '1' || config.outDir.href === new URL('./dist/', config.root).href)) {
            throw new Error('Blog samples require a separate --outDir and cannot be used in a release.');
          }
          // The three design proposals (/design/...): dev server, or a separate preview build with ATRANI_DESIGNS=1.
          if (command === 'dev' || (process.env.ATRANI_DESIGNS === '1' && process.env.ATRANI_RELEASE !== '1')) {
            const designs = new URL('./src/design-pages/', import.meta.url);
            for (const file of readdirSync(designs).filter(name => name.endsWith('.astro'))) {
              injectRoute({ pattern: '/design/' + file.replace(/\.astro$/, ''), entrypoint: fileURLToPath(new URL(file, designs)) });
            }
          }
          if (command !== 'dev') return;
          const directory = new URL('./src/local-pages/', import.meta.url);
          for (const file of readdirSync(directory).filter(name => name.endsWith('.astro'))) {
            injectRoute({ pattern: '/' + file.replace(/\.astro$/, ''), entrypoint: fileURLToPath(new URL(file, directory)) });
          }
        },
      },
    },
    sitemap({
      filter: (page) =>
        !['/404', '/tours-vespa'].includes(new URL(page).pathname.replace(/\/$/, '')) &&
        !page.includes('/privacy-policy') &&
        !page.includes('/design/') &&
        !page.match(/\/photosessions\/?$/) &&
        !page.endsWith('/edit') &&
        !page.endsWith('/edit/'),
      serialize(item) {
        const url = item.url;
        const path = new URL(url).pathname;

        if (path === '/') {
          return { ...item, priority: 1.0, changefreq: 'weekly' };
        }
        if (['/apartments', '/experience', '/contacts', '/blog'].includes(path) ||
            ['/apartments/', '/experience/', '/contacts/', '/blog/'].includes(path)) {
          return { ...item, priority: 0.9, changefreq: 'weekly' };
        }
        if (['/tours-car', '/transport', '/photos', '/orel-i-reshka-amalfi', '/parking'].includes(path) ||
            ['/tours-car/', '/transport/', '/photos/', '/orel-i-reshka-amalfi/', '/parking/'].includes(path)) {
          return { ...item, priority: 0.8, changefreq: 'monthly' };
        }
        if (path.startsWith('/blog/')) {
          return { ...item, priority: 0.7, changefreq: 'monthly' };
        }
        if (path.startsWith('/photosessions/')) {
          return { ...item, priority: 0.6, changefreq: 'yearly' };
        }
        return { ...item, priority: 0.5, changefreq: 'monthly' };
      },
    }),
    {
      name: 'atrani-finalize-public-site',
      hooks: {
        'astro:build:done': async ({ dir }) => {
          await finalize(fileURLToPath(dir));
          if (process.env.ATRANI_BLOG_SNAPSHOT) {
            writeFileSync(new URL('robots.txt', dir), 'User-agent: *\nDisallow: /\n');
            writeFileSync(new URL('.atrani-blog-preview', dir), 'Local sample of published posts.\n');
          }
        },
      },
    },
  ],
});
