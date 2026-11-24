import * as T from 'three';
import { penumbra } from './lighting';

/** Shared clock and day/evening blend for every material in the scene. */
export const shared = {
  uSoftSun: { value: 1 },
  uNight: { value: 0 },
  uTime: { value: 0 },
  uCam: { value: new T.Vector3() },
  uSun: { value: new T.Vector3(0, 1, 0) },
};

const NOISE = /* glsl */ `
float h31(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float vnoise(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
  return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
`;

/** Weathering applied to the vertex colour; world-space so it never swims on the surface. */
const KINDS = {
  // Lime plaster: broad tonal drift plus faint vertical rain streaks.
  plaster: /* glsl */ `
    float drift=vnoise(vWp*.55)*.6+vnoise(vWp*1.7)*.4;
    float streak=vnoise(vec3(vWp.x*4.2,vWp.y*.55,vWp.z*4.2));
    diffuseColor.rgb*=.90+.13*drift;
    diffuseColor.rgb*=.965+.06*streak;`,
  // Coursed rubble of the viaduct and retaining walls.
  stone: /* glsl */ `
    vec3 axis=abs(normalize(vSurfaceN));
    float along=axis.x>axis.z?vWp.z:vWp.x;
    float row=floor(vWp.y*4.8);
    vec3 cell=floor(vec3(vWp.x*1.7+mod(row,2.)*.5,row,vWp.z*1.7));
    float block=h31(cell);
    float joint=smoothstep(0.,.14,fract(vWp.y*4.8))*(1.-smoothstep(.86,1.,fract(vWp.y*4.8)));
    vec2 courses=vec2(along*2.3+mod(row,2.)*.5,vWp.y*4.8);
    vec2 seam=abs(fract(courses+.5)-.5), aa=max(vec2(fwidth(along)*2.3,fwidth(vWp.y)*4.8),vec2(.015));
    vec2 face=smoothstep(vec2(.04)-aa,vec2(.075)+aa,seam);
    float relief=face.x*face.y;
    diffuseColor.rgb*=mix(.75,1.,relief);
    diffuseColor.rgb*=(.78+.34*block)*(.82+.18*joint)*(.9+.2*vnoise(vWp*.8));`,
  // Glazed diamond tiles on the domes; the smooth normal also drives the clear coat.
  glaze: /* glsl */ `
    vec3 domeN = normalize(vSurfaceN);
    vec2 uv = vec2(atan(domeN.z,domeN.x)*3.1831, asin(clamp(domeN.y,-1.,1.))*6.4);
    vec2 lattice = vec2(uv.x+uv.y,uv.x-uv.y);
    vec2 wave = sin(3.14159*lattice);
    float pattern = wave.x*wave.y;
    float fw = max(fwidth(pattern),.025);
    diffuseColor.rgb = mix(vec3(.047,.26,.17),vec3(.86,.60,.115),smoothstep(-fw,fw,pattern));
    diffuseColor.rgb *= mix(.7,1.,smoothstep(0.,fw+.06,abs(pattern)));`,
  // Dark volcanic sand and paving.
  ground: /* glsl */ `
    diffuseColor.rgb*=.9+.14*vnoise(vWp*1.1)+.07*vnoise(vWp*6.);`,
  // Natural rock: no courses, just mottling.
  rock: /* glsl */ `
    float mineral=vnoise(vWp*2.2);
    float bed=dot(vWp,vec3(.34,1.9,.41))+.65*mineral;
    float vein=abs(sin(bed*3.14));
    float width=max(.045,fwidth(bed)*2.);
    diffuseColor.rgb*=.73+.39*mineral+.15*vnoise(vWp*5.);
    diffuseColor.rgb*=mix(.86,1.,smoothstep(.03,.03+width,vein));`,
} as const;

export type SurfaceKind = keyof typeof KINDS;

/**
 * Matte lit surface with vertex colour, procedural weathering and a baked evening light term (`glow`).
 */
export function surface(kind: SurfaceKind, roughness = 0.93, sweep?: T.IUniform<number>) {
  const material = kind === 'glaze'
    ? new T.MeshPhysicalMaterial({ vertexColors: true, roughness: .32, clearcoat: 1, clearcoatRoughness: .16 })
    : new T.MeshStandardMaterial({ vertexColors: true, roughness, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSoftSun = shared.uSoftSun;
    shader.uniforms.uNight = shared.uNight;
    if (sweep) shader.uniforms.uFacadeSweep = sweep;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 glow,bounce;varying vec3 vBounce;varying vec3 vGlow;varying vec3 vWp,vSurfaceN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurfaceN=normal;vBounce=bounce;vGlow=glow;vWp=(modelMatrix*vec4(position,1.)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uNight,uSoftSun;varying vec3 vBounce,vGlow;varying vec3 vWp,vSurfaceN;${NOISE}`)
      .replace('#include <shadowmap_pars_fragment>', '#include <shadowmap_pars_fragment>\n' + penumbra)
      .replace('#include <lights_fragment_begin>', T.ShaderChunk.lights_fragment_begin.replace('getShadow( directionalShadowMap', 'sunlightShadow( directionalShadowMap'))
      .replace('#include <color_fragment>', `#include <color_fragment>\n${KINDS[kind]}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + (kind === 'rock'
        ? 'roughnessFactor=mix(.32,.94,smoothstep(.12,.85,vWp.y)); diffuseColor.rgb*=mix(.69,1.,smoothstep(.12,.85,vWp.y));'
        : kind === 'plaster' ? 'roughnessFactor=.75+.22*streak;' : ''))
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + (kind === 'stone' || kind === 'plaster'
        ? `float heightField=${kind === 'stone' ? '.021*relief' : '.055*drift+.013*streak'};
           vec3 dx=dFdx(-vViewPosition), dy=dFdy(-vViewPosition);
           vec3 tangentX=cross(dy,normal), tangentY=cross(normal,dx);
           float det=dot(dx,tangentX);
           normal=normalize(normal-sign(det)*(dFdx(heightField)*tangentX+dFdy(heightField)*tangentY)/max(abs(det),1e-7));` : ''))
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=(vGlow*uNight+vBounce*(1.-uNight))*diffuseColor.rgb;');
    if (sweep) {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uFacadeSweep;')
        .replace('#include <opaque_fragment>', `
          // Oblique shafts catch the limewash, stone and roof tiles at different heights.
          float path = (vWp.x + .34*vWp.y + .26*vWp.z - uFacadeSweep) / (3.5 + .055*max(vWp.y,0.));
          float rays = exp(-path*path) + .48*exp(-4.*(path+1.75)*(path+1.75));
          float facing = .26 + .74*max(dot(normalize(vSurfaceN), vec3(-.45,.63,.63)),0.);
          outgoingLight += diffuseColor.rgb * vec3(1.7,1.05,.42) * rays * facing * (1.-uNight);
          #include <opaque_fragment>`);
    }
  };
  material.customProgramCacheKey = () => `atrani-${kind}${sweep ? '-sweep' : ''}`;
  return material;
}

/**
 * Window glass. By day it mirrors the sky, more strongly at a grazing angle, and now and then a pane
 * catches the sun; in the evening the rooms light up. Vertex colour is the lamp colour.
 */
export function glass() {
  return new T.ShaderMaterial({
    vertexColors: true,
    uniforms: { uNight: shared.uNight, uCam: shared.uCam, uSun: shared.uSun },
    vertexShader: /* glsl */ `
      varying vec3 vLamp,vW,vN;
      void main(){vLamp=color;vec4 wp=modelMatrix*vec4(position,1.);vW=wp.xyz;vN=normalize(mat3(modelMatrix)*normal);gl_Position=projectionMatrix*viewMatrix*wp;}`,
    fragmentShader: /* glsl */ `
      uniform float uNight;uniform vec3 uCam,uSun;varying vec3 vLamp,vW,vN;
      float h31(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
      void main(){
        vec3 n=normalize(vN),v=normalize(uCam-vW),r=reflect(-v,n);
        vec3 sky=mix(vec3(.62,.74,.9),vec3(.16,.33,.66),clamp(r.y*1.4,0.,1.));
        sky=mix(vec3(.16,.15,.15),sky,smoothstep(-.35,.1,r.y));
        float fres=.22+.78*pow(1.-max(dot(v,n),0.),3.);
        vec3 day=mix(vec3(.02,.03,.04),sky,fres);
        // Slightly different glazing angles catch a soft ribbon of sky as the viewer turns.
        float pane=h31(vec3(vLamp.r*11.,vLamp.g*17.,dot(vW,n)*.21));
        vec3 tilted=normalize(n+vec3((pane-.5)*.14,.018*pane,0.));
        vec3 reflection=reflect(-v,tilted);
        float band=(reflection.y+.36+(pane-.5)*.22)/.115;
        float skyBand=exp(-band*band);
        float glint=pow(max(dot(reflection,uSun),0.),38.);
        day+=vec3(.47,.63,.73)*skyBand*(.13+.32*pane)+vec3(1.,.89,.71)*glint*2.6;
        vec3 dusk=mix(vec3(.012,.016,.03),vec3(.03,.045,.09),fres);
        float lit=step(.02,vLamp.r)*smoothstep(.15,.75,uNight);
        vec3 c=mix(mix(day,dusk,uNight),vLamp*2.4,lit);
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/**
 * Small lamps drawn as instanced spheres. `instanceColor` is the lamp colour, `seed.x` a phase,
 * `seed.y` the mode: 0 steady, 1 twinkling, 2 steady and hidden by day, 3 twinkling and hidden by day.
 */
export function bulbs() {
  return new T.ShaderMaterial({
    uniforms: { uNight: shared.uNight, uTime: shared.uTime },
    vertexShader: /* glsl */ `
      attribute vec2 seed;uniform float uNight,uTime;varying vec3 vCol;
      void main(){
        float mode=seed.y;
        float twinkles=step(.5,mode)*(1.-step(1.5,mode))+step(2.5,mode);
        float pulse=.4+.6*smoothstep(-.3,.6,sin(uTime*(1.1+seed.x*1.6)+seed.x*40.));
        float on=smoothstep(.2+seed.x*.3,.5+seed.x*.3,uNight);
        vCol=mix(vec3(.2,.19,.17),instanceColor*3.4*mix(1.,pulse,twinkles),on);
        float shown=mix(1.,step(.06,uNight),step(1.5,mode));
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position*shown,1.);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vCol;
      void main(){gl_FragColor=vec4(vCol,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/** Lit instanced props: umbrellas, people, cars, boats. */
export function prop(roughness = 0.85, side: T.Side = T.FrontSide) {
  return new T.MeshStandardMaterial({ roughness, metalness: 0, side });
}
