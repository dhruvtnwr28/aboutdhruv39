import { PROFILE, RESUME, WORKS } from './content.js';
import { createStage } from './stage.js';
import { startGrain } from './grain.js';

const $ = s => document.querySelector(s);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const coarse = matchMedia('(pointer: coarse)').matches;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const isMobile = () => innerWidth <= 760;

/* ============================ page ============================ */
$('#aboutTitle').textContent = PROFILE.title;
$('#aboutBody').textContent = PROFILE.intro;
$('#hmName').textContent = PROFILE.chrome.tl[0];
$('#hmRole').textContent = PROFILE.chrome.tl[1];
$('#hmTr').textContent = PROFILE.chrome.tr;
$('#hmBl').textContent = PROFILE.chrome.bl;
$('#hmRight').textContent = PROFILE.chrome.right;
$('#year').textContent = new Date().getFullYear();

$('#timeline').insertAdjacentHTML('beforeend', RESUME.map((e, i) => `
  <div class="tl-entry" data-i="${i}">
    <span class="tl-dot" aria-hidden="true"></span>
    <div class="tl-body">
      <div class="tl-period">${esc(e.period)}</div>
      <div class="tl-head">${e.logo ? `<span class="tl-logo-chip"><img src="${e.logo}" alt=""></span>` : ''}<h3 class="tl-place">${esc(e.place)}</h3></div>
      ${e.role ? `<div class="tl-role">${esc(e.role)}</div>` : ''}
      ${e.points ? `<ul class="tl-points">${e.points.map(p => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}
      ${e.links ? `<div class="tl-links">${e.links.map(l => `<a href="${l.url}" target="_blank" rel="noopener">${esc(l.label)} ↗</a>`).join('')}</div>` : ''}
    </div>
  </div>`).join(''));

$('#wkTitle').textContent = WORKS.title;
$('#wkHint').textContent = WORKS.hint;
$('#track').innerHTML = WORKS.sections.map(s => `
  <article class="wk-card">
    <div class="wk-card-head"><span class="wk-card-no">${s.no}</span><h3 class="wk-card-title">${esc(s.title)}</h3><span class="wk-card-tagline">${esc(s.tagline)}</span></div>
    <div class="wk-card-cover"><img src="${s.cover}" alt="" loading="lazy"></div>
    <ul class="wk-list">${s.items.map(it => `
      <li class="wk-line"><a href="${it.url}" target="_blank" rel="noopener">
        <span class="wk-line-name">${esc(it.name)}</span>
        <span class="wk-line-meta">${it.meta ? `<span class="wk-line-num">${esc(it.meta)}</span>` : ''}${(it.tags || []).map(t => `<span class="wk-line-tag">${esc(t)}</span>`).join('')}</span>
      </a></li>`).join('')}
    </ul>
  </article>`).join('');

const entries = [...document.querySelectorAll('.tl-entry')];
const M = entries.length;
const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) e.target.classList.add('in'); }), { rootMargin: '-12% 0px -12% 0px' });
entries.forEach(e => io.observe(e));

startGrain($('#grain'));

/* ============================ stage ============================ */
const loadFill = $('#loadFill');
const stage = await createStage($('#stage'), {
  onProgress: p => { loadFill.style.strokeDashoffset = String(276.5 * (1 - p)); },
});
$('#loading').classList.add('is-hidden');

function smoothDamp(cur, tgt, v, smoothTime, maxSpeed, dt) {
  const omega = 2 / smoothTime, x = omega * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const maxChange = maxSpeed * smoothTime, orig = tgt;
  const change = clamp(cur - tgt, -maxChange, maxChange);
  tgt = cur - change;
  const temp = (v + omega * change) * dt;
  v = (v - omega * temp) * e;
  let out = tgt + (change + temp) * e;
  if ((orig - cur > 0) === (out > orig)) { out = orig; v = (out - orig) / dt; }
  return [out, v];
}

/* ============================ eyes follow the cursor ============================
   Both eyes aim at the cursor from the point between them (so they never cross).
   The direction becomes yaw/pitch against a virtual viewing distance, a fast
   critically damped spring keeps it smooth, and the iris offset is the eyeball
   rotating: sin(angle) x eyeball radius. The upper lid rides up and down with
   the gaze. Blinks come every few seconds, and sometimes on a big glance. */
const pointer = { x: innerWidth / 2, y: innerHeight * .4, on: false };
const onPointer = e => { pointer.x = e.clientX; pointer.y = e.clientY; pointer.on = true; pointer.touch = e.pointerType === 'touch'; pointer.t = performance.now(); };
addEventListener('pointermove', onPointer, { passive: true });
addEventListener('pointerdown', onPointer, { passive: true });
document.documentElement.addEventListener('mouseleave', () => { pointer.on = false; });
addEventListener('blur', () => { pointer.on = false; });

const DEG = Math.PI / 180;
const YAW_MAX = 30 * DEG, UP_MAX = 16 * DEG, DOWN_MAX = 14 * DEG;
const gaze = { yaw: 0, pitch: 0, vy: 0, vp: 0, tyaw: 0, tpitch: 0 };
const blink = { next: performance.now() + 2200, start: -1, last: 0 };
const idle = { next: 0, yaw: 0, pitch: 0 };
const BLINK_CLOSE = 75, BLINK_HOLD = 40, BLINK_OPEN = 150;

function blinkAmount(now) {
  if (blink.start < 0) return 0;
  const t = now - blink.start;
  if (t < BLINK_CLOSE) { const k = t / BLINK_CLOSE; return k * k; }
  if (t < BLINK_CLOSE + BLINK_HOLD) return 1;
  if (t < BLINK_CLOSE + BLINK_HOLD + BLINK_OPEN) { const k = 1 - (t - BLINK_CLOSE - BLINK_HOLD) / BLINK_OPEN; return k * k * (3 - 2 * k); }
  blink.start = -1; blink.last = now;
  blink.next = now + 2600 + Math.random() * 3800;
  return 0;
}

function lookTarget(now, readingAt) {
  // the cursor while it is on the page; touch points for a moment; otherwise the viewer (or the text being read)
  const fresh = pointer.on && (!pointer.touch || now - pointer.t < 1600);
  if (fresh) return { x: pointer.x, y: pointer.y };
  if (readingAt) return readingAt;
  return null;
}

function updateEyes(now, dt, readingAt) {
  const L = stage.eyes[0], R = stage.eyes[1];
  const pl = stage.photoToScreen(L.x, L.y), pr = stage.photoToScreen(R.x, R.y);
  const mid = { x: (pl.x + pr.x) / 2, y: (pl.y + pr.y) / 2 };
  const target = lookTarget(now, readingAt);
  let ty, tp;
  if (target) {
    const D = isMobile() ? innerWidth * .95 : .75 * Math.max(innerWidth, innerHeight);
    ty = Math.atan2(target.x - mid.x, D);
    tp = Math.atan2(target.y - mid.y, Math.hypot(D, target.x - mid.x));
  } else {
    // looking at you, with the small glances real eyes make
    if (now > idle.next) {
      idle.yaw = (Math.random() - .5) * 7 * DEG; idle.pitch = (Math.random() - .5) * 4 * DEG;
      idle.next = now + 900 + Math.random() * 2200;
    }
    ty = idle.yaw; tp = idle.pitch;
  }
  // keep inside an ellipse of comfortable eye rotation
  const pm = tp < 0 ? UP_MAX : DOWN_MAX;
  const e = Math.hypot(ty / YAW_MAX, tp / pm);
  if (e > 1) { ty /= e; tp /= e; }
  // a big jump sometimes comes with a blink, like it does in people
  const jump = Math.hypot(ty - gaze.tyaw, tp - gaze.tpitch);
  if (jump > 20 * DEG && blink.start < 0 && now - blink.last > 1200 && Math.random() < .4) blink.start = now;
  gaze.tyaw = ty; gaze.tpitch = tp;
  [gaze.yaw, gaze.vy] = smoothDamp(gaze.yaw, ty, gaze.vy, .05, 16, dt);
  [gaze.pitch, gaze.vp] = smoothDamp(gaze.pitch, tp, gaze.vp, .05, 16, dt);
  if (blink.start < 0 && now > blink.next) blink.start = now;
  const b = reduced ? 0 : blinkAmount(now);
  for (let k = 0; k < 2; k++) {
    const E = stage.eyes[k];
    const Rb = 2.05 * E.r;
    const ox = Rb * Math.sin(gaze.yaw);
    const oy = Rb * Math.sin(gaze.pitch) * Math.cos(gaze.yaw) * .95;
    stage.setEye(k, ox, oy, oy * .42, b);
  }
}

/* ============================ scroll -> camera ============================ */
const DWELL = 0.35;
const nodeLine = () => (isMobile() ? 0.5 : 0.3);
const dwell = t => t < DWELL ? 0 : t > 1 - DWELL ? 1 : smoothstep(0, 1, (t - DWELL) / (1 - 2 * DWELL));
function scrollIndex() {
  const refLine = scrollY + innerHeight * nodeLine();
  const tops = entries.map(el => el.getBoundingClientRect().top + scrollY);
  if (refLine <= tops[0]) {
    const heroScroll = Math.max(1, tops[0] - innerHeight * nodeLine());
    return -1 + dwell(clamp(scrollY / heroScroll, 0, 1));
  }
  if (refLine >= tops[M - 1]) return M - 1;
  for (let i = 0; i < M - 1; i++) {
    if (refLine <= tops[i + 1]) return i + dwell((refLine - tops[i]) / Math.max(1, tops[i + 1] - tops[i]));
  }
  return M - 1;
}

const gallery = $('#gallery'), track = $('#track');
let trackRange = 0;
function measureTrack() {
  trackRange = isMobile() ? 0 : Math.max(0, track.scrollWidth - innerWidth);
  gallery.style.height = isMobile() ? '' : `calc(100vh + ${trackRange}px)`;
}
new ResizeObserver(measureTrack).observe(track);
addEventListener('resize', measureTrack);
measureTrack();

function worksState() {
  const ih = innerHeight, r = gallery.getBoundingClientRect();
  const entrance = r.top < ih ? clamp(1 - r.top / ih, 0, 1) : 0;
  const pan = r.top <= 0 ? clamp(-r.top / Math.max(1, trackRange), 0, 1) : 0;
  return { entrance, pan, px: r.top <= 0 ? clamp(-r.top, 0, trackRange) : 0 };
}

/* camera shots (frame units: photo px / photo height) */
const FACE = { x: 857 / 2400, y: 960 / 2400 };
function chapterShot(i) {
  const c = stage.stickerAt(RESUME[i].sticker);
  const mobile = isMobile();
  const zoom = mobile ? clamp(.045 / c.r, 1.3, 1.7) : clamp(.068 / c.r, 2.1, 2.5);
  return {
    fx: c.x, fy: c.y, zoom,
    sx: mobile ? 0.5 : 0.3, sy: mobile ? 0.24 : 0.5,
    roll: (i % 2 ? 1 : -1) * 0.03,
    blur: 13, focusR: c.r * 1.7,
  };
}
function heroShot() {
  const mobile = isMobile();
  // phones: the photo always reaches the bottom of the screen (no empty band under the shirt)
  const sy = mobile ? 0.33 : 0.42;
  const zoom = mobile ? (1 - sy) / (1 - FACE.y) + .03 : 1.2;
  return { fx: FACE.x, fy: FACE.y, zoom, sx: 0.5, sy, roll: 0, blur: 0, focusR: 0.4 };
}
function worksShot() {
  const mobile = isMobile();
  return mobile
    ? { fx: FACE.x, fy: FACE.y, zoom: 1.15, sx: .5, sy: .33, roll: 0, blur: 8, focusR: .12 }
    : { fx: FACE.x, fy: FACE.y, zoom: 1.3, sx: -0.1, sy: 0.44, roll: -0.06, blur: 8, focusR: 0.12 };
}
const mixShot = (a, b, t) => Object.fromEntries(Object.keys(a).map(k => [k, lerp(a[k], b[k], t)]));

/* ============================ leader line ============================ */
const leaderPath = $('#leaderPath'), ring = $('#leaderRing'), ldot = $('#leaderDot');
function drawLeader(k, strength, stickerPx) {
  if (strength < 0.02 || isMobile()) { leaderPath.setAttribute('d', ''); ring.setAttribute('r', 0); ldot.setAttribute('r', 0); return; }
  const dot = entries[k].querySelector('.tl-dot').getBoundingClientRect();
  const x1 = dot.left + dot.width / 2 - 14, y1 = dot.top + dot.height / 2;
  const x0 = stickerPx.x, y0 = stickerPx.y;
  const mx = lerp(x0, x1, 0.55);
  leaderPath.setAttribute('d', `M${x1},${y1} C${mx},${y1} ${mx},${y0} ${x0 + 34},${y0}`);
  leaderPath.style.opacity = String(strength);
  leaderPath.style.strokeDashoffset = String(-performance.now() / 60);
  ring.setAttribute('cx', x0 + 34); ring.setAttribute('cy', y0);
  ring.setAttribute('r', String(5 + 3 * Math.sin(performance.now() / 380)));
  ring.style.opacity = String(strength * 0.8);
  ldot.setAttribute('cx', x0 + 34); ldot.setAttribute('cy', y0); ldot.setAttribute('r', String(2.2 * strength));
}

/* ============================ loop ============================ */
const ui = {
  about: $('#about'), title: $('#aboutTitle'), body: $('#aboutBody'), cue: $('#cue'), chrome: $('#chrome'),
  scrim: $('#scrim'), rail: $('#rail'), fog: $('#fog'), fill: $('#timelineFill'), wkFill: $('#wkFill'), works: $('#works'),
};
let sSmooth = -1, wSmooth = 0, last = performance.now(), activeK = -1;
function frame(now) {
  const dt = clamp((now - last) / 1000, 0.001, 0.1); last = now;
  const a = reduced ? 1 : 1 - Math.pow(0.1, dt);

  // scroll state
  const sTarget = scrollIndex();
  sSmooth += (sTarget - sSmooth) * a;
  const w = worksState();
  wSmooth += (w.entrance - wSmooth) * (reduced ? 1 : 1 - Math.pow(0.02, dt));
  const s = sSmooth;
  const heroW = 1 - smoothstep(-1, -0.2, s);

  // camera
  let shot;
  if (s < 0) shot = mixShot(heroShot(), chapterShot(0), smoothstep(0, 1, s + 1));
  else {
    const i = Math.min(Math.floor(s), M - 2), f = s - i;
    shot = mixShot(chapterShot(i), chapterShot(Math.min(i + 1, M - 1)), smoothstep(0, 1, f));
  }
  shot = mixShot(shot, worksShot(), smoothstep(0, 1, wSmooth));
  if (!coarse && pointer.on) {           // a breath of parallax around the subject
    shot.sx += -((pointer.x / innerWidth) * 2 - 1) * 0.006 * (1 - heroW);
    shot.sy += -((pointer.y / innerHeight) * 2 - 1) * 0.006 * (1 - heroW);
  }
  shot.dfx = shot.fx; shot.dfy = shot.fy;
  const topGap = shot.sy - shot.fy * shot.zoom;     // never show the top edge of the photo
  if (topGap > 0) shot.fy += topGap / shot.zoom;
  stage.setCamera(shot);

  // active chapter
  const k = clamp(Math.round(s), 0, M - 1);
  const inChapter = s < -0.5 ? 0 : clamp(1 - Math.abs(s - k) * 2, 0, 1) * (1 - wSmooth);
  if (k !== activeK) { entries.forEach((el, i) => el.classList.toggle('is-active', i === k)); activeK = k; }
  stage.setFocusSticker(RESUME[k].sticker, inChapter);

  // eyes: the cursor, or (no cursor) the text of the chapter being read
  let readingAt = null;
  if (inChapter > .5) {
    const r = entries[k].querySelector('.tl-body').getBoundingClientRect();
    readingAt = { x: r.left + Math.min(r.width, 300) / 2, y: r.top + 60 };
  }
  updateEyes(now, dt, readingAt);
  stage.render(now / 1000);

  // leader line from the chapter's dot to its sticker
  const c = stage.stickerAt(RESUME[k].sticker);
  const strength = s < -0.5 ? 0 : clamp(1 - Math.abs(s - k) * 3, 0, 1) * (1 - wSmooth);
  drawLeader(k, strength, stage.frameToScreen(c.x + c.r * 0.9, c.y));

  // overlays
  const vh = innerHeight;
  const hp = clamp(scrollY / (vh * 0.5), 0, 1);
  ui.about.style.opacity = String(1 - clamp(hp * 1.6, 0, 1));
  ui.about.style.filter = `blur(${hp * 16}px)`;
  ui.title.style.transform = `translateY(${-96 * hp}px)`;
  ui.title.style.letterSpacing = `${0.01 + 0.41 * hp}em`;
  ui.body.style.transform = `translateY(${-52 * hp}px)`;
  ui.cue.style.opacity = String(1 - clamp(scrollY / 160, 0, 1));
  ui.chrome.style.opacity = String(1 - clamp(scrollY / 280, 0, 1));
  ui.scrim.style.opacity = String(clamp(scrollY / 520, 0, 1) * 0.42 * (1 - wSmooth * 0.6));
  ui.rail.style.opacity = String(smoothstep(vh * 0.5, vh * 1.1, scrollY) * (1 - wSmooth));
  ui.fog.style.opacity = String(wSmooth * 0.45);
  ui.works.classList.toggle('is-in', wSmooth > 0.6);

  // timeline progress line + works progress
  const tl = $('#timeline').getBoundingClientRect();
  const fillTo = clamp(innerHeight * nodeLine() - tl.top, 0, tl.height - 16);
  ui.fill.style.height = `${fillTo}px`;
  if (!isMobile()) track.style.transform = `translate3d(${-w.px}px,0,0)`;
  ui.wkFill.style.transform = `scaleX(${w.pan})`;

  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
