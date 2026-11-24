import * as T from 'three';
import type { Bufs, CityPieceRange } from './town';
import { unitsPerSymbol } from './statistics-scale';
import { atraniStatistics } from '../../data/atrani-statistics';

type Metric = (typeof atraniStatistics)[number]['id'];

const CAPACITY = 20;
const TOWN_FADED = .83;
const GARDEN_SLOTS = [[72,32],[74,59],[101,61],[76,86],[105,89],[133,90],
  [85,111],[112,113],[140,114],[164,116],[105,137],[134,143]];
const smooth = T.MathUtils.smoothstep;
const mix = T.MathUtils.lerp;
const finalRotation = new T.Quaternion();
const euler = new T.Euler();

/** Lift the original world-space triangles out of the city's material batches. */
function cityPiece(buffers: Bufs, range: CityPieceRange) {
  const surfaces = ['plaster', 'ground', 'glass'] as const;
  const size = surfaces.reduce((sum, key) => {
    const span = range[key];
    return sum + (span ? span[1] - span[0] : 0);
  }, 0);
  const positions = new Float32Array(size), normals = new Float32Array(size);
  const colors = new Float32Array(size), glass = new Float32Array(size / 3);
  let at = 0, facadeX = 0, facadeZ = 0;
  for (const name of surfaces) {
    const span = range[name];
    if (!span) continue;
    const [start, end] = span, buf = buffers[name];
    positions.set(buf.p.subarray(start, end), at);
    normals.set(buf.n.subarray(start, end), at);
    colors.set(buf.c.subarray(start, end), at);
    if (name === 'glass') {
      glass.fill(1, at / 3);
      for (let j = start; j < end; j += 3) {
        facadeX += buf.n[j]; facadeZ += buf.n[j + 2];
      }
    }
    at += end - start;
  }
  // The town's retaining walls descend all the way to sea level under the hillside.
  // Keep the same facade triangles, but stop their hidden ends at the doorstep.
  if (range.base !== undefined) {
    for (let j = 1; j < positions.length; j += 3) positions[j] = Math.max(positions[j], range.base);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new T.BufferAttribute(normals, 3));
  geometry.setAttribute('color', new T.BufferAttribute(colors, 3));
  geometry.setAttribute('pane', new T.BufferAttribute(glass, 1));
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!, centre = box.getCenter(new T.Vector3());
  const extent = box.getSize(new T.Vector3());
  geometry.translate(-centre.x, -centre.y, -centre.z);
  // Normalize chart symbols uniformly, retaining the photographed building proportions.
  const diameter = Math.max(Math.hypot(extent.x, extent.z), extent.y + .29 * extent.z);
  return { geometry, centre, height: extent.y, diameter, facadeYaw: range.yaw ?? -Math.atan2(facadeX, facadeZ) };
}

function porcelain(height: number) {
  return new T.ShaderMaterial({
    vertexColors: true, transparent: true, depthWrite: true,
    uniforms: { night: { value: 0 }, coverage: { value: 1 }, opacity: { value: 1 }, height: { value: height } },
    vertexShader: `
      uniform float height; attribute float pane; varying vec3 vColor,vNormal; varying float vPane,vLevel;
      void main(){
        vColor=color;vPane=pane;vNormal=normalize(normalMatrix*normal);
        vLevel=position.y/max(height,.01)+.5;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      uniform float night,coverage,opacity; varying vec3 vColor,vNormal; varying float vPane,vLevel;
      void main(){
        vec3 n=normalize(vNormal);
        float sun=max(0.,dot(n,normalize(vec3(-.52,.79,.58))));
        vec3 day=vColor*(.66+.62*sun);
        vec3 dusk=vColor*(vec3(.38,.45,.63)+vec3(.59,.47,.30)*sun);
        if(vPane>.5){day=vec3(.075,.17,.19)+.10*sun; dusk=mix(vec3(.11,.18,.24),vec3(1.,.53,.13),smoothstep(.012,.15,max(vColor.r,vColor.g)));}
        vec3 painted=mix(day,dusk,night);
        vec3 empty=mix(vec3(.60,.57,.51),vec3(.13,.15,.18),night)*(.86+.18*sun);
        float filled=1.-smoothstep(coverage,coverage+.007,vLevel);
        gl_FragColor=vec4(mix(empty,painted,filled),opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

function slot(index: number, count: number, w: number, h: number, metric: Metric, night: number) {
  const portrait = w <= 600 || w / h < 1.08;
  const first = Math.ceil(count / 2), second = index >= first;
  const local = second ? index - first : index, total = Math.max(1, second ? count - first : first);
  const width = w * (portrait ? .81 : .30), height = h * (portrait ? .19 : .54);
  let columns = Math.ceil(Math.sqrt(total * width / (height * 1.10)));
  if (metric === 'residents') columns = portrait ? Math.ceil(total / 2) : 2;
  if (metric === 'beach') columns = Math.ceil(total / 2);
  columns = Math.min(total, Math.max(2, columns));
  const rows = Math.ceil(total / columns), row = Math.floor(local / columns), column = local % columns;
  const cell = Math.min(width / columns, height / rows);
  const itemsInRow = Math.min(columns, total - row * columns);
  const centreX = portrait ? 0 : w * (second ? .293 : -.293);
  const centreY = portrait ? h * (second ? -.273 : .34) : -h * .005;
  const x = column - ((metric === 'residents' ? columns : itemsInRow) - 1) / 2;
  const dayStep = metric === 'area' ? (row % 2 - .5) * .36 : metric === 'cars' ? (column % 2 - .5) * .16 : 0;
  const dayRise = metric === 'beach' ? .24 * Math.sin(column / Math.max(1, columns - 1) * Math.PI) : 0;
  const terrace = (Math.floor(column / 2) - Math.floor((columns - 1) / 2) / 2) * (second ? -.23 : .23);
  const step = mix(dayStep, (row % 2 - .5) * .54, night);
  const rise = mix(dayRise, terrace, night);
  return {
    x: centreX + cell * (x + step),
    y: centreY + cell * ((metric === 'residents' ? row - (rows-1)/2 : (rows-1)/2 - row) + rise),
    size: cell * (metric === 'cars' || (metric === 'residents' && portrait) ? .98 : .91),
    yaw: mix((second ? -.25 : -.52) + .06 * (index % 3), second ? .42 : -.74, night),
  };
}

export function statisticsScene(buffers: Bufs, sources: Record<Metric, CityPieceRange[]>, viewport: HTMLElement) {
  const library = new Map<Metric, ReturnType<typeof cityPiece>[]>();
  function modelsFor(metric: Metric) {
    let models = library.get(metric);
    if (models) return models;
    let ranges = sources[metric];
    if (metric === 'buildings') {
      const windowCount = (r: CityPieceRange) => r.glass ? r.glass[1] - r.glass[0] : 0;
      ranges = ranges.filter(r => windowCount(r) > 0).sort((a, b) => windowCount(b) - windowCount(a)).slice(0, CAPACITY);
    }
    const count = Math.min(CAPACITY, ranges.length);
    // Sample across the entire waterfront, including the white and coloured lido umbrellas.
    models = Array.from({length: count}, (_, i) =>
      cityPiece(buffers, ranges[Math.round(i * (ranges.length - 1) / Math.max(1, count - 1))]));
    models.sort((a, b) => a.centre.x - b.centre.x);
    library.set(metric, models);
    return models;
  }
  const stage = new T.Scene(), camera = new T.OrthographicCamera(-1, 1, 1, -1, .1, 6000);
  camera.position.z = 2200;
  // Remove the town through the canvas alpha so the page paper shows through in either theme.
  const washMaterial = new T.ShaderMaterial({
    depthTest: false, depthWrite: false, blending: T.CustomBlending,
    blendSrc: T.ZeroFactor, blendDst: T.OneMinusSrcAlphaFactor,
    uniforms: {amount:{value:0}},
    vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: 'uniform float amount;void main(){gl_FragColor=vec4(0.,0.,0.,amount);}',
  });
  const wash = new T.Mesh(new T.PlaneGeometry(2, 2), washMaterial);
  wash.frustumCulled = false;
  wash.renderOrder = -100;
  stage.add(wash);
  const empty = new T.BufferGeometry();
  const pieces = Array.from({length: CAPACITY}, () => {
    const mesh = new T.Mesh(empty, porcelain(1));
    mesh.frustumCulled = false;
    stage.add(mesh);
    return { mesh, x:0, y:0, size:0, yaw:0, visibility:0, fraction:1 };
  });
  const shadows = new T.InstancedMesh(new T.PlaneGeometry(1,1), new T.ShaderMaterial({
    transparent:true, depthWrite:false, uniforms:{night:{value:0}, opacity:{value:0}},
    vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}',
    fragmentShader:`uniform float opacity,night; varying vec2 vUv; void main(){float d=length((vUv-.5)*2.);
      gl_FragColor=vec4(mix(vec3(.20,.16,.10),vec3(.025,.032,.055),night),(1.-smoothstep(.06,1.,d))*.21*opacity);
      #include <colorspace_fragment>
    }`,
  }), pieces.length);
  shadows.frustumCulled = false;
  shadows.renderOrder = -1;
  stage.add(shadows);
  let index = -1, displayed = -1, value = 0, progress = 0, settling = false;
  let width = 0, height = 0, initialise = true;
  let lastReading = -1;
  const homeOrientation = new T.Quaternion(), origin = new T.Vector3(), view = new T.Vector3(), shadow = new T.Object3D();
  const boundary = viewport.querySelector<SVGSVGElement>('.boundary-map');
  let mapFrame = {x:0, y:0, w:0, h:0};

  function select(metric: number, nextValue: number) {
    index = metric;
    lastReading = -1;
    viewport.style.setProperty('--chart-ink','0');
    if (metric >= 0) value = nextValue;
  }

  function advance(dt: number, instant: boolean) {
    if (instant || progress === 0) {
      if (displayed !== index) initialise = true;
      displayed = index;
    }
    // A change of subject retraces the old flight before lifting the new objects.
    // A repeated click can reverse either leg without teleporting the pieces.
    const target = displayed >= 0 && displayed === index ? 1 : 0;
    const step = instant ? 1 : dt / (target ? 1.65 : .85);
    progress += T.MathUtils.clamp(target - progress, -step, step);
    if (Math.abs(target - progress) < 1e-5) progress = target;
    if (progress === 0) settling = false;
  }
  function draw(renderer: T.WebGLRenderer, viewCamera: T.PerspectiveCamera, w: number, h: number, night: number, dt: number, instant: boolean) {
    if (!progress) return;
    if (w !== width || h !== height) {
      width = w; height = h;
      Object.assign(camera, { left:-w/2, right:w/2, top:h/2, bottom:-h/2 });
      camera.updateProjectionMatrix();
      initialise = true;
    }
    viewCamera.updateMatrixWorld();
    homeOrientation.copy(viewCamera.quaternion).invert();
    const shown = atraniStatistics[displayed];
    const lastMetric = shown.id, models = modelsFor(lastMetric);
    const isMap = lastMetric === 'area';
    if (isMap && index === displayed && boundary) {
      const box = boundary.getBoundingClientRect(), scene = viewport.getBoundingClientRect();
      if (box.width) mapFrame = { x: box.left - scene.left - w/2, y: h/2 - (box.top - scene.top), w: box.width, h: box.height };
    }
    shadows.visible = !isMap;
    const amount = displayed === index ? value : shown.value;
    const quantum = amount / unitsPerSymbol(amount);
    const count = Math.min(models.length, Math.ceil(quantum - 1e-8));
    const blend = instant || initialise ? 1 : 1 - Math.exp(-dt * 9);
    let error = 0, assembled = 0;
    const focal = h * viewCamera.projectionMatrix.elements[5] / 2;
    for (const [i, p] of pieces.entries()) {
      const active = i < count;
      const model = models[i];
      if (!model || !active) {
        p.mesh.visible = false;
        shadow.scale.setScalar(0);
        shadow.updateMatrix();
        shadows.setMatrixAt(i, shadow.matrix);
        continue;
      }
      p.mesh.geometry = model.geometry;
      const dest = slot(i, count, w, h, lastMetric, night);
      if (isMap && mapFrame.w) {
        // Arrange the garden tiles inside the existing surveyed municipal outline.
        const [x,y] = GARDEN_SLOTS[i % GARDEN_SLOTS.length];
        dest.x = mapFrame.x + x/252 * mapFrame.w;
        dest.y = mapFrame.y - y/205 * mapFrame.h;
        dest.size = mapFrame.w * .087;
      }
      const fraction = T.MathUtils.clamp(quantum - i, 0, 1);
      const approach = (current: number, next: number) => {
        const delta = next - current;
        if (Math.abs(delta) < .001) return next;
        error = Math.max(error, Math.abs(delta));
        return mix(current,next,blend);
      };
      if (active || initialise) {
        p.x = approach(p.x, dest.x); p.y = approach(p.y, dest.y);
        p.yaw = approach(p.yaw, dest.yaw);
        p.size = approach(p.size, dest.size);
      }
      p.visibility = approach(p.visibility, Number(active));
      p.fraction = approach(p.fraction, active ? fraction : 0);
      p.mesh.visible = p.visibility > .002;
      // Project each real centre from the current orbit to begin and end at its own address.
      // The wave runs along the waterfront. Each symbol contributes its own
      // (possibly fractional) units as it approaches its place in the chart.
      const delay = .27 * i / Math.max(1, count - 1);
      const t = smooth(progress, delay, .73 + delay);
      assembled += fraction * smooth(t, .43, 1);
      origin.copy(model.centre).project(viewCamera);
      view.copy(model.centre).applyMatrix4(viewCamera.matrixWorldInverse);
      const scale = mix(focal / Math.max(1,-view.z), p.size / model.diameter, t) * (.65 + .35*p.visibility);
      p.mesh.scale.setScalar(scale);
      p.mesh.position.set(mix(origin.x*w/2,p.x,t), mix(origin.y*h/2,p.y,t)+Math.sin(Math.PI*t)*h*.085, mix(view.z,0,t));
      finalRotation.setFromEuler(euler.set(isMap ? .65 : lastMetric === 'residents' ? .12 : .32, model.facadeYaw + p.yaw*.66, 0, 'XYZ'));
      p.mesh.quaternion.copy(homeOrientation).slerp(finalRotation,t);
      const u = p.mesh.material.uniforms;
      u.height.value = model.height;
      u.opacity.value = p.visibility * smooth(progress,delay,delay+.085);
      u.night.value = night; u.coverage.value = mix(1,p.fraction,t);
      shadow.position.set(p.x+.035*p.size, p.y-.48*model.height*scale, -500);
      shadow.scale.set(p.size*(lastMetric === 'residents' ? .48 : .92)*p.visibility, p.size*.13*p.visibility, 1);
      shadow.updateMatrix();
      shadows.setMatrixAt(i, shadow.matrix);
    }
    initialise = false;
    settling = error > .001;
    if (shadows.visible) shadows.instanceMatrix.needsUpdate = true;
    shadows.material.uniforms.opacity.value = smooth(progress,.48,.95);
    shadows.material.uniforms.night.value = night;
    washMaterial.uniforms.amount.value = smooth(progress,.17,TOWN_FADED);
    const previousAutoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(stage,camera);
    renderer.autoClear = previousAutoClear;
    if (displayed === index) {
      const ink = String(smooth(progress, .25, .55));
      if (viewport.style.getPropertyValue('--chart-ink') !== ink) viewport.style.setProperty('--chart-ink',ink);
      const precision = 10 ** shown.decimals;
      const reading = progress === 1 ? amount : Math.floor(assembled * unitsPerSymbol(amount) * precision) / precision;
      if (reading !== lastReading) {
        lastReading = reading;
        viewport.dispatchEvent(new CustomEvent('atrani:reading', {detail: {index, reading}}));
      }
    }
  }
  return {
    select, advance, draw,
    get index() { return index; },
    get active() { return index >= 0 || progress > 0; },
    get coversTown() { return progress >= TOWN_FADED; },
    get moving() { return displayed !== index || settling || progress !== (index < 0 ? 0 : 1); },
    get progress() { return progress; },
    dispose() {
      for (const set of library.values()) for (const m of set) m.geometry.dispose();
      empty.dispose();
      for (const p of pieces) p.mesh.material.dispose();
      wash.geometry.dispose(); washMaterial.dispose();
      shadows.dispose(); shadows.geometry.dispose(); shadows.material.dispose();
    },
  };
}
