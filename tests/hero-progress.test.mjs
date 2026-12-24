import test from 'node:test';
import assert from 'node:assert/strict';
import { createProgress } from '../src/scripts/hero-progress.js';

// Plays a load: `net` seconds of download, then `cpu` seconds of preparation; returns the number shown every 1/60 s.
function play({ net, cpu, guess = 3, blocks = 0 }) {
  const scale = createProgress({ prepGuess: guess });
  const shown = [];
  const end = net + cpu;
  for (let t = 0; t <= end; t += 1 / 60) {
    // `blocks`: the preparation reports only in lumps, as shader building does
    let prep = t < net ? 0 : (t - net) / cpu;
    if (blocks) prep = Math.floor(prep * blocks) / blocks;
    scale.set(net ? Math.min(1, t / net) : 1, prep);
    shown.push(scale.step(1 / 60));
  }
  return { scale, shown };
}
const cases = {
  'fast computer': { net: .3, cpu: 2, guess: 2 },
  'fast net, slow phone, wrong guess': { net: .5, cpu: 9, guess: 3, blocks: 5 },
  'ordinary phone': { net: 5, cpu: 4, blocks: 6 },
  'slow net': { net: 30, cpu: 4, blocks: 6 },
};
for (const [name, load] of Object.entries(cases)) {
  test(`${name}: never back, never 100% before the town is ready`, () => {
    const { shown } = play(load);
    for (let i = 1; i < shown.length; i++) assert.ok(shown[i] >= shown[i - 1]);
    assert.ok(shown.at(-1) < 1);
  });
  test(`${name}: no rush and no long stop`, () => {
    const { shown } = play(load);
    const total = load.net + load.cpu;
    // in the first quarter of the time the number passes no more than half, and near the end it has come far enough
    assert.ok(shown[Math.floor(shown.length / 4)] < .55, `early ${shown[Math.floor(shown.length / 4)]}`);
    assert.ok(shown.at(-1) > .7, `late ${shown.at(-1)}`);
    let since = 0, stop = 0;
    for (let i = 1; i < shown.length; i++) {
      if (Math.floor(shown[i] * 100) !== Math.floor(shown[since] * 100)) since = i;
      stop = Math.max(stop, (i - since) / 60);
    }
    assert.ok(stop < Math.max(1, total * .12), `stands for ${stop.toFixed(2)} s of ${total}`);
  });
}
test('when the town is ready the rest runs out at once', () => {
  const { scale } = play(cases['ordinary phone']);
  scale.finish();
  let t = 0;
  while (scale.step(1 / 60) < 1) t += 1 / 60;
  assert.ok(t < .5, `${t}`);
});
test('a long blocked frame does not throw the number forward', () => {
  const scale = createProgress({ prepGuess: 3 });
  scale.set(1, 0);
  scale.step(1 / 60);
  assert.ok(scale.step(3) < .2);
});
