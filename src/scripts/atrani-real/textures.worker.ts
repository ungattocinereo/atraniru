// Generates texture sets off the main thread; buffers are transferred back.
import { generateTexture } from '../../lib/atrani/texgen.mjs';

self.onmessage = (event: MessageEvent<{ kinds: string[]; size: number }>) => {
  for (const kind of event.data.kinds) {
    const t = generateTexture(kind, event.data.size);
    (self as unknown as Worker).postMessage(t, [t.map.buffer, t.roughness.buffer, t.normal.buffer]);
  }
};
