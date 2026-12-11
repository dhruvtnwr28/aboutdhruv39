/* ------------------------------------------------------------------
   The stage: one WebGL pass that draws the stickered portrait with
   live eyes, through a 2D camera with depth of field.

   Eyes: inside each eye opening the sclera (iris painted out) is drawn,
   then the iris at the gaze offset (a little narrower when it turns
   sideways), clipped by both lids and shaded by the upper lid. The upper
   lid follows the gaze up and down and can close for a blink; the lid
   skin above it is stretched to cover the eye. All from tools/build_eyes.py.

   Stickers are already in the photo (tools/build_photo.py); an id map
   lets the one being talked about catch the light.
   ------------------------------------------------------------------ */
import * as THREE from 'three';

const VERT = /* glsl */`
varying vec2 vPx;
uniform vec2 uView;
void main(){
  vPx = (position.xy * .5 + .5) * uView;
  gl_Position = vec4(position.xy, 0., 1.);
}`;

const FRAG = /* glsl */`
precision highp float;
uniform vec2 uView;      // viewport px
uniform vec2 uF;         // camera focus, frame units (photo px / photo height; y down)
uniform vec2 uS;         // where the focus sits on screen (0..1, y down)
uniform float uZoom;     // photo height in viewport heights
uniform float uRoll;
uniform float uBlur, uFocusR;
uniform vec2 uFocusPx;
uniform float uTime;
uniform vec3 uBg, uShirt;

uniform sampler2D uPhoto, uAtlas, uIds, uLid;
uniform vec2 uPhotoSize, uAtlasSize;
uniform vec2 uShade;               // upper-lid shadow: 1 - K exp(-d / W)

uniform vec4 uBox[2];              // eye box (photo px)
uniform vec2 uEx[2];               // lid curve x range
uniform vec3 uIris[2];             // centre, radius
uniform vec4 uRS[2], uRI[2], uRC[2];   // atlas rects: sclera, iris, catchlight
uniform vec2 uCatch[2];            // catchlight sprite origin (photo px)
uniform vec4 uGaze[2];             // iris offset x, y (px), upper-lid shift (px), blink 0..1

uniform float uActive, uGlint, uDim;   // sticker id being talked about
uniform vec3 uActiveC;                 // its centre and radius (photo px)

varying vec2 vPx;

float framePx(){ return uView.y * uZoom; }
vec2 screenToFrame(vec2 px){
  vec2 s = vec2(px.x, uView.y - px.y);
  vec2 d = (s - uS * uView) / framePx();
  float c = cos(-uRoll), sn = sin(-uRoll);
  d = vec2(c * d.x - sn * d.y, sn * d.x + c * d.y);
  return uF + d;
}

vec3 photoAt(vec2 p, float bias){ return texture2D(uPhoto, p / uPhotoSize, bias).rgb; }

vec4 atlas(vec4 r, vec2 q){
  if (q.x < -.5 || q.y < -.5 || q.x > r.z + .5 || q.y > r.w + .5) return vec4(0.);
  return texture2D(uAtlas, (r.xy + clamp(q, vec2(.5), r.zw - .5)) / uAtlasSize);
}

float lidAt(float row, float t){
  float x = clamp(t, 0., 1.) * 63.;
  float i = floor(x), f = x - i;
  float a = texture2D(uLid, vec2((i + .5) / 64., (row + .5) / 4.)).r;
  float b = texture2D(uLid, vec2((min(i + 1., 63.) + .5) / 64., (row + .5) / 4.)).r;
  return mix(a, b, f);
}

vec3 eye(int e, vec2 p, float bias, vec3 col){
  vec4 B = uBox[e];
  if (p.x < B.x || p.y < B.y || p.x > B.x + B.z || p.y > B.y + B.w) return col;
  vec2 ex = uEx[e];
  float t = (p.x - ex.x) / (ex.y - ex.x);
  if (t < 0. || t > 1.) return col;
  float row = float(e) * 2.;
  float U = lidAt(row, t), Lo = lidAt(row + 1., t);
  vec4 G = uGaze[e];
  float bump = smoothstep(0., .35, t) * smoothstep(0., .35, 1. - t);
  float u2 = U + (Lo - .8 - U) * G.w + G.z * bump * (1. - G.w);
  float C = U - 21., LB = 9.;
  if (p.y < C || p.y > Lo + 2.) return col;

  // upper lid: lash band slides rigidly, the skin above it stretches (softened as it stretches)
  vec3 lid = col;
  if (p.y < u2 + 1.) {
    float span0 = (U - LB) - C, span1 = max((u2 - LB) - C, 1.);
    float src = p.y >= u2 - LB ? U - (u2 - p.y) : C + (p.y - C) * span0 / span1;
    float stretch = max(span1 / span0, 1.);
    lid = photoAt(vec2(p.x, src), bias + log2(stretch) * .9);
  }

  // inside the eye
  vec3 scl = atlas(uRS[e], p - B.xy).rgb;
  vec3 I = uIris[e];
  float yaw = asin(clamp(G.x / (2.05 * I.z), -1., 1.));
  vec2 q = vec2((p.x - (I.x + G.x)) / cos(yaw), p.y - (I.y + G.y));
  vec4 ir = atlas(uRI[e], uRI[e].zw * .5 + q);
  float S = 1. - uShade.x * exp(-max(p.y - u2, 0.) / uShade.y);
  float ia = ir.a * smoothstep(Lo - .2, Lo - 1.6, p.y);
  vec3 inner = mix(scl, ir.rgb * S, ia);
  vec4 cl = atlas(uRC[e], p - (uCatch[e] + G.xy * .65));
  inner = mix(inner, cl.rgb, cl.a * (.55 + .45 * S));

  float wi = smoothstep(u2 - .5, u2 + .5, p.y) * smoothstep(Lo + 1.5, Lo - .5, p.y);
  return mix(lid, inner, wi);
}

vec3 shadeAt(vec2 p, float bias){
  vec3 c = photoAt(p, bias);
  if (bias < 3.) { c = eye(0, p, bias, c); c = eye(1, p, bias, c); }
  if (uGlint + uDim > .001) {
    float id = floor(texture2D(uIds, p / uPhotoSize).r * 255. / 20. + .5);
    if (id > .5) {
      if (abs(id - uActive) < .5) {
        vec2 dd = (p - uActiveC.xy) / uActiveC.z;
        float band = fract(uTime * .26) * 3.2 - 1.6;
        float g = smoothstep(.22, 0., abs(dot(dd, vec2(.62, .78)) - band));
        c += vec3(1., .97, .9) * g * .42 * uGlint;
      } else {
        c = mix(c, vec3(dot(c, vec3(.3, .59, .11))) * .92, .45 * uDim);
      }
    }
  }
  return c;
}

vec3 scene(vec2 uv, float bias){
  float asp = uPhotoSize.x / uPhotoSize.y;
  if (uv.x < 0. || uv.x > asp || uv.y < 0.) return uBg;
  float k = smoothstep(0., .1, uv.x / asp) * smoothstep(0., .1, 1. - uv.x / asp) * smoothstep(0., .05, uv.y);
  vec2 p = vec2(uv.x, min(uv.y, .996)) * uPhotoSize.y;
  vec3 c = shadeAt(p, bias);
  // below the photo the shirt simply carries on, softly
  if (uv.y > .93) c = mix(c, photoAt(p, max(bias, 4.)), smoothstep(.93, 1.02, uv.y));
  c = mix(c, uShirt, smoothstep(.985, 1.07, uv.y));
  return mix(uBg, c, k);
}

void main(){
  vec2 uv = screenToFrame(vPx);
  vec2 sp = vec2(vPx.x, uView.y - vPx.y);
  float coc = uBlur * smoothstep(uFocusR, uFocusR * 2.6, length(sp - uFocusPx));
  vec3 col;
  if (coc < .6) col = scene(uv, -.35);
  else {
    float r = coc / framePx();
    float bias = log2(max(coc / 5., 1.));
    vec3 acc = vec3(0.); float w = 0.;
    for (int i = 0; i < 16; i++) {
      float fi = float(i) + .5;
      float a = fi * 2.39996;
      vec2 o = vec2(cos(a), sin(a)) * sqrt(fi / 16.) * r;
      vec3 s = scene(uv + o, bias);
      float ww = 1. + dot(s, vec3(.3, .6, .1)) * 1.5;
      acc += s * ww; w += ww;
    }
    col = acc / w;
  }
  vec2 q = vPx / uView;
  col *= mix(.92, 1.03, q.y);
  col *= 1. - .2 * pow(length((q - .5) * vec2(1.1, 1.25)), 2.2);
  gl_FragColor = vec4(col, 1.);
}`;

function loadImage(src) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => res(img);
    img.onerror = rej;
    img.src = src;
  });
}

export async function createStage(canvas, { onProgress } = {}) {
  const [photoMeta, eyeMeta] = await Promise.all([
    fetch('assets/photo/photo.json').then(r => r.json()),
    fetch('assets/eyes/eyes.json').then(r => r.json()),
  ]);
  let got = 0;
  const tick = x => { got++; onProgress && onProgress(got / 3); return x; };
  const [photoImg, atlasImg, idsImg] = await Promise.all([
    loadImage('assets/photo/portrait.jpg').then(tick),
    loadImage('assets/eyes/eyes.png').then(tick),
    loadImage('assets/photo/ids.png').then(tick),
  ]);
  const [PW, PH] = photoMeta.size;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;   // everything is sampled and written raw
  const scene = new THREE.Scene();
  const cam = new THREE.Camera();

  const tex = (img, { mips = false, nearest = false } = {}) => {
    const t = new THREE.Texture(img);
    t.flipY = false;
    t.generateMipmaps = mips;
    t.minFilter = nearest ? THREE.NearestFilter : (mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter);
    t.magFilter = nearest ? THREE.NearestFilter : THREE.LinearFilter;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.anisotropy = mips ? renderer.capabilities.getMaxAnisotropy() : 1;
    t.premultiplyAlpha = false;
    t.needsUpdate = true;
    return t;
  };
  const photoTex = tex(photoImg, { mips: true });
  const atlasTex = tex(atlasImg);
  const idsTex = tex(idsImg, { nearest: true });

  // lid curves: rows = L upper, L lower, R upper, R lower
  const n = eyeMeta.n;
  const lidData = new Float32Array(n * 4);
  const E = [eyeMeta.eyes.L, eyeMeta.eyes.R];
  E.forEach((e, k) => { lidData.set(e.upper, (k * 2) * n); lidData.set(e.lower, (k * 2 + 1) * n); });
  const lidTex = new THREE.DataTexture(lidData, n, 4, THREE.RedFormat, THREE.FloatType);
  lidTex.minFilter = lidTex.magFilter = THREE.NearestFilter;
  lidTex.flipY = false;
  lidTex.needsUpdate = true;

  const bgHex = photoMeta.background;
  const hex3 = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
  const bgv = hex3(bgHex);
  const v4 = a => new THREE.Vector4(...a);
  const U = {
    uView: { value: new THREE.Vector2(1, 1) },
    uF: { value: new THREE.Vector2(.5, .4) }, uS: { value: new THREE.Vector2(.5, .5) },
    uZoom: { value: 1 }, uRoll: { value: 0 },
    uBlur: { value: 0 }, uFocusR: { value: 200 }, uFocusPx: { value: new THREE.Vector2() },
    uTime: { value: 0 }, uBg: { value: new THREE.Vector3(...bgv) },
    uShirt: { value: new THREE.Vector3(...hex3(photoMeta.shirt || '#141414')) },
    uPhoto: { value: photoTex }, uAtlas: { value: atlasTex }, uIds: { value: idsTex }, uLid: { value: lidTex },
    uPhotoSize: { value: new THREE.Vector2(PW, PH) },
    uAtlasSize: { value: new THREE.Vector2(...eyeMeta.atlas) },
    uShade: { value: new THREE.Vector2(...eyeMeta.shade) },
    uBox: { value: E.map(e => v4(e.box)) },
    uEx: { value: E.map(e => new THREE.Vector2(e.x0, e.x1)) },
    uIris: { value: E.map(e => new THREE.Vector3(...e.iris)) },
    uRS: { value: E.map(e => v4(e.scleraRect)) },
    uRI: { value: E.map(e => v4(e.irisRect)) },
    uRC: { value: E.map(e => v4(e.catchRect)) },
    uCatch: { value: E.map(e => new THREE.Vector2(...e.catchBox)) },
    uGaze: { value: [new THREE.Vector4(), new THREE.Vector4()] },
    uActive: { value: 0 }, uGlint: { value: 0 }, uDim: { value: 0 },
    uActiveC: { value: new THREE.Vector3(0, 0, 1) },
  };
  const mat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  scene.add(quad);

  const stickers = photoMeta.stickers;
  const names = stickers.map(s => s.name);

  // ---- camera ----
  const cs = { fx: .36, fy: .38, zoom: 1, sx: .5, sy: .5, roll: 0, blur: 0, focusR: .2, dfx: null, dfy: null };
  function frameToScreen(u, v) {
    const W = canvas.clientWidth, H = canvas.clientHeight, fp = H * cs.zoom;
    let dx = u - cs.fx, dy = v - cs.fy;
    const c = Math.cos(cs.roll), s = Math.sin(cs.roll);
    [dx, dy] = [c * dx - s * dy, s * dx + c * dy];
    return { x: cs.sx * W + dx * fp, y: cs.sy * H + dy * fp };
  }
  const photoToScreen = (x, y) => frameToScreen(x / PH, y / PH);
  function setCamera(c) { Object.assign(cs, c); }

  /** sticker centre and radius in frame units */
  function stickerAt(name) {
    const s = stickers[names.indexOf(name)];
    return { x: s.x / PH, y: s.y / PH, r: s.r / PH };
  }
  function setFocusSticker(name, strength) {
    const i = names.indexOf(name);
    U.uActive.value = i + 1;
    U.uGlint.value = strength;
    U.uDim.value = strength;
    if (i >= 0) U.uActiveC.value.set(stickers[i].x, stickers[i].y, stickers[i].r);
  }

  /** eyes: k = 0 (image left) / 1 (image right); offset in photo px, lid shift px, blink 0..1 */
  function setEye(k, ox, oy, lid, blink) { U.uGaze.value[k].set(ox, oy, lid, blink); }
  const eyes = E.map(e => ({ x: e.iris[0], y: e.iris[1], r: e.iris[2] }));

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setSize(w, h, false);
    U.uView.value.set(w, h);
  }
  resize();
  addEventListener('resize', resize);

  function render(t) {
    const W = canvas.clientWidth, H = canvas.clientHeight;
    U.uF.value.set(cs.fx, cs.fy);
    U.uS.value.set(cs.sx, cs.sy);
    U.uZoom.value = cs.zoom;
    U.uRoll.value = cs.roll;
    U.uBlur.value = cs.blur * Math.min(W, H) / 900;
    const fp = frameToScreen(cs.dfx ?? cs.fx, cs.dfy ?? cs.fy);
    U.uFocusPx.value.set(fp.x, fp.y);
    U.uFocusR.value = cs.focusR * H * cs.zoom;
    U.uTime.value = t;
    renderer.render(scene, cam);
  }

  return {
    size: [PW, PH], aspect: PW / PH, names, eyes, background: bgHex,
    stickerAt, setFocusSticker, setEye, setCamera, frameToScreen, photoToScreen, render,
  };
}
