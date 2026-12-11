/* ------------------------------------------------------------------
   The stage: one WebGL pass that draws
   - the avatar video frame (two neighbouring frames cross-faded, so the
     head turns smoothly at any speed)
   - every sticker as a tracked 9x9 mesh, shaded by the skin underneath so
     it sits *on* the face (nose hump, cheek shadow, beard texture)
   - a 2D camera (focus point, zoom, roll, screen anchor) with a radial
     depth-of-field: sharp around the focus, soft bokeh elsewhere
   Assets come from tools/build_frames.py.
   ------------------------------------------------------------------ */
import * as THREE from 'three';

const BASE_VERT = /* glsl */`
varying vec2 vPx;
uniform vec2 uView;
void main(){
  vPx = (position.xy * .5 + .5) * uView;
  gl_Position = vec4(position.xy, 0., 1.);
}`;

const CAMERA = /* glsl */`
uniform vec2 uView;      // viewport px
uniform vec2 uF;         // focus, frame uv (y down)
uniform vec2 uS;         // where the focus sits on screen (0..1, y down)
uniform float uZoom;     // frame height in viewport heights
uniform float uRoll;
float framePx(){ return uView.y * uZoom; }
// screen px (y up, from GL) -> frame uv (y down)
vec2 screenToFrame(vec2 px){
  vec2 s = vec2(px.x, uView.y - px.y);
  vec2 d = (s - uS * uView) / framePx();
  float c = cos(-uRoll), sn = sin(-uRoll);
  d = vec2(c * d.x - sn * d.y, sn * d.x + c * d.y);
  return uF + d;
}
// frame uv -> clip
vec4 frameToClip(vec2 uv){
  vec2 d = uv - uF;
  float c = cos(uRoll), sn = sin(uRoll);
  d = vec2(c * d.x - sn * d.y, sn * d.x + c * d.y);
  vec2 s = uS * uView + d * framePx();
  vec2 ndc = vec2(s.x / uView.x * 2. - 1., 1. - s.y / uView.y * 2.);
  return vec4(ndc, 0., 1.);
}
`;

const BASE_FRAG = /* glsl */`
uniform sampler2D uA, uB;
uniform float uMix;
uniform vec3 uBg;
uniform float uBlur;        // max blur (px) away from focus
uniform float uFocusR;      // sharp radius (px)
uniform vec2 uFocusPx;      // focus position on screen (px, y down)
uniform float uTime;
varying vec2 vPx;
${CAMERA}
vec3 frameAt(vec2 uv, float bias){
  vec3 a = texture2D(uA, uv, bias).rgb, b = texture2D(uB, uv, bias).rgb;
  return mix(a, b, uMix);
}
vec3 sampleFrame(vec2 uv, float bias){
  // fade the frame edges into the backdrop so there is never a hard border
  // sides and top fade into the backdrop; below the frame the shirt simply carries on (softly)
  float k = smoothstep(0., .11, uv.x) * smoothstep(0., .11, 1. - uv.x) * smoothstep(0., .08, uv.y);
  if (uv.x < 0. || uv.x > 1. || uv.y < 0.) return uBg;
  vec3 c = frameAt(vec2(uv.x, min(uv.y, .995)), bias);
  if (uv.y > .9) c = mix(c, frameAt(vec2(uv.x, min(uv.y, .995)), max(bias, 4.)), smoothstep(.9, 1.06, uv.y));
  return mix(uBg, c, k);
}
void main(){
  vec2 uv = screenToFrame(vPx);
  vec2 sp = vec2(vPx.x, uView.y - vPx.y);
  float d = length(sp - uFocusPx);
  float coc = uBlur * smoothstep(uFocusR, uFocusR * 2.6, d);
  vec3 col;
  if (coc < .6) col = sampleFrame(uv, 0.);
  else {
    // golden-angle bokeh: 16 taps, radius in screen px converted to frame uv
    float r = coc / framePx();
    float bias = log2(max(coc / 5., 1.));
    vec3 acc = vec3(0.); float w = 0.;
    for (int i = 0; i < 16; i++) {
      float fi = float(i) + .5;
      float rr = sqrt(fi / 16.) * r;
      float a = fi * 2.39996;
      vec2 o = vec2(cos(a), sin(a)) * rr;
      o = vec2(o.x, o.y);
      vec3 s = sampleFrame(uv + o, bias);
      float ww = 1. + dot(s, vec3(.3, .6, .1)) * 1.5;   // brighter taps bloom a little, like real bokeh
      acc += s * ww; w += ww;
    }
    col = acc / w;
  }
  // grade: soft vertical light falloff + vignette
  vec2 q = vPx / uView;
  col *= mix(.9, 1.04, q.y);
  col *= 1. - .22 * pow(length((q - .5) * vec2(1.1, 1.25)), 2.2);
  gl_FragColor = vec4(col, 1.);
}`;

const STICKER_VERT = /* glsl */`
attribute vec2 aFrameUv;
attribute float aVis;
varying vec2 vUv, vFuv;
varying float vVis;
varying vec2 vSp;
${CAMERA}
void main(){
  vUv = uv; vFuv = aFrameUv; vVis = aVis;
  vec4 clip = frameToClip(aFrameUv);
  vSp = vec2((clip.x * .5 + .5) * uView.x, (1. - (clip.y * .5 + .5)) * uView.y);
  gl_Position = clip;
}`;

const STICKER_FRAG = /* glsl */`
uniform sampler2D uMap, uA, uB;
uniform float uMix, uBlur, uFocusR, uTime;
uniform float uGlint, uDim, uFade;
uniform vec2 uFocusPx;
uniform vec2 uView;
varying vec2 vUv, vFuv, vSp;
varying float vVis;
float luma(vec3 c){ return dot(c, vec3(.299, .587, .114)); }
void main(){
  float d = length(vSp - uFocusPx);
  float coc = uBlur * smoothstep(uFocusR, uFocusR * 2.6, d);
  vec4 t = texture2D(uMap, vUv, log2(max(coc * .5, 1.)));
  if (t.a < .02) discard;
  // skin underneath: fine detail (pores, beard, nose ridge) and broad light (shadow side of the face)
  vec3 sk  = mix(texture2D(uA, vFuv).rgb, texture2D(uB, vFuv).rgb, uMix);
  vec3 skb = mix(texture2D(uA, vFuv, 3.5).rgb, texture2D(uB, vFuv, 3.5).rgb, uMix);
  vec3 skw = mix(texture2D(uA, vFuv, 6.).rgb, texture2D(uB, vFuv, 6.).rgb, uMix);
  float detail = clamp(luma(sk) / max(luma(skb), .04), .82, 1.18);
  float light = clamp(pow(luma(skw) / .42, .55), .55, 1.25);
  vec3 col = t.rgb * mix(1., detail, .45) * light;
  // a little of the skin's warmth bleeds into the white vinyl
  col *= mix(vec3(1.), normalize(skw + .2) * 1.7, .08);
  // the sticker being talked about catches the light now and then; the rest step back a little
  float band = fract(uTime * .28) * 2.6 - .8;
  float g = smoothstep(.07, 0., abs((vUv.x * .8 + vUv.y) * .56 - band));
  col += vec3(1., .97, .9) * g * .5 * uGlint;
  col = mix(col, vec3(dot(col, vec3(.3, .59, .11))) * .9, .42 * uDim);
  gl_FragColor = vec4(col, t.a * vVis * uFade);
}`;

export async function createStage(canvas, { base = 'assets/avatar/', variant = 'd', onProgress } = {}) {
  const meta = await fetch(base + 'avatar.json').then(r => r.json());
  const S = meta.sizes[variant];
  const N = meta.frames.length;
  const G = meta.grid + 1, P = G * G;

  // ---- frames: strips -> one ImageBitmap per frame ----
  const bitmaps = new Array(N).fill(null);
  let loaded = 0;
  const loadStrip = (k) => new Promise((res, rej) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = async () => {
      const jobs = [];
      for (let c = 0; c < meta.perStrip; c++) {
        const i = k * meta.perStrip + c;
        if (i >= N) break;
        jobs.push(createImageBitmap(img, c * S, 0, S, S).then(b => { bitmaps[i] = b; }));
      }
      await Promise.all(jobs);
      loaded++; onProgress && onProgress(loaded / meta.strips);
      res();
    };
    img.onerror = rej;
    img.src = `${base}strip_${variant}_${String(k).padStart(2, '0')}.webp`;
  });
  // the strip holding the front-facing frame first, so something shows quickly
  const refStrip = Math.floor(meta.frames.indexOf(meta.ref) / meta.perStrip);
  await loadStrip(refStrip);
  const rest = [...Array(meta.strips).keys()].filter(k => k !== refStrip);
  const pending = Promise.all(rest.map(loadStrip));

  // ---- tracking data ----
  const [trackBuf, visBuf] = await Promise.all([
    fetch(base + 'track.bin').then(r => r.arrayBuffer()),
    fetch(base + 'vis.bin').then(r => r.arrayBuffer()),
  ]);
  const track = new Uint16Array(trackBuf), vis = new Uint8Array(visBuf);
  const names = meta.stickers.map(s => s.name);

  // ---- renderer ----
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.autoClear = true;
  const scene = new THREE.Scene();
  const cam = new THREE.Camera();

  const mkTex = () => {
    const t = new THREE.Texture();
    t.flipY = false;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  };
  const texA = mkTex(), texB = mkTex();
  const bgHex = meta.background;
  // raw sRGB values on purpose: the frames are sampled raw too, so the backdrop matches them exactly
  const bgv = [1, 3, 5].map(i => parseInt(bgHex.slice(i, i + 2), 16) / 255);

  const shared = {
    uView: { value: new THREE.Vector2(1, 1) },
    uF: { value: new THREE.Vector2(.5, .4) },
    uS: { value: new THREE.Vector2(.5, .5) },
    uZoom: { value: 1 }, uRoll: { value: 0 },
    uA: { value: texA }, uB: { value: texB }, uMix: { value: 0 },
    uBlur: { value: 0 }, uFocusR: { value: 200 }, uFocusPx: { value: new THREE.Vector2() },
    uTime: { value: 0 },
  };
  const baseMat = new THREE.ShaderMaterial({
    uniforms: { ...shared, uBg: { value: new THREE.Vector3(...bgv) } },
    vertexShader: BASE_VERT, fragmentShader: BASE_FRAG, depthTest: false, depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), baseMat);
  quad.frustumCulled = false;
  scene.add(quad);

  // ---- stickers ----
  const loader = new THREE.TextureLoader();
  const stickers = await Promise.all(names.map(name => new Promise(res => loader.load(`assets/stickers/${name}.png`, t => {
    t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 8;
    t.flipY = false;
    const geo = new THREE.BufferGeometry();
    const uvs = new Float32Array(P * 2), idx = [];
    for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
      uvs[(y * G + x) * 2] = x / (G - 1); uvs[(y * G + x) * 2 + 1] = y / (G - 1);
    }
    for (let y = 0; y < G - 1; y++) for (let x = 0; x < G - 1; x++) {
      const i = y * G + x; idx.push(i, i + 1, i + G, i + 1, i + G + 1, i + G);
    }
    geo.setIndex(idx);
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P * 3), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    const fuv = new THREE.BufferAttribute(new Float32Array(P * 2), 2); fuv.setUsage(THREE.DynamicDrawUsage);
    const vv = new THREE.BufferAttribute(new Float32Array(P), 1); vv.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aFrameUv', fuv); geo.setAttribute('aVis', vv);
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...shared, uMap: { value: t }, uGlint: { value: 0 }, uDim: { value: 0 }, uFade: { value: 1 } },
      vertexShader: STICKER_VERT, fragmentShader: STICKER_FRAG,
      transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    scene.add(mesh);
    res({ name, mesh, fuv, vv, mat });
  }))));

  // reference footprint of every sticker (area of its outline at the front-facing frame)
  const refI = meta.frames.indexOf(meta.ref);
  const C = [0, G - 1, P - 1, P - G];
  function quadArea(s, i0, i1, a) {
    const pt = k => {
      const o0 = ((s * N + i0) * P + k) * 2, o1 = ((s * N + i1) * P + k) * 2;
      return [(track[o0] + (track[o1] - track[o0]) * a) / 65535, (track[o0 + 1] + (track[o1 + 1] - track[o0 + 1]) * a) / 65535];
    };
    const q = C.map(pt);
    let A = 0;
    for (let k = 0; k < 4; k++) { const [x0, y0] = q[k], [x1, y1] = q[(k + 1) % 4]; A += x0 * y1 - x1 * y0; }
    return Math.abs(A) / 2;
  }
  const refArea = names.map((_, s) => quadArea(s, refI, refI, 0));

  // ---- pose ----
  const first = meta.frames[0], step = meta.frames[1] - meta.frames[0], last = meta.frames[N - 1];
  let curI0 = -1, curI1 = -1;
  const center = Math.floor(P / 2);
  function poseIndex(frame) {
    const p = Math.min(Math.max((frame - first) / step, 0), N - 1);
    const i0 = Math.min(Math.floor(p), N - 2);
    return { i0, i1: i0 + 1, a: p - i0 };
  }
  function nearestLoaded(i) {
    for (let d = 0; d < N; d++) { if (bitmaps[i + d]) return bitmaps[i + d]; if (bitmaps[i - d]) return bitmaps[i - d]; }
    return null;
  }
  function setPose(frame) {
    const { i0, i1, a } = poseIndex(frame);
    if (i0 !== curI0) { const b = nearestLoaded(i0); if (b) { texA.image = b; texA.needsUpdate = true; curI0 = i0; } }
    if (i1 !== curI1) { const b = nearestLoaded(i1); if (b) { texB.image = b; texB.needsUpdate = true; curI1 = i1; } }
    shared.uMix.value = a;
    for (let s = 0; s < stickers.length; s++) {
      const st = stickers[s];
      const o0 = (s * N + i0) * P, o1 = (s * N + i1) * P;
      const f = st.fuv.array, v = st.vv.array;
      for (let p = 0; p < P; p++) {
        const x0 = track[(o0 + p) * 2] / 65535, y0 = track[(o0 + p) * 2 + 1] / 65535;
        const x1 = track[(o1 + p) * 2] / 65535, y1 = track[(o1 + p) * 2 + 1] / 65535;
        f[p * 2] = x0 + (x1 - x0) * a; f[p * 2 + 1] = y0 + (y1 - y0) * a;
        v[p] = (vis[o0 + p] + (vis[o1 + p] - vis[o0 + p]) * a) / 255;
      }
      st.fuv.needsUpdate = true; st.vv.needsUpdate = true;
      let mv = 0; for (let p = 0; p < P; p++) mv += v[p]; mv /= P;
      const ar = quadArea(s, i0, i1, a) / refArea[s];
      const k = Math.min(1, Math.max(0, (ar - .38) / .3)) * Math.min(1, Math.max(0, (mv - .3) / .35));
      st.mat.uniforms.uFade.value = k * k * (3 - 2 * k);
    }
  }
  /** which sticker is being talked about (glints) and how much the others step back */
  function setFocusSticker(name, strength) {
    for (const st of stickers) {
      const on = st.name === name;
      st.mat.uniforms.uGlint.value = on ? strength : 0;
      st.mat.uniforms.uDim.value = on ? 0 : strength;
    }
  }
  /** sticker centre (frame uv) and radius (frame uv) at a given pose */
  function stickerAt(name, frame) {
    const s = names.indexOf(name);
    const { i0, i1, a } = poseIndex(frame);
    const get = (i, p) => {
      const o = ((s * N + i) * P + p) * 2;
      return [track[o] / 65535, track[o + 1] / 65535];
    };
    const c0 = get(i0, center), c1 = get(i1, center);
    const k0 = get(i0, 0), k1 = get(i0, P - 1);
    return { x: c0[0] + (c1[0] - c0[0]) * a, y: c0[1] + (c1[1] - c0[1]) * a, r: Math.hypot(k1[0] - k0[0], k1[1] - k0[1]) / 2 };
  }

  // ---- camera ----
  const camState = { fx: .5, fy: .4, zoom: 1, sx: .5, sy: .5, roll: 0, blur: 0, focusR: 0.2, dfx: null, dfy: null };
  function frameToScreen(u, v) {
    const W = canvas.clientWidth, H = canvas.clientHeight, fp = H * camState.zoom;
    let dx = u - camState.fx, dy = v - camState.fy;
    const c = Math.cos(camState.roll), s = Math.sin(camState.roll);
    [dx, dy] = [c * dx - s * dy, s * dx + c * dy];
    return { x: camState.sx * W + dx * fp, y: camState.sy * H + dy * fp };
  }
  function setCamera(c) { Object.assign(camState, c); }

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setSize(w, h, false);
    shared.uView.value.set(w, h);
  }
  resize();
  addEventListener('resize', resize);

  function render(t) {
    const W = canvas.clientWidth, H = canvas.clientHeight;
    shared.uF.value.set(camState.fx, camState.fy);
    shared.uS.value.set(camState.sx, camState.sy);
    shared.uZoom.value = camState.zoom;
    shared.uRoll.value = camState.roll;
    shared.uBlur.value = camState.blur * Math.min(W, H) / 900;
    const fp = frameToScreen(camState.dfx ?? camState.fx, camState.dfy ?? camState.fy);
    shared.uFocusPx.value.set(fp.x, fp.y);
    shared.uFocusR.value = camState.focusR * H * camState.zoom;
    shared.uTime.value = t;
    renderer.render(scene, cam);
  }

  return { meta, names, setPose, stickerAt, setFocusSticker, setCamera, frameToScreen, render, ready: pending, background: bgHex, range: [first, last] };
}
