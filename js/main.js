import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { DecalGeometry } from 'three/addons/geometries/DecalGeometry.js';
import { PROFILE, CHAPTERS } from './content.js';
import { loadHead } from './head.js';
import { makeSticker } from './stickers.js';

const $ = s => document.querySelector(s);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* ---------------- page ---------------- */
$('#hello').textContent = PROFILE.hello;
$('#intro').textContent = PROFILE.intro;
$('#chapters').innerHTML = CHAPTERS.map((c, i) => `
  <section class="chapter" id="${c.id}" data-i="${i + 1}">
    <div class="panel">
      <p class="kicker">${esc(c.kicker)}</p>
      <h2>${esc(c.title)}</h2>
      ${c.lines.map(l => `<p>${esc(l)}</p>`).join('')}
      ${c.link ? `<a class="link" href="${c.link.url}" target="_blank" rel="noopener">${esc(c.link.label)} ↗</a>` : ''}
    </div>
  </section>`).join('');
$('#dots').innerHTML = ['intro', ...CHAPTERS.map(c => c.id)].map((id, i) => `<a href="#${i ? id : 'top'}" data-i="${i}" aria-label="${i ? CHAPTERS[i - 1].title : 'Intro'}"></a>`).join('');
$('#year').textContent = new Date().getFullYear();

/* ---------------- renderer ---------------- */
const canvas = $('#scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.55;

const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 100);

// studio lighting: warm key, cool rim, soft fill
const key = new THREE.DirectionalLight('#fff1e2', 2.4); key.position.set(-3, 4, 5); scene.add(key);
const rim = new THREE.DirectionalLight('#bcd2ff', 2.2); rim.position.set(4, 2, -4); scene.add(rim);
const fill = new THREE.HemisphereLight('#dfe6ff', '#4a3b33', 0.6); scene.add(fill);

/* ---------------- avatar + stickers ---------------- */
const pivot = new THREE.Group();
scene.add(pivot);
const head = await loadHead();
pivot.add(head.group);
pivot.updateMatrixWorld(true);

const stickers = []; // { p, n } in pivot space
const ray = new THREE.Raycaster();
const center = new THREE.Vector3(0, 0.05, 0);
for (const ch of CHAPTERS) {
  const s = ch.sticker;
  const yaw = THREE.MathUtils.degToRad(s.at[0]), pitch = THREE.MathUtils.degToRad(s.at[1]);
  const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
  ray.set(center.clone().addScaledVector(dir, 6), dir.clone().negate());
  const hit = ray.intersectObject(head.skin, false)[0];
  const p = hit ? hit.point.clone() : center.clone().addScaledVector(dir, 1.05);
  const n = hit && hit.face ? hit.face.normal.clone().transformDirection(head.skin.matrixWorld) : dir.clone();
  // place the decal
  const { texture } = await makeSticker(s);
  const o = new THREE.Object3D(); o.position.copy(p); o.lookAt(p.clone().add(n)); o.rotateZ(THREE.MathUtils.degToRad(s.rot || 0));
  const size = s.size * 1.0;
  const geo = new DecalGeometry(head.skin, p, o.rotation, new THREE.Vector3(size, size, size * 0.9));
  // printed vinyl: unlit so the print keeps its exact colours; the texture carries its own shadow and sheen
  const mat = new THREE.MeshBasicMaterial({
    map: texture, color: new THREE.Color('#f4f1ee'), toneMapped: false,
    transparent: true, depthTest: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -4,
  });
  const decal = new THREE.Mesh(geo, mat);
  // decal geometry is in world space at creation; pivot is identity right now, so parenting keeps it glued on
  pivot.add(decal);
  stickers.push({ p, n });
}

/* ---------------- camera shots ---------------- */
const UP = new THREE.Vector3(0, 1, 0);
function shotFor(i) {
  const mobile = innerWidth < 760;
  if (i === 0) {
    return mobile
      ? { pos: new THREE.Vector3(0, -0.3, 11.5), look: new THREE.Vector3(0, -0.9, 0) }
      : { pos: new THREE.Vector3(0, -0.2, 9.5), look: new THREE.Vector3(0, -0.55, 0) };
  }
  const { p, n } = stickers[i - 1];
  const dist = mobile ? 1.35 : 1.05;
  const pos = p.clone().addScaledVector(n, dist).addScaledVector(UP, 0.08);
  const fwd = p.clone().sub(pos).normalize();
  const right = new THREE.Vector3().crossVectors(fwd, UP).normalize();
  // the sticker sits left of centre on desktop (text on the right), high-centre on mobile
  const look = mobile ? p.clone().addScaledVector(UP, -0.3) : p.clone().addScaledVector(right, 0.3);
  return { pos, look };
}
const SHOTS = () => Array.from({ length: CHAPTERS.length + 1 }, (_, i) => shotFor(i));
let shots = SHOTS();

// orbit-style interpolation around the head so the camera never cuts through it
const tmpS = new THREE.Spherical(), tmpS2 = new THREE.Spherical();
function blend(a, b, t) {
  const ap = a.pos.clone().sub(center), bp = b.pos.clone().sub(center);
  tmpS.setFromVector3(ap); tmpS2.setFromVector3(bp);
  let dTheta = tmpS2.theta - tmpS.theta;
  if (dTheta > Math.PI) dTheta -= Math.PI * 2; if (dTheta < -Math.PI) dTheta += Math.PI * 2;
  const r = lerp(tmpS.radius, tmpS2.radius, t) + Math.sin(Math.PI * t) * 0.9;   // swing out a little between stickers
  const s = new THREE.Spherical(r, lerp(tmpS.phi, tmpS2.phi, t), tmpS.theta + dTheta * t);
  return { pos: new THREE.Vector3().setFromSpherical(s).add(center), look: a.look.clone().lerp(b.look, t) };
}

/* ---------------- scroll, pointer, resize ---------------- */
let progress = 0, smoothP = 0;
const mouse = new THREE.Vector2(), mouseS = new THREE.Vector2();
addEventListener('pointermove', e => { mouse.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight * 2 - 1)); });
function onScroll() {
  progress = scrollY / innerHeight;   // 0 = intro, 1 = first chapter centred, ...
}
addEventListener('scroll', onScroll, { passive: true });
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.fov = innerWidth < 760 ? 38 : 30;
  camera.updateProjectionMatrix();
  shots = SHOTS();
  onScroll();
}
addEventListener('resize', resize);
resize();

/* ---------------- loop ---------------- */
let lastT = performance.now(), t = 0;
let activeIdx = -1;
function frame() {
  const now = performance.now(), dt = Math.min((now - lastT) / 1000, 0.05); lastT = now; t += dt;
  smoothP = reduced ? progress : lerp(smoothP, progress, 1 - Math.pow(0.0015, dt));
  mouseS.lerp(mouse, 1 - Math.pow(0.002, dt));

  const max = shots.length - 1;
  const sp = Math.min(Math.max(smoothP, 0), max);
  const i = Math.min(Math.floor(sp), max - 1), f = ease(sp - i);
  const s = blend(shots[i], shots[i + 1] || shots[i], max ? f : 0);
  // a little handheld drift, less when close
  const closeness = Math.min(1, sp);
  s.pos.x += Math.sin(t * 0.4) * 0.03 + mouseS.x * 0.25 * (1 - closeness * 0.8);
  s.pos.y += Math.cos(t * 0.33) * 0.02 + mouseS.y * 0.15 * (1 - closeness * 0.8);
  camera.position.copy(s.pos);
  camera.lookAt(s.look);

  // the head breathes and glances around
  pivot.rotation.y = Math.sin(t * 0.25) * 0.04 + mouseS.x * 0.12 * (1 - closeness);
  pivot.rotation.x = -mouseS.y * 0.06 * (1 - closeness);
  pivot.position.y = Math.sin(t * 1.2) * 0.008;
  head.look(mouseS.x, mouseS.y);

  // which chapter is on screen
  const idx = Math.round(sp);
  if (idx !== activeIdx) {
    activeIdx = idx;
    document.body.dataset.chapter = idx;
    document.querySelectorAll('.chapter').forEach(el => el.classList.toggle('on', +el.dataset.i === idx));
    document.querySelectorAll('#dots a').forEach(a => a.classList.toggle('on', +a.dataset.i === idx));
  }
  $('#intro-block').style.opacity = String(Math.max(0, 1 - sp * 2.2));

  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
document.body.classList.add('ready');
requestAnimationFrame(frame);
