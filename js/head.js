/* ------------------------------------------------------------------
   The avatar.
   If models/avatar.glb exists it is loaded and fitted to the scene.
   Otherwise a stylised placeholder head is built from primitives,
   so the whole site works before the real avatar is ready.
   ------------------------------------------------------------------ */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function skinMaterial() {
  return new THREE.MeshPhysicalMaterial({
    color: '#e2ab86', roughness: 0.52, metalness: 0,
    sheen: 0.7, sheenColor: new THREE.Color('#ff9f80'), sheenRoughness: 0.55,
    clearcoat: 0.08, clearcoatRoughness: 0.6,
  });
}

/* ---------------- placeholder ---------------- */
function placeholder() {
  const group = new THREE.Group();
  const skin = skinMaterial();

  // skull + face: a sphere sculpted into a head (narrow jaw, chin, cheeks, flat back)
  const g = new THREE.SphereGeometry(1, 160, 160);
  const p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const y = v.y, z = v.z;
    let sx = 1, sy = 1.14, sz = 1.0;
    const jaw = smooth(0.05, -0.95, y);                    // taper toward the chin
    sx *= 1 - jaw * 0.32;
    sz *= 1 - jaw * 0.12;
    if (z < 0) sz *= 0.94;                                  // flatter back of the head
    const cheek = Math.exp(-((y + 0.2) ** 2) / 0.05) * smooth(0.3, 0.8, z) * 0.05;
    const chin = Math.exp(-((y + 0.92) ** 2) / 0.02) * smooth(0.5, 0.95, z) * 0.05;
    const brow = Math.exp(-((y - 0.3) ** 2) / 0.01) * smooth(0.6, 0.95, z) * 0.025;
    v.set(v.x * sx * (1 + cheek), y * sy, z * sz * (1 + cheek + brow) + chin);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  const head = new THREE.Mesh(g, skin);
  head.name = 'skin';
  group.add(head);

  // nose
  const nose = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 48), skin);
  nose.scale.set(0.13, 0.17, 0.15); nose.position.set(0, -0.12, 0.96);
  group.add(nose);

  // ears
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 40), skin);
    ear.scale.set(0.11, 0.24, 0.16); ear.position.set(s * 0.97, 0.0, -0.05); ear.rotation.y = s * 0.4;
    group.add(ear);
  }

  // eyes
  const white = new THREE.MeshPhysicalMaterial({ color: '#f7f4ef', roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.05 });
  const irisM = new THREE.MeshPhysicalMaterial({ color: '#3b2516', roughness: 0.25, clearcoat: 1 });
  const pupilM = new THREE.MeshBasicMaterial({ color: '#070504' });
  const eyes = [];
  for (const s of [-1, 1]) {
    const eye = new THREE.Group();
    eye.position.set(s * 0.33, 0.1, 0.78);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.17, 48, 48), white);
    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.1, 32, 32), irisM);
    iris.scale.z = 0.35; iris.position.z = 0.148;
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.042, 24, 24), pupilM);
    pupil.scale.z = 0.4; pupil.position.z = 0.185;
    eye.add(ball, iris, pupil);
    group.add(eye);
    eyes.push(eye);
    // lid
    const lid = new THREE.Mesh(new THREE.SphereGeometry(0.18, 40, 40, 0, Math.PI * 2, 0, Math.PI * 0.42), skin);
    lid.position.copy(eye.position); lid.rotation.x = -0.25;
    group.add(lid);
  }

  // brows
  const browM = new THREE.MeshStandardMaterial({ color: '#1a1411', roughness: 0.9 });
  for (const s of [-1, 1]) {
    const b = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.22, 6, 12), browM);
    b.rotation.z = Math.PI / 2 + s * 0.12; b.position.set(s * 0.34, 0.37, 0.9);
    group.add(b);
  }

  // mouth: a soft smile
  const mouthCurve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(-0.2, -0.47, 0.86), new THREE.Vector3(0, -0.56, 0.93), new THREE.Vector3(0.2, -0.47, 0.86));
  const mouth = new THREE.Mesh(new THREE.TubeGeometry(mouthCurve, 24, 0.022, 8, false), new THREE.MeshStandardMaterial({ color: '#6b2a22', roughness: 0.6 }));
  group.add(mouth);

  // hair: a displaced shell trimmed to a hairline (high at the front, low at the back)
  const hg = new THREE.SphereGeometry(1.0, 180, 140, 0, Math.PI * 2, 0, Math.PI * 0.72);
  const hp = hg.attributes.position;
  for (let i = 0; i < hp.count; i++) {
    v.fromBufferAttribute(hp, i);
    const a = Math.atan2(v.x, v.z);                          // 0 = front
    const front = Math.max(0, Math.cos(a));
    const side = Math.abs(Math.sin(a));
    const tuft = Math.sin(a * 11 + v.y * 7) * 0.02 + Math.sin(a * 27 + 1.3) * 0.01;
    const vol = 1.075 + tuft + 0.03 * smooth(0.2, 0.9, v.y);
    let x = v.x * vol, y = v.y * 1.16 * vol, z = v.z * vol;
    // hairline: forehead at ~0.62, temples ~0.3, back of the head ~-0.35
    const fringe = 0.06 * Math.sin(a * 14) * front;
    const line = front * (0.62 + fringe) + side * 0.28 * (1 - front) + (1 - front) * (1 - side) * -0.35;
    if (y < line) {
      y = line;
      // tuck the edge onto the scalp
      const k = 1.0 - 0.06;
      x *= k; z *= k;
    }
    hp.setXYZ(i, x, y, z);
  }
  hg.computeVertexNormals();
  const hair = new THREE.Mesh(hg, new THREE.MeshStandardMaterial({ color: '#17120f', roughness: 0.6, metalness: 0.05 }));
  hair.position.set(0, 0.04, -0.03);
  group.add(hair);

  // neck and shoulders
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.4, 0.8, 48), skin);
  neck.position.set(0, -1.35, -0.1);
  group.add(neck);
  const shirt = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 48, 0, Math.PI * 2, 0, Math.PI * 0.5), new THREE.MeshStandardMaterial({ color: '#2a2d33', roughness: 0.85 }));
  shirt.scale.set(1.9, 1.1, 1.05); shirt.position.set(0, -2.75, -0.15);
  group.add(shirt);

  return {
    group, skin: head, eyes,
    look(x, y) { for (const e of eyes) { e.rotation.y = x * 0.45; e.rotation.x = -y * 0.35; } },
  };
}

/* ---------------- your real avatar ---------------- */
async function fromGLB(url) {
  const gltf = await new GLTFLoader().loadAsync(url);
  const root = gltf.scene;
  // fit: centre the head and scale it so the head is about 2.3 units tall
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const k = 2.3 / Math.max(size.y * 0.55, 0.001);
  root.scale.setScalar(k);
  const box2 = new THREE.Box3().setFromObject(root);
  const c = box2.getCenter(new THREE.Vector3());
  root.position.sub(new THREE.Vector3(c.x, box2.max.y - 1.15, c.z));
  const group = new THREE.Group();
  group.add(root);
  let skin = null, best = 0;
  root.traverse(o => {
    if (o.isMesh) {
      const n = o.geometry.attributes.position.count;
      if (/head|face|skin|body/i.test(o.name) && n > best * 0.5) { skin = o; best = n; }
      else if (!skin || n > best) { if (!skin || !/head|face|skin/i.test(skin.name)) { skin = o; best = n; } }
    }
  });
  return { group, skin, eyes: [], look() {}, root };
}

export async function loadHead() {
  try {
    const probe = await fetch('models/avatar.glb', { method: 'HEAD' });
    if (!probe.ok) throw new Error('no avatar yet');
    const head = await fromGLB('models/avatar.glb');
    console.info('Loaded models/avatar.glb');
    return head;
  } catch {
    return placeholder();
  }
}
