import * as THREE from 'three';
import { PROFILE, CHAPTERS, EXTRA_STICKERS, WORKS } from './content.js';
import { loadAvatar } from './avatar.js';
import { makeSticker } from './stickers.js';

const $ = s => document.querySelector(s);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = x => Math.min(1, Math.max(0, x));
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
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
$('#works-grid').innerHTML = WORKS.map(w => `
  <article class="work" style="--tone:${w.tone}">
    <div class="work-cover"><span>${esc(w.title)}</span></div>
    <p class="work-tag">${esc(w.tag)}</p>
    <h3>${esc(w.title)}</h3>
    <p>${esc(w.text)}</p>
    <div class="work-links">${w.links.map(l => `<a href="${l.url}" target="_blank" rel="noopener">${esc(l.label)} ↗</a>`).join('')}</div>
  </article>`).join('');
const N = CHAPTERS.length;
$('#dots').innerHTML = ['intro', ...CHAPTERS.map(c => c.id), 'works'].map((id, i) => `<a href="#${i ? id : 'top'}" data-i="${i}" aria-label="${i === 0 ? 'Intro' : i > N ? 'Works' : CHAPTERS[i - 1].title}"></a>`).join('');
$('#year').textContent = new Date().getFullYear();

/* ---------------- renderer ---------------- */
const canvas = $('#scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(28, 1, 0.05, 100);

/* ---------------- avatar + stickers ---------------- */
const pivot = new THREE.Group();
scene.add(pivot);
const av = await loadAvatar();
pivot.add(av.group);
av.group.position.y = -0.55;   // the face sits a little above the middle of the frame

const texLoader = new THREE.TextureLoader();
const loadTex = url => new Promise((res, rej) => texLoader.load(url, t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; res(t); }, undefined, rej));

const chapterStickers = [];
for (const ch of CHAPTERS) {
  const s = ch.sticker;
  const texture = s.img ? await loadTex(s.img) : (await makeSticker(s)).texture;
  chapterStickers.push(await av.addSticker({ texture, at: s.at, width: s.width, aspect: s.img ? texture.image.width / texture.image.height : 1, rot: s.rot }));
}
for (const s of EXTRA_STICKERS) {
  const texture = await loadTex(s.img);
  await av.addSticker({ texture, at: s.at, width: s.width, aspect: texture.image.width / texture.image.height, rot: s.rot });
}

/* ---------------- camera shots ---------------- */
const toWorld = v => v.clone().add(av.group.position);
const UP = new THREE.Vector3(0, 1, 0);
function shotFor(i) {
  const mobile = innerWidth < 760;
  if (i === 0) {   // intro: head and shoulders
    return mobile
      ? { pos: new THREE.Vector3(0, -0.2, 6.4), look: new THREE.Vector3(0, -0.75, 0), roll: 0 }
      : { pos: new THREE.Vector3(0, -0.25, 4.6), look: new THREE.Vector3(0, -0.62, 0), roll: 0 };
  }
  if (i > N) {     // works: pull back, avatar to the left
    return mobile
      ? { pos: new THREE.Vector3(0, 0.9, 7.6), look: new THREE.Vector3(0, 0.9, 0), roll: 0 }
      : { pos: new THREE.Vector3(1.55, 0.1, 6.4), look: new THREE.Vector3(1.75, 0.05, 0), roll: 0 };
  }
  const st = chapterStickers[i - 1];
  const p = toWorld(st.p);
  // stay mostly front-on (it's a 2.5D portrait), lean a little toward the sticker's normal
  const dir = new THREE.Vector3(st.n.x * 0.5, st.n.y * 0.35, 1).normalize();
  const dist = mobile ? 1.55 : 1.15;
  const pos = p.clone().addScaledVector(dir, dist);
  const fwd = p.clone().sub(pos).normalize();
  const right = new THREE.Vector3().crossVectors(fwd, UP).normalize();
  const look = mobile ? p.clone().addScaledVector(UP, -0.32) : p.clone().addScaledVector(right, 0.36);
  return { pos, look, roll: (i % 2 ? 1 : -1) * 0.03 };
}
let shots = [];
const buildShots = () => { shots = Array.from({ length: N + 2 }, (_, i) => shotFor(i)); };

function blend(a, b, t) {
  const pos = a.pos.clone().lerp(b.pos, t);
  // swing out a little between stickers so the move reads as a camera move, not a zoom
  pos.z += Math.sin(Math.PI * t) * 0.55;
  return { pos, look: a.look.clone().lerp(b.look, t), roll: lerp(a.roll, b.roll, t) };
}

/* ---------------- scroll, pointer, resize ---------------- */
let progress = 0, smoothP = 0;
const mouse = new THREE.Vector2(), mouseS = new THREE.Vector2();
addEventListener('pointermove', e => mouse.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight * 2 - 1)));
document.addEventListener('pointerleave', () => mouse.set(0, 0));
function sectionProgress() {
  // 0 = intro, 1..N = chapters (one viewport each), N+1 = works
  const worksTop = $('#works').offsetTop;
  const a = worksTop - innerHeight;
  const y = scrollY;
  if (y <= a) return y / innerHeight * (N / Math.max(1, a / innerHeight));
  return N + clamp01((y - a) / innerHeight);
}
addEventListener('scroll', () => { progress = sectionProgress(); }, { passive: true });
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.fov = innerWidth < 760 ? 34 : 28;
  camera.updateProjectionMatrix();
  buildShots();
  progress = sectionProgress();
}
addEventListener('resize', resize);
resize();

/* ---------------- loop ---------------- */
let last = performance.now(), t = 0, activeIdx = -1;
const look = new THREE.Vector2(), light = new THREE.Vector2();
function frame() {
  const now = performance.now(), dt = Math.min((now - last) / 1000, 0.05); last = now; t += dt;
  smoothP = reduced ? progress : lerp(smoothP, progress, 1 - Math.pow(0.002, dt));
  mouseS.lerp(mouse, 1 - Math.pow(0.004, dt));

  const max = shots.length - 1;
  const sp = Math.min(Math.max(smoothP, 0), max);
  const i = Math.min(Math.floor(sp), max - 1), f = ease(sp - i);
  const s = blend(shots[i], shots[i + 1], f);
  const close = smooth(0, 1, sp) * (1 - smooth(N, N + 1, sp));
  s.pos.x += Math.sin(t * 0.4) * 0.02 + mouseS.x * 0.18 * (1 - close * 0.85);
  s.pos.y += Math.cos(t * 0.33) * 0.015 + mouseS.y * 0.1 * (1 - close * 0.85);
  camera.position.copy(s.pos);
  camera.up.set(Math.sin(s.roll), Math.cos(s.roll), 0);
  camera.lookAt(s.look);

  // head turns a touch toward the cursor; eyes follow fully
  pivot.rotation.y = mouseS.x * 0.14 + Math.sin(t * 0.3) * 0.02;
  pivot.rotation.x = -mouseS.y * 0.05;
  look.set(THREE.MathUtils.clamp(mouseS.x * 1.15, -1, 1), THREE.MathUtils.clamp(-mouseS.y * 1.15, -1, 1));
  light.set(-0.4 + mouseS.x * 0.5, 0.5 + mouseS.y * 0.3);
  av.update(t, look, light);

  // after the face tour every sticker grows
  av.setStickerScale(1 + 0.75 * smooth(N + 0.05, N + 0.7, sp));

  const idx = Math.round(sp);
  if (idx !== activeIdx) {
    activeIdx = idx;
    document.body.dataset.chapter = idx;
    document.querySelectorAll('.chapter').forEach(el => el.classList.toggle('on', +el.dataset.i === idx));
    document.querySelectorAll('#dots a').forEach(a => a.classList.toggle('on', +a.dataset.i === Math.min(idx, N + 1)));
    document.body.classList.toggle('at-works', idx > N);
  }
  $('#intro-block').style.opacity = String(Math.max(0, 1 - sp * 2.2));

  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
document.body.classList.add('ready');
requestAnimationFrame(frame);
