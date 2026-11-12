// Vite dev server for the render scene (its own root, outside the site build), plus a sink for baked pixel buffers.
import { createServer } from 'vite';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));

/** @param {{ port?: number, onBuffer?: (name: string, data: Buffer) => void }} options */
export async function startRenderServer({ port = 4517, onBuffer = null } = {}) {
  const server = await createServer({
    configFile: false,
    root: resolve(ROOT, 'tools/atrani-render'),
    publicDir: resolve(ROOT, 'tools/atrani-render/public'),
    logLevel: 'warn',
    server: { port, strictPort: false, host: '127.0.0.1', fs: { allow: [ROOT] } },
    // One copy of three for the scene, the path tracer and three-mesh-bvh: nothing of it is pre-bundled.
    optimizeDeps: { noDiscovery: true, include: [] },
    resolve: { dedupe: ['three'] },
    plugins: [{
      name: 'atrani-bake-sink',
      configureServer(vite) {
        vite.middlewares.use('/__sink', (req, res) => {
          const name = new URL(req.url, 'http://x').searchParams.get('name') ?? 'buffer';
          const chunks = [];
          req.on('data', c => chunks.push(c));
          req.on('end', () => { onBuffer?.(name, Buffer.concat(chunks)); res.statusCode = 204; res.end(); });
        });
      },
    }],
  });
  await server.listen();
  const address = server.httpServer.address();
  return { url: `http://127.0.0.1:${address.port}`, close: () => server.close() };
}
