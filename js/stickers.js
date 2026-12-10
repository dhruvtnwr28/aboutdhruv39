/* Die-cut vinyl stickers, drawn on a canvas. */
import * as THREE from 'three';

const W = 512;

function roundRect(x, c, w, h, r) {
  x.beginPath();
  x.moveTo(c[0] + r, c[1]);
  x.arcTo(c[0] + w, c[1], c[0] + w, c[1] + h, r);
  x.arcTo(c[0] + w, c[1] + h, c[0], c[1] + h, r);
  x.arcTo(c[0], c[1] + h, c[0], c[1], r);
  x.arcTo(c[0], c[1], c[0] + w, c[1], r);
  x.closePath();
}

const ICONS = {
  cap(x) { // mortarboard
    x.beginPath(); x.moveTo(-1, -0.15); x.lineTo(0, -0.6); x.lineTo(1, -0.15); x.lineTo(0, 0.3); x.closePath(); x.fill();
    x.fillRect(-0.55, 0.05, 1.1, 0.45);
    x.lineWidth = 0.08; x.beginPath(); x.moveTo(0.8, -0.1); x.lineTo(0.8, 0.55); x.stroke();
  },
  flask(x) {
    x.beginPath(); x.moveTo(-0.22, -0.7); x.lineTo(0.22, -0.7); x.lineTo(0.22, -0.2); x.lineTo(0.7, 0.6); x.quadraticCurveTo(0.75, 0.72, 0.6, 0.72);
    x.lineTo(-0.6, 0.72); x.quadraticCurveTo(-0.75, 0.72, -0.7, 0.6); x.lineTo(-0.22, -0.2); x.closePath(); x.fill();
  },
  branch(x) {
    x.lineWidth = 0.16; x.lineCap = 'round';
    x.beginPath(); x.moveTo(-0.4, -0.6); x.lineTo(-0.4, 0.6); x.moveTo(-0.4, 0.2); x.quadraticCurveTo(0.4, 0.15, 0.4, -0.3); x.stroke();
    [[-0.4, -0.6], [-0.4, 0.6], [0.4, -0.35]].forEach(([a, b]) => { x.beginPath(); x.arc(a, b, 0.2, 0, 7); x.fill(); });
  },
  bag(x) {
    roundRect(x, [-0.8, -0.3], 1.6, 1.0, 0.15); x.fill();
    x.lineWidth = 0.13; x.beginPath(); x.moveTo(-0.3, -0.3); x.lineTo(-0.3, -0.6); x.lineTo(0.3, -0.6); x.lineTo(0.3, -0.3); x.stroke();
  },
  rocket(x) {
    x.beginPath(); x.moveTo(0, -0.85); x.quadraticCurveTo(0.45, -0.4, 0.32, 0.35); x.lineTo(-0.32, 0.35); x.quadraticCurveTo(-0.45, -0.4, 0, -0.85); x.fill();
    x.beginPath(); x.moveTo(-0.32, 0.05); x.lineTo(-0.6, 0.5); x.lineTo(-0.3, 0.35); x.fill();
    x.beginPath(); x.moveTo(0.32, 0.05); x.lineTo(0.6, 0.5); x.lineTo(0.3, 0.35); x.fill();
    x.beginPath(); x.moveTo(-0.15, 0.4); x.lineTo(0, 0.8); x.lineTo(0.15, 0.4); x.fill();
  },
  chip(x) {
    roundRect(x, [-0.5, -0.5], 1, 1, 0.12); x.fill();
    x.lineWidth = 0.1;
    for (let i = -1; i <= 1; i++) {
      const o = i * 0.28;
      x.beginPath(); x.moveTo(o, -0.5); x.lineTo(o, -0.8); x.moveTo(o, 0.5); x.lineTo(o, 0.8); x.moveTo(-0.5, o); x.lineTo(-0.8, o); x.moveTo(0.5, o); x.lineTo(0.8, o); x.stroke();
    }
  },
  wave(x) {
    x.beginPath(); x.ellipse(0, 0.15, 0.45, 0.55, 0, 0, 7); x.fill();
    for (let i = 0; i < 4; i++) { roundRect(x, [-0.42 + i * 0.22, -0.85 + Math.abs(i - 1.5) * 0.12], 0.18, 0.6, 0.09); x.fill(); }
  },
};

function drawCard(x, s) {
  const pad = 26, w = W - pad * 2, h = 300, top = (W - h) / 2;
  // white die-cut border with a soft shadow
  x.save();
  x.shadowColor = 'rgba(0,0,0,.28)'; x.shadowBlur = 18; x.shadowOffsetY = 6;
  x.fillStyle = '#ffffff';
  roundRect(x, [pad, top], w, h, 70); x.fill();
  x.restore();
  // inner panel
  x.fillStyle = s.bg;
  roundRect(x, [pad + 18, top + 18], w - 36, h - 36, 54); x.fill();
  // icon
  if (s.icon && ICONS[s.icon]) {
    x.save(); x.translate(pad + 110, W / 2); x.scale(54, 54);
    x.fillStyle = s.accent; x.strokeStyle = s.accent;
    ICONS[s.icon](x);
    x.restore();
  }
  // text
  x.fillStyle = s.fg;
  x.textBaseline = 'middle';
  let fs = 74;
  x.font = `800 ${fs}px "Bricolage Grotesque", "Arial Black", system-ui, sans-serif`;
  while (x.measureText(s.label).width > w - 230 && fs > 30) { fs -= 4; x.font = `800 ${fs}px "Bricolage Grotesque", "Arial Black", system-ui, sans-serif`; }
  x.fillText(s.label, pad + 190, W / 2 - (s.sub ? 22 : 0));
  if (s.sub) {
    x.globalAlpha = 0.72;
    let ss = 34;
    x.font = `600 ${ss}px "JetBrains Mono", ui-monospace, monospace`;
    while (x.measureText(s.sub).width > w - 236 && ss > 18) { ss -= 2; x.font = `600 ${ss}px "JetBrains Mono", ui-monospace, monospace`; }
    x.fillText(s.sub, pad + 192, W / 2 + 46);
    x.globalAlpha = 1;
  }
  // vinyl sheen
  const g = x.createLinearGradient(0, top, W, top + h);
  g.addColorStop(0, 'rgba(255,255,255,.16)'); g.addColorStop(0.35, 'rgba(255,255,255,0)'); g.addColorStop(0.7, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(255,255,255,.1)');
  x.fillStyle = g; roundRect(x, [pad, top], w, h, 70); x.fill();
  return h / W; // aspect (height / width)
}

function drawImage(x, img) {
  // contain the image, then outline it in white for the die-cut look
  const pad = 40, k = Math.min((W - pad * 2) / img.width, (W - pad * 2) / img.height);
  const w = img.width * k, h = img.height * k, ox = (W - w) / 2, oy = (W - h) / 2;
  const tmp = document.createElement('canvas'); tmp.width = tmp.height = W;
  const t = tmp.getContext('2d');
  t.drawImage(img, ox, oy, w, h);
  t.globalCompositeOperation = 'source-in'; t.fillStyle = '#fff'; t.fillRect(0, 0, W, W);
  x.save();
  x.shadowColor = 'rgba(0,0,0,.28)'; x.shadowBlur = 16; x.shadowOffsetY = 5;
  for (let a = 0; a < Math.PI * 2; a += Math.PI / 12) x.drawImage(tmp, Math.cos(a) * 16, Math.sin(a) * 16);
  x.restore();
  x.drawImage(img, ox, oy, w, h);
  return 1;
}

function loadImage(src) {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
}

/** Returns { texture, aspect } for a sticker definition. */
export async function makeSticker(s) {
  const c = document.createElement('canvas'); c.width = c.height = W;
  const x = c.getContext('2d');
  let aspect = 1;
  if (s.img) {
    try { aspect = drawImage(x, await loadImage(s.img)); }
    catch { aspect = drawCard(x, s); }
  } else aspect = drawCard(x, s);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return { texture: tex, aspect: s.img ? 1 : 1 }; // canvas is square; transparent margin keeps the shape
}
