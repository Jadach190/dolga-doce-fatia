// Montador de bolo em 3D (three.js).
// Se o aparelho não tiver WebGL, o site continua usando a ilustração simples.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const TAU = Math.PI * 2;
const WEDGE = Math.PI / 3.2;                 // tamanho da fatia
const RADII = [0.9, 1.1, 1.3];               // 15, 20 e 25 cm
const HM = 0.3, HR = 0.085;                  // altura da massa e do recheio
const BODY = 3 * HM + 2 * HR;
const SHELL = 0.045, EDGE = 0.07;
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const FROST = { ch: '#fbf5ee', gn: '#3a190d', nk: '#f6ecdc', br: '#3b1d10', pa: '#f3c4d2', fr: '#fcf6f1' };

export function supported() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
}

/* ---------- utilidades ---------- */
const rand = seed => { let s = (seed >>> 0) || 1; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; };
const C = h => new THREE.Color(h);
const shade = (hex, k) => { const c = C(hex), o = {}; c.getHSL(o, THREE.SRGBColorSpace); c.setHSL(o.h, o.s, Math.min(1, Math.max(0, o.l + k)), THREE.SRGBColorSpace); return '#' + c.getHexString(); };
const canvas2d = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
function mkTex(c, { srgb = true, rep, keep = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); }
  t.anisotropy = 8; t.userData.keep = keep; return t;
}
const memo = new Map();
const once = (k, f) => { if (!memo.has(k)) memo.set(k, f()); return memo.get(k); };
const keepGeo = g => { g.userData.keep = true; return g; };
const ease = {
  out: k => 1 - Math.pow(1 - k, 3),
  inOut: k => k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2,
  back: k => 1 + 2.4 * Math.pow(k - 1, 3) + 1.4 * Math.pow(k - 1, 2),
  bounce: k => { const n = 7.5625, d = 2.75; if (k < 1 / d) return n * k * k; if (k < 2 / d) return n * (k -= 1.5 / d) * k + .75; if (k < 2.5 / d) return n * (k -= 2.25 / d) * k + .9375; return n * (k -= 2.625 / d) * k + .984375; }
};

/* ---------- texturas desenhadas ---------- */
function crumb(g, x, y, w, h, base, r) {
  const pal = [-.17, -.12, -.07, .05, .09].map(k => shade(base, k));
  g.fillStyle = base; g.fillRect(x, y, w, h);
  const n = (w * h / 16) | 0;
  for (let i = 0; i < n; i++) {
    const s = .6 + r() * 2.3; g.fillStyle = pal[(r() * 5) | 0]; g.globalAlpha = .3 + r() * .45;
    g.beginPath(); g.ellipse(x + r() * w, y + r() * h, s, s * (.5 + r() * .7), r() * 3, 0, TAU); g.fill();
  }
  g.globalAlpha = 1;
}
const streakTex = () => once('streak', () => {
  const [c, g] = canvas2d(512, 256), r = rand(7); g.fillStyle = '#808080'; g.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 320; i++) { const v = (95 + r() * 80) | 0; g.fillStyle = `rgba(${v},${v},${v},${.2 + r() * .45})`; g.fillRect(r() * 512, 0, 1 + r() * 6, 256); }
  for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(150,150,150,${.1 + r() * .15})`; g.fillRect(0, r() * 256, 512, 1 + r() * 2); }
  return mkTex(c, { srgb: false, rep: [7, 1] });
});
const noiseTex = () => once('noise', () => {
  const [c, g] = canvas2d(256, 256), r = rand(3); g.fillStyle = '#808080'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1800; i++) { const v = (90 + r() * 90) | 0; g.fillStyle = `rgba(${v},${v},${v},.35)`; g.beginPath(); g.arc(r() * 256, r() * 256, 1 + r() * 4, 0, TAU); g.fill(); }
  return mkTex(c, { srgb: false, rep: [3, 3] });
});
const granTex = (rx, ry) => once('gran' + rx + 'x' + ry, () => {
  const [c, g] = canvas2d(512, 512), r = rand(11); g.fillStyle = '#2a140a'; g.fillRect(0, 0, 512, 512); g.lineCap = 'round'; g.lineWidth = 3.4;
  for (let i = 0; i < 3400; i++) {
    const x = r() * 512, y = r() * 512, a = r() * Math.PI, l = 5 + r() * 6, s = r();
    g.strokeStyle = s < .45 ? '#4a2614' : s < .8 ? '#603520' : '#1a0c05';
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  return mkTex(c, { rep: [rx, ry] });
});
const crumbTex = base => once('crumb' + base, () => { const [c, g] = canvas2d(512, 256); crumb(g, 0, 0, 512, 256, base, rand(9)); return mkTex(c, { rep: [6, 1] }); });
const veilTex = () => once('veil', () => {
  const [c, g] = canvas2d(512, 256), r = rand(21); g.fillStyle = '#000'; g.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 150; i++) {
    const x = r() * 512, w = 6 + r() * 40, a = .25 + r() * .6, gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(.45 + r() * .35, `rgba(255,255,255,${a * .35})`); gr.addColorStop(1, `rgba(255,255,255,${a * .8})`);
    g.fillStyle = gr; g.fillRect(x, 0, w, 256);
  }
  return mkTex(c, { srgb: false, rep: [5, 1] });
});
const berryTex = () => once('berry', () => {
  const [c, g] = canvas2d(256, 256), gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, '#d61d3a'); gr.addColorStop(1, '#a90e28'); g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  for (let j = 0; j < 12; j++) for (let i = 0; i < 14; i++) {
    const x = (i + (j % 2) * .5) / 14 * 256, y = (j + .5) / 12 * 256;
    g.fillStyle = 'rgba(105,5,20,.5)'; g.beginPath(); g.ellipse(x, y, 4, 5.5, 0, 0, TAU); g.fill();
    g.fillStyle = '#f0cf6a'; g.beginPath(); g.ellipse(x, y - .5, 1.5, 2.5, 0, 0, TAU); g.fill();
  }
  return mkTex(c);
});
const candleTex = () => once('candle', () => {
  const [c, g] = canvas2d(64, 256); g.fillStyle = '#fff5f7'; g.fillRect(0, 0, 64, 256); g.fillStyle = '#e4507a';
  for (let y = -64; y < 320; y += 38) { g.beginPath(); g.moveTo(0, y); g.lineTo(64, y + 40); g.lineTo(64, y + 56); g.lineTo(0, y + 16); g.fill(); }
  return mkTex(c);
});
const flameTex = () => once('flame', () => {
  const [c, g] = canvas2d(64, 128), gr = g.createRadialGradient(32, 88, 2, 32, 76, 52);
  gr.addColorStop(0, 'rgba(255,255,240,1)'); gr.addColorStop(.25, 'rgba(255,216,120,.95)'); gr.addColorStop(.55, 'rgba(255,140,40,.55)'); gr.addColorStop(1, 'rgba(255,90,20,0)');
  g.fillStyle = gr; g.beginPath(); g.moveTo(32, 4); g.bezierCurveTo(56, 52, 58, 98, 32, 124); g.bezierCurveTo(6, 98, 8, 52, 32, 4); g.fill();
  return mkTex(c);
});
const smokeTex = () => once('smoke', () => {
  const [c, g] = canvas2d(64, 64), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(230,225,220,.55)'); gr.addColorStop(1, 'rgba(230,225,220,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return mkTex(c);
});
// corte da fatia: massa, recheio e cobertura desenhados de verdade
function crossTex(P) {
  const W = 512, k = W / P.Rt, H = Math.round(P.Ht * k), [c, g] = canvas2d(W, H), r = rand(5);
  const Y = v => H - v * k, xR = P.R * k, bands = [];
  for (let i = 0, y = 0; i < 5; i++) { const h = i % 2 ? HR : HM; bands.push({ y0: y, h, rec: i % 2 === 1 }); y += h; }
  bands.filter(b => !b.rec).forEach(b => {
    crumb(g, 0, Y(b.y0 + b.h) - 3, xR, b.h * k + 6, P.massa, r);
    const gr = g.createLinearGradient(0, Y(b.y0 + b.h), 0, Y(b.y0));
    gr.addColorStop(0, 'rgba(0,0,0,.12)'); gr.addColorStop(.18, 'rgba(0,0,0,0)'); gr.addColorStop(.82, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.16)');
    g.fillStyle = gr; g.fillRect(0, Y(b.y0 + b.h), xR, b.h * k);
  });
  bands.filter(b => b.rec).forEach((b, bi) => {
    g.save(); g.beginPath(); const N = 48;
    for (let i = 0; i <= N; i++) g.lineTo(i / N * xR, Y(b.y0 + b.h) + Math.sin(i * .9 + bi * 4) * 2.4 + (r() - .5) * 2);
    for (let i = N; i >= 0; i--) g.lineTo(i / N * xR, Y(b.y0) + Math.sin(i * .7 + bi * 2) * 2.4 + (r() - .5) * 2);
    g.closePath(); g.fillStyle = P.rec; g.fill(); g.clip();
    const gr = g.createLinearGradient(0, Y(b.y0 + b.h), 0, Y(b.y0));
    gr.addColorStop(0, 'rgba(255,255,255,.24)'); gr.addColorStop(.45, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(0,0,0,.2)');
    g.fillStyle = gr; g.fillRect(0, Y(b.y0 + b.h) - 6, xR, b.h * k + 12);
    for (let i = 0, n = (xR / 9) | 0; i < n; i++) {
      const x = r() * xR, yy = Y(b.y0) - r() * b.h * k;
      if (P.recKind === 'morango') { g.fillStyle = r() < .5 ? '#c3173a' : '#e0475f'; g.beginPath(); g.ellipse(x, yy, 4 + r() * 6, 3 + r() * 3, r() * 3, 0, TAU); g.fill(); }
      else if (P.recKind === 'limao') { g.fillStyle = 'rgba(150,165,30,.55)'; g.fillRect(x, yy, 3, 1.5); }
      else if (P.recKind === 'doce') { g.strokeStyle = 'rgba(110,62,18,.35)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, yy); g.quadraticCurveTo(x + 8, yy - 3, x + 16, yy); g.stroke(); }
      else { g.fillStyle = 'rgba(255,255,255,.09)'; g.beginPath(); g.ellipse(x, yy, 7, 1.6, 0, 0, TAU); g.fill(); }
    }
    g.restore();
  });
  g.fillStyle = P.shellColor;
  if (!P.naked) {
    const e = EDGE * k, cx = W - e, cy = Y(P.Ht - EDGE);
    g.beginPath(); g.moveTo(xR - 1, H); g.lineTo(W, H); g.lineTo(W, cy); g.arc(cx, cy, e, 0, -Math.PI / 2, true);
    g.lineTo(0, 0); g.lineTo(0, Y(BODY) + 1); g.lineTo(xR - 1, Y(BODY) + 1); g.closePath(); g.fill();
    if (P.cob === 'br') { g.save(); g.clip(); g.fillStyle = '#5e331c'; for (let i = 0; i < 260; i++) g.fillRect(r() * W, r() * H, 2, 2); g.restore(); }
  } else g.fillRect(0, 0, W, Y(BODY) + 1);
  return mkTex(c, { keep: false });
}

/* ---------- formas ---------- */
const sphereGeo = () => once('g-sph', () => keepGeo(new THREE.SphereGeometry(1, 32, 20)));
const rosetteGeo = () => once('g-ros', () => {
  const pts = [new THREE.Vector2(0, 0)], N = 28;
  for (let i = 0; i <= N; i++) { const t = i / N; pts.push(new THREE.Vector2(Math.max(.0005, .5 * Math.pow(1 - t, .85) * (1 + .3 * Math.sin(t * Math.PI))), t * .65)); }
  const geo = new THREE.LatheGeometry(pts, 72), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + .18 * Math.sin(8 * Math.atan2(x, z) + y * 16); p.setXYZ(i, x * k, y, z * k); }
  geo.computeVertexNormals(); return keepGeo(geo);
});
const berryGeo = () => once('g-berry', () => {
  const pts = [], N = 28;
  for (let i = 0; i <= N; i++) { const y = i / N; pts.push(new THREE.Vector2(Math.max(.0005, .46 * Math.pow(Math.sin(Math.PI * Math.pow(y, 1.5)), .6)), y)); }
  const geo = new THREE.LatheGeometry(pts, 40); geo.rotateX(Math.PI); geo.translate(0, 1, 0); return keepGeo(geo);
});
const calyxGeo = () => once('g-calyx', () => {
  const parts = [];
  for (let i = 0; i < 6; i++) { const l = new THREE.SphereGeometry(1, 8, 6); l.scale(.09, .025, .24); l.translate(0, 0, .22); l.rotateX(.25); l.rotateY(i / 6 * TAU); parts.push(l); }
  const st = new THREE.CylinderGeometry(.03, .04, .14, 6); st.translate(0, -.06, 0); parts.push(st);
  return keepGeo(mergeGeometries(parts));
});
const raspGeo = () => once('g-rasp', () => {
  const parts = [], s = new THREE.SphereGeometry(1, 8, 6);
  for (let j = 0; j < 5; j++) {
    const y = j / 4, rr = .45 * Math.sin(Math.PI * (.15 + y * .7)) + .05, n = Math.max(4, Math.round(rr * 18));
    for (let i = 0; i < n; i++) { const a = (i + j * .5) / n * TAU, d = s.clone(); d.scale(.17, .17, .17); d.translate(Math.sin(a) * rr, y * .9, Math.cos(a) * rr); parts.push(d); }
  }
  return keepGeo(mergeGeometries(parts));
});
const leafGeo = () => once('g-leaf', () => {
  const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.bezierCurveTo(.36, .25, .3, .75, 0, 1); sh.bezierCurveTo(-.3, .75, -.36, .25, 0, 0);
  const g = new THREE.ShapeGeometry(sh, 10), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, -x * x * 1.2 + Math.sin(y * 3) * .05); }
  g.computeVertexNormals(); return keepGeo(g);
});
const granGeo = () => once('g-gran', () => keepGeo(new THREE.BoxGeometry(.012, .012, .045)));
// UV contínuo entre a fatia e o resto do bolo
function fixU(geo, a0, len) { const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, (a0 + uv.getX(i) * len) / TAU); return geo; }

/* ---------- cena ---------- */
export function mount(host, cb = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const canvas = renderer.domElement; canvas.setAttribute('aria-hidden', 'true'); host.appendChild(canvas);

  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; scene.environmentIntensity = .55;
  const camera = new THREE.PerspectiveCamera(30, 1, .1, 60);

  const key = new THREE.DirectionalLight(0xfff0e2, 2.4); key.position.set(3.5, 6, 4.5); key.castShadow = true;
  Object.assign(key.shadow.camera, { left: -2.6, right: 2.6, top: 2.6, bottom: -2.6, near: 1, far: 16 }); key.shadow.camera.updateProjectionMatrix();
  key.shadow.mapSize.set(innerWidth < 700 ? 1024 : 1536, innerWidth < 700 ? 1024 : 1536); key.shadow.bias = -.0004; key.shadow.normalBias = .025; key.shadow.radius = 5;
  const fill = new THREE.DirectionalLight(0xffd2dc, .7); fill.position.set(-5, 2.5, -2);
  const glow = new THREE.PointLight(0xffa955, 0, 4, 2);
  scene.add(key, fill, new THREE.HemisphereLight(0xfff6ee, 0x2b1712, .45), glow);

  // boleira de porcelana
  const standPts = [[0, 0], [1.9, 0], [1.95, -.025], [1.93, -.07], [1.7, -.09], [.34, -.13], [.17, -.22], [.15, -.62], [.2, -.75], [.62, -.86], [.7, -.92], [.68, -.95], [0, -.95]].map(([x, y]) => new THREE.Vector2(x, y));
  const stand = new THREE.Mesh(new THREE.LatheGeometry(standPts, 96), new THREE.MeshPhysicalMaterial({ color: '#f6f1ec', roughness: .2, clearcoat: 1, clearcoatRoughness: .08, side: THREE.DoubleSide }));
  stand.receiveShadow = true; stand.castShadow = true; scene.add(stand);

  const spin = new THREE.Group(); scene.add(spin);
  const S = { sliced: false, top: false, candles: false, sliceK: 0, elev: .36, elevT: .36, spinV: 0, down: null, drag: false, last: 0, lastTouch: 0, introPending: false, visible: false, touched: false };
  let cake = null, raf = 0, lastT = performance.now();
  const tw = [];
  const tween = (dur, fn, { delay = 0, e = ease.out } = {}) => { if (RM) { fn(1); return; } tw.push({ t0: performance.now() + delay, dur, fn, e }); fn(0); kick(); };
  const emit = () => cb.onState && cb.onState({ sliced: S.sliced, candles: S.candles, top: S.top });

  function disposeObj(o) { o.traverse(m => { if (m.geometry && !m.geometry.userData.keep) m.geometry.dispose(); if (m.material) [].concat(m.material).forEach(x => x.dispose()); }); }

  function mats(P) {
    const t = P.cob, fc = FROST[t];
    const side = new THREE.MeshPhysicalMaterial({ color: fc, roughness: .62, bumpMap: streakTex(), bumpScale: .45, sheen: .35, sheenRoughness: .7, sheenColor: C('#ffffff') });
    const top = new THREE.MeshPhysicalMaterial({ color: fc, roughness: .58, bumpMap: noiseTex(), bumpScale: .8 });
    if (t === 'gn') for (const m of [side, top]) Object.assign(m, { roughness: .2, clearcoat: 1, clearcoatRoughness: .08, bumpMap: null, sheen: 0 });
    if (t === 'pa') for (const m of [side, top]) Object.assign(m, { roughness: .5, bumpMap: null, sheen: .9, sheenColor: C('#fff0f4') });
    if (t === 'br') { Object.assign(side, { map: granTex(6, 1.4), color: C('#ffffff'), bumpMap: null, roughness: .6, sheen: 0 }); Object.assign(top, { map: granTex(2.5, 2.5), color: C('#ffffff'), bumpMap: null, roughness: .6 }); }
    return {
      frostSide: side, frostTop: top,
      ros: new THREE.MeshPhysicalMaterial({ color: fc, roughness: .5, sheen: .5, sheenColor: C('#ffffff') }),
      crumbSide: new THREE.MeshStandardMaterial({ map: crumbTex(P.massa), roughness: .92 }),
      recSide: new THREE.MeshStandardMaterial({ color: P.rec, roughness: .42 }),
      veil: new THREE.MeshStandardMaterial({ color: '#f8efe2', roughness: .75, transparent: true, alphaMap: veilTex(), depthWrite: false }),
      ribbon: new THREE.MeshPhysicalMaterial({ color: '#c3466c', roughness: .32, sheen: 1, sheenColor: C('#ffd3df'), side: THREE.DoubleSide }),
      rose: new THREE.MeshPhysicalMaterial({ color: '#ec93ad', roughness: .5, sheen: .8, sheenColor: C('#ffffff') }),
      choc: new THREE.MeshPhysicalMaterial({ color: '#3a1b0f', roughness: .25, clearcoat: .8, clearcoatRoughness: .15 }),
      berry: new THREE.MeshPhysicalMaterial({ map: berryTex(), roughness: .3, clearcoat: .8, clearcoatRoughness: .2 }),
      leaf: new THREE.MeshStandardMaterial({ color: '#3d8a3a', roughness: .55, side: THREE.DoubleSide }),
      blue: new THREE.MeshPhysicalMaterial({ color: '#2c3572', roughness: .6, sheen: .8, sheenColor: C('#a7b0e0'), sheenRoughness: .6 }),
      rasp: new THREE.MeshPhysicalMaterial({ color: '#b0153f', roughness: .42, clearcoat: .4 }),
      brig: new THREE.MeshStandardMaterial({ map: granTex(1.5, 1), roughness: .6 }),
      granInst: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .5 }),
      pearl: new THREE.MeshPhysicalMaterial({ color: '#fbf5ec', roughness: .16, metalness: .1, clearcoat: 1, iridescence: .7, iridescenceIOR: 1.4 }),
      candle: new THREE.MeshStandardMaterial({ map: candleTex(), roughness: .45 }),
      wick: new THREE.MeshStandardMaterial({ color: '#2a2018', roughness: .9 })
    };
  }

  // corpo do bolo para um trecho do círculo (o bolo inteiro e a fatia usam a mesma receita)
  function body(g, a0, len, P, M, cutMat) {
    const { R, Rt, Ht, naked } = P, seg = Math.max(8, Math.round(128 * len / TAU));
    const add = (geo, mat, y = 0) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; m.castShadow = m.receiveShadow = true; g.add(m); return m; };
    const cyl = (r, h, open = true) => fixU(new THREE.CylinderGeometry(r, r, h, seg, 1, open, a0, len), a0, len);
    if (naked) {
      let y = 0;
      for (let i = 0; i < 5; i++) { const rec = i % 2, h = rec ? HR : HM, r = rec ? R - .012 : R; add(cyl(r, h), rec ? M.recSide : M.crumbSide, y + h / 2); y += h; }
      add(cyl(R + .004, Ht - BODY, false), M.frostTop, BODY + (Ht - BODY) / 2);
      add(cyl(R + .006, BODY), M.veil, BODY / 2).castShadow = false;
    } else {
      add(cyl(Rt, Ht - EDGE), M.frostSide, (Ht - EDGE) / 2);
      const t = fixU(new THREE.TorusGeometry(Rt - EDGE, EDGE, 12, seg, len), a0, len); t.rotateZ(a0 - Math.PI / 2); t.rotateX(-Math.PI / 2); add(t, M.frostTop, Ht - EDGE);
      const cap = new THREE.CircleGeometry(Rt - EDGE, seg, a0 - Math.PI / 2, len); cap.rotateX(-Math.PI / 2); add(cap, M.frostTop, Ht);
      if (P.cob === 'pa') add(cyl(Rt + .006, .13), M.ribbon, .22);
    }
    for (const a of [a0, a0 + len]) { const pg = new THREE.PlaneGeometry(Rt, Ht); pg.translate(Rt / 2, Ht / 2, 0); add(pg, cutMat).rotation.y = a - Math.PI / 2; }
  }

  function put(obj, a, r, y) {
    obj.position.set(Math.sin(a) * r, y, Math.cos(a) * r);
    const n = ((a % TAU) + TAU) % TAU; (n < WEDGE ? cake.slice : cake.main).add(obj);
    obj.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    obj.userData.s = obj.scale.clone(); cake.deco.push(obj); return obj;
  }
  function inst(geo, mat, list, { shadow = true, color } = {}) {
    for (const [grp, inside] of [[cake.slice, true], [cake.main, false]]) {
      const its = list.filter(([a]) => ((((a % TAU) + TAU) % TAU) < WEDGE) === inside); if (!its.length) continue;
      const im = new THREE.InstancedMesh(geo, mat, its.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
      its.forEach(([a, r, y, sc, rx = 0, ry = 0], i) => { p.set(Math.sin(a) * r, y, Math.cos(a) * r); e.set(rx, ry, 0); q.setFromEuler(e); s.setScalar(sc); m4.compose(p, q, s); im.setMatrixAt(i, m4); if (color) im.setColorAt(i, color(i)); });
      im.castShadow = shadow; im.receiveShadow = true; grp.add(im); im.userData.s = im.scale.clone(); cake.deco.push(im);
    }
  }
  function strawberry(M, s) {
    const g = new THREE.Group(); g.add(new THREE.Mesh(berryGeo(), M.berry), new THREE.Mesh(calyxGeo(), M.leaf)); g.scale.setScalar(s); return g;
  }
  function bow(mat) {
    const g = new THREE.Group(), loop = new THREE.TorusGeometry(.09, .028, 10, 24); loop.scale(1.25, .8, .5);
    const l1 = new THREE.Mesh(loop, mat); l1.position.x = -.1; l1.rotation.z = .25; const l2 = l1.clone(); l2.position.x = .1; l2.rotation.z = -.25;
    const knot = new THREE.Mesh(new THREE.SphereGeometry(.045, 16, 12), mat); knot.scale.set(1, 1.1, .7);
    const tail = new THREE.BoxGeometry(.05, .2, .012), t1 = new THREE.Mesh(tail, mat); t1.position.set(-.05, -.12, 0); t1.rotation.z = .35; const t2 = t1.clone(); t2.position.x = .05; t2.rotation.z = -.35;
    g.add(l1, l2, knot, t1, t2); return g;
  }

  function decorate() {
    const P = cake.P, M = cake.M, { R, Rt, Ht } = P, t = P.cob, r = rand(31 + P.size * 7);
    const ring = (n, f) => { for (let i = 0; i < n; i++) f((i + .5) / n * TAU, i); };
    const mesh = (geo, mat, s) => { const m = new THREE.Mesh(geo, mat); typeof s === 'number' ? m.scale.setScalar(s) : m.scale.set(...s); return m; };
    const placed = [];
    if (P.msg) placed.push([Math.sin(-.4) * R * .35, Math.cos(-.4) * R * .35, .36]);
    const spot = (rad, maxR) => { for (let k = 0; k < 40; k++) { const a = r() * TAU, rr = Math.sqrt(r()) * maxR, x = Math.sin(a) * rr, z = Math.cos(a) * rr; if (placed.every(([px, pz, pr]) => Math.hypot(x - px, z - pz) > pr + rad)) { placed.push([x, z, rad]); return [a, rr]; } } return null; };
    const sberry = (a, rr, y, s) => { const g = strawberry(M, s); g.rotation.set(Math.PI + (r() - .5) * .6, r() * TAU, (r() - .5) * .5); return put(g, a, rr, y); };
    const topFruit = (nS, nR, nB, nL, maxR) => {
      for (let i = 0; i < nS; i++) { const p = spot(.1, maxR); if (p) sberry(p[0], p[1], Ht + .13, .15 + r() * .04); }
      for (let i = 0; i < nR; i++) { const p = spot(.06, maxR); if (p) { const m = mesh(raspGeo(), M.rasp, .085); m.rotation.set((r() - .5) * .8, r() * TAU, (r() - .5) * .8); put(m, p[0], p[1], Ht - .01); } }
      for (let i = 0; i < nB; i++) { const p = spot(.045, maxR); if (p) put(mesh(sphereGeo(), M.blue, .045), p[0], p[1], Ht + .035); }
      for (let i = 0; i < nL; i++) { const p = spot(.05, maxR); if (p) { const m = mesh(leafGeo(), M.leaf, .15); m.rotation.set(-1.15, r() * TAU, 0, 'YXZ'); put(m, p[0], p[1], Ht + .03); } }
    };
    if (t === 'ch' || t === 'fr') {
      ring(Math.round(TAU * (Rt - .14) / .18), (a, i) => {
        put(mesh(rosetteGeo(), M.ros, .26), a, Rt - .14, Ht - .015).rotation.y = i * 1.7;
        if (t === 'ch' && i % 3 === 0) sberry(a, Rt - .14, Ht + .14, .13);
      });
      ring(Math.round(TAU * Rt / .14), (a, i) => { put(mesh(rosetteGeo(), M.ros, [.19, .15, .19]), a, Rt + .005, 0).rotation.y = i * 2.1; });
      placed.push([0, 0, 0]);
      if (t === 'ch') topFruit(3, 0, 0, 2, R * .3); else topFruit(9, 9, 16, 5, Rt - .3);
    }
    if (t === 'gn') {
      ring(Math.round(TAU * Rt / .12), a => { const L = .06 + r() * .38, d = mesh(new THREE.CapsuleGeometry(.036, L, 4, 10), M.frostSide, [1, 1, .6]); d.rotation.y = a; put(d, a + (r() - .5) * .08, Rt + .006, Ht - EDGE - L / 2 + .015); });
      ring(8, (a, i) => { if (i % 2) put(mesh(sphereGeo(), M.choc, .075), a, R * .55, Ht + .06); else sberry(a, R * .55, Ht + .15, .15); });
    }
    if (t === 'nk') topFruit(6, 6, 12, 4, R * .62);
    if (t === 'br') {
      ring(Math.round(TAU * (Rt - .13) / .2), a => put(mesh(sphereGeo(), M.brig, .085), a, Rt - .13, Ht + .06));
      const list = [], N = Math.round(1100 * (R / 1.1) ** 2), cols = ['#2b150a', '#4a2614', '#603520'].map(C);
      for (let i = 0; i < N; i++) list.push([r() * TAU, Math.sqrt(r()) * (Rt - .24), Ht + .006, 1, (r() - .5) * .5, r() * TAU]);
      inst(granGeo(), M.granInst, list, { shadow: false, color: () => cols[(r() * 3) | 0] });
    }
    if (t === 'pa') {
      const nb = Math.round(TAU * Rt / .07), nt = Math.round(TAU * (Rt - .07) / .055), list = [];
      for (let i = 0; i < nb; i++) list.push([(i + .5) / nb * TAU, Rt + .01, .034, .034]);
      for (let i = 0; i < nt; i++) list.push([(i + .5) / nt * TAU, Rt - .07, Ht + .012, .026]);
      inst(sphereGeo(), M.pearl, list);
      const b = bow(M.ribbon); b.rotation.y = TAU - .55; put(b, TAU - .55, Rt + .03, .22);
      [[1.35, .55], [1.75, .6], [1.55, .36]].forEach(([a, k], i) => { put(mesh(rosetteGeo(), M.rose, [.24, .16, .24]), a, R * k, Ht - .01).rotation.y = i * 2; });
      [[1.2, .7], [1.9, .45]].forEach(([a, k]) => { const m = mesh(leafGeo(), M.leaf, .14); m.rotation.set(-1.2, a + 1, 0, 'YXZ'); put(m, a, R * k, Ht + .02); });
    }
  }

  function buildPlaque() {
    if (!cake) return;
    if (cake.plaque) { cake.plaque.parent && cake.plaque.parent.remove(cake.plaque); disposeObj(cake.plaque); cake.deco = cake.deco.filter(d => d !== cake.plaque); cake.plaque = null; }
    const msg = cake.P.msg; if (!msg) return;
    const PPU = 1000, h = .3, font = s => `400 ${s}px 'Libre Caslon Display', Georgia, serif`;
    const mc = canvas2d(8, 8)[1]; mc.font = font(140); const tw0 = mc.measureText(msg).width / PPU;
    const w = Math.min(1.25, Math.max(.5, tw0 + .2)), fs = 140 * Math.min(1, (w - .14) / tw0);
    const pw = w - .06, ph = h - .06, [c, g] = canvas2d(Math.round(pw * PPU), Math.round(ph * PPU));
    g.font = font(fs); g.fillStyle = '#fff1df'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 3; g.fillText(msg, c.width / 2, c.height / 2 + fs * .05);
    const sh = new THREE.Shape(), rr = .06, x0 = -w / 2, y0 = -h / 2;
    sh.moveTo(x0 + rr, y0); sh.lineTo(x0 + w - rr, y0); sh.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + rr); sh.lineTo(x0 + w, y0 + h - rr); sh.quadraticCurveTo(x0 + w, y0 + h, x0 + w - rr, y0 + h);
    sh.lineTo(x0 + rr, y0 + h); sh.quadraticCurveTo(x0, y0 + h, x0, y0 + h - rr); sh.lineTo(x0, y0 + rr); sh.quadraticCurveTo(x0, y0, x0 + rr, y0);
    const geo = new THREE.ExtrudeGeometry(sh, { depth: .03, bevelEnabled: true, bevelSize: .008, bevelThickness: .008, bevelSegments: 2, curveSegments: 8 }); geo.translate(0, 0, -.015);
    const grp = new THREE.Group(); grp.add(new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ color: '#3b1c10', roughness: .3, clearcoat: .6, clearcoatRoughness: .2 })));
    const tx = mkTex(c, { keep: false }), text = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), new THREE.MeshStandardMaterial({ map: tx, transparent: true, roughness: .5 }));
    text.position.z = .026; grp.add(text); grp.rotation.set(-.42, -.4, 0, 'YXZ');
    cake.plaque = put(grp, -.4, cake.P.R * .35, cake.P.Ht + .13);
  }

  function addCandles() {
    const { R, Ht } = cake.P, M = cake.M; cake.candles = [];
    [.35, 1.55, 2.75, 3.95, 5.1].forEach((a, i) => {
      const g = new THREE.Group(), h = .36 + (i % 2) * .04;
      const b = new THREE.Mesh(new THREE.CylinderGeometry(.022, .022, h, 16), M.candle); b.position.y = h / 2;
      const w = new THREE.Mesh(new THREE.CylinderGeometry(.004, .004, .045, 6), M.wick); w.position.y = h + .02;
      const f = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      f.position.y = h + .1; f.scale.set(.075, .16, 1); g.add(b, w, f); g.userData.flame = f; g.userData.candle = true;
      put(g, a, R * .5, Ht - .03); cake.candles.push(g);
    });
  }
  function toggleCandles() {
    if (S.candles) return blow();
    S.candles = true; addCandles(); emit();
    cake.candles.forEach((g, i) => tween(450, k => g.scale.setScalar(Math.max(.001, k)), { delay: i * 70, e: ease.back }));
    tween(600, k => { glow.intensity = 2.8 * k; }, { delay: 300 });
  }
  function blow() {
    if (!S.candles || !cake.candles) return;
    S.candles = false; emit(); const cs = cake.candles; cake.candles = null;
    cs.forEach((g, i) => {
      const f = g.userData.flame; f.userData.out = true;
      tween(260, k => { f.material.opacity = 1 - k; f.scale.y = .16 * (1 - k * .6); }, { delay: i * 60 });
      setTimeout(() => smoke(g), i * 60 + 160);
    });
    tween(500, k => { glow.intensity = 2.8 * (1 - k); });
    setTimeout(() => cs.forEach(g => tween(300, k => g.scale.setScalar(Math.max(.001, 1 - k)))), 1900);
    setTimeout(() => cs.forEach(g => { g.parent && g.parent.remove(g); cake && (cake.deco = cake.deco.filter(d => d !== g)); disposeObj(g); }), 2300);
  }
  function smoke(g) {
    if (RM) return;
    const p = new THREE.Vector3(); g.userData.flame.getWorldPosition(p);
    for (let i = 0; i < 4; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex(), transparent: true, depthWrite: false, opacity: 0 }));
      s.position.copy(p); scene.add(s); const dx = (Math.random() - .5) * .25;
      tween(1600, k => { s.position.set(p.x + dx * k, p.y + k * .8, p.z); s.scale.setScalar(.06 + k * .3); s.material.opacity = .55 * Math.sin(Math.PI * Math.min(1, k * 1.2)); }, { delay: i * 160, e: k => k });
      setTimeout(() => { scene.remove(s); s.material.dispose(); }, 1700 + i * 160);
    }
  }

  function applySlice() {
    if (!cake) return; const k = S.sliceK, R = cake.P.Rt, h = WEDGE / 2, rc = 2 * R * Math.sin(h) / (3 * h), d = .72 * R * k, f = 1.15 * k;
    // puxa a fatia para fora e gira em torno do próprio centro, mostrando o recheio
    const cx = Math.sin(h) * rc, cz = Math.cos(h) * rc, rx = cx * Math.cos(f) + cz * Math.sin(f), rz = -cx * Math.sin(f) + cz * Math.cos(f);
    cake.slice.position.set(Math.sin(h) * d + cx - rx, Math.sin(Math.PI * Math.min(1, k)) * .25, Math.cos(h) * d + cz - rz); cake.slice.rotation.y = f;
  }
  function setSliced(v) {
    if (S.sliced === v) return; S.sliced = v; emit();
    if (v) {
      const cur = spin.rotation.y, aim = -WEDGE / 2 + .45 + Math.round((cur + WEDGE / 2 - .45) / TAU) * TAU; S.spinV = 0;
      tween(650, k => { spin.rotation.y = cur + (aim - cur) * k; }, { e: ease.inOut });
      const k0 = S.sliceK; tween(900, k => { S.sliceK = k0 + (1 - k0) * k; applySlice(); }, { delay: 380 });
    } else { const k0 = S.sliceK; tween(650, k => { S.sliceK = k0 * (1 - k); applySlice(); }, { e: ease.inOut }); }
  }
  function setTop(v) { S.top = v; S.elevT = v ? 1.0 : .36; emit(); kick(); }

  function build(P) {
    if (cake) { spin.remove(cake.root); disposeObj(cake.root); cake.xt.dispose(); }
    const R = RADII[P.size], naked = P.cob === 'nk', Rt = naked ? R + .004 : R + SHELL, Ht = BODY + (naked ? .045 : SHELL);
    Object.assign(P, { R, Rt, Ht, naked, shellColor: FROST[P.cob] });
    const root = new THREE.Group(), main = new THREE.Group(), slice = new THREE.Group(); root.add(main, slice);
    const M = mats(P), xt = crossTex(P);
    const cutMat = new THREE.MeshStandardMaterial({ map: xt, roughness: .82, alphaTest: .5, side: THREE.DoubleSide });
    cake = { root, main, slice, deco: [], P, M, xt, plaque: null, candles: null };
    body(main, WEDGE, TAU - WEDGE, P, M, cutMat); body(slice, 0, WEDGE, P, M, cutMat);
    decorate(); buildPlaque();
    if (S.candles) { addCandles(); }
    const ss = (Rt + .38) / 1.9; stand.scale.set(ss, 1, ss);
    applySlice(); spin.add(root); kick();
  }
  function popDeco(delay = 0) { cake.deco.forEach((d, i) => { const s = d.userData.s; tween(420, k => d.scale.copy(s).multiplyScalar(Math.max(.001, k)), { delay: delay + i * 12, e: ease.back }); }); }
  function intro() {
    S.introPending = false; cake.root.visible = true; const r = cake.root;
    tween(950, k => { r.position.y = 2.4 * (1 - k); }, { e: ease.bounce }); popDeco(820);
  }

  function update(d, reason = 'all') {
    if (reason === 'view') return setTop(!!d.top);
    if (reason === 'msg' && cake) { cake.P.msg = d.msg; const first = !cake.plaque; buildPlaque(); if (first && cake.plaque) tween(380, k => cake.plaque.scale.setScalar(Math.max(.001, k)), { e: ease.back }); kick(); return; }
    const prevR = cake ? cake.P.R : null;
    build({ ...d });
    if (reason === 'init') { cake.root.visible = false; S.introPending = true; if (S.visible) intro(); return; }
    if (reason === 'size' && prevR) { const k0 = prevR / cake.P.R; tween(700, k => spin.scale.setScalar(k0 + (1 - k0) * k), { e: ease.back }); }
    if (reason === 'massa' || reason === 'rec') setSliced(true);
    if (reason === 'cob') popDeco();
  }

  /* ---------- interação ---------- */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  canvas.addEventListener('pointerdown', e => { S.down = { x: e.clientX, y: e.clientY, rot: spin.rotation.y, t: performance.now(), lx: e.clientX }; S.drag = false; S.spinV = 0; });
  canvas.addEventListener('pointermove', e => {
    if (!S.down) return; const dx = e.clientX - S.down.x;
    if (!S.drag && Math.abs(dx) > 6) { S.drag = true; canvas.setPointerCapture(e.pointerId); touched(); }
    if (S.drag) { const now = performance.now(), dt = Math.max(1, now - S.down.t); S.spinV = (e.clientX - S.down.lx) * .012 / (dt / 1000); S.down.t = now; S.down.lx = e.clientX; spin.rotation.y = S.down.rot + dx * .012; kick(); }
  });
  const end = e => {
    if (!S.down) return; const wasDrag = S.drag; S.down = null; S.drag = false; S.lastTouch = performance.now();
    if (wasDrag || e.type === 'pointercancel') return;
    S.spinV = 0; touched();
    const r = canvas.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, camera);
    const hits = cake ? ray.intersectObject(cake.root, true) : [];
    if (!hits.length) return;
    const isCandle = o => { for (; o; o = o.parent) if (o.userData.candle) return true; return false; };
    if (S.candles && hits.some(h => isCandle(h.object))) blow(); else setSliced(!S.sliced);
  };
  canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
  function touched() { S.lastTouch = performance.now(); if (!S.touched) { S.touched = true; cb.onFirstTouch && cb.onFirstTouch(); } }

  /* ---------- quadro a quadro ---------- */
  function placeCamera() { const d = camera.aspect < .9 ? 7 : 6.3, e = S.elev, ty = .3 + (e - .36) * .3; camera.position.set(0, ty + Math.sin(e) * d, Math.cos(e) * d); camera.lookAt(0, ty, 0); }
  function frame(now) {
    raf = 0; if (!S.visible || document.hidden) return;
    const dt = Math.min(.05, (now - lastT) / 1000); lastT = now;
    for (let i = tw.length - 1; i >= 0; i--) { const w = tw[i], k = (now - w.t0) / w.dur; if (k < 0) continue; const c = Math.min(1, k); w.fn(w.e(c)); if (c >= 1) tw.splice(i, 1); }
    if (!S.drag) {
      spin.rotation.y += S.spinV * dt; S.spinV *= Math.pow(.03, dt);
      if (!RM && !S.sliced && now - S.lastTouch > 2500 && !tw.length) spin.rotation.y += .16 * dt;
    }
    S.elev += (S.elevT - S.elev) * (1 - Math.pow(.003, dt)); placeCamera();
    if (cake && cake.candles && S.candles) {
      const t = now / 1000;
      cake.candles.forEach((g, i) => { const f = g.userData.flame; if (f.userData.out) return; f.scale.y = .16 * (1 + .1 * Math.sin(t * 21 + i * 2) + .05 * Math.sin(t * 13.7 + i)); f.scale.x = .075 * (1 + .06 * Math.sin(t * 17 + i * 3)); });
      if (!tw.length) glow.intensity = 2.6 + .3 * Math.sin(t * 19) + .15 * Math.sin(t * 7.3);
      glow.position.set(0, cake.P.Ht + .7, 0);
    }
    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  }
  function kick() { if (!raf && S.visible && !document.hidden) { lastT = performance.now(); raf = requestAnimationFrame(frame); } }
  const ro = new ResizeObserver(() => { const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); placeCamera(); kick(); });
  ro.observe(host);
  new IntersectionObserver(es => { S.visible = es[0].isIntersecting; if (S.visible && S.introPending && cake) intro(); kick(); }, { threshold: .2 }).observe(host);
  document.addEventListener('visibilitychange', kick);
  document.fonts && document.fonts.load("400 100px 'Libre Caslon Display'").then(() => { if (cake && cake.P.msg) buildPlaque(); }).catch(() => {});
  placeCamera();

  return { update, toggleSlice: () => setSliced(!S.sliced), toggleCandles, setTop };
}
