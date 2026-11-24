import * as T from 'three';
import terrain from './dragone-dem.json';
import { shared } from './materials';

// The grid is sampled south to north in metres, on the same geographic origin
// as the town. Seen from offshore the Aureo spur is west of the Dragone and
// Civita east. Keep the two sides and the intervening saddle in one mesh.
const { east, north, elevations } = terrain;

function reliefGeometry(compact: boolean) {
  const stride = compact ? 2 : 1;
  const xSamples = east.map((_, i) => i).filter(i => i % stride === 0 || i === east.length-1);
  const zSamples = north.map((_, j) => j).filter(j => j % stride === 0 || j === north.length-1);
  const cols = xSamples.length, rows = zSamples.length;
  const points: number[] = [], indices: number[] = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const x = xSamples[i], z = zSamples[j], h = elevations[z][x];
      points.push(east[x], h, north[z]);
      if (j + 1 === rows || i + 1 === cols) continue;
      const nextX = xSamples[i+1], nextZ = zSamples[j+1];
      if (Math.max(h, elevations[nextZ][x], elevations[z][nextX], elevations[nextZ][nextX]) < 4) continue;
      const a = j * cols + i, b = a + cols;
      indices.push(a,b,a+1, a+1,b,b+1);
    }
  }
  const cypress = Array(points.length / 3).fill(0);
  // A small group on the cultivated shoulder seen above Maddalena in the
  // offshore photographs. Trunks follow the DEM, planting is illustrative.
  for (const [e,n,h] of [[-6,282,8],[6,282,11],[18,294,9],[30,294,12],[42,294,8],
                          [54,306,10],[66,318,7],[78,330,9],[90,330,6]]) {
    const i = east.indexOf(e), j = north.indexOf(n);
    const y = elevations[j][i] - 1, base = points.length / 3;
    for (const [lift,radius] of [[0,.4],[.37,1.4],[.72,1.05],[1,.12]]) {
      for (let side = 0; side < 5; side++) {
        const theta = side * Math.PI * 2 / 5;
        points.push(e + Math.cos(theta)*radius, y + h*lift, n + Math.sin(theta)*radius);
        cypress.push(1);
      }
    }
    for (let band = 0; band < 3; band++) {
      for (let side = 0; side < 5; side++) {
        const a = base + band*5 + side, b = base + band*5 + (side+1)%5;
        indices.push(a,a+5,b, b,a+5,b+5);
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('cypress',new T.Float32BufferAttribute(cypress,1));
  geometry.setAttribute('position',new T.Float32BufferAttribute(points,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function mountainBackdrop(compact: boolean) {
  const geometry = reliefGeometry(compact);
  const offshore = new T.Vector2();
  const lens = new T.Vector2();
  const material = new T.ShaderMaterial({
    uniforms: {
      uOffshore: {value:offshore}, uLens: {value:lens}, uHorizon: {value:.59},
      uPresence: {value:1}, uNight: shared.uNight
    },
    transparent:true, depthWrite:true, side:T.DoubleSide,
    vertexShader: `
      uniform vec2 uOffshore,uLens; uniform float uHorizon;
      attribute float cypress; varying float foliage; varying vec3 land, slopeNormal; varying float distanceInland; varying vec2 clipXY;
      void main() {
        // An offshore camera gives the life-size hinterland its own field of
        // view while the miniature in front keeps its editorial framing.
        vec2 delta = position.xz - uOffshore * 515.;
        float depth = dot(delta,-uOffshore);
        float right = dot(delta,vec2(-uOffshore.y,uOffshore.x));
        foliage = cypress;
        land = position;
        slopeNormal = normal;
        distanceInland = depth;
        gl_Position = vec4(right*uLens.x, depth*(1.-2.*uHorizon) + (position.y-55.)*uLens.y,
                           depth*.99998-.145, depth);
        clipXY = gl_Position.xy;
      }`,
    fragmentShader: `
      varying float foliage; varying vec3 land,slopeNormal; varying float distanceInland; varying vec2 clipXY;
      uniform float uNight,uPresence;
      void main() {
        vec2 frame=.5+.5*clipXY/distanceInland;
        float distanceMist=smoothstep(480.,1870.,distanceInland);
        // Broad washes and a single shaded fold keep the measured skyline
        // readable behind the richer material detail of the town.
        float lit=smoothstep(.25,.76,dot(normalize(slopeNormal),normalize(vec3(-.62,.68,-.39))));
        vec3 sage=mix(vec3(.37,.435,.414),vec3(.51,.55,.507),lit);
        sage=mix(sage,vec3(.35,.411,.367),foliage*.55);
        vec3 day=mix(sage,vec3(.60,.664,.68),distanceMist);
        vec3 dusk=mix(mix(vec3(.097,.133,.181),vec3(.134,.166,.198),lit),
                      vec3(.156,.201,.261),distanceMist);
        float sides=smoothstep(.006,.20,min(frame.x,1.-frame.x));
        float foot=smoothstep(.41,.76,frame.y);
        float heightMist=smoothstep(10.,115.,land.y);
        float extent=(1.-smoothstep(900.,1400.,abs(land.x)))*(1.-smoothstep(1830.,2780.,land.z));
        float strength=mix(.44,.16,distanceMist)*mix(.22,1.,foot)*heightMist*sides*extent*uPresence;
        // The Dragone bends west just inland, then back east above the town.
        // The low ground in the DEM stays misty between the two facing slopes.
        float valleyX=-185.*smoothstep(0.,310.,land.z)+85.*smoothstep(640.,1080.,land.z)
                     +270.*smoothstep(1400.,1860.,land.z);
        float offset=abs(land.x-valleyX);
        float valley=smoothstep(180.,540.,land.z)*(1.-smoothstep(1630.,2420.,land.z));
        float opening=valley*(1.-smoothstep(60.,240.,offset));
        float shoulders=valley*smoothstep(75.,245.,offset)*(1.-smoothstep(310.,560.,offset));
        strength*=1.+.36*shoulders-.23*opening;
        day=mix(day,vec3(.40,.52,.56),.32*shoulders);
        dusk=mix(dusk,vec3(.16,.21,.29),.32*shoulders);
        if(strength<.005) discard;
        gl_FragColor=vec4(mix(day,dusk,uNight),strength);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  material.forceSinglePass = true;
  const mesh = new T.Mesh(geometry,material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -100;
  return {
    mesh,
    pose(angle:number, tilt:number, overview:number, closeup:number, aspect:number) {
      const yaw = .38 + angle*.42;
      offshore.set(Math.sin(yaw),-Math.cos(yaw));
      lens.set(1.50*T.MathUtils.clamp(1.8/aspect,.82,1.22),2.78);
      // A slightly higher offshore eye separates the distant pass from the
      // roofline. Pitch down to keep the coastal shoulders in frame.
      material.uniforms.uHorizon.value = .425 + tilt*.22 + overview*.12 - closeup*.08;
      material.uniforms.uPresence.value = Math.max(.06,1-.90*overview-.79*closeup);
    },
    dispose() { geometry.dispose(); material.dispose(); }
  };
}
