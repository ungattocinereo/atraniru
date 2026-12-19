// Quality tiers: desktop / tablet / phone / low. The tier decides the asset set, depth map size, pixel ratio cap
// and the frame rate used while only ambient things move (sway, life layers).

export function detectEnv(params) {
  const w = innerWidth, h = innerHeight;
  const coarse = matchMedia('(pointer: coarse)').matches;
  const portrait = h > w;
  const narrow = w < 600 || (portrait && coarse);
  const lowDevice = (navigator.deviceMemory && navigator.deviceMemory <= 2) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2);
  const forcedSet = params.get('set');
  const set = ['proto', 'desktop', 'phone'].includes(forcedSet) ? forcedSet : (narrow ? 'phone' : 'desktop');
  let tier = narrow ? 'phone' : (w < 1100 ? 'tablet' : 'desktop');
  if (params.get('tier')) tier = params.get('tier');
  else if (lowDevice) tier = 'low';
  return { set, tier, coarse, saveData: !!(navigator.connection && navigator.connection.saveData), reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches };
}

const TIERS = {
  desktop: { prCap: 2, depthWidth: 2048, ambientFps: 60, life: 'high' },
  tablet: { prCap: 2, depthWidth: 2048, ambientFps: 60, life: 'high' },
  phone: { prCap: 2, depthWidth: 1024, ambientFps: 30, life: 'medium' },
  low: { prCap: 1.5, depthWidth: 1024, ambientFps: 30, life: 'low' },
};

export function tierConfig(tier) { return { ...(TIERS[tier] || TIERS.desktop) }; }

// Levels for window.__atraniLive.quality(level): pixel ratio cap and life level
export const LEVELS = { high: { prCap: 2, life: 'high' }, medium: { prCap: 1.5, life: 'medium' }, low: { prCap: 1, life: 'low' } };

export function hasWebGL2() {
  try { return !!document.createElement('canvas').getContext('webgl2'); } catch (e) { return false; }
}
