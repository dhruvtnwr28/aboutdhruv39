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
  variant: isMobile() ? 'm' : 'd',
  onProgress: p => { loadFill.style.strokeDashoffset = String(276.5 * (1 - p)); },
});
const [F_MIN, F_MAX] = stage.range;
const IDLE = stage.meta.ref;
stage.ready.then(() => $('#loading').classList.add('is-hidden'));
setTimeout(() => $('#loading').classList.add('is-hidden'), 9000);   // never block on a slow connection

/* ============================ cursor -> head ============================
   Like a frame-scrub hero: the pointer's x picks a head pose in the video.
   A critically damped spring chases it so it never snaps. */
let pointerU = 0, pointerOn = false;
addEventListener('pointermove', e => { pointerU = clamp((e.clientX / innerWidth) * 2 - 1, -1, 1); pointerOn = true; }, { passive: true });
document.documentElement.addEventListener('mouseleave', () => { pointerOn = false; });
addEventListener('blur', () => { pointerOn = false; });
let mouseY = 0;
addEventListener('pointermove', e => { mouseY = clamp((e.clientY / innerHeight) * 2 - 1, -1, 1); }, { passive: true });

function heroPoseFor(u) {
  const dz = 0.035, s = Math.sign(u);
  let m = Math.abs(u); m = m <= dz ? 0 : (m - dz) / (1 - dz); m = Math.pow(m, 0.88);
  const uu = s * m;
  return uu < 0 ? IDLE + uu * (IDLE - F_MIN) : IDLE + uu * (F_MAX - IDLE);
}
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

/* camera shots */
function chapterShot(i, pose) {
  const e = RESUME[i];
  const c = stage.stickerAt(e.sticker, pose);
  const mobile = isMobile();
  const zoom = clamp((mobile ? 0.085 : 0.115) / Math.max(c.r, 0.03), mobile ? 1.15 : 1.45, mobile ? 1.6 : 2.05);
  return {
    fx: c.x, fy: c.y, zoom,
    sx: mobile ? 0.5 : 0.29, sy: mobile ? 0.24 : 0.5,
    roll: (i % 2 ? 1 : -1) * 0.035,
    blur: 14, focusR: c.r * 1.5,
  };
}
function heroShot() {
  const mobile = isMobile();
  const tall = innerHeight / innerWidth;
  return { fx: 0.5, fy: 0.42, zoom: mobile ? clamp(1.7 / tall, 0.66, 0.95) : 1.07, sx: 0.5, sy: mobile ? 0.31 : 0.38, roll: 0, blur: 0, focusR: 0.4 };
}
function worksShot() {
  const mobile = isMobile();
  return { fx: 0.5, fy: 0.42, zoom: mobile ? 0.8 : 1.18, sx: mobile ? 0.5 : -0.12, sy: 0.46, roll: mobile ? 0 : -0.07, blur: 8, focusR: 0.12 };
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
let sSmooth = -1, wSmooth = 0, pose = IDLE, poseVel = 0, last = performance.now(), activeK = -1;
function frame(now) {
  const dt = clamp((now - last) / 1000, 0.001, 0.1); last = now;
  const a = reduced ? 1 : 1 - Math.pow(0.1, dt);

  // scroll state
  const sTarget = scrollIndex();
  sSmooth += (sTarget - sSmooth) * a;
  const w = worksState();
  wSmooth += (w.entrance - wSmooth) * (reduced ? 1 : 1 - Math.pow(0.02, dt));
  const s = sSmooth;

  // head pose: chapter pose, plus the cursor
  const heroW = 1 - smoothstep(-1, -0.2, s);
  let basePose, cursorPose;
  if (s < 0) {
    const t = s + 1;
    basePose = lerp(IDLE, RESUME[0].pose, smoothstep(0, 1, t));
  } else {
    const i = Math.min(Math.floor(s), M - 2), f = s - i;
    basePose = lerp(RESUME[i].pose, RESUME[Math.min(i + 1, M - 1)].pose, smoothstep(0, 1, f));
  }
  const u = coarse ? Math.sin(now / 2400) * 0.25 : (pointerOn ? pointerU : 0);
  cursorPose = heroPoseFor(u);
  let poseTarget = lerp(basePose + u * 9, cursorPose, heroW);
  poseTarget = lerp(poseTarget, 186, wSmooth * 0.85);           // in works he glances at the cards sliding in
  poseTarget = clamp(poseTarget, F_MIN, F_MAX);
  const spring = pointerOn ? { t: 0.17, v: 150 } : { t: 0.42, v: 110 };
  [pose, poseVel] = smoothDamp(pose, poseTarget, poseVel, spring.t, spring.v, dt);
  pose = clamp(pose, F_MIN, F_MAX);
  stage.setPose(pose);

  // camera
  let shot;
  if (s < 0) shot = mixShot(heroShot(), chapterShot(0, pose), smoothstep(0, 1, s + 1));
  else {
    const i = Math.min(Math.floor(s), M - 2), f = s - i;
    shot = mixShot(chapterShot(i, pose), chapterShot(Math.min(i + 1, M - 1), pose), smoothstep(0, 1, f));
  }
  shot = mixShot(shot, worksShot(), smoothstep(0, 1, wSmooth));
  // a little mouse parallax around the focus
  if (!coarse) { shot.sx += -pointerU * 0.008 * (1 - heroW); shot.sy += -mouseY * 0.008 * (1 - heroW); }
  // depth of field stays on the subject; the framing never shows the top edge of the footage
  shot.dfx = shot.fx; shot.dfy = shot.fy;
  const topGap = shot.sy - shot.fy * shot.zoom;
  if (topGap > 0) shot.fy += topGap / shot.zoom;
  stage.setCamera(shot);
  stage.render(now / 1000);

  // active chapter + leader line from its dot to its sticker
  const k = clamp(Math.round(s), 0, M - 1);
  const strength = s < -0.5 ? 0 : clamp(1 - Math.abs(s - k) * 3, 0, 1) * (1 - wSmooth);
  if (k !== activeK) { entries.forEach((el, i) => el.classList.toggle('is-active', i === k)); activeK = k; }
  stage.setFocusSticker(RESUME[k].sticker, s < -0.5 ? 0 : clamp(1 - Math.abs(s - k) * 2, 0, 1) * (1 - wSmooth));
  const c = stage.stickerAt(RESUME[k].sticker, pose);
  drawLeader(k, s < -0.5 ? 0 : strength, stage.frameToScreen(c.x + c.r * 0.9, c.y));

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
