/* ------------------------------------------------------------------
   2.5D avatar: the cartoon portrait on a finely subdivided plane,
   pushed forward by a depth map so it has real parallax, with
   - irises drawn in the shader that follow the cursor, plus blinks
   - the jacket rippling in a breeze (wind weight from the data map)
   - stickers that sit on the surface and ripple with it
   Build the textures with tools/build_avatar.py.
   ------------------------------------------------------------------ */
import * as THREE from 'three';

const WIND = /* glsl */`
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
// a gusty breeze moving across the cloth
vec3 wind(vec2 uv, float t, float cloth){
  float gust = .65 + .35 * sin(t * .55) * sin(t * .23 + 1.3);
  float w = sin(uv.x * 9. - t * 2.3 + uv.y * 3.) * .5
          + sin(uv.x * 17. + t * 3.1 - uv.y * 5.) * .22
          + (vnoise(uv * vec2(6., 4.) + vec2(t * .8, t * .2)) - .5) * 1.1;
  float edge = .55 + abs(uv.x - .5) * 1.4;
  float z = w * cloth * edge * gust;
  float x = sin(t * 1.7 + uv.y * 6.) * cloth * cloth * gust;
  return vec3(x * .012, 0., z * .045);
}
`;

const AVATAR_VERT = /* glsl */`
uniform sampler2D uData;
uniform float uDepth, uTime;
varying vec2 vUv;
varying float vCloth;
${WIND}
void main(){
  vUv = uv;
  vec4 d = texture2D(uData, uv);
  vec3 p = position;
  p.z += d.r * uDepth;
  p += wind(uv, uTime, d.g);
  vCloth = d.g;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
}`;

const AVATAR_FRAG = /* glsl */`
uniform sampler2D uColor, uData;
uniform vec2 uTex;            // texture size (px)
uniform vec4 uE0, uE1;        // eye: centre x, y, half width, iris radius (px)
uniform vec4 uL0, uL1;        // lids: up, lo, iris rest dx, dy (px)
uniform vec2 uLook;           // -1..1
uniform float uBlink;         // 0 open .. 1 closed
uniform vec2 uLight;
varying vec2 vUv;
varying float vCloth;

vec3 drawEye(vec3 col, vec2 px, vec4 E, vec4 L){
  vec2 d = px - E.xy;
  float x = d.x / E.z;
  if (abs(x) >= 1.) return col;
  float k = 1. - x * x;
  float up = -L.x * k, lo = L.y * k;
  if (d.y <= up || d.y >= lo) return col;
  float aa = 1.2;
  float upE = mix(up, lo * .85, uBlink);
  // closed lid: borrow the skin just above the eye
  if (d.y < upE) {
    vec2 s = vec2(px.x, E.y - L.x - 9.) / uTex;
    return texture2D(uColor, vec2(s.x, 1. - s.y)).rgb * .92;
  }
  // iris that follows the cursor
  vec2 rest = L.zw;
  vec2 travel = vec2(E.z - E.w * 1.05, (L.x + L.y) * .2);
  vec2 ic = rest + uLook * travel;
  float r = length(d - ic) / E.w;
  if (r < 1.) {
    float a = atan(d.y - ic.y, d.x - ic.x);
    vec3 inner = vec3(.42, .24, .11), outer = vec3(.22, .11, .05);
    vec3 iris = mix(inner, outer, smoothstep(.45, 1., r));
    iris *= .85 + .3 * (.5 + .5 * sin(a * 34. + r * 9.)) * smoothstep(.45, .7, r);
    iris = mix(iris, vec3(.06, .03, .02), smoothstep(.82, .98, r));             // limbal ring
    iris = mix(iris, vec3(.02, .015, .015), 1. - smoothstep(.4, .44, r));        // pupil
    float edge = smoothstep(1., 1. - aa / E.w, r);
    col = mix(col, iris, edge);
    // catchlights stay put while the eye moves
    vec2 h1 = ic + vec2(.32, -.38) * E.w, h2 = ic + vec2(-.28, .3) * E.w;
    col = mix(col, vec3(1.), smoothstep(.2 * E.w, .12 * E.w, length(d - h1)) * .95);
    col = mix(col, vec3(1.), smoothstep(.09 * E.w, .05 * E.w, length(d - h2)) * .6);
  }
  // shadow and lash line under the upper lid
  float below = d.y - upE;
  col *= .55 + .45 * smoothstep(0., E.w * .55, below);
  col = mix(vec3(.05, .03, .03), col, smoothstep(1.5, 4.5, below));
  // soft lower rim
  col = mix(col, col * .8, smoothstep(lo - 4., lo, d.y));
  return col;
}

void main(){
  vec4 c = texture2D(uColor, vUv);
  if (c.a < .04) discard;
  vec2 px = vec2(vUv.x, 1. - vUv.y) * uTex;
  vec3 col = c.rgb;
  col = drawEye(col, px, uE0, uL0);
  col = drawEye(col, px, uE1, uL1);
  // gentle form lighting from the depth map
  vec2 e = 1. / uTex * 2.;
  float dx = texture2D(uData, vUv + vec2(e.x, 0.)).r - texture2D(uData, vUv - vec2(e.x, 0.)).r;
  float dy = texture2D(uData, vUv + vec2(0., e.y)).r - texture2D(uData, vUv - vec2(0., e.y)).r;
  vec3 n = normalize(vec3(-dx * 60., -dy * 60., 1.));
  vec3 L = normalize(vec3(uLight, 1.));
  float lit = .9 + .16 * dot(n, L);
  float rim = pow(1. - n.z, 2.) * .25;
  col = col * lit + vec3(1., .86, .7) * rim * (1. - vCloth);
  gl_FragColor = vec4(col, c.a);
  #include <colorspace_fragment>
}`;

const STICKER_VERT = /* glsl */`
uniform sampler2D uData;
uniform float uDepth, uTime, uScale, uRot, uLift;
uniform vec2 uC;        // centre on the plane (plane units)
uniform vec2 uSize;     // sticker size (plane units)
uniform vec2 uPlane;    // plane width, height
varying vec2 vUv;
${WIND}
void main(){
  vUv = uv;
  float c = cos(uRot), s = sin(uRot);
  vec2 q = position.xy * uSize * uScale;
  q = vec2(c * q.x - s * q.y, s * q.x + c * q.y);
  vec2 p = uC + q;
  vec2 auv = vec2(p.x / uPlane.x + .5, p.y / uPlane.y + .5);
  vec4 d = texture2D(uData, clamp(auv, 0., 1.));
  vec3 w = wind(auv, uTime, d.g);
  // lift slightly off the surface, more as the sticker grows
  vec3 pos = vec3(p, d.r * uDepth + .016 + uLift * (uScale - 1.) * .25) + w;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.);
}`;

const STICKER_FRAG = /* glsl */`
uniform sampler2D uMap;
varying vec2 vUv;
void main(){
  vec4 c = texture2D(uMap, vUv);
  if (c.a < .03) discard;
  gl_FragColor = c;
  #include <colorspace_fragment>
}`;

const loadTex = (url, color = true) => new Promise((res, rej) => new THREE.TextureLoader().load(url, t => {
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  res(t);
}, undefined, rej));

function readPixels(img) {
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0);
  return x.getImageData(0, 0, img.width, img.height);
}

export async function loadAvatar(base = 'assets/avatar/') {
  const meta = await fetch(base + 'avatar.json').then(r => r.json());
  const [color, data] = await Promise.all([loadTex(base + 'avatar.webp'), loadTex(base + 'data.png', false)]);
  data.minFilter = THREE.LinearFilter; data.generateMipmaps = false;
  const pixels = readPixels(data.image);

  const W = meta.width, H = meta.height;
  const planeW = 2, planeH = planeW * H / W;
  const depthScale = 0.5;
  const group = new THREE.Group();

  const E = meta.eyes;
  const eye = k => new THREE.Vector4(E[k].c[0], E[k].c[1], E[k].w, E[k].r);
  const lid = k => new THREE.Vector4(E[k].up, E[k].lo, E[k].iris[0] - E[k].c[0], E[k].iris[1] - E[k].c[1]);
  const uniforms = {
    uColor: { value: color }, uData: { value: data },
    uTex: { value: new THREE.Vector2(W, H) },
    uE0: { value: eye('L') }, uE1: { value: eye('R') }, uL0: { value: lid('L') }, uL1: { value: lid('R') },
    uLook: { value: new THREE.Vector2() }, uBlink: { value: 0 },
    uLight: { value: new THREE.Vector2(-0.4, 0.5) },
    uDepth: { value: depthScale }, uTime: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: AVATAR_VERT, fragmentShader: AVATAR_FRAG, transparent: true });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(planeW, planeH, 240, 335), mat);
  group.add(mesh);

  /** depth (0..1) and cloth at image pixel (x, y) */
  const sample = (x, y) => {
    const i = (Math.min(H - 1, Math.max(0, Math.round(y))) * W + Math.min(W - 1, Math.max(0, Math.round(x)))) * 4;
    return { depth: pixels.data[i] / 255, cloth: pixels.data[i + 1] / 255 };
  };
  /** image px -> plane-space point on the surface, plus its normal */
  const surface = (x, y) => {
    const d = sample(x, y).depth;
    const p = new THREE.Vector3((x / W - 0.5) * planeW, (0.5 - y / H) * planeH, d * depthScale);
    const s = 14;
    const dx = (sample(x + s, y).depth - sample(x - s, y).depth) * depthScale / (2 * s / W * planeW);
    const dy = (sample(x, y - s).depth - sample(x, y + s).depth) * depthScale / (2 * s / H * planeH);
    const n = new THREE.Vector3(-dx, -dy, 1).normalize();
    return { p, n };
  };

  const stickers = [];
  const stickerGeo = new THREE.PlaneGeometry(1, 1, 40, 40);
  // sticker positions are given on a 1024-px-wide copy of the portrait, whatever the texture size
  async function addSticker({ texture, at, width, aspect, rot = 0 }) {
    const [x, y] = [at[0] * W / 1024, at[1] * W / 1024];
    const c = new THREE.Vector2((x / W - 0.5) * planeW, (0.5 - y / H) * planeH);
    const u = {
      uData: { value: data }, uDepth: uniforms.uDepth, uTime: uniforms.uTime,
      uScale: { value: 1 }, uRot: { value: THREE.MathUtils.degToRad(rot) }, uLift: { value: 1 },
      uC: { value: c }, uSize: { value: new THREE.Vector2(width, width / aspect) }, uPlane: { value: new THREE.Vector2(planeW, planeH) },
      uMap: { value: texture },
    };
    const m = new THREE.Mesh(stickerGeo, new THREE.ShaderMaterial({ uniforms: u, vertexShader: STICKER_VERT, fragmentShader: STICKER_FRAG, transparent: true, depthWrite: false }));
    m.renderOrder = 2;
    m.frustumCulled = false;
    group.add(m);
    const s = { mesh: m, uniforms: u, ...surface(x, y) };
    stickers.push(s);
    return s;
  }

  // blinking
  let nextBlink = 2.5, blinkT = -1;
  function update(t, look, light) {
    uniforms.uTime.value = t;
    uniforms.uLook.value.copy(look);
    uniforms.uLight.value.copy(light);
    if (blinkT < 0 && t > nextBlink) { blinkT = 0; }
    if (blinkT >= 0) {
      blinkT += 1 / 60;
      const k = blinkT / 0.16;
      uniforms.uBlink.value = k < 0.5 ? k * 2 : Math.max(0, 2 - k * 2);
      if (k >= 1) { blinkT = -1; uniforms.uBlink.value = 0; nextBlink = t + 2.5 + Math.random() * 3.5; }
    }
  }
  function setStickerScale(k) { for (const s of stickers) s.uniforms.uScale.value = k; }

  return { group, planeW, planeH, surface, addSticker, stickers, update, setStickerScale, meta };
}
