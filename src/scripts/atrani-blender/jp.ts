import type { Layer, SceneContext } from './scene';
import { createWashTexture, type JpShared } from './jp-wash';
import { createJpMist } from './jp-mist';
import { createJpBloom } from './jp-bloom';
import { createJpBeach } from './jp-beach';
import { createJpLife } from './jp-life';
import { createJpSea } from './jp-sea';

// The moving atmosphere of the sumi-e hero (`?wc=jp`, or `?jp=1` over any other look): drifting mist, the living paint
// cloud behind the church, umbrellas on the beach, pastel boats and cars, ink-grey gulls, glints and foam on the water.
// Everything is driven by one clock in the shaders: a frame costs a single uniform write and no allocation, and with
// reduced motion the clock stands still, which leaves a finished still picture.
// `&jpoff=mist,bloom,beach,life,sea` leaves parts out (for looking at one of them).

export function createJpLayer(ctx: SceneContext): Layer {
  const off = new Set((new URLSearchParams(location.search).get('jpoff') ?? '').split(','));
  const shared: JpShared = { uTime: { value: 0 }, uMix: ctx.materials.shared.uMix, tWash: { value: createWashTexture() } };
  const mist = off.has('mist') ? undefined : createJpMist(ctx, shared);
  const bloom = off.has('bloom') ? undefined : createJpBloom(ctx, shared);
  const beach = off.has('beach') ? undefined : createJpBeach(ctx, shared);
  const life = off.has('life') ? undefined : createJpLife(ctx, shared);
  const sea = off.has('sea') ? undefined : createJpSea(ctx, shared);
  // Check scripts read what was placed, and may move the clock of these layers (seconds) to see another moment.
  const debug = (window as unknown as { __atraniBlender?: Record<string, unknown> }).__atraniBlender;
  const info = { shift: 0, mist: mist?.count, umbrellas: beach?.count, boats: life?.boats, repainted: life?.done, glints: sea?.glints, foam: sea?.foam };
  if (debug) debug.jp = info;
  let reduced = ctx.motion.reduced;
  return {
    update(_dt, time) { shared.uTime.value = time + info.shift; },
    setReducedMotion(value) { reduced = value; },
    // The mist and the paint never rest; half the frame rate is enough for them on a phone (see tick() in scene.ts).
    active: () => (reduced ? false : 'low'),
    dispose() {
      mist?.dispose(); bloom?.dispose(); beach?.dispose(); life?.dispose(); sea?.dispose();
      shared.tWash.value.dispose();
    },
  };
}
