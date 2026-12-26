// The picture of the loader: a drawing of the town that takes its colours as the town loads. One rectangle and one small shader, so it costs the
// town next to nothing. plan-*.webp holds the lines above and the order of colouring below; start-*.webp is the first frame of the flight.
const VERT = `#version 300 es
in vec2 p;out vec2 uv;uniform vec2 fit;void main(){uv=.5+p*.5*fit;uv.y=1.-uv.y;gl_Position=vec4(p,0.,1.);}`;
const FRAG = `#version 300 es
precision highp float;in vec2 uv;out vec4 c;
uniform sampler2D plan,shot;uniform float part,draw,has;uniform vec3 night,sheet,chalk,brush;uniform vec2 grain;
float hash(vec2 q){return fract(sin(dot(q,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
float cloud(vec2 q){return noise(q)*.55+noise(q*2.7)*.3+noise(q*7.)*.15;}
void main(){
  vec2 g=uv*grain;float n=cloud(g*9.);
  float line=texture(plan,vec2(uv.x,uv.y*.5)).r,order=texture(plan,vec2(uv.x,clamp(uv.y,.002,.998)*.5+.5)).r;
  vec3 shotc=texture(shot,uv).rgb;float lum=dot(shotc,vec3(.3,.59,.11));
  order+=order<.05?.10*(1.-uv.y/.6):order<.11?.10*smoothstep(.5,1.,uv.y):0.;            // sky and sea
  float at=order*.93+n*.035,k=has*smoothstep(at,at+.035,part),w=has*smoothstep(at-.09,at,part);
  // the pencil goes over the sheet once, from the left shore to the right
  float pen=smoothstep(0.,.16,draw*1.35-uv.x-(n-.5)*.35);
  vec3 bare=mix(sheet,night,smoothstep(.2,1.,uv.y))+(noise(g*260.)-.5)*.012;
  vec3 wash=mix(bare,mix(sheet+lum*.35,shotc,.45)*.8,w);        // the first thin wash: light and shade, hardly any colour
  vec3 col=mix(wash,shotc,k);
  col+=brush*(w*(1.-k))*w*.26*lum*smoothstep(.24,.34,order);                       // the wet edge of the brush, warm as a lamp
  col=mix(col,chalk,line*pen*(1.-k)*(.62+.2*w));
  c=vec4(mix(col,shotc,has*smoothstep(.985,1.,part)),1.);
}`;

const loaded = image => image.decode().then(() => image);

/** canvas: where to draw; images: { plan, shot } of <img> that are on their way; colours: css colours as [r, g, b], 0 to 1. Null without WebGL 2. */
export function createDrawing(canvas, images, colours) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [type, text] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, text);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  const at = name => gl.getUniformLocation(program, name);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const p = gl.getAttribLocation(program, 'p');
  gl.enableVertexAttribArray(p);
  gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
  for (const [name, value] of Object.entries(colours)) gl.uniform3fv(at(name), value);
  const texture = (unit, name) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [key, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, key, value);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array(3));
    gl.uniform1i(at(name), unit);
  };
  texture(0, 'plan');
  texture(1, 'shot');
  const put = (unit, image) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image); };
  let ratio = 0, since = 0, coloured = 0, gone = false, shown = 0, before = 0;
  loaded(images.plan).then(image => { if (gone) return; put(0, image); ratio = ratio || image.width / (image.height / 2); since = performance.now(); }).catch(() => {});
  loaded(images.shot).then(image => { if (gone) return; put(1, image); coloured = 1; }).catch(() => {});
  const size = () => {
    const k = Math.min(devicePixelRatio, 1.5), w = Math.round(canvas.clientWidth * k), h = Math.round(canvas.clientHeight * k);
    if (w && h && (canvas.width !== w || canvas.height !== h)) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
  };
  return {
    /** part: 0 to 1, how much of the town is here. The colours follow it softly. */
    frame(part, now) {
      if (gone) return;
      if (now - before < 30 && part < 1) return; // thirty times a second is enough: the time belongs to the town
      const dt = Math.min(.1, (now - before) / 1000);
      before = now;
      size();
      // colours that arrive late catch up instead of jumping
      shown += (part * coloured - shown) * (1 - Math.exp(-dt * (part < 1 ? 7 : 16)));
      const a = canvas.width / canvas.height, r = ratio || a;
      gl.uniform2f(at('fit'), Math.min(1, a / r), Math.min(1, r / a));
      gl.uniform2f(at('grain'), r, 1);
      gl.uniform1f(at('part'), part >= 1 ? Math.max(shown, 0) : shown);
      gl.uniform1f(at('has'), coloured);
      gl.uniform1f(at('draw'), since ? Math.min(1, (now - since) / 1100) : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    /** True once the picture is complete, or can never be. */
    done: () => gone || !coloured || shown > .994,
    remove() { if (gone) return; gone = true; gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}
